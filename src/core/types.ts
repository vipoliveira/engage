export type ItemType = "reply" | "repost";
export type ItemStatus = "pending" | "replied" | "ignored";
export type TypeFilter = "all" | ItemType;
export type QueueSort = "oldest" | "newest" | "author";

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
}

export interface OwnerReplySignal {
  tweetId: string;
  inReplyToTweetId: string | null;
  inReplyToHandle: string | null;
  conversationId: string | null;
  createdAt: string | null;
}

export interface CaptureResult {
  detectedHandle: string | null;
  pageUrl: string;
  items: CapturedItem[];
  ownerReplies: OwnerReplySignal[];
  capturedAt: string;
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
  };
}
