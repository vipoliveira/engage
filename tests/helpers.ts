import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import type { CaptureResult, CapturedItem } from "../src/core/types";

const fixturesDir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

export function loadFixture(name: string): Document {
  const html = readFileSync(resolve(fixturesDir, name), "utf8");
  return new JSDOM(html, { url: "https://x.com/" }).window.document;
}

export function captureResult(partial: Partial<CaptureResult> & Pick<CaptureResult, "items">): CaptureResult {
  return {
    detectedHandle: "vipoliveiraxyz",
    pageUrl: "https://x.com/notifications",
    ownerReplies: [],
    capturedAt: "2026-12-22T12:00:00.000Z",
    ...partial,
  };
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
    ...overrides,
  };
}
