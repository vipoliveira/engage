import { normalizeHandle } from "./handles";
import type { CapturedItem, ItemType } from "./types";

export function replyItemId(tweetId: string): string {
  return `reply:${tweetId}`;
}

export function repostItemId(authorHandle: string, tweetId: string): string {
  const handle = normalizeHandle(authorHandle) ?? authorHandle.toLowerCase();
  return `repost:${handle}:${tweetId}`;
}

export function dmItemId(conversationId: string): string {
  return `dm:${conversationId}`;
}

export function itemIdFor(
  item: Pick<CapturedItem, "type" | "authorHandle" | "tweetId" | "conversationId">,
): string {
  if (item.type === "reply") return replyItemId(item.tweetId);
  if (item.type === "repost") return repostItemId(item.authorHandle, item.tweetId);
  return dmItemId(item.conversationId || item.tweetId || item.authorHandle);
}

export function parseItemId(
  id: string,
): { type: ItemType; tweetId: string; authorHandle?: string; conversationId?: string } | null {
  const reply = /^reply:(\d+)$/.exec(id);
  if (reply?.[1]) {
    return { type: "reply", tweetId: reply[1] };
  }
  const repost = /^repost:([a-z0-9_]{1,15}):(\d+)$/.exec(id);
  if (repost?.[1] && repost[2]) {
    return { type: "repost", authorHandle: repost[1], tweetId: repost[2] };
  }
  const dm = /^dm:(.+)$/.exec(id);
  if (dm?.[1]) {
    return { type: "dm", tweetId: dm[1], conversationId: dm[1] };
  }
  return null;
}
