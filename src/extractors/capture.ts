import { handlesEqual, normalizeHandle } from "../core/handles";
import type { CaptureResult, CapturedItem, OwnerReplySignal, ProfilePost } from "../core/types";
import { statusUrl } from "../shared/urls";
import { extractDirectMessages } from "./dm";
import { queryAll, textOf } from "./dom";
import { detectLoggedInHandle } from "./handle";
import { parseXPage } from "./page";
import { collectTweetArticles, parseTweetArticle, type ParsedTweet } from "./tweet";

const REPOST_NOTIFICATION =
  /\b(reposted|repostou|repostaram)\b/i;

function toCapturedReply(tweet: ParsedTweet, conversationId: string | null): CapturedItem {
  return {
    type: "reply",
    authorHandle: tweet.authorHandle,
    authorName: tweet.authorName,
    excerpt: tweet.excerpt,
    tweetId: tweet.tweetId,
    conversationId: conversationId ?? tweet.conversationId,
    inReplyToTweetId: conversationId,
    url: tweet.url,
    createdAt: tweet.createdAt,
    unreadCount: null,
  };
}

function toCapturedRepost(tweet: ParsedTweet): CapturedItem | null {
  const authorHandle = tweet.reposterHandle;
  if (!authorHandle) return null;
  return {
    type: "repost",
    authorHandle,
    authorName: tweet.reposterName || authorHandle,
    excerpt: tweet.excerpt,
    tweetId: tweet.tweetId,
    conversationId: tweet.tweetId,
    inReplyToTweetId: null,
    url: tweet.url,
    createdAt: tweet.createdAt,
    unreadCount: null,
  };
}

function shouldCaptureReply(
  tweet: ParsedTweet,
  ownerHandle: string | null,
  pageKind: ReturnType<typeof parseXPage>["kind"],
  pageHandle: string | null,
): boolean {
  if (ownerHandle && handlesEqual(tweet.authorHandle, ownerHandle)) return false;
  if (tweet.isRepost) return false;

  if (pageKind === "notifications" || pageKind === "mentions") {
    return true;
  }

  if (pageKind === "status") {
    if (ownerHandle && tweet.inReplyToHandle && handlesEqual(tweet.inReplyToHandle, ownerHandle)) {
      return true;
    }
    if (ownerHandle && pageHandle && handlesEqual(pageHandle, ownerHandle)) {
      return true;
    }
    if (tweet.inReplyToHandle) return true;
    return Boolean(ownerHandle);
  }

  if (ownerHandle && tweet.inReplyToHandle && handlesEqual(tweet.inReplyToHandle, ownerHandle)) {
    return true;
  }

  return false;
}

function collectOwnerReplies(
  tweets: ParsedTweet[],
  ownerHandle: string | null,
  conversationId: string | null,
): OwnerReplySignal[] {
  if (!ownerHandle) return [];

  return tweets
    .filter((tweet) => handlesEqual(tweet.authorHandle, ownerHandle))
    .filter((tweet) => {
      if (tweet.inReplyToHandle) return true;
      if (conversationId && tweet.tweetId !== conversationId) return true;
      return false;
    })
    .map((tweet) => ({
      tweetId: tweet.tweetId,
      inReplyToTweetId: null,
      inReplyToHandle: tweet.inReplyToHandle,
      conversationId: conversationId ?? tweet.conversationId,
      createdAt: tweet.createdAt || null,
    }));
}

function extractRepostNotifications(
  doc: Document,
  ownerHandle: string | null,
): CapturedItem[] {
  const items: CapturedItem[] = [];
  const cells = queryAll(doc, '[data-testid="cellInnerDiv"], [data-testid="notification"]');

  for (const cell of cells) {
    if (cell.querySelector('article[data-testid="tweet"]')) continue;
    const label = textOf(cell);
    if (!REPOST_NOTIFICATION.test(label)) continue;

    const statusLink = cell.querySelector('a[href*="/status/"]');
    const href = statusLink?.getAttribute("href") ?? "";
    const statusMatch = /\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/.exec(href);
    if (!statusMatch?.[2]) continue;

    const actorLink = cell.querySelector('a[href^="/"]');
    const actorHandle = normalizeHandle(actorLink?.getAttribute("href")?.split("/").filter(Boolean)[0]);
    if (!actorHandle) continue;
    if (ownerHandle && handlesEqual(actorHandle, ownerHandle)) continue;

    items.push({
      type: "repost",
      authorHandle: actorHandle,
      authorName: textOf(actorLink) || actorHandle,
      excerpt: label,
      tweetId: statusMatch[2],
      conversationId: statusMatch[2],
      inReplyToTweetId: null,
      url: statusUrl(statusMatch[1] ?? ownerHandle ?? "i", statusMatch[2]),
      createdAt: cell.querySelector("time")?.getAttribute("datetime") ?? "",
      unreadCount: null,
    });
  }

  return items;
}

