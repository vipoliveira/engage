import { isLoggedOutXPage } from "../core/capture-guard";
import { captureFromDocument } from "../extractors/capture";
import type { CaptureResult } from "../core/types";
import type { ExtensionMessage, ScrollPageResponse } from "../shared/messages";

const CAPTURE_DEBOUNCE_MS = 800;

let lastUrl = location.href;
let timer: number | undefined;

function runCapture(): CaptureResult {
  return captureFromDocument(document, location.href);
}

function scrollPage(): ScrollPageResponse {
  const before = window.scrollY;
  const delta = Math.max(520, Math.floor(window.innerHeight * 0.82));
  window.scrollBy(0, delta);
  const atBottom =
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48 ||
    window.scrollY === before;
  return { atBottom };
}

function scheduleCapture(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (isLoggedOutXPage(location.href)) return;
    const payload = runCapture();
    void chrome.runtime.sendMessage({ type: "CAPTURE_RESULT", payload } satisfies ExtensionMessage);
  }, CAPTURE_DEBOUNCE_MS);
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message?.type === "START_CAPTURE") {
    sendResponse(runCapture());
    return true;
  }
  if (message?.type === "SCROLL_PAGE") {
    sendResponse(scrollPage());
    return true;
  }
  return false;
});

const observer = new MutationObserver(() => {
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
