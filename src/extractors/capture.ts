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

const REPLY_NOTIFICATION =
  /\b(replied|respondeu|respondendo|commented|comentou)\b/i;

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

function notificationCells(doc: Document): Element[] {
  return queryAll(doc, '[data-testid="cellInnerDiv"], article[data-testid="notification"], [data-testid="notification"]');
}

function actorFromNotificationCell(cell: Element): { handle: string; name: string; link: Element } | null {
  for (const link of queryAll(cell, 'a[href^="/"]')) {
    const href = link.getAttribute("href") ?? "";
    if (/\/status\//.test(href)) continue;
    const handle = normalizeHandle(href.split("/").filter(Boolean)[0]);
    if (!handle) continue;
    return { handle, name: textOf(link) || handle, link };
  }
  return null;
}

function statusFromNotificationCell(
  cell: Element,
  preferredHandle: string | null,
): { handle: string; tweetId: string } | null {
  const links = queryAll(cell, 'a[href*="/status/"]');
  let fallback: { handle: string; tweetId: string } | null = null;
  for (const link of links) {
    const href = link.getAttribute("href") ?? "";
    const statusMatch = /\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/.exec(href);
    if (!statusMatch?.[1] || !statusMatch[2]) continue;
    const parsed = { handle: statusMatch[1].toLowerCase(), tweetId: statusMatch[2] };
    if (preferredHandle && parsed.handle === preferredHandle) return parsed;
    if (!fallback) fallback = parsed;
  }
  return fallback;
}

function extractRepostNotifications(
  doc: Document,
  ownerHandle: string | null,
): CapturedItem[] {
  const items: CapturedItem[] = [];

  for (const cell of notificationCells(doc)) {
    if (cell.querySelector('article[data-testid="tweet"]')) continue;
    const label = textOf(cell);
    if (!REPOST_NOTIFICATION.test(label)) continue;

    const actor = actorFromNotificationCell(cell);
    const status = statusFromNotificationCell(cell, null);
    if (!actor || !status) continue;
    if (ownerHandle && handlesEqual(actor.handle, ownerHandle)) continue;

    items.push({
      type: "repost",
      authorHandle: actor.handle,
      authorName: actor.name,
      excerpt: label,
      tweetId: status.tweetId,
      conversationId: status.tweetId,
      inReplyToTweetId: null,
      url: statusUrl(status.handle ?? ownerHandle ?? "i", status.tweetId),
      createdAt: cell.querySelector("time")?.getAttribute("datetime") ?? "",
      unreadCount: null,
    });
  }

  return items;
}

function extractReplyNotifications(
  doc: Document,
  ownerHandle: string | null,
): CapturedItem[] {
  const items: CapturedItem[] = [];

  for (const cell of notificationCells(doc)) {
    if (cell.querySelector('article[data-testid="tweet"]')) continue;
    const label = textOf(cell);
    if (!REPLY_NOTIFICATION.test(label)) continue;
    if (REPOST_NOTIFICATION.test(label)) continue;

    const actor = actorFromNotificationCell(cell);
    const status = statusFromNotificationCell(cell, actor?.handle ?? null);
    if (!actor || !status) continue;
    if (ownerHandle && handlesEqual(actor.handle, ownerHandle)) continue;

    items.push({
      type: "reply",
      authorHandle: actor.handle,
      authorName: actor.name,
      excerpt: label,
      tweetId: status.tweetId,
      conversationId: null,
      inReplyToTweetId: null,
      url: statusUrl(status.handle, status.tweetId),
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

function extremeTimestamp(
  values: Array<string | null | undefined>,
  pick: "oldest" | "newest",
): string | null {
  let chosen: string | null = null;
  let chosenMs = pick === "oldest" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) continue;
    if (pick === "oldest" ? ms >= chosenMs : ms <= chosenMs) continue;
    chosenMs = ms;
    chosen = value;
  }
  return chosen;
}

function chronologicalTimestamps(
  tweets: ParsedTweet[],
  items: CapturedItem[],
  profilePosts: ProfilePost[],
): string[] {
  const pinnedIds = new Set(tweets.filter((tweet) => tweet.isPinned).map((tweet) => tweet.tweetId));
  return [
    ...tweets.filter((tweet) => !tweet.isPinned).map((tweet) => tweet.createdAt),
    ...items.filter((item) => !pinnedIds.has(item.tweetId)).map((item) => item.createdAt),
    ...profilePosts.filter((post) => !pinnedIds.has(post.tweetId)).map((post) => post.createdAt),
  ];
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
      for (const extra of extractReplyNotifications(doc, ownerHandle)) {
        const key = `reply:${extra.tweetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(extra);
      }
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
  const visibleChronological = chronologicalTimestamps(tweets, items, profilePosts);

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
    oldestVisibleAt: extremeTimestamp(visibleChronological, "oldest"),
    newestVisibleAt: extremeTimestamp(visibleChronological, "newest"),
  };
}
