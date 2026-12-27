const HANDLE_PATTERN = /^[a-z0-9_]{1,15}$/;

export function normalizeHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^@+/, "").toLowerCase();
  if (!HANDLE_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function displayHandle(handle: string): string {
  const normalized = normalizeHandle(handle);
  return normalized ? `@${normalized}` : handle;
}

export function handlesEqual(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizeHandle(a);
  const right = normalizeHandle(b);
  return left !== null && left === right;
}

export function isReservedPathSegment(segment: string): boolean {
  const reserved = new Set([
    "home",
    "explore",
    "notifications",
    "messages",
    "i",
    "search",
    "settings",
    "compose",
    "intent",
    "login",
    "logout",
    "signup",
    "tos",
    "privacy",
    "hashtag",
  ]);
  return reserved.has(segment.toLowerCase());
}
