import { applyCaptureToStore } from "../core/capture-apply";
import { isLoggedOutXPage } from "../core/capture-guard";
import {
  GATE_FOLLOW_PENDING_NOTE,
  GATE_STAR_PENDING_NOTE,
  GATE_VERIFY_PENDING_NOTE,
  gateSnapshot,
} from "../core/gate";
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
import { setItemStatus } from "../core/triage";
import { normalizeHandle } from "../core/handles";
import type { CaptureResult } from "../core/types";
import type {
  ExtensionMessage,
  GateVerifyResponse,
  PanelState,
  ScrollPageResponse,
  StarCheckResult,
  SyncResponse,
} from "../shared/messages";
import {
  creatorProfileUrl,
  engageRepoUrl,
  isEngageRepoUrl,
  isXUrl,
  mentionsUrl,
  notificationsUrl,
} from "../shared/urls";
import { isCreatorProfileUrl } from "../extractors/follow";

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

async function findRepoTabs(): Promise<chrome.tabs.Tab[]> {
  const tabs = await chrome.tabs.query({
    url: ["https://github.com/vipoliveira/engage*"],
  });
  return tabs.filter((tab) => typeof tab.id === "number" && isEngageRepoUrl(tab.url));
}

async function buildPanelState(): Promise<PanelState> {
  const activeHandle = await store.resolveActiveHandle();
  await store.persistOwnerBypass(activeHandle);
  const meta = await store.getMeta();
  const account = activeHandle ? await store.getAccount(activeHandle) : null;
  const items = account ? listItems(account.items) : [];
  const tabs = await findXTabs();
  const loggedOutTab = tabs.some((tab) => isLoggedOutXPage(tab.url ?? ""));
  const loggedInTab = tabs.some((tab) => Boolean(tab.url) && !isLoggedOutXPage(tab.url ?? ""));
  const loggedIn =
    meta.sessionLoggedIn ??
    (loggedInTab ? true : loggedOutTab ? false : Boolean(meta.lastDetectedHandle));
  const gate = gateSnapshot(meta, activeHandle);
  return {
    meta,
    activeHandle,
    lastSyncAt: account?.lastSyncAt ?? null,
    items,
    pendingCount: pendingCount(items),
    xTabOpen: tabs.length > 0,
    loggedIn,
    lastNotificationsSyncAt: meta.lastNotificationsSyncAt,
    missingHandle: !activeHandle,
    followUnlocked: gate.followUnlocked,
    starUnlocked: gate.starUnlocked,
    gateUnlocked: gate.unlocked,
    gateUnlockedAt: gate.gateUnlockedAt,
  };
}

async function applyCapture(capture: CaptureResult): Promise<boolean> {
  const outcome = await applyCaptureToStore(store, capture);
  await updateBadge();
  return outcome.applied;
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

async function focusOrOpenTab(
  existing: chrome.tabs.Tab | undefined,
  url: string,
): Promise<chrome.tabs.Tab> {
  if (existing?.id) {
    const updated = await chrome.tabs.update(existing.id, { active: true, url });
    if (existing.windowId) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    return updated ?? existing;
  }
  return chrome.tabs.create({ url, active: true });
}

async function openCreatorProfile(): Promise<void> {
  const existing = (await findXTabs()).find((tab) => isCreatorProfileUrl(tab.url ?? ""));
  await focusOrOpenTab(existing, creatorProfileUrl());
}

async function openEngageRepo(): Promise<void> {
  const existing = (await findRepoTabs())[0];
  await focusOrOpenTab(existing, engageRepoUrl());
}

async function waitForUrl(tabId: number, predicate: (url: string | undefined) => boolean): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 12_000) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete" && predicate(tab.url)) return;
    await abortableSleep(180, new AbortController().signal);
  }
}

async function injectGithubStarScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["github-star.js"],
  });
}

async function checkFollowOnTab(tabId: number): Promise<boolean> {
  const capture = await captureFromTab(tabId);
  if (capture?.followingCreator === true) {
    await store.markFollowUnlocked(capture.capturedAt);
    return true;
  }
  return false;
}

async function checkStarOnTab(tabId: number): Promise<boolean> {
  const send = async (): Promise<StarCheckResult | undefined> => {
    try {
      return (await chrome.tabs.sendMessage(tabId, {
        type: "START_STAR_CHECK",
      } satisfies ExtensionMessage)) as StarCheckResult | undefined;
    } catch {
      return undefined;
    }
  };

  let result = await send();
  if (!result) {
    try {
      await injectGithubStarScript(tabId);
    } catch {
      return false;
    }
    result = await send();
  }
  if (result?.starred && isEngageRepoUrl(result.pageUrl)) {
    await store.markStarUnlocked();
    return true;
  }
  return false;
}

async function verifyGate(): Promise<GateVerifyResponse> {
  const handle = await store.resolveActiveHandle();
  await store.persistOwnerBypass(handle);
  let snapshot = gateSnapshot(await store.getMeta(), handle);

  if (!snapshot.followUnlocked) {
    let profileTab = (await findXTabs()).find((tab) => isCreatorProfileUrl(tab.url ?? ""));
    if (!profileTab?.id) {
      profileTab = await chrome.tabs.create({ url: creatorProfileUrl(), active: true });
      if (profileTab.id) await waitForUrl(profileTab.id, (url) => Boolean(url && isCreatorProfileUrl(url)));
    }
    if (profileTab?.id) await checkFollowOnTab(profileTab.id);
  }

  snapshot = gateSnapshot(await store.getMeta(), handle);
  if (!snapshot.starUnlocked) {
    let repoTab = (await findRepoTabs())[0];
    if (!repoTab?.id) {
      repoTab = await chrome.tabs.create({ url: engageRepoUrl(), active: true });
      if (repoTab.id) await waitForUrl(repoTab.id, (url) => isEngageRepoUrl(url));
    }
    if (repoTab?.id) await checkStarOnTab(repoTab.id);
  }

  const state = await buildPanelState();
  const note = state.gateUnlocked
    ? null
    : !state.followUnlocked && !state.starUnlocked
      ? GATE_VERIFY_PENDING_NOTE
      : !state.followUnlocked
        ? GATE_FOLLOW_PENDING_NOTE
        : GATE_STAR_PENDING_NOTE;

  return {
    ok: true,
    followUnlocked: state.followUnlocked,
    starUnlocked: state.starUnlocked,
    gateUnlocked: state.gateUnlocked,
    note,
    state,
  };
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
      case "OPEN_CREATOR_PROFILE":
        await openCreatorProfile();
        return { ok: true };
      case "OPEN_ENGAGE_REPO":
        await openEngageRepo();
        return { ok: true };
      case "VERIFY_GATE":
        return verifyGate();
      case "GATE_STAR_RESULT":
        if (message.starred && isEngageRepoUrl(message.pageUrl)) {
          await store.markStarUnlocked();
        }
        return { ok: true, state: await buildPanelState() };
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
        return { ok: true, state: await buildPanelState() };
      default:
        return { ok: false };
    }
  };

  void handle()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : "Erro interno" }));
  return true;
});
