export function textOf(node: Element | null | undefined): string {
  return node?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

export function queryAll(root: ParentNode, selector: string): Element[] {
  return Array.from(root.querySelectorAll(selector));
}

export function closestAttr(element: Element, selector: string, attr: string): string | null {
  const match = element.closest(selector);
  return match?.getAttribute(attr) ?? null;
}

const STATUS_PATH = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:\/|$)/;
const STATUS_HREF = /\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/;

export function parseStatusHref(href: string | null | undefined): { handle: string; tweetId: string } | null {
  if (!href) return null;

  try {
    const url = href.startsWith("http") ? new URL(href) : new URL(href, "https://x.com");
    const match = STATUS_PATH.exec(url.pathname);
    if (match?.[1] && match[2]) {
      return { handle: match[1].toLowerCase(), tweetId: match[2] };
    }
  } catch {
    // Fall through to the regex matcher for non-URL hrefs.
  }

  const match = STATUS_HREF.exec(href);
  if (!match?.[1] || !match[2]) return null;
  return { handle: match[1].toLowerCase(), tweetId: match[2] };
}

export function canonicalStatusHref(handle: string, tweetId: string): string {
  return `/${handle}/status/${tweetId}`;
}

export function parseHandleHref(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const url = href.startsWith("http") ? new URL(href) : new URL(href, "https://x.com");
    const segment = url.pathname.split("/").filter(Boolean)[0];
    if (!segment) return null;
    if (!/^[A-Za-z0-9_]{1,15}$/.test(segment)) return null;
    return segment.toLowerCase();
  } catch {
    return null;
  }
}

export function absoluteXUrl(href: string): string {
  if (href.startsWith("http")) return href;
  return `https://x.com${href.startsWith("/") ? href : `/${href}`}`;
}
