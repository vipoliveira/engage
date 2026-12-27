import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import {
  CHAT_LOCK_NOTICE,
  SCAN_CANCELLED_NOTICE,
  SCAN_LOOKBACK_MS,
  SCAN_MAX_SCROLLS,
  SCAN_MAX_THREADS,
  abortableSleep,
  runRetroactiveScan,
  scanProgressPercent,
  scanScrollStageFraction,
  scanStageLabel,
  type ScanDriver,
  type ScanProgress,
  type ScanScrollResult,
} from "../src/core/scan";
import { captureResult, dmItem, replyItem } from "./helpers";
import type { CaptureResult } from "../src/core/types";

function createDriver(options: {
  captures: Record<string, CaptureResult> | ((url: string, captureIndex: number) => CaptureResult);
  ownerHandle?: string;
  abortAfterUrl?: string;
  controller?: AbortController;
  scroll?: (url: string, scrollIndex: number) => ScanScrollResult;
}): {
  driver: ScanDriver;
  visited: string[];
  applied: CaptureResult[];
  delays: number[];
  progress: ScanProgress[];
  scrollsByUrl: Record<string, number>;
} {
  const visited: string[] = [];
  const applied: CaptureResult[] = [];
  const delays: number[] = [];
  const progress: ScanProgress[] = [];
  const scrollsByUrl: Record<string, number> = {};
  const capturesByUrl: Record<string, number> = {};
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
      const captureIndex = capturesByUrl[currentUrl] ?? 0;
      capturesByUrl[currentUrl] = captureIndex + 1;
      if (typeof options.captures === "function") {
        return options.captures(currentUrl, captureIndex);
      }
      return options.captures[currentUrl] ?? captureResult({ pageUrl: currentUrl, items: [] });
    },
    async scroll() {
      const scrollIndex = scrollsByUrl[currentUrl] ?? 0;
      scrollsByUrl[currentUrl] = scrollIndex + 1;
      if (options.scroll) return options.scroll(currentUrl, scrollIndex);
      return { atBottom: true, scrolled: false, scrollY: 0 };
    },
    async applyCapture(capture) {
      applied.push(capture);
    },
    async reportProgress(next) {
      progress.push(next);
    },
    async getOwnerHandle() {
      return options.ownerHandle ?? "vipoliveiraxyz";
    },
  };

  return { driver, visited, applied, delays, progress, scrollsByUrl };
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
        "https://x.com/i/chat": captureResult({
          pageUrl: "https://x.com/i/chat",
          items: [dmItem()],
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, new AbortController().signal);
    expect(outcome.ok).toBe(true);
    expect(outcome.cancelled).toBe(false);
    expect(outcome.readNotifications).toBe(true);
    expect(visited).toEqual([
      "https://x.com/notifications/mentions",
      "https://x.com/notifications",
      "https://x.com/vipoliveiraxyz",
      "https://x.com/vipoliveiraxyz/with_replies",
      "https://x.com/vipoliveiraxyz/status/1900000000000000200",
      "https://x.com/i/chat",
    ]);
    expect(applied.length).toBeGreaterThanOrEqual(5);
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
    expect(visited).toContain("https://x.com/notifications/mentions");
    expect(visited).toContain("https://x.com/notifications");
    expect(visited).not.toContain("https://x.com/messages");
    expect(visited).not.toContain("https://x.com/i/chat");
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
        "https://x.com/i/chat": captureResult({
          pageUrl: "https://x.com/i/chat",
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
    expect(scanScrollStageFraction(0, 25)).toBeCloseTo(0.1);
    expect(scanScrollStageFraction(25, 25)).toBeCloseTo(0.95);
  });
});

