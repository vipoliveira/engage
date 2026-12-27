import type { CaptureResult } from "./types";

const LOGGED_OUT_PATH =
  /^\/(?:login|logout|signup|i\/flow\/login|i\/flow\/signup|i\/jf\/onboarding)(?:\/|$)/i;

export function isLoggedOutXPage(pageUrl: string): boolean {
  try {
    const url = new URL(pageUrl);
    if (url.hostname !== "x.com" && url.hostname !== "twitter.com") return false;
    return LOGGED_OUT_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

export function isUsableCapture(capture: CaptureResult): boolean {
  if (isLoggedOutXPage(capture.pageUrl)) return false;
  return Boolean(
    capture.detectedHandle ||
      capture.items.length > 0 ||
      capture.ownerReplies.length > 0 ||
      (capture.interactedTweetIds?.length ?? 0) > 0 ||
      capture.chatLocked ||
      (capture.profilePosts?.length ?? 0) > 0 ||
      (capture.resolvedDmConversationIds?.length ?? 0) > 0,
  );
}
