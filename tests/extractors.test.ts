/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { chronologicalLookbackReached } from "../src/core/scan";
import { snowflakeToIso } from "../src/core/snowflake";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import { captureFromDocument } from "../src/extractors/capture";
import { parseStatusHref } from "../src/extractors/dom";
import { detectLoggedInHandle } from "../src/extractors/handle";
import { parseXPage } from "../src/extractors/page";
import { collectTweetArticles, parseTweetArticle } from "../src/extractors/tweet";
import { mentionsUrl, notificationsUrl } from "../src/shared/urls";
import { captureResult, loadFixture, replyItem } from "./helpers";

describe("DOM extraction", () => {
  it("detects the logged-in handle from the X chrome", () => {
    const doc = loadFixture("chrome-shell.html");
    expect(detectLoggedInHandle(doc)).toBe("vipoliveiraxyz");
  });

  it("extracts replies from notifications and skips the owner self-reply", () => {
    const doc = loadFixture("notifications-replies.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.detectedHandle).toBe("vipoliveiraxyz");
    expect(result.items.map((item) => item.tweetId).sort()).toEqual([
      "1900000000000000001",
      "1900000000000000002",
    ]);
    expect(result.items.every((item) => item.type === "reply")).toBe(true);
    expect(result.items.find((item) => item.authorHandle === "marina_leitora")?.excerpt).toContain(
      "lançamento",
    );

    const mentions = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-22T12:00:00.000Z",
    );
    expect(mentions.items).toHaveLength(2);
  });

  it("discards pure reposts from social context tweet cards and notification cells", () => {
    const doc = loadFixture("notifications-reposts.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.items).toEqual([]);
    expect(result.items.some((item) => item.authorHandle === "carla_repost")).toBe(false);
    expect(result.items.some((item) => item.authorHandle === "pedro_share")).toBe(false);
  });

  it("captures quote reposts with commentary and quote notifications for the owner", () => {
    const doc = loadFixture("notifications-quotes.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.items.map((item) => `${item.type}:${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "quote:lia_quote:1900000000000000003",
      "quote:nilo_quote:1900000000000000005",
    ]);
    expect(result.items.find((item) => item.authorHandle === "lia_quote")?.excerpt).toContain(
      "triagem local",
    );
    expect(result.items.some((item) => item.authorHandle === "carla_repost")).toBe(false);
    expect(result.items.some((item) => item.authorHandle === "pedro_share")).toBe(false);
    expect(result.items.some((item) => item.authorHandle === "mudo_quote")).toBe(false);

    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["quote:1900000000000000003"]?.type).toBe("quote");
    expect(state.items["quote:1900000000000000005"]?.status).toBe("pending");
  });

  it("extracts thread comments and owner replies from a status page", () => {
    const doc = loadFixture("status-thread.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz/status/1900000000000000200",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.items.map((item) => item.authorHandle).sort()).toEqual([
      "ana_comment",
      "bruno_comment",
    ]);
    expect(result.ownerReplies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tweetId: "1900000000000000202",
          inReplyToTweetId: "1900000000000000201",
          inReplyToHandle: "ana_comment",
          conversationId: "1900000000000000200",
        }),
      ]),
    );

    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["reply:1900000000000000201"]?.status).toBe("replied");
    expect(state.items["reply:1900000000000000203"]?.status).toBe("pending");
  });

  it("reconciles a stored pending reply when a later status scan sees the owner reply", () => {
    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureFromDocument(
        loadFixture("notifications-replies.html"),
        "https://x.com/notifications",
        "2026-12-22T12:00:00.000Z",
      ),
    );
    expect(pending.items["reply:1900000000000000001"]?.status).toBe("pending");

    const stored = {
      ...pending,
      items: {
        ...pending.items,
        "reply:1900000000000000201": {
          id: "reply:1900000000000000201",
          type: "reply" as const,
          status: "pending" as const,
          authorHandle: "ana_comment",
          authorName: "Ana Comment",
          excerpt: "Fala sobre comunidade local.",
          tweetId: "1900000000000000201",
          conversationId: null,
          inReplyToTweetId: null,
          url: "https://x.com/ana_comment/status/1900000000000000201",
          createdAt: "2026-12-22T10:05:00.000Z",
          firstSeenAt: "2026-12-22T12:00:00.000Z",
          lastSeenAt: "2026-12-22T12:00:00.000Z",
          statusUpdatedAt: null,
          unreadCount: null,
        },
        "reply:1900000000000000203": {
          id: "reply:1900000000000000203",
          type: "reply" as const,
          status: "pending" as const,
          authorHandle: "bruno_comment",
          authorName: "Bruno Comment",
          excerpt: "Quero o bastidor da apuração.",
          tweetId: "1900000000000000203",
          conversationId: null,
          inReplyToTweetId: null,
          url: "https://x.com/bruno_comment/status/1900000000000000203",
          createdAt: "2026-12-22T10:12:00.000Z",
          firstSeenAt: "2026-12-22T12:00:00.000Z",
          lastSeenAt: "2026-12-22T12:00:00.000Z",
          statusUpdatedAt: null,
          unreadCount: null,
        },
      },
    };

    const afterThread = mergeCapture(
      stored,
      captureFromDocument(
        loadFixture("status-thread.html"),
        "https://x.com/vipoliveiraxyz/status/1900000000000000200",
        "2026-12-22T12:30:00.000Z",
      ),
    );
    expect(afterThread.items["reply:1900000000000000201"]?.status).toBe("replied");
    expect(afterThread.items["reply:1900000000000000203"]?.status).toBe("pending");
  });

  it("marks a with_replies owner reply against the parent tweet and leaves unrelated replies pending", () => {
    const result = captureFromDocument(
      loadFixture("with-replies-answered.html"),
      "https://x.com/vipoliveiraxyz/with_replies",
      "2026-12-26T19:20:00.000Z",
    );

    expect(result.ownerReplies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tweetId: "1900000000000000403",
          inReplyToTweetId: "1900000000000000401",
          inReplyToHandle: "marina_leitora",
        }),
      ]),
    );

    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: "1900000000000000401",
            conversationId: null,
            inReplyToTweetId: null,
            url: "https://x.com/marina_leitora/status/1900000000000000401",
            createdAt: "2026-12-26T18:00:00.000Z",
          }),
          replyItem({
            authorHandle: "bruno_comment",
            authorName: "Bruno Comment",
            tweetId: "1900000000000000404",
            conversationId: null,
            inReplyToTweetId: null,
            url: "https://x.com/bruno_comment/status/1900000000000000404",
            createdAt: "2026-12-26T19:10:00.000Z",
            excerpt: "Quero o bastidor da apuração.",
          }),
        ],
      }),
    );

    const afterReplies = mergeCapture(pending, result, "2026-12-26T19:20:00.000Z");
    expect(afterReplies.items["reply:1900000000000000401"]?.status).toBe("replied");
    expect(afterReplies.items["reply:1900000000000000404"]?.status).toBe("pending");

    const fresh = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(fresh.items["reply:1900000000000000401"]?.status).toBe("replied");
    expect(fresh.items["reply:1900000000000000404"]?.status).toBe("pending");
  });

  it("collects an isolated owner reply from /with_replies", () => {
    const result = captureFromDocument(
      loadFixture("with-replies-isolated.html"),
      "https://x.com/vipoliveiraxyz/with_replies",
      "2026-12-26T19:20:00.000Z",
    );

    expect(result.items).toEqual([]);
    expect(result.ownerReplies).toEqual([
      expect.objectContaining({
        tweetId: "1900000000000000410",
        inReplyToHandle: "marina_leitora",
        inReplyToTweetId: null,
        conversationId: null,
      }),
    ]);
  });

  it("collects recent owner posts from the profile timeline", () => {
    const doc = loadFixture("profile-posts.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz",
      "2026-12-27T12:00:00.000Z",
    );
    expect(result.profilePosts.map((post) => post.tweetId)).toEqual([
      "1900000000000000200",
      "1900000000000000300",
    ]);
  });

  it("classifies /notifications/mentions as a notifications surface", () => {
    expect(mentionsUrl()).toBe("https://x.com/notifications/mentions");
    expect(notificationsUrl()).toBe("https://x.com/notifications");
    expect(parseXPage(mentionsUrl()).kind).toBe("mentions");
    expect(parseXPage(notificationsUrl()).kind).toBe("notifications");
  });

  it("does not enqueue a liked reply and reconciles an existing pending item", () => {
    const doc = loadFixture("notifications-ptbr-liked.html");
    expect(doc.querySelector('[data-testid="unlike"]')).not.toBeNull();

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items).toEqual([]);
    expect(result.interactedTweetIds).toEqual(["1900000000000000401"]);

    const fresh = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(fresh.items["reply:1900000000000000401"]).toBeUndefined();

    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: "1900000000000000401",
            conversationId: null,
            inReplyToTweetId: null,
            url: "https://x.com/marina_leitora/status/1900000000000000401",
            createdAt: "2026-12-26T18:00:00.000Z",
            excerpt: "Você curtiu, mas ainda não respondeu este comentário.",
          }),
        ],
      }),
    );
    expect(pending.items["reply:1900000000000000401"]?.status).toBe("pending");

    const reconciled = mergeCapture(pending, result, "2026-12-27T12:05:00.000Z");
    expect(reconciled.items["reply:1900000000000000401"]?.status).toBe("replied");
  });

  it("does not enqueue a reposted reply and reconciles an existing pending item", () => {
    const doc = loadFixture("notifications-reposted.html");
    expect(doc.querySelector('[data-testid="unretweet"]')).not.toBeNull();

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items).toEqual([]);
    expect(result.interactedTweetIds).toEqual(["1900000000000000402"]);

    const fresh = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(fresh.items["reply:1900000000000000402"]).toBeUndefined();

    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        items: [
          replyItem({
            tweetId: "1900000000000000402",
            conversationId: null,
            inReplyToTweetId: null,
            url: "https://x.com/marina_leitora/status/1900000000000000402",
            createdAt: "2026-12-26T18:10:00.000Z",
            excerpt: "Você repostou, mas ainda não respondeu este comentário.",
          }),
        ],
      }),
    );
    const reconciled = mergeCapture(pending, result, "2026-12-27T12:05:00.000Z");
    expect(reconciled.items["reply:1900000000000000402"]?.status).toBe("replied");
  });

  it("keeps a reply with no owner interaction in the pending queue", () => {
    const result = captureFromDocument(
      loadFixture("notifications-replies.html"),
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.interactedTweetIds).toEqual([]);
    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["reply:1900000000000000001"]?.status).toBe("pending");
    expect(state.items["reply:1900000000000000002"]?.status).toBe("pending");
  });

  it("parses a tweet whose full content is wrapped in div[role=link] and still ignores a nested quote card", () => {
    const doc = loadFixture("role-link-wrapped-tweet.html");
    const article = doc.querySelector('article[data-testid="tweet"]');
    expect(article).not.toBeNull();
    expect(article?.querySelector(':scope > div[role="link"]')).not.toBeNull();

    const parsed = parseTweetArticle(article!, null);
    expect(parsed).toEqual(
      expect.objectContaining({
        authorHandle: "marina_leitora",
        authorName: "Marina Leitora",
        tweetId: "1900000000000000801",
        url: "https://x.com/marina_leitora/status/1900000000000000801",
        excerpt: "O tweet inteiro está dentro de um wrapper role=link.",
        createdAt: "2026-12-27T09:00:00.000Z",
      }),
    );
    expect(parsed?.authorHandle).not.toBe("arquivo_antigo");
    expect(parsed?.excerpt).not.toContain("Card citado");

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.tweetId).toBe("1900000000000000801");
  });

  it("extracts the outer tweet author and status link when a quote card is nested", () => {
    const doc = loadFixture("quote-tweet-reply.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        authorHandle: "marina_leitora",
        tweetId: "1900000000000000501",
        url: "https://x.com/marina_leitora/status/1900000000000000501",
        createdAt: "2026-12-26T16:00:00.000Z",
      }),
    );
    expect(result.items[0]?.authorHandle).not.toBe("arquivo_antigo");
    expect(result.newestVisibleAt).toBe("2026-12-26T16:00:00.000Z");
    expect(result.oldestVisibleAt).toBe("2026-12-26T16:00:00.000Z");
  });

  it("extracts reply notifications rendered without a tweet article", () => {
    const doc = loadFixture("notifications-reply-cell.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items.map((item) => `${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "carla_reply:1900000000000000601",
      "diego_comment:1900000000000000602",
    ]);
    expect(result.items.every((item) => item.type === "reply")).toBe(true);
  });

  it("ignores a pinned Fixado post older than 14 days when computing lookback timestamps", () => {
    const doc = loadFixture("profile-pinned.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.profilePosts.map((post) => post.tweetId)).toContain("1900000000000000701");
    expect(result.oldestVisibleAt).toBe("2026-12-26T10:00:00.000Z");
    expect(result.newestVisibleAt).toBe("2026-12-26T10:00:00.000Z");
    expect(chronologicalLookbackReached(result, Date.parse("2026-12-27T12:00:00.000Z"))).toBe(false);
  });

  it("extracts the real production X article that has no data-testid and no time element", () => {
    const doc = loadFixture("production-tweet-no-testid.html");
    expect(doc.querySelectorAll("[data-testid]")).toHaveLength(0);
    expect(doc.querySelector("time")).toBeNull();

    const articles = collectTweetArticles(doc);
    expect(articles).toHaveLength(1);

    const parsed = parseTweetArticle(articles[0]!, null);
    expect(parsed).toEqual(
      expect.objectContaining({
        authorHandle: "sseraphini",
        authorName: "Sibelius Seraphini",
        tweetId: "2136982056299028761",
        excerpt: "texto do post capturado no DOM real do X.",
        createdAt: snowflakeToIso("2136982056299028761"),
        url: "https://x.com/sseraphini/status/2136982056299028761",
      }),
    );

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T13:26:40.085Z",
    );
    expect(result.detectedHandle).toBeNull();
    expect(result.items).toEqual([]);
  });

  it("discards standalone third-party posts, X Articles, ads, and recommendations on All notifications", () => {
    const doc = loadFixture("notifications-standalone-article.html");
    const all = captureFromDocument(doc, "https://x.com/notifications", "2026-12-27T12:00:00.000Z");
    const mentions = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(all.items).toEqual([]);
    expect(mentions.items).toEqual([]);
  });

  it("discards pt-BR bell new-post notifications from followed accounts", () => {
    const doc = loadFixture("notifications-bell-ptbr.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.detectedHandle).toBe("vipoliveiraxyz");
    expect(result.items).toEqual([]);
  });

  it("discards EN bell new-post notifications from followed accounts", () => {
    const doc = loadFixture("notifications-bell-en.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.detectedHandle).toBe("vipoliveiraxyz");
    expect(result.items).toEqual([]);
  });

  it("keeps replies, mentions, and quote reposts directed at the logged-in handle", () => {
    const doc = loadFixture("notifications-directed-mix.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items.map((item) => `${item.type}:${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "quote:lia_quote:1900000000000000003",
      "quote:nilo_quote:1900000000000000005",
      "reply:joao_pauta:1900000000000000002",
      "reply:marina_leitora:1900000000000000001",
      "reply:rita_mention:1900000000000000004",
    ]);
    expect(result.items.some((item) => item.authorHandle === "condzxyz")).toBe(false);
    expect(result.items.some((item) => item.tweetId === "2118834324308983984")).toBe(false);
    expect(result.items.some((item) => item.tweetId === "1900000000000000101")).toBe(false);
  });

  it("prefers a valid time datetime over the snowflake timestamp", () => {
    const doc = loadFixture("tweet-with-time-and-snowflake.html");
    const article = collectTweetArticles(doc)[0];
    const parsed = parseTweetArticle(article!, null);
    expect(parsed?.createdAt).toBe("2026-12-26T16:00:00.000Z");
    expect(parsed?.createdAt).not.toBe(snowflakeToIso("2136982056299028761"));
  });

  it("normalizes status subroutes and ignores query strings when parsing hrefs", () => {
    expect(parseStatusHref("/sseraphini/status/2136982056299028761/photo/1")).toEqual({
      handle: "sseraphini",
      tweetId: "2136982056299028761",
    });
    expect(parseStatusHref("/sseraphini/status/2136982056299028761/analytics?s=20")).toEqual({
      handle: "sseraphini",
      tweetId: "2136982056299028761",
    });
  });

  it("detects a nested quote card without data-testid and keeps the outer author", () => {
    const doc = loadFixture("quote-no-testid.html");
    expect(doc.querySelectorAll("[data-testid]")).toHaveLength(0);

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.detectedHandle).toBe("vipoliveiraxyz");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        authorHandle: "marina_leitora",
        tweetId: "2136982056299028761",
        excerpt: "Olha esse post antigo que citei no comentário.",
        url: "https://x.com/marina_leitora/status/2136982056299028761",
      }),
    );
    expect(result.items[0]?.authorHandle).not.toBe("arquivo_antigo");
    expect(result.items[0]?.excerpt).not.toContain("Post citado");
  });

  it("detects the logged-in handle from semantic Profile links when testids are gone", () => {
    const doc = loadFixture("chrome-shell-semantic.html");
    expect(detectLoggedInHandle(doc)).toBe("vipoliveiraxyz");
  });

  it("extracts reply notification blocks without data-testid and discards pure reposts", () => {
    const doc = loadFixture("notifications-no-testid.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items.map((item) => `${item.type}:${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "reply:carla_reply:2136982056299028761",
    ]);
    expect(result.items.find((item) => item.type === "reply")?.createdAt).toBe(
      "2026-12-27T00:26:40.085Z",
    );
  });

  it("detects a pinned Fixado post semantically without socialContext testids", () => {
    const doc = loadFixture("profile-pinned-no-testid.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.profilePosts.map((post) => post.tweetId)).toContain("2136982056299028761");
    expect(result.oldestVisibleAt).toBe(snowflakeToIso("2136982056299028761"));
    expect(result.newestVisibleAt).toBe(snowflakeToIso("2136982056299028761"));
    expect(chronologicalLookbackReached(result, Date.parse("2026-12-27T12:00:00.000Z"))).toBe(false);
  });

  it("treats a chronological batch older than 14 days as lookback reached", () => {
    const doc = loadFixture("profile-stale-batch.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.newestVisibleAt).toBe("2026-12-01T10:00:00.000Z");
    expect(result.oldestVisibleAt).toBe("2026-11-28T10:00:00.000Z");
    expect(chronologicalLookbackReached(result, Date.parse("2026-12-27T12:00:00.000Z"))).toBe(true);
  });
});
