import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import {
  CHAT_LOCK_NOTICE,
  SCAN_CANCELLED_NOTICE,
  abortableSleep,
  runRetroactiveScan,
  scanProgressPercent,
  scanStageLabel,
  type ScanDriver,
} from "../src/core/scan";
import { captureResult, dmItem, replyItem } from "./helpers";
import type { CaptureResult } from "../src/core/types";

function createDriver(options: {
  captures: Record<string, CaptureResult>;
  ownerHandle?: string;
  abortAfterUrl?: string;
  controller?: AbortController;
}): { driver: ScanDriver; visited: string[]; applied: CaptureResult[]; delays: number[] } {
  const visited: string[] = [];
  const applied: CaptureResult[] = [];
  const delays: number[] = [];
  let currentUrl = "https://x.com/home";

  const driver: ScanDriver = {
    now: () => Date.parse("2026-12-27T12:00:00.000Z"),
    random: () => 0,
    async sleep(ms, signal) {
      delays.push(ms);
      await abortableSleep(0, signal);
      void ms;
    },
    async ensureTab() {
      return { tabId: 1 };
    },
    async navigate(_tabId, url, signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      currentUrl = url;
      visited.push(url);
      if (options.abortAfterUrl && url === options.abortAfterUrl) {
        options.controller?.abort();
      }
    },
    async capture(_tabId, signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      return options.captures[currentUrl] ?? captureResult({ pageUrl: currentUrl, items: [] });
    },
    async scroll() {
      return { atBottom: true };
    },
    async applyCapture(capture) {
      applied.push(capture);
    },
    async reportProgress() {},
    async getOwnerHandle() {
      return options.ownerHandle ?? "vipoliveiraxyz";
    },
  };

  return { driver, visited, applied, delays };
}

describe("retroactive scan orchestration", () => {
  it("walks notifications, profile threads, and messages with bounded human delays", async () => {
    const { driver, visited, applied, delays } = createDriver({
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [replyItem()],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [
            {
              tweetId: "1900000000000000200",
              url: "https://x.com/vipoliveiraxyz/status/1900000000000000200",
              createdAt: "2026-12-22T10:00:00.000Z",
            },
          ],
        }),
        "https://x.com/vipoliveiraxyz/status/1900000000000000200": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz/status/1900000000000000200",
          items: [
            replyItem({
              tweetId: "1900000000000000203",
              authorHandle: "bruno_comment",
              url: "https://x.com/bruno_comment/status/1900000000000000203",
            }),
          ],
        }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [dmItem()],
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, new AbortController().signal);
    expect(outcome.ok).toBe(true);
    expect(outcome.cancelled).toBe(false);
    expect(outcome.readNotifications).toBe(true);
    expect(visited).toEqual([
      "https://x.com/notifications",
      "https://x.com/vipoliveiraxyz",
      "https://x.com/vipoliveiraxyz/status/1900000000000000200",
      "https://x.com/messages",
    ]);
    expect(applied.length).toBeGreaterThanOrEqual(4);
    expect(delays.every((delay) => delay >= 650)).toBe(true);

    const merged = applied.reduce(
      (state, capture) => mergeCapture(state, capture, capture.capturedAt),
      emptyAccountState("vipoliveiraxyz"),
    );
    expect(Object.keys(merged.items).sort()).toEqual([
      "dm:111-222",
      "reply:1900000000000000001",
      "reply:1900000000000000203",
    ]);
  });

  it("deduplicates the same reply captured on notifications and on a status thread", async () => {
    const shared = replyItem();
    const { driver, applied } = createDriver({
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [shared],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [
            {
              tweetId: "1900000000000000100",
              url: "https://x.com/vipoliveiraxyz/status/1900000000000000100",
              createdAt: "2026-12-22T10:00:00.000Z",
            },
          ],
        }),
        "https://x.com/vipoliveiraxyz/status/1900000000000000100": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz/status/1900000000000000100",
          items: [shared],
        }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [],
        }),
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    const merged = applied.reduce(
      (state, capture) => mergeCapture(state, capture, capture.capturedAt),
      emptyAccountState("vipoliveiraxyz"),
    );
    expect(Object.keys(merged.items)).toEqual(["reply:1900000000000000001"]);
  });

  it("keeps items captured before Cancelar and stops the remaining stages", async () => {
    const controller = new AbortController();
    const { driver, visited, applied } = createDriver({
      controller,
      abortAfterUrl: "https://x.com/vipoliveiraxyz",
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [replyItem()],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [
            {
              tweetId: "1900000000000000200",
              url: "https://x.com/vipoliveiraxyz/status/1900000000000000200",
              createdAt: "2026-12-22T10:00:00.000Z",
            },
          ],
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, controller.signal);
    expect(outcome.cancelled).toBe(true);
    expect(outcome.notice).toBe(SCAN_CANCELLED_NOTICE);
    expect(visited).toContain("https://x.com/notifications");
    expect(visited).not.toContain("https://x.com/messages");
    expect(applied.some((capture) => capture.items.some((item) => item.tweetId === "1900000000000000001"))).toBe(
      true,
    );
  });

  it("continues after a PIN-locked X Chat and records a discreet notice", async () => {
    const { driver } = createDriver({
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [replyItem()],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [],
        }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [],
          chatLocked: true,
          chatLockReason: "pin",
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, new AbortController().signal);
    expect(outcome.ok).toBe(true);
    expect(outcome.chatLocked).toBe(true);
    expect(outcome.notice).toBe(CHAT_LOCK_NOTICE);
    expect(outcome.readNotifications).toBe(true);
  });
});

describe("staged scan labels", () => {
  it("exposes the three Grade Suíça stage labels and determinate percents", () => {
    expect(scanStageLabel(1)).toBe("1/3 Notificações…");
    expect(scanStageLabel(2)).toBe("2/3 Posts e respostas…");
    expect(scanStageLabel(3)).toBe("3/3 Mensagens diretas…");
    expect(scanProgressPercent(1, 0)).toBe(0);
    expect(scanProgressPercent(2, 0)).toBe(33);
    expect(scanProgressPercent(3, 1)).toBe(100);
  });
});
