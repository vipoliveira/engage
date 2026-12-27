import { normalizeHandle } from "../core/handles";
import {
  absoluteXUrl,
  parseHandleHref,
  parseStatusHref,
  queryAll,
  textOf,
} from "./dom";

export interface ParsedTweet {
  tweetId: string;
  authorHandle: string;
  authorName: string;
  excerpt: string;
  createdAt: string;
  url: string;
  inReplyToHandle: string | null;
  conversationId: string | null;
  isRepost: boolean;
  isPinned: boolean;
  reposterHandle: string | null;
  reposterName: string | null;
}

const REPOST_CONTEXT =
  /\b(reposted|repostou|repostaram|reposted your|repostou seu)\b/i;

const PINNED_CONTEXT = /\b(pinned|fixado)\b/i;

const REPLY_TARGET_LINE = /^(replying to|em resposta a|respondendo a)\b/i;
const REPLY_TARGET_INLINE =
  /(?:replying to|em resposta a|respondendo a)\s+@([A-Za-z0-9_]{1,15})/i;

function isQuoteCard(element: Element): boolean {
  if (element.getAttribute("data-testid") === "quoteTweet") return true;
  if (element.getAttribute("role") !== "link") return false;
  if (
    element.matches("a[href*='/status/']") &&
    !element.querySelector('[data-testid="User-Name"], [data-testid="tweetText"], article')
  ) {
    return false;
  }
  return Boolean(
    element.querySelector('[data-testid="User-Name"]') ||
      element.querySelector('[data-testid="tweetText"]') ||
      element.querySelector("article"),
  );
}

export function isInsideNestedQuote(article: Element, node: Element): boolean {
  let current: Element | null = node;
  while (current && current !== article) {
    if (current !== node && current.matches('article[data-testid="tweet"]')) return true;
    if (isQuoteCard(current)) return true;
    current = current.parentElement;
  }
  return false;
}

function outerMatches(article: Element, selector: string): Element[] {
  return queryAll(article, selector).filter((node) => !isInsideNestedQuote(article, node));
}

function outerQuery(article: Element, selector: string): Element | null {
  return outerMatches(article, selector)[0] ?? null;
}

function parseUserName(article: Element): { handle: string | null; name: string } {
  const userName = outerQuery(article, '[data-testid="User-Name"]');
  if (!userName) return { handle: null, name: "" };

  const links = queryAll(userName, "a[href]");
  let handle: string | null = null;
  let name = "";

  for (const link of links) {
    const href = link.getAttribute("href");
    const status = parseStatusHref(href);
    if (status) continue;
    const candidate = normalizeHandle(parseHandleHref(href));
    if (candidate && !handle) handle = candidate;
    const label = textOf(link);
    if (label && !label.startsWith("@") && !name) {
      name = label;
    }
  }

  if (!handle) {
    const atMatch = /@([A-Za-z0-9_]{1,15})/.exec(textOf(userName));
    handle = normalizeHandle(atMatch?.[1] ?? null);
  }

  if (!name) {
    name = textOf(userName).split("@")[0]?.trim() ?? "";
  }

  return { handle, name };
}

function parseStatusLink(article: Element): { handle: string; tweetId: string; href: string } | null {
  const timeLink = outerQuery(article, "time")?.closest("a");
  if (timeLink && !isInsideNestedQuote(article, timeLink)) {
    const fromTime = parseStatusHref(timeLink.getAttribute("href"));
    if (fromTime) {
      return { ...fromTime, href: timeLink.getAttribute("href") ?? "" };
    }
  }

  for (const link of outerMatches(article, 'a[href*="/status/"]')) {
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (parsed) {
      return { ...parsed, href: link.getAttribute("href") ?? "" };
    }
  }
  return null;
}

function parseReplyTarget(article: Element): string | null {
  const replyLine = outerMatches(article, "div, span").find((node) =>
    REPLY_TARGET_LINE.test(textOf(node)),
  );
  if (!replyLine) {
    const articleText = textOf(article);
    const match = REPLY_TARGET_INLINE.exec(articleText);
    return normalizeHandle(match?.[1] ?? null);
  }

  const link = replyLine.querySelector("a[href]");
  const fromLink = normalizeHandle(parseHandleHref(link?.getAttribute("href")));
  if (fromLink) return fromLink;
  const match = /@([A-Za-z0-9_]{1,15})/.exec(textOf(replyLine));
  return normalizeHandle(match?.[1] ?? null);
}

function socialContextNode(article: Element): Element | null {
  const own = outerQuery(article, '[data-testid="socialContext"]');
  if (own) return own;

  const parent = article.parentElement;
  if (!parent) return null;

  for (const context of queryAll(parent, '[data-testid="socialContext"]')) {
    if (context.closest('article[data-testid="tweet"]')) continue;
    return context;
  }
  return null;
}

export function isPinnedTweetArticle(article: Element): boolean {
  const context = socialContextNode(article);
  if (!context) return false;
  return PINNED_CONTEXT.test(textOf(context));
}

function parseSocialContext(article: Element): {
  isRepost: boolean;
  handle: string | null;
  name: string | null;
} {
  const context = socialContextNode(article);
  if (!context) {
    return { isRepost: false, handle: null, name: null };
  }

  const label = textOf(context);
  if (!REPOST_CONTEXT.test(label)) {
    return { isRepost: false, handle: null, name: null };
  }

  const link = context.querySelector("a[href]");
  const handle = normalizeHandle(parseHandleHref(link?.getAttribute("href")));
  const name = textOf(link) || label.replace(REPOST_CONTEXT, "").trim() || null;
  return { isRepost: true, handle, name };
}

export function parseTweetArticle(
  article: Element,
  conversationId: string | null,
): ParsedTweet | null {
  const status = parseStatusLink(article);
  const user = parseUserName(article);
  if (!status || !user.handle) return null;

  const time = outerQuery(article, "time")?.getAttribute("datetime") ?? "";
  const excerpt = textOf(outerQuery(article, '[data-testid="tweetText"]'));
  const social = parseSocialContext(article);

  return {
    tweetId: status.tweetId,
    authorHandle: user.handle,
    authorName: user.name || user.handle,
    excerpt,
    createdAt: time,
    url: absoluteXUrl(status.href || `/${status.handle}/status/${status.tweetId}`),
    inReplyToHandle: parseReplyTarget(article),
    conversationId,
    isRepost: social.isRepost,
    isPinned: isPinnedTweetArticle(article),
    reposterHandle: social.handle,
    reposterName: social.name,
  };
}

export function collectTweetArticles(root: ParentNode): Element[] {
  return queryAll(root, 'article[data-testid="tweet"]').filter((article) => {
    const parentTweet = article.parentElement?.closest('article[data-testid="tweet"]');
    return !parentTweet;
  });
}
