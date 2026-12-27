import { GATE_CREATOR_HANDLE } from "../core/gate";
import { handlesEqual } from "../core/handles";
import { parseXPage } from "./page";
import { queryAll, textOf } from "./dom";

const FOLLOWING_TEXT = /^(seguindo|following)$/i;
const FOLLOW_TEXT = /^(seguir|follow)$/i;

function ariaOf(element: Element): string {
  return `${element.getAttribute("aria-label") ?? ""} ${element.getAttribute("title") ?? ""}`.trim();
}

function isCreatorAria(aria: string): boolean {
  const value = aria.toLowerCase();
  return (
    value.includes(`seguindo @${GATE_CREATOR_HANDLE}`) ||
    value.includes(`following @${GATE_CREATOR_HANDLE}`) ||
    value.includes(`deixar de seguir @${GATE_CREATOR_HANDLE}`) ||
    value.includes(`unfollow @${GATE_CREATOR_HANDLE}`)
  );
}

function isFollowAriaForCreator(aria: string): boolean {
  const value = aria.toLowerCase();
  return (
    value.includes(`seguir @${GATE_CREATOR_HANDLE}`) ||
    value.includes(`follow @${GATE_CREATOR_HANDLE}`)
  );
}

function isInsideTweet(element: Element): boolean {
  return Boolean(element.closest("article, [data-testid='tweet']"));
}

function isSidebarRegion(element: Element): boolean {
  const region = element.closest("aside, [aria-label*='Who to follow'], [aria-label*='Quem seguir']");
  return Boolean(region);
}

function isProfileHeaderControl(element: Element): boolean {
  if (isInsideTweet(element) || isSidebarRegion(element)) return false;
  if (element.closest("[data-testid='placementTracking']")) return true;
  if (element.closest("[data-testid='UserProfileHeader_Items']")) return true;
  const header = element.closest("[data-testid='primaryColumn']") ?? element.closest("main") ?? element.ownerDocument.body;
  return Boolean(header?.contains(element));
}

export function isCreatorProfileUrl(pageUrl: string): boolean {
  try {
    const url = new URL(pageUrl);
    if (url.protocol !== "https:") return false;
    if (url.hostname !== "x.com" && url.hostname !== "twitter.com") return false;
  } catch {
    return false;
  }
  const page = parseXPage(pageUrl);
  return page.kind === "profile" && handlesEqual(page.handle, GATE_CREATOR_HANDLE);
}

export function detectFollowingCreator(doc: Document, pageUrl: string): boolean | null {
  if (!isCreatorProfileUrl(pageUrl)) return null;

  const controls = queryAll(doc, "button, [role='button']");
  let sawFollow = false;

  for (const control of controls) {
    const aria = ariaOf(control);
    const text = textOf(control);
    const testId = control.getAttribute("data-testid") ?? "";

    if (isCreatorAria(aria)) return true;

    if (testId.endsWith("-unfollow") && isProfileHeaderControl(control)) {
      return true;
    }

    if (FOLLOWING_TEXT.test(text) && isProfileHeaderControl(control)) {
      return true;
    }

    if ((FOLLOW_TEXT.test(text) || isFollowAriaForCreator(aria) || testId.endsWith("-follow")) && isProfileHeaderControl(control)) {
      sawFollow = true;
    }
  }

  return sawFollow ? false : false;
}
