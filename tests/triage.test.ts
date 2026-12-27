import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture, ownerReplyResolvesItem, setItemStatus } from "../src/core/triage";
import type { OwnerReplySignal, QueueItem } from "../src/core/types";
import { captureResult, replyItem } from "./helpers";

describe("unreplied detection", () => {
  it("ignores self-replies and self-quotes from the owner handle", () => {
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
            type: "quote",
            authorHandle: "@VipOliveiraXYZ",
            authorName: "Vip Oliveira",
            excerpt: "própria citação",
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

describe("ownerReplyResolvesItem chronology", () => {
  const pendingComment: QueueItem = {
    id: "reply:1900000000000000402",
    type: "reply",
    status: "pending",
    authorHandle: "marina_leitora",
    authorName: "Marina Leitora",
    excerpt: "Segundo comentário depois da primeira resposta.",
    tweetId: "1900000000000000402",
    conversationId: "1900000000000000100",
    inReplyToTweetId: "1900000000000000100",
    url: "https://x.com/marina_leitora/status/1900000000000000402",
    createdAt: "2026-12-26T18:00:00.000Z",
    firstSeenAt: "2026-12-26T18:05:00.000Z",
    lastSeenAt: "2026-12-26T18:05:00.000Z",
    statusUpdatedAt: null,
    unreadCount: null,
  };

  const olderOwnerReply: OwnerReplySignal = {
    tweetId: "1900000000000000401",
    inReplyToTweetId: null,
    inReplyToHandle: "marina_leitora",
    conversationId: "1900000000000000100",
    createdAt: "2026-12-26T12:00:00.000Z",
  };

  const newerOwnerReply: OwnerReplySignal = {
    tweetId: "1900000000000000403",
    inReplyToTweetId: null,
    inReplyToHandle: "marina_leitora",
    conversationId: "1900000000000000100",
    createdAt: "2026-12-26T19:00:00.000Z",
  };

  it("does not resolve a newer comment from an older owner reply in the same thread", () => {
    expect(ownerReplyResolvesItem(pendingComment, olderOwnerReply)).toBe(false);

    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: pendingComment.tweetId,
            conversationId: pendingComment.conversationId,
            inReplyToTweetId: pendingComment.inReplyToTweetId,
            url: pendingComment.url,
            createdAt: pendingComment.createdAt,
            excerpt: pendingComment.excerpt,
          }),
        ],
      }),
    );
    const afterOlderReply = mergeCapture(
      pending,
      captureResult({
        items: [],
        ownerReplies: [olderOwnerReply],
        capturedAt: "2026-12-26T18:10:00.000Z",
      }),
    );
    expect(afterOlderReply.items["reply:1900000000000000402"]?.status).toBe("pending");
  });

  it("resolves a pending comment when the owner reply is strictly newer", () => {
    expect(ownerReplyResolvesItem(pendingComment, newerOwnerReply)).toBe(true);

    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: pendingComment.tweetId,
            conversationId: pendingComment.conversationId,
            inReplyToTweetId: pendingComment.inReplyToTweetId,
            url: pendingComment.url,
            createdAt: pendingComment.createdAt,
          }),
        ],
      }),
    );
    const afterNewerReply = mergeCapture(
      pending,
      captureResult({
        items: [],
        ownerReplies: [newerOwnerReply],
        capturedAt: "2026-12-26T19:05:00.000Z",
      }),
    );
    expect(afterNewerReply.items["reply:1900000000000000402"]?.status).toBe("replied");
  });

  it("falls back to createdAt when tweet IDs are not both numeric", () => {
    const item: QueueItem = { ...pendingComment, tweetId: "comment-b", id: "reply:comment-b" };
    expect(
      ownerReplyResolvesItem(item, {
        ...olderOwnerReply,
        tweetId: "reply-a",
      }),
    ).toBe(false);
    expect(
      ownerReplyResolvesItem(item, {
        ...newerOwnerReply,
        tweetId: "reply-c",
      }),
    ).toBe(true);
  });

  it("resolves an isolated with_replies owner reply only when a single pending author matches", () => {
    const isolatedReply: OwnerReplySignal = {
      tweetId: "1900000000000000410",
      inReplyToTweetId: null,
      inReplyToHandle: "marina_leitora",
      conversationId: null,
      createdAt: "2026-12-26T19:00:00.000Z",
    };

    const onePending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: "1900000000000000401",
            conversationId: null,
            inReplyToTweetId: null,
            createdAt: "2026-12-26T18:00:00.000Z",
          }),
        ],
      }),
    );
    const afterOne = mergeCapture(
      onePending,
      captureResult({
        items: [],
        ownerReplies: [isolatedReply],
        capturedAt: "2026-12-26T19:05:00.000Z",
      }),
    );
    expect(afterOne.items["reply:1900000000000000401"]?.status).toBe("replied");

    const twoPending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: "1900000000000000401",
            conversationId: null,
            inReplyToTweetId: null,
            createdAt: "2026-12-26T18:00:00.000Z",
          }),
          replyItem({
            tweetId: "1900000000000000408",
            conversationId: null,
            inReplyToTweetId: null,
            url: "https://x.com/marina_leitora/status/1900000000000000408",
            createdAt: "2026-12-26T18:30:00.000Z",
            excerpt: "Segundo comentário da Marina.",
          }),
        ],
      }),
    );
    const afterTwo = mergeCapture(
      twoPending,
      captureResult({
        items: [],
        ownerReplies: [isolatedReply],
        capturedAt: "2026-12-26T19:05:00.000Z",
      }),
    );
    expect(afterTwo.items["reply:1900000000000000401"]?.status).toBe("pending");
    expect(afterTwo.items["reply:1900000000000000408"]?.status).toBe("pending");
  });

  it("does not resolve when neither IDs nor timestamps prove the owner replied later", () => {
    const item: QueueItem = { ...pendingComment, tweetId: "comment-b", createdAt: "" };
    expect(
      ownerReplyResolvesItem(item, {
        tweetId: "reply-a",
        inReplyToTweetId: null,
        inReplyToHandle: "marina_leitora",
        conversationId: "1900000000000000100",
        createdAt: null,
      }),
    ).toBe(false);
    expect(
      ownerReplyResolvesItem(item, {
        tweetId: "reply-a",
        inReplyToTweetId: "comment-b",
        inReplyToHandle: "marina_leitora",
        conversationId: "1900000000000000100",
        createdAt: null,
      }),
    ).toBe(true);
  });
});
