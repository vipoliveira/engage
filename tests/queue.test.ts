import { describe, expect, it } from "vitest";
import { filterAndSortQueue } from "../src/core/queue";
import type { QueueItem } from "../src/core/types";

function item(overrides: Partial<QueueItem>): QueueItem {
  return {
    id: "reply:1",
    type: "reply",
    status: "pending",
    authorHandle: "marina_leitora",
    authorName: "Marina Leitora",
    excerpt: "oi",
    tweetId: "1",
    conversationId: null,
    inReplyToTweetId: null,
    url: "https://x.com/marina_leitora/status/1",
    createdAt: "2026-12-20T10:00:00.000Z",
    firstSeenAt: "2026-12-20T10:00:00.000Z",
    lastSeenAt: "2026-12-20T10:00:00.000Z",
    statusUpdatedAt: null,
    unreadCount: null,
    ...overrides,
  };
}

describe("queue filtering and sorting", () => {
  const items = [
    item({
      id: "reply:1",
      tweetId: "1",
      createdAt: "2026-12-20T10:00:00.000Z",
      authorHandle: "marina_leitora",
      authorName: "Marina Leitora",
    }),
    item({
      id: "repost:carla_repost:2",
      type: "repost",
      tweetId: "2",
      createdAt: "2026-12-21T10:00:00.000Z",
      authorHandle: "carla_repost",
      authorName: "Carla Repost",
    }),
    item({
      id: "reply:3",
      tweetId: "3",
      status: "replied",
      createdAt: "2026-12-19T10:00:00.000Z",
      authorHandle: "joao_pauta",
      authorName: "João Pauta",
    }),
    item({
      id: "reply:4",
      tweetId: "4",
      createdAt: "2026-12-22T10:00:00.000Z",
      authorHandle: "bruno_comment",
      authorName: "Bruno Comment",
    }),
  ];

  it("filters by status, type, and author query", () => {
    const pendingReplies = filterAndSortQueue(items, {
      status: "pending",
      type: "reply",
      authorQuery: "",
      sort: "oldest",
    });
    expect(pendingReplies.map((entry) => entry.id)).toEqual(["reply:1", "reply:4"]);

    const author = filterAndSortQueue(items, {
      status: "pending",
      type: "all",
      authorQuery: "@carla",
      sort: "newest",
    });
    expect(author.map((entry) => entry.id)).toEqual(["repost:carla_repost:2"]);
  });

  it("sorts oldest first and newest first", () => {
    const oldest = filterAndSortQueue(items, {
      status: "pending",
      type: "all",
      authorQuery: "",
      sort: "oldest",
    });
    expect(oldest.map((entry) => entry.id)).toEqual([
      "reply:1",
      "repost:carla_repost:2",
      "reply:4",
    ]);

    const newest = filterAndSortQueue(items, {
      status: "pending",
      type: "all",
      authorQuery: "",
      sort: "newest",
    });
    expect(newest.map((entry) => entry.id)).toEqual([
      "reply:4",
      "repost:carla_repost:2",
      "reply:1",
    ]);
  });

  it("sorts by author handle", () => {
    const byAuthor = filterAndSortQueue(items, {
      status: "pending",
      type: "all",
      authorQuery: "",
      sort: "author",
    });
    expect(byAuthor.map((entry) => entry.authorHandle)).toEqual([
      "bruno_comment",
      "carla_repost",
      "marina_leitora",
    ]);
  });
});
