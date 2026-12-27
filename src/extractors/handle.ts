import { isReservedPathSegment, normalizeHandle } from "../core/handles";
import { parseHandleHref, queryAll, textOf } from "./dom";

function handleFromText(value: string): string | null {
  const match = /@([A-Za-z0-9_]{1,15})/.exec(value);
  return normalizeHandle(match?.[1] ?? null);
}

export function detectLoggedInHandle(doc: Document): string | null {
  const profileLink = doc.querySelector<HTMLAnchorElement>(
    'a[data-testid="AppTabBar_Profile_Link"]',
  );
  const fromProfile = normalizeHandle(parseHandleHref(profileLink?.getAttribute("href")));
  if (fromProfile && !isReservedPathSegment(fromProfile)) return fromProfile;

  const switcher = doc.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
  if (switcher) {
    const fromSwitcher = handleFromText(textOf(switcher));
    if (fromSwitcher) return fromSwitcher;
    const nestedLink = switcher.querySelector("a[href]");
    const fromNested = normalizeHandle(parseHandleHref(nestedLink?.getAttribute("href")));
    if (fromNested && !isReservedPathSegment(fromNested)) return fromNested;
  }

  const accountLinks = queryAll(doc, 'a[href^="/"][role="link"]');
  for (const link of accountLinks) {
    const testId = link.getAttribute("data-testid") ?? "";
    if (testId.includes("Profile") || testId.includes("AccountSwitcher")) {
      const handle = normalizeHandle(parseHandleHref(link.getAttribute("href")));
      if (handle && !isReservedPathSegment(handle)) return handle;
    }
  }

  const headerHandle = doc.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] span');
  return handleFromText(textOf(headerHandle));
}
