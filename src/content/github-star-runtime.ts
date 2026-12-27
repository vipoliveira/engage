import { detectRepoStarred, isEngageRepoUrl } from "../extractors/github-star";
import type { ExtensionMessage, StarCheckResult } from "../shared/messages";

const STAR_DEBOUNCE_MS = 600;
export const ENGAGE_GITHUB_SCRIPT_INIT_KEY = "__engageGithubStarInitialized";

export interface EngageGithubScriptGuard {
  runtimeId: string;
  teardown: () => void;
}

type EngageWindow = Window & {
  [ENGAGE_GITHUB_SCRIPT_INIT_KEY]?: EngageGithubScriptGuard;
};

let timer: number | undefined;
let observer: MutationObserver | undefined;
let messageListener:
  | ((
      message: ExtensionMessage,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => boolean)
  | undefined;
let activeRuntimeId: string | undefined;

function engageWindow(): EngageWindow {
  return window as EngageWindow;
}

function isExtensionContextValid(): boolean {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function readRuntimeId(): string | undefined {
  try {
    return chrome.runtime?.id;
  } catch {
    return undefined;
  }
}

export function readStarState(doc: Document = document, pageUrl = location.href): StarCheckResult {
  return {
    starred: detectRepoStarred(doc, pageUrl) === true,
    pageUrl,
  };
}

function clearPendingTimer(): void {
  if (timer === undefined) return;
  window.clearTimeout(timer);
  timer = undefined;
}

export function teardownGithubStarScript(): void {
  observer?.disconnect();
  observer = undefined;
  clearPendingTimer();
  if (messageListener) {
    try {
      chrome.runtime?.onMessage?.removeListener(messageListener);
    } catch {
      // The extension context may already be gone.
    }
    messageListener = undefined;
  }
  const runtimeId = activeRuntimeId;
  activeRuntimeId = undefined;
  const guard = engageWindow()[ENGAGE_GITHUB_SCRIPT_INIT_KEY];
  if (guard && runtimeId && guard.runtimeId === runtimeId) {
    delete engageWindow()[ENGAGE_GITHUB_SCRIPT_INIT_KEY];
  }
}

function safeSend(message: ExtensionMessage): void {
  if (!isExtensionContextValid()) {
    teardownGithubStarScript();
    return;
  }
  try {
    const result = chrome.runtime.sendMessage(message);
    if (result && typeof result.catch === "function") {
      void result.catch(() => {
        if (!isExtensionContextValid()) teardownGithubStarScript();
      });
    }
  } catch {
    teardownGithubStarScript();
  }
}

function scheduleStarCheck(): void {
  if (!isExtensionContextValid()) {
    teardownGithubStarScript();
    return;
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = undefined;
    if (!isExtensionContextValid()) {
      teardownGithubStarScript();
      return;
    }
    if (!isEngageRepoUrl(location.href)) return;
    const payload = readStarState();
    if (!payload.starred) return;
    safeSend({ type: "GATE_STAR_RESULT", starred: true, pageUrl: payload.pageUrl });
  }, STAR_DEBOUNCE_MS);
}

function handleRuntimeMessage(
  message: ExtensionMessage,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean {
  try {
    if (!isExtensionContextValid()) {
      teardownGithubStarScript();
      return false;
    }
    if (message?.type === "START_STAR_CHECK") {
      sendResponse(readStarState());
      return true;
    }
    return false;
  } catch {
    teardownGithubStarScript();
    return false;
  }
}

export function initGithubStarScript(): void {
  const runtimeId = readRuntimeId();
  if (!runtimeId) return;
  if (!isEngageRepoUrl(location.href)) return;

  const existing = engageWindow()[ENGAGE_GITHUB_SCRIPT_INIT_KEY];
  if (existing?.runtimeId === runtimeId) return;
  if (existing) {
    try {
      existing.teardown();
    } catch {
      // A previous instance may already be invalidated.
    }
  }

  activeRuntimeId = runtimeId;
  engageWindow()[ENGAGE_GITHUB_SCRIPT_INIT_KEY] = {
    runtimeId,
    teardown: teardownGithubStarScript,
  };

  messageListener = handleRuntimeMessage;
  try {
    chrome.runtime.onMessage.addListener(messageListener);
  } catch {
    teardownGithubStarScript();
    return;
  }

  observer = new MutationObserver(() => {
    if (!isExtensionContextValid()) {
      teardownGithubStarScript();
      return;
    }
    scheduleStarCheck();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  scheduleStarCheck();
}
