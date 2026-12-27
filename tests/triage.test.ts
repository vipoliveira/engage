import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture, setItemStatus } from "../src/core/triage";
import { captureResult, replyItem } from "./helpers";

describe("unreplied detection", () => {
  it("ignores self-replies and self-reposts from the owner handle", () => {
    const state = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            authorHandle: "vipoliveiraxyz",
            authorName: "Vip Oliveira",
            tweetId: "1",
          }),
          {
            type: "repost",
            authorHandle: "@VipOliveiraXYZ",
            authorName: "Vip Oliveira",
            excerpt: "próprio repost",
            tweetId: "2",
            conversationId: "2",
            inReplyToTweetId: null,
            url: "https://x.com/vipoliveiraxyz/status/2",
            createdAt: "2026-12-20T10:00:00.000Z",
            unreadCount: null,
          },
          replyItem(),
        ],
      }),
    );

    expect(Object.keys(state.items)).toEqual(["reply:1900000000000000001"]);
    expect(state.items["reply:1900000000000000001"]?.status).toBe("pending");
  });

  it("marks a pending item as replied when the owner replies to that tweet or thread", () => {
    const first = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({ items: [replyItem()] }),
    );

    const second = mergeCapture(
      first,
      captureResult({
        items: [],
        ownerReplies: [
          {
            tweetId: "1900000000000000999",
            inReplyToTweetId: "1900000000000000001",
            inReplyToHandle: "marina_leitora",
            conversationId: "1900000000000000001",
            createdAt: "2026-12-22T12:30:00.000Z",
          },
        ],
        capturedAt: "2026-12-22T12:30:00.000Z",
      }),
    );

    expect(second.items["reply:1900000000000000001"]?.status).toBe("replied");
  });

  it("preserves ignored status even if a later sync sees an owner reply", () => {
    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({ items: [replyItem()] }),
    );
    const ignored = setItemStatus(
      pending,
      "reply:1900000000000000001",
      "ignored",
      "2026-12-22T12:10:00.000Z",
    );

    const afterSync = mergeCapture(
      ignored,
      captureResult({
        items: [replyItem()],
        ownerReplies: [
          {
            tweetId: "9",
            inReplyToTweetId: "1900000000000000001",
            inReplyToHandle: "marina_leitora",
            conversationId: "1900000000000000001",
            createdAt: "2026-12-22T13:00:00.000Z",
          },
        ],
      }),
    );

    expect(afterSync.items["reply:1900000000000000001"]?.status).toBe("ignored");
  });
});

describe("deduplication", () => {
  it("does not overwrite manual status across repeated syncs", () => {
    const first = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({ items: [replyItem()] }),
    );
    const replied = setItemStatus(
      first,
      "reply:1900000000000000001",
      "replied",
      "2026-12-22T12:05:00.000Z",
    );

    const second = mergeCapture(
      replied,
      captureResult({
        items: [
          replyItem({
            excerpt: "Texto atualizado no X",
            authorName: "Marina L.",
          }),
        ],
        capturedAt: "2026-12-23T08:00:00.000Z",
      }),
    );

    const item = second.items["reply:1900000000000000001"];
    expect(Object.keys(second.items)).toHaveLength(1);
    expect(item?.status).toBe("replied");
    expect(item?.excerpt).toBe("Texto atualizado no X");
    expect(item?.authorName).toBe("Marina L.");
    expect(item?.firstSeenAt).toBe("2026-12-22T12:00:00.000Z");
  });
});
