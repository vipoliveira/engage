import { isLoggedOutXPage } from "../core/capture-guard";
import { captureFromDocument } from "../extractors/capture";
import type { CaptureResult } from "../core/types";
import type { ExtensionMessage } from "../shared/messages";
import { scrollPage } from "./scroll";

const CAPTURE_DEBOUNCE_MS = 800;

export const ENGAGE_CONTENT_SCRIPT_INIT_KEY = "__engageContentScriptInitialized";

export interface EngageContentScriptGuard {
  runtimeId: string;
  teardown: () => void;
}

type EngageWindow = Window & {
  [ENGAGE_CONTENT_SCRIPT_INIT_KEY]?: EngageContentScriptGuard;
};

let lastUrl = "";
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

export function isExtensionContextValid(): boolean {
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

function runCapture(): CaptureResult {
  return captureFromDocument(document, location.href);
}

function clearPendingTimer(): void {
  if (timer === undefined) return;
  window.clearTimeout(timer);
  timer = undefined;
}

export function teardown(): void {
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
  lastUrl = "";

  const guard = engageWindow()[ENGAGE_CONTENT_SCRIPT_INIT_KEY];
  if (guard && runtimeId && guard.runtimeId === runtimeId) {
    delete engageWindow()[ENGAGE_CONTENT_SCRIPT_INIT_KEY];
  }
}

function safeSendResponse(sendResponse: (response?: unknown) => void, payload: unknown): void {
  try {
    if (!isExtensionContextValid()) {
      teardown();
      return;
    }
    sendResponse(payload);
  } catch {
    teardown();
  }
}

export function safeSendMessage(message: ExtensionMessage): void {
  if (!isExtensionContextValid()) {
    teardown();
    return;
  }

  try {
    const result = chrome.runtime.sendMessage(message);
    if (result && typeof result.catch === "function") {
      void result.catch(() => {
        if (!isExtensionContextValid()) teardown();
      });
    }
  } catch {
    teardown();
  }
}

function scheduleCapture(): void {
  if (!isExtensionContextValid()) {
    teardown();
    return;
  }

  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = undefined;
    if (!isExtensionContextValid()) {
      teardown();
      return;
    }
    if (isLoggedOutXPage(location.href)) return;
    const payload = runCapture();
    safeSendMessage({ type: "CAPTURE_RESULT", payload } satisfies ExtensionMessage);
  }, CAPTURE_DEBOUNCE_MS);
}

function handleRuntimeMessage(
  message: ExtensionMessage,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean {
  try {
    if (!isExtensionContextValid()) {
      teardown();
      return false;
    }
    if (message?.type === "START_CAPTURE") {
      safeSendResponse(sendResponse, runCapture());
      return true;
    }
    if (message?.type === "SCROLL_PAGE") {
      safeSendResponse(sendResponse, scrollPage(window, location.href));
      return true;
    }
    return false;
  } catch {
    teardown();
    return false;
  }
}

export function initContentScript(): void {
  const runtimeId = readRuntimeId();
  if (!runtimeId) return;

  const existing = engageWindow()[ENGAGE_CONTENT_SCRIPT_INIT_KEY];
  if (existing?.runtimeId === runtimeId) return;
  if (existing) {
    try {
      existing.teardown();
    } catch {
      // A previous instance may already be invalidated.
    }
  }

  activeRuntimeId = runtimeId;
  lastUrl = location.href;
  engageWindow()[ENGAGE_CONTENT_SCRIPT_INIT_KEY] = {
    runtimeId,
    teardown,
  };

  messageListener = handleRuntimeMessage;
  try {
    chrome.runtime.onMessage.addListener(messageListener);
  } catch {
    teardown();
    return;
  }

  observer = new MutationObserver(() => {
    if (!isExtensionContextValid()) {
      teardown();
      return;
    }
    if (location.href !== lastUrl) {
      lastUrl = location.href;
    }
    scheduleCapture();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  scheduleCapture();
}
