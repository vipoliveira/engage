import { isLoggedOutXPage, isUsableCapture } from "../core/capture-guard";
import { pendingCount, listItems } from "../core/queue";
import {
  abortableSleep,
  runRetroactiveScan,
  throwIfAborted,
  type ScanDriver,
  type ScanProgress,
} from "../core/scan";
import { AccountStore, ChromeLocalStorageAdapter } from "../core/storage";
import {
  captureFromTabWithInjection,
  isNotificationsUrl,
  NOTIFICATIONS_SYNC_NOTICE,
} from "../core/sync";
import { mergeCapture, setItemStatus } from "../core/triage";
import { normalizeHandle } from "../core/handles";
import type { CaptureResult } from "../core/types";
import type { ExtensionMessage, PanelState, ScrollPageResponse, SyncResponse } from "../shared/messages";
import { isXUrl, mentionsUrl, notificationsUrl } from "../shared/urls";

const store = new AccountStore(new ChromeLocalStorageAdapter());

let activeScan: AbortController | null = null;

async function findXTabs(): Promise<chrome.tabs.Tab[]> {
  const tabs = await chrome.tabs.query({
    url: ["https://x.com/*", "https://twitter.com/*"],
  });
  return tabs.filter((tab) => typeof tab.id === "number" && isXUrl(tab.url));
}

async function updateBadge(): Promise<void> {
  const handle = await store.resolveActiveHandle();
  if (!handle) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }
  const account = await store.getAccount(handle);
  const count = pendingCount(listItems(account.items));
  await chrome.action.setBadgeBackgroundColor({ color: "#1D4ED8" });
  await chrome.action.setBadgeTextColor({ color: "#FFFFFF" });
  await chrome.action.setBadgeText({ text: count === 0 ? "" : String(count) });
}

async function buildPanelState(): Promise<PanelState> {
  const meta = await store.getMeta();
  const activeHandle = await store.resolveActiveHandle();
  const account = activeHandle ? await store.getAccount(activeHandle) : null;
  const items = account ? listItems(account.items) : [];
  const tabs = await findXTabs();
  const loggedOutTab = tabs.some((tab) => isLoggedOutXPage(tab.url ?? ""));
  const loggedInTab = tabs.some((tab) => Boolean(tab.url) && !isLoggedOutXPage(tab.url ?? ""));
  const loggedIn =
    meta.sessionLoggedIn ??
    (loggedInTab ? true : loggedOutTab ? false : Boolean(meta.lastDetectedHandle));
  return {
    meta,
    activeHandle,
    lastSyncAt: account?.lastSyncAt ?? null,
    items,
    pendingCount: pendingCount(items),
    xTabOpen: tabs.length > 0,
    loggedIn,
    lastNotificationsSyncAt: meta.lastNotificationsSyncAt,
  };
}

async function applyCapture(capture: CaptureResult): Promise<boolean> {
  if (capture.detectedHandle) {
    await store.setDetectedHandle(capture.detectedHandle);
  } else if (isLoggedOutXPage(capture.pageUrl)) {
    await store.setSessionLoggedIn(false);
  }

  if (!isUsableCapture(capture) && !capture.chatLocked) {
    await updateBadge();
    return false;
  }

  if (capture.detectedHandle) {
    await store.setSessionLoggedIn(true);
  }

  if (isNotificationsUrl(capture.pageUrl) && isUsableCapture(capture)) {
    await store.setLastNotificationsSyncAt(capture.capturedAt);
  }

  const handle = await store.resolveActiveHandle();
  if (!handle) {
    await updateBadge();
    return false;
  }

  const current = await store.getAccount(handle);
  const next = mergeCapture(current, capture, capture.capturedAt);
  await store.saveAccount(next);
  await updateBadge();
  return true;
}

async function reportScanProgress(progress: ScanProgress): Promise<void> {
  try {
    await chrome.runtime.sendMessage({ type: "SCAN_PROGRESS", progress } satisfies ExtensionMessage);
  } catch {
    // The side panel may be closed while a scan is running.
  }
}

async function waitForTabReady(tabId: number, signal: AbortSignal): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    throwIfAborted(signal);
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete" && isXUrl(tab.url)) return;
    await abortableSleep(180, signal);
  }
}

async function injectContentScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"],
  });
}

async function captureFromTab(tabId: number): Promise<CaptureResult | null> {
  return captureFromTabWithInjection(
    async () =>
      (await chrome.tabs.sendMessage(tabId, {
        type: "START_CAPTURE",
      } satisfies ExtensionMessage)) as CaptureResult | undefined,
    async () => {
      await injectContentScript(tabId);
    },
  );
}

