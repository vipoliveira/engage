import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { emptyCaptureResult, type CaptureResult, type CapturedItem } from "../src/core/types";

const fixturesDir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

export function loadFixture(name: string): Document {
  const html = readFileSync(resolve(fixturesDir, name), "utf8");
  return new JSDOM(html, { url: "https://x.com/" }).window.document;
}

export function captureResult(partial: Partial<CaptureResult> & Pick<CaptureResult, "items">): CaptureResult {
  return emptyCaptureResult({
    detectedHandle: "vipoliveiraxyz",
    pageUrl: "https://x.com/notifications",
    capturedAt: "2026-12-22T12:00:00.000Z",
    ...partial,
  });
}

export function replyItem(overrides: Partial<CapturedItem> = {}): CapturedItem {
  return {
    type: "reply",
    authorHandle: "marina_leitora",
    authorName: "Marina Leitora",
    excerpt: "Você vai cobrir o lançamento de amanhã?",
    tweetId: "1900000000000000001",
    conversationId: "1900000000000000100",
    inReplyToTweetId: "1900000000000000100",
    url: "https://x.com/marina_leitora/status/1900000000000000001",
    createdAt: "2026-12-20T10:00:00.000Z",
    unreadCount: null,
    ...overrides,
  };
}

export function quoteItem(overrides: Partial<CapturedItem> = {}): CapturedItem {
  return {
    type: "quote",
    authorHandle: "lia_quote",
    authorName: "Lia Quote",
    excerpt: "Esse fio resume bem a triagem local.",
    tweetId: "1900000000000000003",
    conversationId: "1900000000000000100",
    inReplyToTweetId: "1900000000000000100",
    url: "https://x.com/lia_quote/status/1900000000000000003",
    createdAt: "2026-12-22T11:00:00.000Z",
    unreadCount: null,
    ...overrides,
  };
}

export function dmItem(overrides: Partial<CapturedItem> = {}): CapturedItem {
  return {
    type: "dm",
    authorHandle: "marina_leitora",
    authorName: "Marina Leitora",
    excerpt: "Consegue olhar o rascunho ainda hoje?",
    tweetId: "111-222",
    conversationId: "111-222",
    inReplyToTweetId: null,
    url: "https://x.com/messages/111-222",
    createdAt: "2026-12-26T18:00:00.000Z",
    unreadCount: 1,
    ...overrides,
  };
}
