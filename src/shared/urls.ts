export const X_HOST_MATCHES = ["https://x.com/*", "https://twitter.com/*"] as const;

export function isXUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && (parsed.hostname === "x.com" || parsed.hostname === "twitter.com");
  } catch {
    return false;
  }
}

export function notificationsUrl(): string {
  return "https://x.com/notifications";
}

export function mentionsUrl(): string {
  return "https://x.com/notifications/mentions";
}

export function isNotificationsPath(pathname: string): boolean {
  const parts = pathname.split("/").filter(Boolean);
  return parts[0] === "notifications";
}

export function profileUrl(handle: string): string {
  return `https://x.com/${handle}`;
}

export function messagesUrl(): string {
  return "https://x.com/messages";
}

export function chatUrl(): string {
  return "https://x.com/i/chat";
}

export function conversationUrl(conversationId: string): string {
  return `https://x.com/messages/${conversationId}`;
}

export function statusUrl(handle: string, tweetId: string): string {
  return `https://x.com/${handle}/status/${tweetId}`;
}