function collectProfilePosts(
  tweets: ParsedTweet[],
  ownerHandle: string | null,
  pageKind: ReturnType<typeof parseXPage>["kind"],
  pageHandle: string | null,
): ProfilePost[] {
  if (pageKind !== "profile" || !ownerHandle) return [];
  if (pageHandle && !handlesEqual(pageHandle, ownerHandle)) return [];

  const posts: ProfilePost[] = [];
  const seen = new Set<string>();
  for (const tweet of tweets) {
    if (tweet.isRepost) continue;
    if (!handlesEqual(tweet.authorHandle, ownerHandle)) continue;
    if (tweet.inReplyToHandle) continue;
    if (seen.has(tweet.tweetId)) continue;
    seen.add(tweet.tweetId);
    posts.push({
      tweetId: tweet.tweetId,
      url: tweet.url,
      createdAt: tweet.createdAt,
    });
  }
  return posts;
}

function oldestTimestamp(values: Array<string | null | undefined>): string | null {
  let oldest: string | null = null;
  let oldestMs = Number.POSITIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isNaN(ms) || ms >= oldestMs) continue;
    oldestMs = ms;
    oldest = value;
  }
  return oldest;
}

export function captureFromDocument(
  doc: Document,
  pageUrl: string,
  nowIso = new Date().toISOString(),
  ownerOverride?: string | null,
): CaptureResult {
  const detectedHandle = detectLoggedInHandle(doc);
  const ownerHandle = normalizeHandle(ownerOverride) ?? detectedHandle;
  const page = parseXPage(pageUrl);
  const conversationId = page.statusId;
  const articles = collectTweetArticles(doc);
  const tweets = articles
    .map((article) => parseTweetArticle(article, conversationId))
    .filter((tweet): tweet is ParsedTweet => tweet !== null);

  const items: CapturedItem[] = [];
  const seen = new Set<string>();

  if (page.kind !== "messages") {
    for (const tweet of tweets) {
      if (tweet.isRepost) {
        const repost = toCapturedRepost(tweet);
        if (!repost) continue;
        if (ownerHandle && handlesEqual(repost.authorHandle, ownerHandle)) continue;
        const key = `repost:${repost.authorHandle}:${repost.tweetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(repost);
        continue;
      }

      if (!shouldCaptureReply(tweet, ownerHandle, page.kind, page.handle)) continue;
      const key = `reply:${tweet.tweetId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(toCapturedReply(tweet, conversationId));
    }

    if (page.kind === "notifications" || page.kind === "mentions") {
      for (const extra of extractRepostNotifications(doc, ownerHandle)) {
        const key = `repost:${extra.authorHandle}:${extra.tweetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(extra);
      }
    }
  }

  const dms = extractDirectMessages(doc, pageUrl, ownerHandle);
  for (const dm of dms.items) {
    const key = `dm:${dm.conversationId ?? dm.tweetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(dm);
  }

  const profilePosts = collectProfilePosts(tweets, ownerHandle, page.kind, page.handle);

  return {
    detectedHandle,
    pageUrl,
    items,
    ownerReplies: collectOwnerReplies(tweets, ownerHandle, conversationId),
    capturedAt: nowIso,
    chatLocked: dms.lock.locked,
    chatLockReason: dms.lock.reason,
    profilePosts,
    resolvedDmConversationIds: dms.resolvedConversationIds,
    oldestVisibleAt: oldestTimestamp([
      ...tweets.map((tweet) => tweet.createdAt),
      ...items.map((item) => item.createdAt),
      ...profilePosts.map((post) => post.createdAt),
    ]),
  };
}
