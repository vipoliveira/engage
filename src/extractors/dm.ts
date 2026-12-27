import { handlesEqual, isReservedPathSegment, normalizeHandle } from "../core/handles";
import { DM_MEDIA_FALLBACK, type CapturedItem } from "../core/types";
import { conversationUrl } from "../shared/urls";
import { parseHandleHref, queryAll, textOf } from "./dom";
import { isMessagesPage } from "./page";

const LOCK_COPY =
  /\b(enter (your )?(passcode|pin)|passcode|x chat|encrypted chat|digite (sua )?senha|insira (o |seu )?(c[oó]digo|pin|senha)|chat (est[aá] )?bloqueado|desbloquear (o )?chat|c[oó]digo de acesso|unlock (your )?chat)\b/i;

const UNAVAILABLE_COPY =
  /\b(messages? (are )?unavailable|n[aã]o (foi )?poss[ií]vel carregar|something went wrong|tente novamente|chat indispon[ií]vel)\b/i;

const OWNER_PREFIX = /^(you|você|voce)\s*:/i;

const MEDIA_HINT =
  /\b(sent (a |an )?(photo|video|gif|image|attachment|media)|enviou (uma |um )?(foto|v[ií]deo|gif|imagem|anexo|m[ií]dia)|photo|gif|anexo)\b/i;

