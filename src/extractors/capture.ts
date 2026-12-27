import { handlesEqual, isReservedPathSegment, normalizeHandle } from "../core/handles";
import { resolveCreatedAt } from "../core/snowflake";
import type { CaptureResult, CapturedItem, OwnerReplySignal, ProfilePost } from "../core/types";
import { statusUrl } from "../shared/urls";
import { extractDirectMessages } from "./dm";
import { parseStatusHref, queryAll, textOf } from "./dom";
import { detectFollowingCreator } from "./follow";
import { detectLoggedInHandle } from "./handle";
import { parseXPage } from "./page";
import {
  collectTweetArticles,
  parseTweetArticle,
  tweetMentionsHandle,
  type ParsedTweet,
} from "./tweet";

const REPOST_NOTIFICATION =
  /\b(reposted|repostou|repostaram)\b/i;

const REPLY_NOTIFICATION =
  /\b(replied|respondeu|respondendo|commented|comentou)\b/i;

const MENTION_NOTIFICATION =
  /\bmentioned you\b|\bmencionou voc[eê]|\bte mencionou\b/i;

const QUOTE_NOTIFICATION =
  /\b(quoted|citou)\b/i;

const YOUR_POST_NOTIFICATION =
  /\b(your (post|tweet|photo|video)|seu (post|tweet)|sua (publica[cç][aã]o|foto)|ao seu post)\b/i;

const NEW_POST_NOTIFICATION =
  /\b(new post notifications?(?: for)?|new posts? from|novos? posts? de|notifica(?:ç|c)(?:ões|oes) de novos? posts?)\b/i;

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

function isDirectedAtOwner(
  article: Element,
  tweet: ParsedTweet,
  ownerHandle: string | null,
): boolean {
  if (!ownerHandle) return false;
  if (handlesEqual(tweet.authorHandle, ownerHandle)) return false;
  if (tweet.inReplyToHandle && handlesEqual(tweet.inReplyToHandle, ownerHandle)) return true;
  if (tweet.quotedHandle && handlesEqual(tweet.quotedHandle, ownerHandle)) return true;
  return tweetMentionsHandle(article, tweet, ownerHandle);
}

function shouldCaptureReply(
  article: Element,
  tweet: ParsedTweet,
  ownerHandle: string | null,
  pageKind: ReturnType<typeof parseXPage>["kind"],
  pageHandle: string | null,
): boolean {
  if (ownerHandle && handlesEqual(tweet.authorHandle, ownerHandle)) return false;
  if (tweet.isRepost) return false;

  if (pageKind === "status" && ownerHandle && pageHandle && handlesEqual(pageHandle, ownerHandle)) {
    return true;
  }

  return isDirectedAtOwner(article, tweet, ownerHandle);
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

function isTweetLikeArticle(node: Element): boolean {
  if (!node.matches("article")) return false;
  if (node.getAttribute("data-testid") === "tweet") return true;
  if (node.getAttribute("data-testid") === "notification") return false;
  return Boolean(
    node.querySelector('a[href*="/status/"]') &&
      (node.querySelector('[data-testid="User-Name"], [data-testid="tweetText"], [lang]')),
  );
}

function looksLikeNotificationBlock(node: Element): boolean {
  if (isTweetLikeArticle(node)) return false;
  if (node.querySelector("article") && isTweetLikeArticle(node.querySelector("article")!)) return false;
  const label = textOf(node);
  if (!label) return false;
  if (NEW_POST_NOTIFICATION.test(label)) return false;
  if (
    !REPOST_NOTIFICATION.test(label) &&
    !REPLY_NOTIFICATION.test(label) &&
    !MENTION_NOTIFICATION.test(label) &&
    !QUOTE_NOTIFICATION.test(label)
  ) {
    return false;
  }
  return Boolean(node.querySelector('a[href*="/status/"]'));
}

function notificationCells(doc: Document): Element[] {
  const cells: Element[] = [];
  const seen = new Set<Element>();

  const add = (node: Element | null): void => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    cells.push(node);
  };

  for (const node of queryAll(
    doc,
    '[data-testid="cellInnerDiv"], article[data-testid="notification"], [data-testid="notification"]',
  )) {
    add(node);
  }

  for (const node of queryAll(doc, "article, [role='article'], li, section, div")) {
    if (!looksLikeNotificationBlock(node)) continue;
    if (cells.some((cell) => cell.contains(node) && cell !== node)) continue;
    add(node);
  }

  return cells;
}

