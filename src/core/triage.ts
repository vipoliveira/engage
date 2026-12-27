import { handlesEqual, normalizeHandle } from "./handles";
import { itemIdFor, replyItemId } from "./ids";
import type {
  AccountState,
  CaptureResult,
  CapturedItem,
  OwnerReplySignal,
  QueueItem,
} from "./types";
import { DM_MEDIA_FALLBACK, dropLegacyPureReposts } from "./types";

function isSelfAuthored(authorHandle: string, ownerHandle: string): boolean {
  return handlesEqual(authorHandle, ownerHandle);
}

function normalizeExcerpt(item: CapturedItem): string {
  if (item.type === "dm" && !item.excerpt.trim()) return DM_MEDIA_FALLBACK;
  return item.excerpt;
}

function mergeExisting(existing: QueueItem, incoming: CapturedItem, nowIso: string): QueueItem {
  const incomingCreated = Date.parse(incoming.createdAt) || 0;
  const statusUpdated = existing.statusUpdatedAt ? Date.parse(existing.statusUpdatedAt) || 0 : 0;
  const reopenDm =
    existing.type === "dm" &&
    existing.status === "replied" &&
    incomingCreated > 0 &&
    incomingCreated > statusUpdated;

  return {
    ...existing,
    authorName: incoming.authorName || existing.authorName,
    excerpt: normalizeExcerpt(incoming) || existing.excerpt,
    url: incoming.url || existing.url,
    conversationId: incoming.conversationId ?? existing.conversationId,
    inReplyToTweetId: incoming.inReplyToTweetId ?? existing.inReplyToTweetId,
    createdAt: incoming.createdAt || existing.createdAt,
    lastSeenAt: nowIso,
    unreadCount: incoming.unreadCount ?? existing.unreadCount,
    status: reopenDm ? "pending" : existing.status,
    statusUpdatedAt: reopenDm ? nowIso : existing.statusUpdatedAt,
  };
}

function createPendingItem(incoming: CapturedItem, nowIso: string): QueueItem {
  const authorHandle = normalizeHandle(incoming.authorHandle) ?? incoming.authorHandle.toLowerCase();
  return {
    id: itemIdFor({ ...incoming, authorHandle }),
    type: incoming.type,
    status: "pending",
    authorHandle,
    authorName: incoming.authorName,
    excerpt: normalizeExcerpt(incoming),
    tweetId: incoming.tweetId,
    conversationId: incoming.conversationId,
    inReplyToTweetId: incoming.inReplyToTweetId,
    url: incoming.url,
    createdAt: incoming.createdAt || nowIso,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    statusUpdatedAt: null,
    unreadCount: incoming.unreadCount,
  };
}

function isNumericTweetId(value: string | null | undefined): value is string {
  return Boolean(value && /^\d+$/.test(value));
}

function ownerReplyIsStrictlyNewer(item: QueueItem, reply: OwnerReplySignal): boolean | null {
  if (isNumericTweetId(reply.tweetId) && isNumericTweetId(item.tweetId)) {
    return BigInt(reply.tweetId) > BigInt(item.tweetId);
  }

  const replyMs = reply.createdAt ? Date.parse(reply.createdAt) : Number.NaN;
  const itemMs = item.createdAt ? Date.parse(item.createdAt) : Number.NaN;
  if (!Number.isNaN(replyMs) && !Number.isNaN(itemMs)) {
    return replyMs > itemMs;
  }

  return null;
}

function isolatedOwnerReplyResolvesItem(
  item: QueueItem,
  reply: OwnerReplySignal,
  pendingItems: QueueItem[],
): boolean {
  if (item.type !== "reply" && item.type !== "quote") return false;
  if (reply.inReplyToTweetId || reply.conversationId) return false;
  if (!reply.inReplyToHandle || !handlesEqual(reply.inReplyToHandle, item.authorHandle)) {
    return false;
  }
  if (ownerReplyIsStrictlyNewer(item, reply) !== true) return false;

  const candidates = pendingItems.filter(
    (pending) =>
      (pending.type === "reply" || pending.type === "quote") &&
      pending.status === "pending" &&
      handlesEqual(pending.authorHandle, reply.inReplyToHandle) &&
      ownerReplyIsStrictlyNewer(pending, reply) === true,
  );
  return candidates.length === 1 && candidates[0]?.id === item.id;
}

export function ownerReplyResolvesItem(
  item: QueueItem,
  reply: OwnerReplySignal,
  pendingItems: QueueItem[] = [],
): boolean {
  if (item.type === "dm") return false;

  const explicitTarget = Boolean(reply.inReplyToTweetId && reply.inReplyToTweetId === item.tweetId);
  if (explicitTarget) {
    return true;
  }

  if (ownerReplyIsStrictlyNewer(item, reply) !== true) {
    return false;
  }

  if (
    (item.type === "reply" || item.type === "quote") &&
    reply.conversationId &&
    reply.conversationId === item.tweetId
  ) {
    return true;
  }

  if (
    reply.conversationId &&
    item.conversationId &&
    reply.conversationId === item.conversationId &&
    reply.inReplyToHandle &&
    handlesEqual(reply.inReplyToHandle, item.authorHandle)
  ) {
    return true;
  }

  if (
    item.type === "quote" &&
    reply.inReplyToTweetId &&
    reply.inReplyToTweetId === item.tweetId
  ) {
    return true;
  }

  return isolatedOwnerReplyResolvesItem(item, reply, pendingItems);
}

