import { isReservedPathSegment, normalizeHandle } from "../core/handles";
import { resolveCreatedAt } from "../core/snowflake";
import {
  absoluteXUrl,
  canonicalStatusHref,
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
  quotedHandle: string | null;
  quotedTweetId: string | null;
  reposterHandle: string | null;
  reposterName: string | null;
}

const REPOST_CONTEXT =
  /\b(reposted|repostou|repostaram|reposted your|repostou seu)\b/i;

const PINNED_CONTEXT = /\b(pinned|fixado)\b/i;

const REPLY_TARGET_LINE = /^(replying to|em resposta a|respondendo a)\b/i;
const REPLY_TARGET_INLINE =
  /(?:replying to|em resposta a|respondendo a)\s+@([A-Za-z0-9_]{1,15})/i;

function usableHandle(raw: string | null | undefined): string | null {
  const handle = normalizeHandle(raw);
  if (!handle || isReservedPathSegment(handle)) return null;
  return handle;
}

function statusIdsIn(root: Element): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const link of queryAll(root, 'a[href*="/status/"]')) {
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (!parsed || seen.has(parsed.tweetId)) continue;
    seen.add(parsed.tweetId);
    ids.push(parsed.tweetId);
  }
  return ids;
}

function statusIdsOutside(article: Element, container: Element): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const link of queryAll(article, 'a[href*="/status/"]')) {
    if (container.contains(link)) continue;
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (!parsed || seen.has(parsed.tweetId)) continue;
    seen.add(parsed.tweetId);
    ids.push(parsed.tweetId);
  }
  return ids;
}

function isAuthorLink(link: Element): boolean {
  const href = link.getAttribute("href");
  if (parseStatusHref(href)) return false;
  return Boolean(usableHandle(parseHandleHref(href)));
}

function hasAuthorBlock(root: Element): boolean {
  if (root.querySelector('[data-testid="User-Name"]')) return true;
  return queryAll(root, "a[href]").some((link) => isAuthorLink(link));
}

function hasAuthorBlockOutside(article: Element, container: Element): boolean {
  if (
    queryAll(article, '[data-testid="User-Name"]').some((node) => !container.contains(node))
  ) {
    return true;
  }
  return queryAll(article, "a[href]").some((link) => !container.contains(link) && isAuthorLink(link));
}

function isQuoteCard(article: Element, element: Element): boolean {
  if (element === article) return false;
  if (element.getAttribute("data-testid") === "quoteTweet") return true;
  if (element.matches("article")) return true;

  const isRoleLink = element.matches('div[role="link"]');
  if (!isRoleLink) return false;

  const outerIds = statusIdsOutside(article, element);
  const innerIds = statusIdsIn(element);
  if (outerIds.length > 0 && innerIds.some((id) => !outerIds.includes(id))) {
    return true;
  }

  if (hasAuthorBlock(element) && hasAuthorBlockOutside(article, element)) {
    return true;
  }

  if (!element.querySelector('[data-testid="User-Name"]')) return false;
  return queryAll(article, '[data-testid="User-Name"]').some((userName) => !element.contains(userName));
}

export function isInsideNestedQuote(article: Element, node: Element): boolean {
  let current: Element | null = node;
  while (current && current !== article) {
    if (current !== node && current.matches("article")) return true;
    if (isQuoteCard(article, current)) return true;
    current = current.parentElement;
  }
  return false;
}

function outerMatches(article: Element, selector: string): Element[] {
  return queryAll(article, selector).filter((node) => !isInsideNestedQuote(article, node));
}

function outerQuery(article: Element, selector: string): Element | null {
  return outerMatches(article, selector)[0] ?? article.querySelector(selector);
}

const OWNER_UNLIKE_LABEL = /\b(unlike|desfazer curtir)\b/i;
const OWNER_UNRETWEET_LABEL = /\b(undo repost|desfazer repost|desfazer retweet)\b/i;

