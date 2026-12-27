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
  reposterHandle: string | null;
  reposterName: string | null;
}

const REPOST_CONTEXT =
  /\b(reposted|repostou|repostaram|reposted your|repostou seu)\b/i;

function parseUserName(article: Element): { handle: string | null; name: string } {
  const userName = article.querySelector('[data-testid="User-Name"]');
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
  const timeLink = article.querySelector("time")?.closest("a");
  const fromTime = parseStatusHref(timeLink?.getAttribute("href"));
  if (fromTime && timeLink) {
    return { ...fromTime, href: timeLink.getAttribute("href") ?? "" };
  }

  for (const link of queryAll(article, 'a[href*="/status/"]')) {
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (parsed) {
      return { ...parsed, href: link.getAttribute("href") ?? "" };
    }
  }
  return null;
}

function parseReplyTarget(article: Element): string | null {
  const replyLine = queryAll(article, "div, span").find((node) =>
    /^(replying to|em resposta a)\b/i.test(textOf(node)),
  );
  if (!replyLine) {
    const articleText = textOf(article);
    const match = /(?:replying to|em resposta a)\s+@([A-Za-z0-9_]{1,15})/i.exec(articleText);
    return normalizeHandle(match?.[1] ?? null);
  }

  const link = replyLine.querySelector("a[href]");
  const fromLink = normalizeHandle(parseHandleHref(link?.getAttribute("href")));
  if (fromLink) return fromLink;
  const match = /@([A-Za-z0-9_]{1,15})/.exec(textOf(replyLine));
  return normalizeHandle(match?.[1] ?? null);
}

function parseSocialContext(article: Element): {
  isRepost: boolean;
  handle: string | null;
  name: string | null;
} {
  const context =
    article.querySelector('[data-testid="socialContext"]') ??
    article.parentElement?.querySelector('[data-testid="socialContext"]') ??
    null;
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

  const time = article.querySelector("time")?.getAttribute("datetime") ?? "";
  const excerpt = textOf(article.querySelector('[data-testid="tweetText"]'));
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
    reposterHandle: social.handle,
    reposterName: social.name,
  };
}

export function collectTweetArticles(root: ParentNode): Element[] {
  return queryAll(root, 'article[data-testid="tweet"]');
}
