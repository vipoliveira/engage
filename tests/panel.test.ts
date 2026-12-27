import { describe, expect, it } from "vitest";
import { filterAndSortQueue } from "../src/core/queue";
import {
  COMPACT_SORT_LABEL,
  INBOX_ZERO_COPY,
  LOGGED_OUT_COPY,
  SAFETY_NOTE,
  TYPE_TAB_LABEL,
  compactSortLabel,
  dmUnreadSubline,
  typeCounts,
} from "../src/core/panel";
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

describe("four-tab queue filtering", () => {
  const items = [
    item({ id: "reply:1", tweetId: "1" }),
    item({
      id: "repost:carla_repost:2",
      type: "repost",
      tweetId: "2",
      authorHandle: "carla_repost",
    }),
    item({
      id: "dm:111-222",
      type: "dm",
      tweetId: "111-222",
      conversationId: "111-222",
      url: "https://x.com/messages/111-222",
      unreadCount: 2,
      createdAt: "2026-12-26T18:00:00.000Z",
    }),
  ];

  it("counts and filters Todos, Replies, Reposts, and DMs", () => {
    expect(typeCounts(items, "pending")).toEqual({
      all: 3,
      reply: 1,
      repost: 1,
      dm: 1,
    });
    expect(TYPE_TAB_LABEL).toEqual({
      all: "Todos",
      reply: "Replies",
      repost: "Reposts",
      dm: "DMs",
    });

    const dms = filterAndSortQueue(items, {
      status: "pending",
      type: "dm",
      authorQuery: "",
      sort: "oldest",
    });
    expect(dms.map((entry) => entry.id)).toEqual(["dm:111-222"]);
  });

  it("uses compact sort labels and collapses to the icon affordance", () => {
    expect(COMPACT_SORT_LABEL.oldest).toBe("Antigos");
    expect(COMPACT_SORT_LABEL.author).toBe("Autor");
    expect(compactSortLabel("oldest", false)).toBe("Antigos ⌄");
    expect(compactSortLabel("author", true)).toBe("⇅");
    expect(compactSortLabel("oldest", false)).toContain("Antigos");
  });

  it("shows the unread DM subline only when more than one message is waiting", () => {
    expect(dmUnreadSubline(1)).toBeNull();
    expect(dmUnreadSubline(2)).toBe("2 mensagens sem resposta");
  });

  it("updates inbox zero and logged-out copy to include DMs while keeping the safety note", () => {
    expect(INBOX_ZERO_COPY("@vipoliveiraxyz")).toBe(
      "Nenhum reply, repost ou DM esperando resposta no @vipoliveiraxyz.",
    );
    expect(LOGGED_OUT_COPY).toContain("replies, reposts e DMs");
    expect(SAFETY_NOTE).toBe(
      "Nada é enviado em seu nome. O Engage só lê a fila e abre o post para você responder.",
    );
  });
});