export function tweetHasOwnerInteraction(article: Element): boolean {
  if (outerMatches(article, '[data-testid="unlike"]').length > 0) return true;
  if (outerMatches(article, '[data-testid="unretweet"]').length > 0) return true;

  for (const control of outerMatches(article, 'button, [role="button"]')) {
    const label = `${control.getAttribute("aria-label") ?? ""} ${control.getAttribute("data-testid") ?? ""}`;
    if (OWNER_UNLIKE_LABEL.test(label) || OWNER_UNRETWEET_LABEL.test(label)) return true;
  }
  return false;
}

function parseUserNameFromBlock(userName: Element): { handle: string | null; name: string } {
  const links = queryAll(userName, "a[href]");
  let handle: string | null = null;
  let name = "";

  for (const link of links) {
    const href = link.getAttribute("href");
    const status = parseStatusHref(href);
    if (status) continue;
    const candidate = usableHandle(parseHandleHref(href));
    if (candidate && !handle) handle = candidate;
    const label = textOf(link);
    if (label && !label.startsWith("@") && !name) {
      name = label;
    }
  }

  if (!handle) {
    const atMatch = /@([A-Za-z0-9_]{1,15})/.exec(textOf(userName));
    handle = usableHandle(atMatch?.[1] ?? null);
  }

  if (!name) {
    name = textOf(userName).split("@")[0]?.trim() ?? "";
  }

  return { handle, name };
}

function parseUserName(article: Element): { handle: string | null; name: string } {
  const userName = outerQuery(article, '[data-testid="User-Name"]');
  if (userName && !isInsideNestedQuote(article, userName)) {
    return parseUserNameFromBlock(userName);
  }

  const status = parseStatusLink(article);
  let handle = usableHandle(status?.handle ?? null);
  let name = "";

  for (const link of outerMatches(article, "a[href]")) {
    const href = link.getAttribute("href");
    if (parseStatusHref(href)) continue;
    const candidate = usableHandle(parseHandleHref(href));
    if (!candidate) continue;
    const label = textOf(link);
    if (label.startsWith("@") && !handle) handle = candidate;
    if (!handle) handle = candidate;
    if (label && !label.startsWith("@") && !name) {
      name = label;
    }
  }

  if (!handle) {
    const atMatch = /@([A-Za-z0-9_]{1,15})/.exec(
      outerMatches(article, "a[href], span, div")
        .map((node) => textOf(node))
        .join(" "),
    );
    handle = usableHandle(atMatch?.[1] ?? null);
  }

  return { handle, name };
}

function parseStatusLink(article: Element): { handle: string; tweetId: string; href: string } | null {
  const timeLink = outerQuery(article, "time")?.closest("a");
  if (timeLink && !isInsideNestedQuote(article, timeLink)) {
    const fromTime = parseStatusHref(timeLink.getAttribute("href"));
    if (fromTime) {
      return { ...fromTime, href: canonicalStatusHref(fromTime.handle, fromTime.tweetId) };
    }
  }

  for (const link of outerMatches(article, 'a[href*="/status/"]')) {
    const parsed = parseStatusHref(link.getAttribute("href"));
    if (parsed) {
      return { ...parsed, href: canonicalStatusHref(parsed.handle, parsed.tweetId) };
    }
  }
  return null;
}

function parseTweetText(article: Element): string {
  const explicit = outerQuery(article, '[data-testid="tweetText"]');
  if (explicit && !isInsideNestedQuote(article, explicit)) {
    const text = textOf(explicit);
    if (text) return text;
  }

  const langNode =
    outerMatches(article, "div[lang]")[0] ?? outerMatches(article, "[lang]")[0] ?? null;
  if (langNode) return textOf(langNode);

  const clone = article.cloneNode(true) as Element;
  for (const nested of queryAll(clone, "article, [data-testid='quoteTweet']")) {
    if (nested !== clone) nested.remove();
  }
  for (const roleLink of queryAll(clone, "div[role='link']")) {
    const ids = statusIdsIn(roleLink);
    const outerIds = statusIdsIn(clone).filter((id) => !ids.includes(id));
    if (outerIds.length > 0 && ids.some((id) => !outerIds.includes(id))) {
      roleLink.remove();
    }
  }
  for (const link of queryAll(clone, "a[href]")) {
    const href = link.getAttribute("href");
    if (parseStatusHref(href) || usableHandle(parseHandleHref(href))) {
      link.remove();
    }
  }
  for (const extra of queryAll(clone, "time, button, svg")) {
    extra.remove();
  }
  return textOf(clone);
}

