import { describe, expect, it, vi } from "vitest";
import {
  captureFromTabWithInjection,
  capturesIncludeNotifications,
  emptyQueueView,
  isNotificationsUrl,
  NOTIFICATIONS_SYNC_NOTICE,
  OPEN_NOTIFICATIONS_CTA,
  orderTabsForSync,
  tabSyncRank,
} from "../src/core/sync";

describe("sync tab selection", () => {
  it("ranks notifications above status pages and other X pages", () => {
    expect(tabSyncRank("https://x.com/notifications")).toBeLessThan(
      tabSyncRank("https://x.com/vipoliveiraxyz/status/1"),
    );
    expect(tabSyncRank("https://x.com/notifications/mentions")).toBeLessThan(
      tabSyncRank("https://x.com/vipoliveiraxyz/status/1"),
    );
    expect(tabSyncRank("https://x.com/vipoliveiraxyz/status/1")).toBeLessThan(
      tabSyncRank("https://x.com/home"),
    );
  });

  it("prefers an open notifications tab over home even when home is active", () => {
    const ordered = orderTabsForSync([
      { id: 1, url: "https://x.com/home", active: true },
      { id: 2, url: "https://x.com/vipoliveiraxyz/status/1900", active: false },
      { id: 3, url: "https://x.com/notifications", active: false },
      { id: 4, url: "https://x.com/notifications/mentions", active: false },
    ]);

    expect(ordered.map((tab) => tab.id)).toEqual([3, 4, 2, 1]);
  });

  it("treats mentions as a notifications source", () => {
    expect(isNotificationsUrl("https://x.com/notifications/mentions")).toBe(true);
    expect(isNotificationsUrl("https://x.com/home")).toBe(false);
    expect(capturesIncludeNotifications(["https://x.com/home", "https://x.com/notifications"])).toBe(
      true,
    );
    expect(capturesIncludeNotifications(["https://x.com/home"])).toBe(false);
  });
});

describe("content script injection fallback", () => {
  it("returns the first capture when the receiver is already present", async () => {
    const send = vi.fn().mockResolvedValue({ pageUrl: "https://x.com/notifications" });
    const inject = vi.fn();

    await expect(captureFromTabWithInjection(send, inject)).resolves.toEqual({
      pageUrl: "https://x.com/notifications",
    });
    expect(inject).not.toHaveBeenCalled();
  });

  it("injects the content script and retries when the receiver is missing", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("Could not establish connection. Receiving end does not exist."))
      .mockResolvedValueOnce({ pageUrl: "https://x.com/home" });
    const inject = vi.fn().mockResolvedValue(undefined);

    await expect(captureFromTabWithInjection(send, inject)).resolves.toEqual({
      pageUrl: "https://x.com/home",
    });
    expect(inject).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("non-notifications sync state", () => {
  it("does not treat an unread notifications queue as inbox zero", () => {
    expect(
      emptyQueueView({
        pendingCount: 0,
        lastNotificationsSyncAt: null,
      }),
    ).toBe("needs-notifications");
    expect(
      emptyQueueView({
        pendingCount: 0,
        lastNotificationsSyncAt: "2026-12-27T12:00:00.000Z",
      }),
    ).toBe("inbox-zero");
    expect(NOTIFICATIONS_SYNC_NOTICE).toContain("x.com/notifications");
    expect(OPEN_NOTIFICATIONS_CTA).toBe("Abrir notificações no X");
  });
});
