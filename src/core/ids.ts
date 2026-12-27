import type { CapturedItem, ItemType } from "./types";

export function replyItemId(tweetId: string): string {
  return `reply:${tweetId}`;
}

export function quoteItemId(tweetId: string): string {
  return `quote:${tweetId}`;
}

export function dmItemId(conversationId: string): string {
  return `dm:${conversationId}`;
}

export function itemIdFor(
  item: Pick<CapturedItem, "type" | "authorHandle" | "tweetId" | "conversationId">,
): string {
  if (item.type === "reply") return replyItemId(item.tweetId);
  if (item.type === "quote") return quoteItemId(item.tweetId);
  return dmItemId(item.conversationId || item.tweetId || item.authorHandle);
}

export function parseItemId(
  id: string,
): { type: ItemType; tweetId: string; authorHandle?: string; conversationId?: string } | null {
  const reply = /^reply:(\d+)$/.exec(id);
  if (reply?.[1]) {
    return { type: "reply", tweetId: reply[1] };
  }
  const quote = /^quote:(\d+)$/.exec(id);
  if (quote?.[1]) {
    return { type: "quote", tweetId: quote[1] };
  }
  const dm = /^dm:(.+)$/.exec(id);
  if (dm?.[1]) {
    return { type: "dm", tweetId: dm[1], conversationId: dm[1] };
  }
  return null;
}
