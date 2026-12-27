import { describe, expect, it } from "vitest";
import { isLoggedOutXPage, isUsableCapture } from "../src/core/capture-guard";
import { emptyCaptureResult, type CaptureResult } from "../src/core/types";

function capture(overrides: Partial<CaptureResult> = {}): CaptureResult {
  return emptyCaptureResult({
    pageUrl: "https://x.com/notifications",
    capturedAt: "2026-12-22T12:00:00.000Z",
    ...overrides,
  });
}

describe("capture guard", () => {
  it("treats X login and onboarding URLs as logged out", () => {
    expect(isLoggedOutXPage("https://x.com/i/jf/onboarding/web?redirect_after_login=%2Fnotifications")).toBe(
      true,
    );
    expect(isLoggedOutXPage("https://x.com/i/flow/login")).toBe(true);
    expect(isLoggedOutXPage("https://twitter.com/login")).toBe(true);
    expect(isLoggedOutXPage("https://x.com/notifications")).toBe(false);
  });

  it("rejects empty captures from logged-out pages", () => {
    expect(
      isUsableCapture(
        capture({
          pageUrl: "https://x.com/i/flow/login",
        }),
      ),
    ).toBe(false);
    expect(isUsableCapture(capture())).toBe(false);
  });

  it("accepts captures that detect a handle or find queue signals", () => {
    expect(isUsableCapture(capture({ detectedHandle: "vipoliveiraxyz" }))).toBe(true);
    expect(
      isUsableCapture(
        capture({
          items: [
            {
              type: "reply",
              authorHandle: "marina_leitora",
              authorName: "Marina Leitora",
              excerpt: "oi",
              tweetId: "1",
              conversationId: null,
              inReplyToTweetId: null,
              url: "https://x.com/marina_leitora/status/1",
              createdAt: "2026-12-20T10:00:00.000Z",
              unreadCount: null,
            },
          ],
        }),
      ),
    ).toBe(true);
  });
});