describe("scan depth limits", () => {
  it("uses a 14-day lookback, deeper surface scrolls, and a higher thread cap", () => {
    expect(SCAN_LOOKBACK_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(SCAN_MAX_SCROLLS).toEqual({
      notifications: 25,
      profile: 18,
      thread: 12,
      messages: 18,
    });
    expect(SCAN_MAX_THREADS).toBe(15);
  });

  it("keeps profile posts from the last 14 days and visits at most 15 threads", async () => {
    const recentPosts = Array.from({ length: 16 }, (_, index) => ({
      tweetId: `19000000000000003${String(index).padStart(2, "0")}`,
      url: `https://x.com/vipoliveiraxyz/status/19000000000000003${String(index).padStart(2, "0")}`,
      createdAt: "2026-12-22T10:00:00.000Z",
    }));
    const tenDayPost = {
      tweetId: "1900000000000000888",
      url: "https://x.com/vipoliveiraxyz/status/1900000000000000888",
      createdAt: "2026-12-17T10:00:00.000Z",
    };
    const stalePost = {
      tweetId: "1900000000000000999",
      url: "https://x.com/vipoliveiraxyz/status/1900000000000000999",
      createdAt: "2026-12-10T10:00:00.000Z",
    };
    const posts = [...recentPosts, tenDayPost, stalePost];

    const captures: Record<string, CaptureResult> = {
      "https://x.com/notifications": captureResult({
        pageUrl: "https://x.com/notifications",
        items: [replyItem()],
      }),
      "https://x.com/vipoliveiraxyz": captureResult({
        pageUrl: "https://x.com/vipoliveiraxyz",
        items: [],
        profilePosts: posts,
      }),
      "https://x.com/messages": captureResult({
        pageUrl: "https://x.com/messages",
        items: [],
      }),
    };
    for (const post of posts) {
      captures[post.url] = captureResult({ pageUrl: post.url, items: [] });
    }

    const { driver, visited } = createDriver({ captures });
    await runRetroactiveScan(driver, new AbortController().signal);

    const threadVisits = visited.filter((url) => url.includes("/status/"));
    expect(threadVisits).toHaveLength(15);
    expect(visited).not.toContain(stalePost.url);
    expect(visited).not.toContain(tenDayPost.url);
  });

  it("still visits a 10-day-old profile thread that the previous 7-day lookback skipped", async () => {
    const tenDayPost = {
      tweetId: "1900000000000000888",
      url: "https://x.com/vipoliveiraxyz/status/1900000000000000888",
      createdAt: "2026-12-17T10:00:00.000Z",
    };
    const { driver, visited } = createDriver({
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [replyItem()],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [tenDayPost],
        }),
        [tenDayPost.url]: captureResult({ pageUrl: tenDayPost.url, items: [] }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [],
        }),
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(visited).toContain(tenDayPost.url);
  });
});

