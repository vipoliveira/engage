import { isLoggedOutXPage, isUsableCapture } from "./capture-guard";
import type { AccountStore } from "./storage";
import { isNotificationsUrl } from "./sync";
import { mergeCapture } from "./triage";
import type { CaptureResult } from "./types";

export interface ApplyCaptureOutcome {
  applied: boolean;
  missingHandle: boolean;
}

export async function applyCaptureToStore(
  store: AccountStore,
  capture: CaptureResult,
): Promise<ApplyCaptureOutcome> {
  if (capture.detectedHandle) {
    await store.setDetectedHandle(capture.detectedHandle);
  } else if (isLoggedOutXPage(capture.pageUrl)) {
    await store.setSessionLoggedIn(false);
  }

  if (capture.followingCreator === true) {
    await store.markFollowUnlocked(capture.capturedAt);
  }

  if (!isUsableCapture(capture) && !capture.chatLocked) {
    const handle = await store.resolveActiveHandle();
    return { applied: false, missingHandle: !handle };
  }

  if (capture.detectedHandle) {
    await store.setSessionLoggedIn(true);
  }

  if (isNotificationsUrl(capture.pageUrl) && isUsableCapture(capture)) {
    await store.setLastNotificationsSyncAt(capture.capturedAt);
  }

  const handle = await store.resolveActiveHandle();
  if (!handle) {
    return { applied: false, missingHandle: true };
  }

  const current = await store.getAccount(handle);
  const next = mergeCapture(current, capture, capture.capturedAt);
  await store.saveAccount(next);
  return { applied: true, missingHandle: false };
}
