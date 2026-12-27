/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { chronologicalLookbackReached } from "../src/core/scan";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import { captureFromDocument } from "../src/extractors/capture";
import { detectLoggedInHandle } from "../src/extractors/handle";
import { parseXPage } from "../src/extractors/page";
import { parseTweetArticle } from "../src/extractors/tweet";
import { mentionsUrl, notificationsUrl } from "../src/shared/urls";
import { loadFixture } from "./helpers";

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

  it("extracts reposts from social context and notification cells", () => {
    const doc = loadFixture("notifications-reposts.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    const reposts = result.items.filter((item) => item.type === "repost");
    expect(reposts.map((item) => `${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "carla_repost:1900000000000000100",
      "pedro_share:1900000000000000102",
    ]);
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
          inReplyToHandle: "ana_comment",
          conversationId: "1900000000000000200",
        }),
      ]),
    );

    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["reply:1900000000000000201"]?.status).toBe("replied");
    expect(state.items["reply:1900000000000000203"]?.status).toBe("pending");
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

  it("keeps a pt-BR liked reply pending when the owner has not replied", () => {
    const doc = loadFixture("notifications-ptbr-liked.html");
    expect(doc.querySelector('[data-testid="unlike"]')).not.toBeNull();

    const result = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-27T12:00:00.000Z",
    );

    expect(result.items).toEqual([
      expect.objectContaining({
        type: "reply",
        authorHandle: "marina_leitora",
        tweetId: "1900000000000000401",
      }),
    ]);
    expect(result.items[0]?.excerpt).toContain("ainda não respondeu");

    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["reply:1900000000000000401"]?.status).toBe("pending");

    const again = mergeCapture(state, result, "2026-12-27T12:05:00.000Z");
    expect(again.items["reply:1900000000000000401"]?.status).toBe("pending");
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
