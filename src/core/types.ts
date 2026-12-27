export type ItemType = "reply" | "quote" | "dm";
export type ItemStatus = "pending" | "replied" | "ignored";
export type TypeFilter = "all" | ItemType;
export type QueueSort = "oldest" | "newest" | "author";

export const DM_MEDIA_FALLBACK = "Enviou mídia/anexo.";

export interface QueueItem {
  id: string;
  type: ItemType;
  status: ItemStatus;
  authorHandle: string;
  authorName: string;
  excerpt: string;
  tweetId: string;
  conversationId: string | null;
  inReplyToTweetId: string | null;
  url: string;
  createdAt: string;
  firstSeenAt: string;
  lastSeenAt: string;
  statusUpdatedAt: string | null;
  unreadCount: number | null;
}

export interface CapturedItem {
  type: ItemType;
  authorHandle: string;
  authorName: string;
  excerpt: string;
  tweetId: string;
  conversationId: string | null;
  inReplyToTweetId: string | null;
  url: string;
  createdAt: string;
  unreadCount: number | null;
}

export interface OwnerReplySignal {
  tweetId: string;
  inReplyToTweetId: string | null;
  inReplyToHandle: string | null;
  conversationId: string | null;
  createdAt: string | null;
}

export interface ProfilePost {
  tweetId: string;
  url: string;
  createdAt: string;
}

export interface CaptureResult {
  detectedHandle: string | null;
  pageUrl: string;
  items: CapturedItem[];
  ownerReplies: OwnerReplySignal[];
  interactedTweetIds: string[];
  capturedAt: string;
  chatLocked: boolean;
  chatLockReason: string | null;
  profilePosts: ProfilePost[];
  resolvedDmConversationIds: string[];
  oldestVisibleAt: string | null;
  newestVisibleAt: string | null;
  followingCreator: boolean | null;
}

export interface AccountState {
  handle: string;
  lastSyncAt: string | null;
  items: Record<string, QueueItem>;
}

export interface AppMeta {
  activeHandle: string | null;
  handleOverride: string | null;
  lastDetectedHandle: string | null;
  sessionLoggedIn: boolean | null;
  lastNotificationsSyncAt: string | null;
  followUnlocked: boolean;
  starUnlocked: boolean;
  gateUnlockedAt: string | null;
}

export interface QueueFilters {
  status: ItemStatus;
  type: TypeFilter;
  authorQuery: string;
  sort: QueueSort;
}

export interface StatusCounts {
  pending: number;
  replied: number;
  ignored: number;
}

export const META_STORAGE_KEY = "engaje:meta";

export function accountStorageKey(handle: string): string {
  return `engaje:account:${handle}`;
}

export function emptyAccountState(handle: string): AccountState {
  return {
    handle,
    lastSyncAt: null,
    items: {},
  };
}

export function emptyMeta(): AppMeta {
  return {
    activeHandle: null,
    handleOverride: null,
    lastDetectedHandle: null,
    sessionLoggedIn: null,
    lastNotificationsSyncAt: null,
    followUnlocked: false,
    starUnlocked: false,
    gateUnlockedAt: null,
  };
}

export function emptyCaptureResult(
  partial: Partial<CaptureResult> & Pick<CaptureResult, "pageUrl">,
): CaptureResult {
  return {
    detectedHandle: null,
    items: [],
    ownerReplies: [],
    interactedTweetIds: [],
    capturedAt: new Date().toISOString(),
    chatLocked: false,
    chatLockReason: null,
    profilePosts: [],
    resolvedDmConversationIds: [],
    oldestVisibleAt: null,
    newestVisibleAt: null,
    followingCreator: null,
    ...partial,
  };
}

export function isLegacyPureRepost(
  id: string,
  item: { type?: string | null } | null | undefined,
): boolean {
  return item?.type === "repost" || id.startsWith("repost:");
}

export function dropLegacyPureReposts(
  items: Record<string, QueueItem>,
): { items: Record<string, QueueItem>; removed: number } {
  const next: Record<string, QueueItem> = {};
  let removed = 0;
  for (const [id, item] of Object.entries(items)) {
    const storedType = (item as QueueItem & { type?: string }).type;
    if (!item || isLegacyPureRepost(id, { type: storedType })) {
      removed += 1;
      continue;
    }
    if (storedType !== "reply" && storedType !== "quote" && storedType !== "dm") {
      removed += 1;
      continue;
    }
    next[id] = normalizeQueueItem(item);
  }
  return { items: next, removed };
}

export function normalizeQueueItem(item: QueueItem): QueueItem {
  return {
    ...item,
    unreadCount: item.unreadCount ?? null,
  };
}
