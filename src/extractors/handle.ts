import { isReservedPathSegment, normalizeHandle } from "../core/handles";
import { parseHandleHref, queryAll, textOf } from "./dom";

function handleFromText(value: string): string | null {
  const match = /@([A-Za-z0-9_]{1,15})/.exec(value);
  return usableHandle(match?.[1] ?? null);
}

function usableHandle(raw: string | null | undefined): string | null {
  const handle = normalizeHandle(raw);
  if (!handle || isReservedPathSegment(handle)) return null;
  return handle;
}

function handleFromProfileHref(href: string | null | undefined): string | null {
  return usableHandle(parseHandleHref(href));
}

function handleFromAriaProfile(doc: Document): string | null {
  for (const selector of ['a[aria-label="Perfil"]', 'a[aria-label="Profile"]']) {
    for (const link of queryAll(doc, selector)) {
      const handle = handleFromProfileHref(link.getAttribute("href"));
      if (handle) return handle;
    }
  }
  return null;
}

function handleFromChromeRegions(doc: Document): string | null {
  const regions = [doc.querySelector("nav"), doc.querySelector("aside"), doc.querySelector("header")].filter(
    (node): node is HTMLElement => node !== null,
  );

  for (const region of regions) {
    for (const link of queryAll(region, "a[href]")) {
      const fromText = handleFromText(textOf(link));
      if (fromText) return fromText;
    }
  }

  for (const region of regions) {
    for (const link of queryAll(region, "a[href]")) {
      const href = link.getAttribute("href") ?? "";
      if (/\/status\//.test(href)) continue;
      const handle = handleFromProfileHref(href);
      if (handle) return handle;
    }
  }

  return null;
}

export function detectLoggedInHandle(doc: Document): string | null {
  const profileLink = doc.querySelector<HTMLAnchorElement>(
    'a[data-testid="AppTabBar_Profile_Link"]',
  );
  const fromProfile = handleFromProfileHref(profileLink?.getAttribute("href"));
  if (fromProfile) return fromProfile;

  const switcher = doc.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
  if (switcher) {
    const fromSwitcher = handleFromText(textOf(switcher));
    if (fromSwitcher) return fromSwitcher;
    const nestedLink = switcher.querySelector("a[href]");
    const fromNested = handleFromProfileHref(nestedLink?.getAttribute("href"));
    if (fromNested) return fromNested;
  }

  const accountLinks = queryAll(doc, 'a[href^="/"][role="link"]');
  for (const link of accountLinks) {
    const testId = link.getAttribute("data-testid") ?? "";
    if (testId.includes("Profile") || testId.includes("AccountSwitcher")) {
      const handle = handleFromProfileHref(link.getAttribute("href"));
      if (handle) return handle;
    }
  }

  const headerHandle = doc.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] span');
  const fromHeader = handleFromText(textOf(headerHandle));
  if (fromHeader) return fromHeader;

  return handleFromAriaProfile(doc) ?? handleFromChromeRegions(doc);
}