function actorFromNotificationCell(cell: Element): { handle: string; name: string; link: Element } | null {
  for (const link of queryAll(cell, 'a[href^="/"]')) {
    const href = link.getAttribute("href") ?? "";
    if (/\/status\//.test(href)) continue;
    const handle = normalizeHandle(href.split("/").filter(Boolean)[0]);
    if (!handle || isReservedPathSegment(handle)) continue;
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
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (!parsed) continue;
    if (preferredHandle && parsed.handle === preferredHandle) return parsed;
    if (!fallback) fallback = parsed;
  }
  return fallback;
}

function notificationCreatedAt(cell: Element, tweetId: string): string {
  return resolveCreatedAt(cell.querySelector("time")?.getAttribute("datetime"), tweetId);
}

function extractRepostNotifications(
  doc: Document,
  ownerHandle: string | null,
): CapturedItem[] {
  const items: CapturedItem[] = [];

  for (const cell of notificationCells(doc)) {
    if (cell.querySelector('article[data-testid="tweet"]') || isTweetLikeArticle(cell)) continue;
    const label = textOf(cell);
    if (!REPOST_NOTIFICATION.test(label)) continue;
    if (NEW_POST_NOTIFICATION.test(label)) continue;
    if (!ownerHandle) continue;
    if (!YOUR_POST_NOTIFICATION.test(label) && !statusTargetsOwner(cell, ownerHandle)) continue;

    const actor = actorFromNotificationCell(cell);
    const status = statusFromNotificationCell(cell, ownerHandle);
    if (!actor || !status) continue;
    if (handlesEqual(actor.handle, ownerHandle)) continue;
    if (!handlesEqual(status.handle, ownerHandle)) continue;

    items.push({
      type: "repost",
      authorHandle: actor.handle,
      authorName: actor.name,
      excerpt: label,
      tweetId: status.tweetId,
      conversationId: status.tweetId,
      inReplyToTweetId: null,
      url: statusUrl(status.handle ?? ownerHandle ?? "i", status.tweetId),
      createdAt: notificationCreatedAt(cell, status.tweetId),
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
    if (cell.querySelector('article[data-testid="tweet"]') || isTweetLikeArticle(cell)) continue;
    const label = textOf(cell);
    if (!REPLY_NOTIFICATION.test(label)) continue;
    if (REPOST_NOTIFICATION.test(label)) continue;

    if (NEW_POST_NOTIFICATION.test(label)) continue;
    if (!notificationTargetsOwner(label, ownerHandle)) continue;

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
      createdAt: notificationCreatedAt(cell, status.tweetId),
      unreadCount: null,
    });
  }

  return items;
}

function statusTargetsOwner(cell: Element, ownerHandle: string): boolean {
  return queryAll(cell, 'a[href*="/status/"]').some((link) => {
    const parsed = parseStatusHref(link.getAttribute("href"));
    return Boolean(parsed && handlesEqual(parsed.handle, ownerHandle));
  });
}

function notificationTargetsOwner(label: string, ownerHandle: string | null): boolean {
  if (YOUR_POST_NOTIFICATION.test(label) || MENTION_NOTIFICATION.test(label)) return true;
  if (!ownerHandle) return false;
  const mention = new RegExp(`(^|[^A-Za-z0-9_])@${ownerHandle}(?![A-Za-z0-9_])`, "i");
  return mention.test(label);
}

function extractDirectedNotifications(
  doc: Document,
  ownerHandle: string | null,
  kind: "mention" | "quote",
): CapturedItem[] {
  const items: CapturedItem[] = [];
  const pattern = kind === "mention" ? MENTION_NOTIFICATION : QUOTE_NOTIFICATION;

  for (const cell of notificationCells(doc)) {
    if (cell.querySelector('article[data-testid="tweet"]') || isTweetLikeArticle(cell)) continue;
    const label = textOf(cell);
    if (!pattern.test(label)) continue;
    if (NEW_POST_NOTIFICATION.test(label)) continue;
    if (REPOST_NOTIFICATION.test(label) || REPLY_NOTIFICATION.test(label)) continue;
    if (
      kind === "quote" &&
      !notificationTargetsOwner(label, ownerHandle) &&
      !(ownerHandle && statusTargetsOwner(cell, ownerHandle))
    ) {
      continue;
    }
    if (kind === "mention" && !notificationTargetsOwner(label, ownerHandle)) continue;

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
      createdAt: notificationCreatedAt(cell, status.tweetId),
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
  const parsedTweets = articles.map((article) => ({
    article,
    tweet: parseTweetArticle(article, conversationId),
  }));
  const tweets = parsedTweets
    .map((entry) => entry.tweet)
    .filter((tweet): tweet is ParsedTweet => tweet !== null);

  const items: CapturedItem[] = [];
  const seen = new Set<string>();

  if (page.kind !== "messages") {
    for (const { article, tweet } of parsedTweets) {
      if (!tweet) continue;
      if (tweet.isRepost) {
        if (!ownerHandle || !handlesEqual(tweet.authorHandle, ownerHandle)) continue;
        const repost = toCapturedRepost(tweet);
        if (!repost) continue;
        if (handlesEqual(repost.authorHandle, ownerHandle)) continue;
        const key = `repost:${repost.authorHandle}:${repost.tweetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(repost);
        continue;
      }

      if (!shouldCaptureReply(article, tweet, ownerHandle, page.kind, page.handle)) continue;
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
      for (const extra of extractDirectedNotifications(doc, ownerHandle, "mention")) {
        const key = `reply:${extra.tweetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(extra);
      }
      for (const extra of extractDirectedNotifications(doc, ownerHandle, "quote")) {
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
    followingCreator: detectFollowingCreator(doc, pageUrl),
  };
}