export function applyOwnerReplies(
  items: Record<string, QueueItem>,
  ownerReplies: OwnerReplySignal[],
  nowIso: string,
): Record<string, QueueItem> {
  if (ownerReplies.length === 0) return items;

  const next: Record<string, QueueItem> = { ...items };
  const pendingItems = Object.values(next).filter((item) => item.status === "pending");
  for (const item of Object.values(next)) {
    if (item.status !== "pending") continue;
    const matched = ownerReplies.some((reply) => ownerReplyResolvesItem(item, reply, pendingItems));
    if (!matched) continue;
    next[item.id] = {
      ...item,
      status: "replied",
      statusUpdatedAt: nowIso,
    };
  }
  return next;
}

export function applyInteractedTweets(
  items: Record<string, QueueItem>,
  interactedTweetIds: string[],
  nowIso: string,
): Record<string, QueueItem> {
  if (interactedTweetIds.length === 0) return items;

  const interacted = new Set(interactedTweetIds);
  const next: Record<string, QueueItem> = { ...items };
  for (const item of Object.values(next)) {
    if (item.status !== "pending") continue;
    if (item.type === "dm") continue;
    if (!interacted.has(item.tweetId)) continue;
    next[item.id] = {
      ...item,
      status: "replied",
      statusUpdatedAt: nowIso,
    };
  }
  return next;
}

export function applyResolvedDms(
  items: Record<string, QueueItem>,
  conversationIds: string[],
  nowIso: string,
): Record<string, QueueItem> {
  if (conversationIds.length === 0) return items;
  const resolved = new Set(conversationIds);
  const next: Record<string, QueueItem> = { ...items };
  for (const item of Object.values(next)) {
    if (item.type !== "dm" || item.status !== "pending") continue;
    const conversationId = item.conversationId ?? item.tweetId;
    if (!resolved.has(conversationId)) continue;
    next[item.id] = {
      ...item,
      status: "replied",
      statusUpdatedAt: nowIso,
    };
  }
  return next;
}

export function mergeCapture(
  state: AccountState,
  capture: CaptureResult,
  nowIso = capture.capturedAt,
): AccountState {
  const owner = normalizeHandle(state.handle);
  if (!owner) {
    throw new Error("Handle da conta inválido");
  }

  const items: Record<string, QueueItem> = {
    ...dropLegacyPureReposts(state.items).items,
  };
  const interactedTweetIds = capture.interactedTweetIds ?? [];
  const interacted = new Set(interactedTweetIds);

  for (const incoming of capture.items) {
    if ((incoming as { type?: string }).type === "repost") continue;
    if (!incoming.tweetId && incoming.type !== "dm") continue;
    if (incoming.type === "dm" && !(incoming.conversationId || incoming.tweetId)) continue;
    if (isSelfAuthored(incoming.authorHandle, owner)) continue;

    const authorHandle = normalizeHandle(incoming.authorHandle);
    if (!authorHandle) continue;

    const normalizedIncoming: CapturedItem = {
      ...incoming,
      authorHandle,
      unreadCount: incoming.unreadCount ?? (incoming.type === "dm" ? 1 : null),
    };
    const id = itemIdFor(normalizedIncoming);
    if (normalizedIncoming.type === "quote") {
      const legacyReplyId = replyItemId(normalizedIncoming.tweetId);
      const legacyReply = items[legacyReplyId];
      if (legacyReply && !items[id]) {
        items[id] = {
          ...legacyReply,
          id,
          type: "quote",
        };
      }
      delete items[legacyReplyId];
    }
    const existing = items[id];
    if (normalizedIncoming.type !== "dm" && interacted.has(normalizedIncoming.tweetId)) {
      if (!existing) continue;
      const merged = mergeExisting(existing, normalizedIncoming, nowIso);
      items[id] =
        merged.status === "pending"
          ? { ...merged, status: "replied", statusUpdatedAt: nowIso }
          : merged;
      continue;
    }
    items[id] = existing
      ? mergeExisting(existing, normalizedIncoming, nowIso)
      : createPendingItem(normalizedIncoming, nowIso);
  }

  const withInteractions = applyInteractedTweets(items, interactedTweetIds, nowIso);
  const withReplies = applyOwnerReplies(withInteractions, capture.ownerReplies, nowIso);
  return {
    handle: owner,
    lastSyncAt: nowIso,
    items: applyResolvedDms(withReplies, capture.resolvedDmConversationIds ?? [], nowIso),
  };
}

export function setItemStatus(
  state: AccountState,
  itemId: string,
  status: QueueItem["status"],
  nowIso: string,
): AccountState {
  const existing = state.items[itemId];
  if (!existing) return state;
  return {
    ...state,
    items: {
      ...state.items,
      [itemId]: {
        ...existing,
        status,
        statusUpdatedAt: nowIso,
      },
    },
  };
}
