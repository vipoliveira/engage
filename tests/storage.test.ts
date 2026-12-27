import { describe, expect, it } from "vitest";
import { applyCaptureToStore } from "../src/core/capture-apply";
import { filterAndSortQueue } from "../src/core/queue";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { mergeCapture } from "../src/core/triage";
import { accountStorageKey, type QueueItem } from "../src/core/types";
import { captureResult, quoteItem, replyItem } from "./helpers";

describe("account isolation", () => {
  it("keeps queue state namespaced per normalized handle", async () => {
    const adapter = new MemoryStorageAdapter();
    const store = new AccountStore(adapter);

    const vip = mergeCapture(
      await store.getAccount("@VipOliveiraXYZ"),
      captureResult({ items: [replyItem()] }),
    );
    await store.saveAccount(vip);

    const other = mergeCapture(
      await store.getAccount("outra_conta"),
      captureResult({
        items: [
          replyItem({
            authorHandle: "visitante",
            tweetId: "555",
            url: "https://x.com/visitante/status/555",
          }),
        ],
      }),
    );
    await store.saveAccount(other);

    const loadedVip = await store.getAccount("vipoliveiraxyz");
    const loadedOther = await store.getAccount("outra_conta");

    expect(Object.keys(loadedVip.items)).toEqual(["reply:1900000000000000001"]);
    expect(Object.keys(loadedOther.items)).toEqual(["reply:555"]);
    expect(adapter.keys()).toEqual(
      expect.arrayContaining([
        accountStorageKey("vipoliveiraxyz"),
        accountStorageKey("outra_conta"),
      ]),
    );
    expect(loadedVip.items["reply:555"]).toBeUndefined();
    expect(loadedOther.items["reply:1900000000000000001"]).toBeUndefined();
  });

  it("resolves the active handle from override before detection", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.setDetectedHandle("vipoliveiraxyz");
    await store.setHandleOverride("conta_piloto");
    expect(await store.resolveActiveHandle()).toBe("conta_piloto");
  });

  it("stores followUnlocked, starUnlocked, and gateUnlockedAt on meta", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    expect((await store.getMeta()).followUnlocked).toBe(false);
    await store.markFollowUnlocked("2026-12-27T15:00:00.000Z");
    expect((await store.getMeta()).followUnlocked).toBe(true);
    expect((await store.getMeta()).gateUnlockedAt).toBeNull();
    await store.markStarUnlocked("2026-12-27T15:01:00.000Z");
    const meta = await store.getMeta();
    expect(meta.starUnlocked).toBe(true);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T15:01:00.000Z");
  });

  it("drops stored pure reposts on load and keeps replies, quotes, and DMs", async () => {
    const adapter = new MemoryStorageAdapter();
    const store = new AccountStore(adapter);
    const reply: QueueItem = {
      id: "reply:1900000000000000001",
      type: "reply",
      status: "pending",
      authorHandle: "marina_leitora",
      authorName: "Marina Leitora",
      excerpt: "Você vai cobrir o lançamento de amanhã?",
      tweetId: "1900000000000000001",
      conversationId: "1900000000000000100",
      inReplyToTweetId: "1900000000000000100",
      url: "https://x.com/marina_leitora/status/1900000000000000001",
      createdAt: "2026-12-20T10:00:00.000Z",
      firstSeenAt: "2026-12-20T10:00:00.000Z",
      lastSeenAt: "2026-12-20T10:00:00.000Z",
      statusUpdatedAt: null,
      unreadCount: null,
    };
    const quote: QueueItem = {
      ...reply,
      id: "quote:1900000000000000003",
      type: "quote",
      authorHandle: "lia_quote",
      authorName: "Lia Quote",
      excerpt: "Esse fio resume bem a triagem local.",
      tweetId: "1900000000000000003",
      url: "https://x.com/lia_quote/status/1900000000000000003",
    };
    const dm: QueueItem = {
      ...reply,
      id: "dm:111-222",
      type: "dm",
      tweetId: "111-222",
      conversationId: "111-222",
      url: "https://x.com/messages/111-222",
      unreadCount: 1,
    };
    const pureRepost = {
      ...reply,
      id: "repost:carla_repost:1900000000000000100",
      type: "repost",
      authorHandle: "carla_repost",
      authorName: "Carla Repost",
      excerpt: "Fio: como triar comentários sem API paga.",
      tweetId: "1900000000000000100",
      url: "https://x.com/vipoliveiraxyz/status/1900000000000000100",
    };

    await adapter.set(accountStorageKey("vipoliveiraxyz"), {
      handle: "vipoliveiraxyz",
      lastSyncAt: "2026-12-22T12:00:00.000Z",
      items: {
        [reply.id]: reply,
        [quote.id]: quote,
        [dm.id]: dm,
        [pureRepost.id]: pureRepost,
      },
    });

    const loaded = await store.getAccount("vipoliveiraxyz");
    expect(Object.keys(loaded.items).sort()).toEqual([
      "dm:111-222",
      "quote:1900000000000000003",
      "reply:1900000000000000001",
    ]);
    expect(loaded.items["repost:carla_repost:1900000000000000100"]).toBeUndefined();

    const persisted = await adapter.get<{ items: Record<string, QueueItem> }>(
      accountStorageKey("vipoliveiraxyz"),
    );
    expect(Object.keys(persisted?.items ?? {}).sort()).toEqual([
      "dm:111-222",
      "quote:1900000000000000003",
      "reply:1900000000000000001",
    ]);
  });

  it("migrates a stored quote that was previously saved as a reply and shows it under Citações", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    const legacyQuoteAsReply = mergeCapture(
      await store.getAccount("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            authorHandle: "lia_quote",
            authorName: "Lia Quote",
            excerpt: "Esse fio resume bem a triagem local.",
            tweetId: "1900000000000000003",
            url: "https://x.com/lia_quote/status/1900000000000000003",
          }),
        ],
      }),
    );
    await store.saveAccount(legacyQuoteAsReply);

    const migrated = mergeCapture(
      await store.getAccount("vipoliveiraxyz"),
      captureResult({ items: [quoteItem()] }),
    );
    await store.saveAccount(migrated);

    expect(migrated.items["reply:1900000000000000003"]).toBeUndefined();
    expect(migrated.items["quote:1900000000000000003"]?.type).toBe("quote");
    expect(migrated.items["quote:1900000000000000003"]?.status).toBe("pending");

    const quotes = filterAndSortQueue(Object.values(migrated.items), {
      status: "pending",
      type: "quote",
      authorQuery: "",
      sort: "oldest",
    });
    expect(quotes.map((item) => item.id)).toEqual(["quote:1900000000000000003"]);
  });

  it("reconciles a stored pending reply after a like interaction capture", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.setDetectedHandle("vipoliveiraxyz");
    await applyCaptureToStore(
      store,
      captureResult({
        items: [replyItem()],
      }),
    );

    const pending = await store.getAccount("vipoliveiraxyz");
    expect(pending.items["reply:1900000000000000001"]?.status).toBe("pending");

    await applyCaptureToStore(
      store,
      captureResult({
        items: [],
        interactedTweetIds: ["1900000000000000001"],
        capturedAt: "2026-12-22T12:10:00.000Z",
      }),
    );

    const reconciled = await store.getAccount("vipoliveiraxyz");
    expect(reconciled.items["reply:1900000000000000001"]?.status).toBe("replied");
  });
});