const CONVERSATION_HREF = /\/(?:messages|i\/chat)\/([^/?#]+)/i;

export interface ChatLockState {
  locked: boolean;
  reason: string | null;
}

export interface DmExtraction {
  items: CapturedItem[];
  resolvedConversationIds: string[];
  lock: ChatLockState;
}

function conversationIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const match = CONVERSATION_HREF.exec(href);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function collectConversationNodes(doc: Document): Element[] {
  const explicit = queryAll(
    doc,
    '[data-testid="conversation"], [data-testid="DM_Conversation"], [data-testid="chat-conversation"]',
  );
  if (explicit.length > 0) return explicit;

  const nodes: Element[] = [];
  const seen = new Set<Element>();
  for (const link of queryAll(doc, 'a[href*="/messages/"], a[href*="/i/chat/"]')) {
    const conversationId = conversationIdFromHref(link.getAttribute("href"));
    if (!conversationId) continue;
    const row =
      link.closest('[data-testid="cellInnerDiv"], [data-testid="conversation"], li, article, [role="listitem"], [role="row"]') ??
      link;
    if (seen.has(row)) continue;
    seen.add(row);
    nodes.push(row);
  }
  if (nodes.length > 0) return nodes;

  for (const row of queryAll(doc, '[role="listitem"], [role="row"], li, article')) {
    const text = textOf(row);
    if (!/@[A-Za-z0-9_]{1,15}/.test(text) && !row.querySelector('a[href^="/"]')) continue;
    if (seen.has(row)) continue;
    seen.add(row);
    nodes.push(row);
  }
  return nodes;
}

export function detectChatLock(doc: Document, pageUrl: string): ChatLockState {
  if (!isMessagesPage(pageUrl)) {
    return { locked: false, reason: null };
  }

  const conversations = collectConversationNodes(doc);
  if (conversations.length > 0) {
    return { locked: false, reason: null };
  }

  const text = textOf(doc.body);
  const pinInput = doc.querySelector(
    'input[type="password"], input[autocomplete="one-time-code"], input[inputmode="numeric"][maxlength="4"], input[maxlength="6"]',
  );
  if (pinInput || LOCK_COPY.test(text)) {
    return { locked: true, reason: "pin" };
  }
  if (UNAVAILABLE_COPY.test(text)) {
    return { locked: true, reason: "unavailable" };
  }
  return { locked: false, reason: null };
}

function parseConversationIdentity(node: Element): {
  handle: string | null;
  name: string;
  conversationId: string | null;
  href: string | null;
} {
  const link =
    node.matches("a[href]") ? node : node.querySelector('a[href*="/messages/"], a[href*="/i/chat/"], a[href]');
  const href = link?.getAttribute("href") ?? node.getAttribute("href");
  const conversationId =
    node.getAttribute("data-conversation-id") ??
    conversationIdFromHref(href) ??
    conversationIdFromHref(node.querySelector('a[href*="/messages/"], a[href*="/i/chat/"]')?.getAttribute("href"));

  const userName = node.querySelector('[data-testid="User-Name"]') ?? node;
  let handle: string | null = null;
  let name = "";

  for (const candidate of queryAll(userName, "a[href]")) {
    const candidateHref = candidate.getAttribute("href") ?? "";
    if (conversationIdFromHref(candidateHref)) continue;
    const parsed = normalizeHandle(parseHandleHref(candidateHref));
    if (parsed && !isReservedPathSegment(parsed) && !handle) handle = parsed;
    const label = textOf(candidate);
    if (label && !label.startsWith("@") && !name) name = label;
  }

  if (!handle) {
    const atMatch = /@([A-Za-z0-9_]{1,15})/.exec(textOf(node));
    handle = normalizeHandle(atMatch?.[1] ?? null);
  }
  if (!name) {
    name = textOf(userName).split("@")[0]?.trim() || handle || "";
  }
  if (name.length > 80) {
    name = name.split("@")[0]?.trim() || handle || "";
  }

  return { handle, name, conversationId, href: href ?? null };
}

function parseUnreadCount(node: Element): number {
  const badge =
    node.querySelector('[data-testid="unreadBadge"], [data-testid="DM_UnreadBadge"], [aria-label*="unread"], [aria-label*="Unread"], [aria-label*="não lida"], [aria-label*="nao lida"]') ??
    null;
  if (badge) {
    const fromText = Number.parseInt(textOf(badge).replace(/\D+/g, ""), 10);
    if (Number.isFinite(fromText) && fromText > 0) return fromText;
    const fromLabel = Number.parseInt(
      (badge.getAttribute("aria-label") ?? "").replace(/\D+/g, ""),
      10,
    );
    if (Number.isFinite(fromLabel) && fromLabel > 0) return fromLabel;
    return 1;
  }

  const labeled = /(?:(\d+)\s+)?(?:unread|não lidas?|nao lidas?)/i.exec(
    `${node.getAttribute("aria-label") ?? ""} ${textOf(node)}`,
  );
  if (labeled) {
    const count = Number.parseInt(labeled[1] ?? "1", 10);
    return Number.isFinite(count) && count > 0 ? count : 1;
  }
  return 1;
}

function semanticPreviewText(node: Element, name: string, handle: string | null): string {
  const clone = node.cloneNode(true) as Element;
  for (const extra of queryAll(clone, "time, img, svg, button")) {
    extra.remove();
  }
  let text = textOf(clone);
  if (name) text = text.replace(name, " ");
  if (handle) {
    text = text.replace(new RegExp(`@?${handle}`, "ig"), " ");
  }
  return text.replace(/\s+/g, " ").trim();
}

function lastMessagePreview(
  node: Element,
  identity: { handle: string | null; name: string },
): { text: string; mediaOnly: boolean; fromOwnerHint: boolean } {
  const previewNode =
    node.querySelector(
      '[data-testid="tweetText"], [data-testid="messagePreview"], [data-testid="DM_ConversationPreview"]',
    ) ?? null;
  const hasMedia = Boolean(
    node.querySelector(
      '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="previewInterstitial"], img[alt*="Image"], img[alt*="Foto"]',
    ),
  );
  const raw =
    textOf(previewNode) ||
    (previewNode || hasMedia ? "" : semanticPreviewText(node, identity.name, identity.handle));
  const ownerMatch = /(?:^|\s)((?:you|você|voce)\s*:)/i.exec(raw);
  const fromOwnerHint = Boolean(ownerMatch) || OWNER_PREFIX.test(raw);
  const stripped = raw.replace(OWNER_PREFIX, "").replace(/(?:^|\s)(?:you|você|voce)\s*:/i, "").trim();
  if (!stripped || ((hasMedia || MEDIA_HINT.test(stripped)) && stripped.length < 40 && MEDIA_HINT.test(stripped))) {
    return { text: DM_MEDIA_FALLBACK, mediaOnly: true, fromOwnerHint };
  }
  if (!stripped && hasMedia) {
    return { text: DM_MEDIA_FALLBACK, mediaOnly: true, fromOwnerHint };
  }
  return { text: stripped, mediaOnly: false, fromOwnerHint };
}

function lastMessageFromOwner(node: Element, ownerHandle: string | null, previewFromOwner: boolean): boolean {
  if (previewFromOwner) return true;
  const sender = normalizeHandle(
    node.getAttribute("data-last-sender") ??
      node.querySelector("[data-last-sender]")?.getAttribute("data-last-sender"),
  );
  if (sender && ownerHandle && handlesEqual(sender, ownerHandle)) return true;
  const aria = node.getAttribute("aria-label") ?? "";
  if (/\b(you sent|você enviou|voce enviou)\b/i.test(aria)) return true;
  return false;
}

export function extractDirectMessages(
  doc: Document,
  pageUrl: string,
  ownerHandle: string | null,
): DmExtraction {
  const lock = detectChatLock(doc, pageUrl);
  if (!isMessagesPage(pageUrl) || lock.locked) {
    return { items: [], resolvedConversationIds: [], lock };
  }

  const items: CapturedItem[] = [];
  const resolvedConversationIds: string[] = [];
  const seen = new Set<string>();

  for (const node of collectConversationNodes(doc)) {
    const identity = parseConversationIdentity(node);
    if (!identity.handle || !identity.conversationId) continue;
    if (seen.has(identity.conversationId)) continue;
    seen.add(identity.conversationId);
    if (ownerHandle && handlesEqual(identity.handle, ownerHandle)) continue;

    const preview = lastMessagePreview(node, identity);
    const createdAt = node.querySelector("time")?.getAttribute("datetime") ?? "";
    const url = conversationUrl(identity.conversationId);

    if (lastMessageFromOwner(node, ownerHandle, preview.fromOwnerHint)) {
      resolvedConversationIds.push(identity.conversationId);
      continue;
    }

    items.push({
      type: "dm",
      authorHandle: identity.handle,
      authorName: identity.name || identity.handle,
      excerpt: preview.mediaOnly ? DM_MEDIA_FALLBACK : preview.text,
      tweetId: identity.conversationId,
      conversationId: identity.conversationId,
      inReplyToTweetId: null,
      url,
      createdAt,
      unreadCount: parseUnreadCount(node),
    });
  }

  return { items, resolvedConversationIds, lock };
}
