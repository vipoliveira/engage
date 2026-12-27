import { isLoggedOutXPage, isUsableCapture } from "../core/capture-guard";
import { pendingCount, listItems } from "../core/queue";
import { AccountStore, ChromeLocalStorageAdapter } from "../core/storage";
import {
  captureFromTabWithInjection,
  capturesIncludeNotifications,
  isNotificationsUrl,
  NOTIFICATIONS_SYNC_NOTICE,
  orderTabsForSync,
  type SyncProgressStage,
} from "../core/sync";
import { mergeCapture, setItemStatus } from "../core/triage";
import { normalizeHandle } from "../core/handles";
import type { CaptureResult } from "../core/types";
import type { ExtensionMessage, PanelState, SyncResponse } from "../shared/messages";
import { isXUrl, notificationsUrl } from "../shared/urls";

const store = new AccountStore(new ChromeLocalStorageAdapter());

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

  if (!isUsableCapture(capture)) {
    await updateBadge();
    return false;
  }

  if (capture.detectedHandle) {
    await store.setSessionLoggedIn(true);
  }

  if (isNotificationsUrl(capture.pageUrl)) {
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

async function reportSyncProgress(stage: SyncProgressStage): Promise<void> {
  try {
    await chrome.runtime.sendMessage({ type: "SYNC_PROGRESS", stage } satisfies ExtensionMessage);
  } catch {
    // The side panel may be closed while a sync is running.
  }
}

async function captureFromTab(tab: chrome.tabs.Tab): Promise<CaptureResult | null> {
  if (!tab.id) return null;
  const tabId = tab.id;
  return captureFromTabWithInjection(
    async () =>
      (await chrome.tabs.sendMessage(tabId, {
        type: "START_CAPTURE",
      } satisfies ExtensionMessage)) as CaptureResult | undefined,
    async () => {
      await reportSyncProgress("injecting");
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
    },
  );
}

async function syncOpenTabs(): Promise<SyncResponse> {
  await reportSyncProgress("locating");
  const tabs = await findXTabs();
  if (tabs.length === 0) {
    return {
      ok: false,
      needsNotificationsTab: true,
      error: "Abra o X para sincronizar.",
      notice: NOTIFICATIONS_SYNC_NOTICE,
      state: await buildPanelState(),
    };
  }

  const ordered = orderTabsForSync(tabs);
  const captures: CaptureResult[] = [];
  let captured = false;
  let sawTab = false;
  for (const tab of ordered) {
    await reportSyncProgress("reading");
    const result = await captureFromTab(tab);
    if (!result) continue;
    sawTab = true;
    captures.push(result);
    await reportSyncProgress("updating");
    if (await applyCapture(result)) {
      captured = true;
    }
  }

  const readNotifications = capturesIncludeNotifications(
    captures.filter((capture) => isUsableCapture(capture)).map((capture) => capture.pageUrl),
  );
  const state = await buildPanelState();

  if (!captured) {
    return {
      ok: false,
      needsNotificationsTab: !readNotifications,
      error: sawTab
        ? "Entre no X nesta aba e sincronize de novo."
        : "Não foi possível ler a aba do X. Tente sincronizar de novo.",
      ...(readNotifications ? {} : { notice: NOTIFICATIONS_SYNC_NOTICE }),
      state,
    };
  }

  return {
    ok: true,
    needsNotificationsTab: !readNotifications,
    ...(readNotifications ? {} : { notice: NOTIFICATIONS_SYNC_NOTICE }),
    state,
  };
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
      case "SYNC_PROGRESS":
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

  void handle().then(sendResponse);
  return true;
});