describe("scan scroll progress and lazy-load tolerance", () => {
  const baseCaptures = {
    "https://x.com/notifications": captureResult({
      pageUrl: "https://x.com/notifications",
      items: [replyItem()],
    }),
    "https://x.com/vipoliveiraxyz": captureResult({
      pageUrl: "https://x.com/vipoliveiraxyz",
      items: [],
      profilePosts: [],
    }),
    "https://x.com/i/chat": captureResult({
      pageUrl: "https://x.com/i/chat",
      items: [dmItem()],
    }),
    "https://x.com/messages": captureResult({
      pageUrl: "https://x.com/messages",
      items: [dmItem()],
    }),
  };

  it("emits incremental stage progress while scrolling notifications and messages", async () => {
    const { driver, progress } = createDriver({
      captures: baseCaptures,
      scroll: (_url, scrollIndex) => ({
        atBottom: false,
        scrolled: true,
        scrollY: (scrollIndex + 1) * 800,
      }),
    });

    await runRetroactiveScan(driver, new AbortController().signal);

    const stage1 = progress.filter((entry) => entry.stage === 1).map((entry) => entry.percent);
    const stage2 = progress.filter((entry) => entry.stage === 2).map((entry) => entry.percent);
    const stage3 = progress.filter((entry) => entry.stage === 3).map((entry) => entry.percent);

    expect(stage1[0]).toBe(scanProgressPercent(1, 0.05));
    expect(stage1.at(-1)).toBe(scanProgressPercent(1, 1));
    expect(stage1.some((percent) => percent > scanProgressPercent(1, 0.05) && percent < scanProgressPercent(1, 1))).toBe(
      true,
    );
    expect(stage1).toEqual([...stage1].sort((left, right) => left - right));

    expect(stage3[0]).toBe(scanProgressPercent(3, 0.05));
    expect(stage3.at(-1)).toBe(scanProgressPercent(3, 1));
    expect(stage3.some((percent) => percent > scanProgressPercent(3, 0.05) && percent < scanProgressPercent(3, 1))).toBe(
      true,
    );
    expect(stage3).toEqual([...stage3].sort((left, right) => left - right));

    expect(stage2[0]).toBe(scanProgressPercent(2, 0.05));
    expect(stage2.at(-1)).toBe(scanProgressPercent(2, 1));
  });

  it("keeps scrolling after a single atBottom tick when the next tick advances", async () => {
    const { driver, scrollsByUrl } = createDriver({
      captures: (url, captureIndex) => {
        if (url === "https://x.com/notifications" && captureIndex >= 2) {
          return captureResult({
            pageUrl: url,
            items: [
              replyItem(),
              replyItem({
                tweetId: "1900000000000000009",
                url: "https://x.com/marina_leitora/status/1900000000000000009",
              }),
            ],
          });
        }
        return baseCaptures[url as keyof typeof baseCaptures] ?? captureResult({ pageUrl: url, items: [] });
      },
      scroll: (url, scrollIndex) => {
        if (url !== "https://x.com/notifications") {
          return { atBottom: true, scrolled: false, scrollY: 0 };
        }
        if (scrollIndex === 0) return { atBottom: true, scrolled: false, scrollY: 0 };
        if (scrollIndex === 1) return { atBottom: false, scrolled: true, scrollY: 800 };
        return { atBottom: true, scrolled: false, scrollY: 800 };
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(scrollsByUrl["https://x.com/notifications"]).toBe(4);
  });

  it("stops a surface after two consecutive scrolls without advancement", async () => {
    const { driver, scrollsByUrl } = createDriver({
      captures: baseCaptures,
      scroll: () => ({ atBottom: false, scrolled: false, scrollY: 0 }),
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(scrollsByUrl["https://x.com/notifications/mentions"]).toBe(2);
    expect(scrollsByUrl["https://x.com/notifications"]).toBe(2);
    expect(scrollsByUrl["https://x.com/i/chat"]).toBe(2);
    expect(scrollsByUrl["https://x.com/notifications"]).toBeLessThan(SCAN_MAX_SCROLLS.notifications);
  });
});

describe("stage 3 X Chat scan", () => {
  it("opens /i/chat first and falls back to /messages when chat has no readable DMs", async () => {
    const { driver, visited } = createDriver({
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
        "https://x.com/i/chat": captureResult({
          pageUrl: "https://x.com/home",
          items: [],
        }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [dmItem()],
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, new AbortController().signal);
    expect(outcome.ok).toBe(true);
    expect(visited).toContain("https://x.com/i/chat");
    expect(visited).toContain("https://x.com/messages");
    expect(visited.indexOf("https://x.com/i/chat")).toBeLessThan(visited.indexOf("https://x.com/messages"));
  });
});

describe("stage 2 with_replies owner reply scan", () => {
  it("opens /with_replies after the profile timeline so owner replies can clear pending items", async () => {
    const { driver, visited, applied } = createDriver({
      captures: {
        "https://x.com/notifications": captureResult({
          pageUrl: "https://x.com/notifications",
          items: [
            replyItem({
              tweetId: "1900000000000000401",
              conversationId: null,
              inReplyToTweetId: null,
              url: "https://x.com/marina_leitora/status/1900000000000000401",
              createdAt: "2026-12-26T18:00:00.000Z",
            }),
          ],
        }),
        "https://x.com/vipoliveiraxyz": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz",
          items: [],
          profilePosts: [],
        }),
        "https://x.com/vipoliveiraxyz/with_replies": captureResult({
          pageUrl: "https://x.com/vipoliveiraxyz/with_replies",
          items: [],
          ownerReplies: [
            {
              tweetId: "1900000000000000403",
              inReplyToTweetId: "1900000000000000401",
              inReplyToHandle: "marina_leitora",
              conversationId: null,
              createdAt: "2026-12-26T19:00:00.000Z",
            },
          ],
        }),
        "https://x.com/messages": captureResult({
          pageUrl: "https://x.com/messages",
          items: [],
        }),
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(visited).toContain("https://x.com/vipoliveiraxyz/with_replies");
    expect(visited.indexOf("https://x.com/vipoliveiraxyz")).toBeLessThan(
      visited.indexOf("https://x.com/vipoliveiraxyz/with_replies"),
    );

    const merged = applied.reduce(
      (state, capture) => mergeCapture(state, capture, capture.capturedAt),
      emptyAccountState("vipoliveiraxyz"),
    );
    expect(merged.items["reply:1900000000000000401"]?.status).toBe("replied");
  });
});

describe("stage 1 mentions-first notifications scan", () => {
  it("scans notifications/mentions before the All notifications tab", async () => {
    const mentionReply = replyItem({
      tweetId: "1900000000000000401",
      url: "https://x.com/marina_leitora/status/1900000000000000401",
      excerpt: "Respondendo a @vipoliveiraxyz",
    });
    const { driver, visited, applied } = createDriver({
      captures: {
        "https://x.com/notifications/mentions": captureResult({
          pageUrl: "https://x.com/notifications/mentions",
          items: [mentionReply],
        }),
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
        }),
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(visited.slice(0, 2)).toEqual([
      "https://x.com/notifications/mentions",
      "https://x.com/notifications",
    ]);
    expect(applied[0]?.pageUrl).toBe("https://x.com/notifications/mentions");
    expect(applied.some((capture) => capture.items.some((item) => item.tweetId === "1900000000000000401"))).toBe(
      true,
    );
  });

  it("keeps Stage 1 progress monotonic across mentions and All notifications", async () => {
    const { driver, progress } = createDriver({
      captures: {
        "https://x.com/notifications/mentions": captureResult({
          pageUrl: "https://x.com/notifications/mentions",
          items: [replyItem()],
        }),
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
        }),
      },
      scroll: (_url, scrollIndex) => ({
        atBottom: false,
        scrolled: true,
        scrollY: (scrollIndex + 1) * 800,
      }),
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    const stage1 = progress.filter((entry) => entry.stage === 1).map((entry) => entry.percent);
    expect(stage1[0]).toBe(scanProgressPercent(1, 0.05));
    expect(stage1.at(-1)).toBe(scanProgressPercent(1, 1));
    expect(stage1).toEqual([...stage1].sort((left, right) => left - right));
    expect(stage1.some((percent) => percent > scanProgressPercent(1, 0.05) && percent < 20)).toBe(true);
    expect(stage1.some((percent) => percent >= 20 && percent < scanProgressPercent(1, 1))).toBe(true);
  });

  it("honors cancellation during the mentions pass before opening All notifications", async () => {
    const controller = new AbortController();
    const { driver, visited } = createDriver({
      controller,
      abortAfterUrl: "https://x.com/notifications/mentions",
      captures: {
        "https://x.com/notifications/mentions": captureResult({
          pageUrl: "https://x.com/notifications/mentions",
          items: [replyItem()],
        }),
      },
    });

    const outcome = await runRetroactiveScan(driver, controller.signal);
    expect(outcome.cancelled).toBe(true);
    expect(visited).toEqual(["https://x.com/notifications/mentions"]);
    expect(visited).not.toContain("https://x.com/notifications");
  });
});

describe("lookback stop uses chronological items only", () => {
  it("does not stop the profile scan when a pinned post is older than 14 days", async () => {
    const { driver, visited, scrollsByUrl } = createDriver({
      captures: (url, captureIndex) => {
        if (url === "https://x.com/vipoliveiraxyz") {
          return captureResult({
            pageUrl: url,
            items: [],
            profilePosts: [
              {
                tweetId: "1900000000000000701",
                url: "https://x.com/vipoliveiraxyz/status/1900000000000000701",
                createdAt: "2026-12-26T10:00:00.000Z",
              },
            ],
            oldestVisibleAt: "2026-12-26T10:00:00.000Z",
            newestVisibleAt: "2026-12-26T10:00:00.000Z",
          });
        }
        if (url === "https://x.com/vipoliveiraxyz/status/1900000000000000701") {
          return captureResult({ pageUrl: url, items: [] });
        }
        return captureResult({
          pageUrl: url,
          items: url.includes("/notifications") ? [replyItem()] : [],
          oldestVisibleAt: "2026-12-26T10:00:00.000Z",
          newestVisibleAt: "2026-12-26T10:00:00.000Z",
        });
      },
      scroll: (url, scrollIndex) => {
        if (url !== "https://x.com/vipoliveiraxyz") {
          return { atBottom: true, scrolled: false, scrollY: 0 };
        }
        if (scrollIndex < 2) return { atBottom: false, scrolled: true, scrollY: (scrollIndex + 1) * 800 };
        return { atBottom: true, scrolled: false, scrollY: 1600 };
      },
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(visited).toContain("https://x.com/vipoliveiraxyz/status/1900000000000000701");
    expect(scrollsByUrl["https://x.com/vipoliveiraxyz"]).toBeGreaterThan(0);
  });

  it("stops a surface when every newly captured chronological item is older than 14 days", async () => {
    const { driver, scrollsByUrl } = createDriver({
      captures: (url) => {
        if (url === "https://x.com/notifications/mentions") {
          return captureResult({
            pageUrl: url,
            items: [
              replyItem({
                createdAt: "2026-12-01T10:00:00.000Z",
              }),
            ],
            oldestVisibleAt: "2026-11-28T10:00:00.000Z",
            newestVisibleAt: "2026-12-01T10:00:00.000Z",
          });
        }
        return captureResult({
          pageUrl: url,
          items: [],
          profilePosts: [],
        });
      },
      scroll: () => ({ atBottom: false, scrolled: true, scrollY: 800 }),
    });

    await runRetroactiveScan(driver, new AbortController().signal);
    expect(scrollsByUrl["https://x.com/notifications/mentions"] ?? 0).toBe(0);
  });
});