async function scrollTab(tabId: number): Promise<ScrollPageResponse> {
  const send = async (): Promise<ScrollPageResponse | undefined> => {
    try {
      return (await chrome.tabs.sendMessage(tabId, {
        type: "SCROLL_PAGE",
      } satisfies ExtensionMessage)) as ScrollPageResponse | undefined;
    } catch {
      return undefined;
    }
  };

  const first = await send();
  if (first) return first;
  try {
    await injectContentScript(tabId);
  } catch {
    return { atBottom: true, scrolled: false, scrollY: 0 };
  }
  return (await send()) ?? { atBottom: true, scrolled: false, scrollY: 0 };
}

function createChromeScanDriver(): ScanDriver {
  return {
    now: () => Date.now(),
    random: () => Math.random(),
    sleep: abortableSleep,
    async ensureTab(signal) {
      throwIfAborted(signal);
      const existing = (await findXTabs())[0];
      if (existing?.id) return { tabId: existing.id };
      const created = await chrome.tabs.create({ url: mentionsUrl(), active: false });
      if (!created.id) {
        throw new Error("Não foi possível abrir o X para a varredura.");
      }
      await waitForTabReady(created.id, signal);
      return { tabId: created.id };
    },
    async navigate(tabId, url, signal) {
      throwIfAborted(signal);
      await chrome.tabs.update(tabId, { url });
      await waitForTabReady(tabId, signal);
    },
    async capture(tabId, signal) {
      throwIfAborted(signal);
      return captureFromTab(tabId);
    },
    async scroll(tabId, signal) {
      throwIfAborted(signal);
      return scrollTab(tabId);
    },
    async applyCapture(capture) {
      await applyCapture(capture);
    },
    reportProgress: reportScanProgress,
    getOwnerHandle: () => store.resolveActiveHandle(),
  };
}

async function syncOpenTabs(): Promise<SyncResponse> {
  if (activeScan) {
    return {
      ok: false,
      cancelled: false,
      needsNotificationsTab: false,
      error: "Já existe uma varredura em andamento.",
      state: await buildPanelState(),
    };
  }

  const tabs = await findXTabs();
  const meta = await store.getMeta();
  if (tabs.length === 0 && !meta.lastDetectedHandle && !meta.handleOverride) {
    return {
      ok: false,
      cancelled: false,
      needsNotificationsTab: true,
      error: "Abra o X para sincronizar.",
      notice: NOTIFICATIONS_SYNC_NOTICE,
      state: await buildPanelState(),
    };
  }

  const controller = new AbortController();
  activeScan = controller;
  try {
    const outcome = await runRetroactiveScan(createChromeScanDriver(), controller.signal);
    if (outcome.readNotifications) {
      await store.setLastNotificationsSyncAt(new Date().toISOString());
    }
    const state = await buildPanelState();
    return {
      ok: outcome.ok || outcome.cancelled,
      cancelled: outcome.cancelled,
      needsNotificationsTab: !outcome.readNotifications && !outcome.cancelled,
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.notice
        ? { notice: outcome.notice }
        : outcome.readNotifications
          ? {}
          : { notice: NOTIFICATIONS_SYNC_NOTICE }),
      state,
    };
  } finally {
    if (activeScan === controller) activeScan = null;
  }
}

async function openNotifications(): Promise<void> {
  const existing = (await findXTabs()).find((tab) => isNotificationsUrl(tab.url));
  if (existing?.id) {
    await chrome.tabs.update(existing.id, { active: true, url: notificationsUrl() });
    if (existing.windowId) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: notificationsUrl() });
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  void updateBadge();
});

chrome.runtime.onStartup.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  void updateBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (Object.keys(changes).some((key) => key.startsWith("engaje:"))) {
    void updateBadge();
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  const handle = async (): Promise<unknown> => {
    switch (message.type) {
      case "GET_PANEL_STATE":
        return buildPanelState();
      case "SYNC":
        return syncOpenTabs();
      case "CANCEL_SCAN":
        activeScan?.abort();
        return { ok: true };
      case "SCAN_PROGRESS":
        return { ok: true };
      case "OPEN_NOTIFICATIONS":
        await openNotifications();
        return { ok: true };
      case "SET_HANDLE_OVERRIDE": {
        const normalized = message.handle ? normalizeHandle(message.handle) : null;
        if (message.handle && !normalized) {
          return { ok: false, error: "Handle inválido", state: await buildPanelState() };
        }
        await store.setHandleOverride(normalized);
        await updateBadge();
        return { ok: true, state: await buildPanelState() };
      }
      case "SET_ITEM_STATUS": {
        const active = await store.resolveActiveHandle();
        if (!active) return { ok: false, error: "Defina o @ da conta" };
        const current = await store.getAccount(active);
        await store.saveAccount(setItemStatus(current, message.itemId, message.status, new Date().toISOString()));
        await updateBadge();
        return { ok: true, state: await buildPanelState() };
      }
      case "CAPTURE_RESULT":
        await applyCapture(message.payload);
        return { ok: true };
      default:
        return { ok: false };
    }
  };

  void handle()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : "Erro interno" }));
  return true;
});
