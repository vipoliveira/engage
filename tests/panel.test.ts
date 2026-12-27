import { describe, expect, it } from "vitest";
import { filterAndSortQueue } from "../src/core/queue";
import {
  COMPACT_SORT_LABEL,
  INBOX_ZERO_COPY,
  INBOX_ZERO_TITLE,
  LOGGED_OUT_COPY,
  MISSING_HANDLE_PLACEHOLDER,
  MISSING_HANDLE_PROMPT,
  SAFETY_NOTE,
  TYPE_TAB_LABEL,
  compactSortLabel,
  dmUnreadSubline,
  saveHandleOverrideAndSync,
  shouldPromptMissingHandle,
  typeCounts,
} from "../src/core/panel";
import { applyCaptureToStore } from "../src/core/capture-apply";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { captureResult, replyItem } from "./helpers";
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
      id: "quote:2",
      type: "quote",
      tweetId: "2",
      authorHandle: "lia_quote",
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

  it("counts and filters Todos, Replies, Citações, and DMs", () => {
    expect(typeCounts(items, "pending")).toEqual({
      all: 3,
      reply: 1,
      quote: 1,
      dm: 1,
    });
    expect(TYPE_TAB_LABEL).toEqual({
      all: "Todos",
      reply: "Replies",
      quote: "Citações",
      dm: "DMs",
    });

    const quotes = filterAndSortQueue(items, {
      status: "pending",
      type: "quote",
      authorQuery: "",
      sort: "oldest",
    });
    expect(quotes.map((entry) => entry.id)).toEqual(["quote:2"]);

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
    expect(INBOX_ZERO_TITLE).toBe("Tudo em dia");
    expect(INBOX_ZERO_COPY).toBe(
      "Nenhum reply, citação ou DM pendente na sua fila agora.",
    );
    expect(LOGGED_OUT_COPY).toContain("replies, citações e DMs");
    expect(SAFETY_NOTE).toBe(
      "Nada é enviado em seu nome. O Engage só lê a fila e abre o post para você responder.",
    );
  });
});

describe("missing handle prompt", () => {
  it("asks for the X handle when PanelState has no active handle", () => {
    expect(MISSING_HANDLE_PROMPT).toBe("Qual seu @ no X?");
    expect(MISSING_HANDLE_PLACEHOLDER).toBe("seuusuario");
    expect(
      shouldPromptMissingHandle({
        loggedIn: true,
        activeHandle: null,
        missingHandle: true,
      }),
    ).toBe(true);
    expect(
      shouldPromptMissingHandle({
        loggedIn: true,
        activeHandle: "vipoliveiraxyz",
        missingHandle: false,
      }),
    ).toBe(false);
  });

  it("signals missingHandle when applyCapture cannot resolve an owner and saves handleOverride before sync", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    const dropped = await applyCaptureToStore(
      store,
      captureResult({
        detectedHandle: null,
        items: [replyItem()],
      }),
    );
    expect(dropped).toEqual({ applied: false, missingHandle: true });
    expect(await store.resolveActiveHandle()).toBeNull();

    const synced: string[] = [];
    const saved = await saveHandleOverrideAndSync({
      handle: "@vipoliveiraxyz",
      save: async (handle) => {
        await store.setHandleOverride(handle);
        return { ok: true };
      },
      sync: async () => {
        synced.push((await store.resolveActiveHandle()) ?? "");
      },
    });

    expect(saved.ok).toBe(true);
    expect(await store.resolveActiveHandle()).toBe("vipoliveiraxyz");
    expect(synced).toEqual(["vipoliveiraxyz"]);

    const applied = await applyCaptureToStore(
      store,
      captureResult({
        detectedHandle: null,
        items: [replyItem()],
      }),
    );
    expect(applied).toEqual({ applied: true, missingHandle: false });
    const account = await store.getAccount("vipoliveiraxyz");
    expect(account.items["reply:1900000000000000001"]?.status).toBe("pending");
  });
});