function parseQuotedStatus(article: Element): { handle: string; tweetId: string } | null {
  const outerId = parseStatusLink(article)?.tweetId ?? null;
  for (const node of queryAll(article, 'article, [data-testid="quoteTweet"], div[role="link"]')) {
    if (!isQuoteCard(article, node)) continue;
    for (const link of queryAll(node, 'a[href*="/status/"]')) {
      const parsed = parseStatusHref(link.getAttribute("href"));
      if (parsed && parsed.tweetId !== outerId) return parsed;
    }
  }
  return null;
}

export function tweetMentionsHandle(
  article: Element,
  tweet: Pick<ParsedTweet, "excerpt" | "inReplyToHandle">,
  handle: string,
): boolean {
  const owner = usableHandle(handle);
  if (!owner) return false;
  if (tweet.inReplyToHandle && tweet.inReplyToHandle === owner) return true;

  const mention = new RegExp(`(^|[^A-Za-z0-9_])@${owner}(?![A-Za-z0-9_])`, "i");
  if (mention.test(tweet.excerpt)) return true;

  for (const link of outerMatches(article, "a[href]")) {
    const href = link.getAttribute("href");
    if (parseStatusHref(href)) continue;
    if (usableHandle(parseHandleHref(href)) === owner) return true;
  }
  return false;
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

function looksLikeSocialContext(label: string): boolean {
  if (!label || label.length > 120) return false;
  return REPOST_CONTEXT.test(label) || PINNED_CONTEXT.test(label);
}

function semanticSocialContext(article: Element): Element | null {
  const nearby: Element[] = [];
  let sibling = article.previousElementSibling;
  while (sibling) {
    nearby.push(sibling);
    sibling = sibling.previousElementSibling;
  }
  if (article.parentElement) {
    for (const child of Array.from(article.parentElement.children)) {
      if (child === article) break;
      nearby.push(child);
    }
  }

  for (const node of [...outerMatches(article, "div, span, a"), ...nearby]) {
    if (node === article || node.matches("article")) continue;
    if (looksLikeSocialContext(textOf(node))) return node;
  }
  return null;
}

function socialContextNode(article: Element): Element | null {
  const own = outerQuery(article, '[data-testid="socialContext"]');
  if (own) return own;

  const parent = article.parentElement;
  if (parent) {
    for (const context of queryAll(parent, '[data-testid="socialContext"]')) {
      if (context.closest('article[data-testid="tweet"]')) continue;
      return context;
    }
  }

  return semanticSocialContext(article);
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
  const handle = usableHandle(parseHandleHref(link?.getAttribute("href")));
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
  const excerpt = parseTweetText(article);
  const social = parseSocialContext(article);
  const quoted = parseQuotedStatus(article);

  return {
    tweetId: status.tweetId,
    authorHandle: user.handle,
    authorName: user.name || user.handle,
    excerpt,
    createdAt: resolveCreatedAt(time, status.tweetId),
    url: absoluteXUrl(status.href || canonicalStatusHref(status.handle, status.tweetId)),
    inReplyToHandle: parseReplyTarget(article),
    conversationId,
    isRepost: social.isRepost,
    isPinned: isPinnedTweetArticle(article),
    quotedHandle: quoted?.handle ?? null,
    quotedTweetId: quoted?.tweetId ?? null,
    reposterHandle: social.handle,
    reposterName: social.name,
  };
}

function isTopLevelArticle(article: Element, parentSelector: string): boolean {
  const parentTweet = article.parentElement?.closest(parentSelector);
  return !parentTweet;
}

export function collectTweetArticles(root: ParentNode): Element[] {
  const explicit = queryAll(root, 'article[data-testid="tweet"]').filter((article) =>
    isTopLevelArticle(article, 'article[data-testid="tweet"]'),
  );
  if (explicit.length > 0) return explicit;

  return queryAll(root, "article").filter((article) => {
    if (!article.querySelector('a[href*="/status/"]')) return false;
    return isTopLevelArticle(article, "article");
  });
}
