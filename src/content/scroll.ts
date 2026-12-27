import { isMessagesPage } from "../extractors/page";
import type { ScrollPageResponse } from "../shared/messages";

const BOTTOM_GAP_PX = 48;

export function scrollStepPx(innerHeight: number): number {
  return Math.max(700, Math.floor(innerHeight * 0.92));
}

function overflowYOf(element: HTMLElement, view: Window): string {
  return view.getComputedStyle(element).overflowY;
}

function isVisibleElement(element: HTMLElement, view: Window): boolean {
  const style = view.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (element.clientHeight > 0 || element.clientWidth > 0) return true;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isScrollableY(element: HTMLElement, view: Window): boolean {
  const overflowY = overflowYOf(element, view);
  if (overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") return false;
  return element.scrollHeight > element.clientHeight + 1;
}

function conversationListNodes(doc: Document): Element[] {
  const explicit = [
    ...doc.querySelectorAll(
      '[data-testid="conversation"], [data-testid="DM_Conversation"], [data-testid="chat-conversation"]',
    ),
  ];
  if (explicit.length > 0) return explicit;
  return [...doc.querySelectorAll('a[href*="/messages/"], a[href*="/i/chat/"]')];
}

export function findDmScrollContainer(doc: Document, view: Window = doc.defaultView ?? window): HTMLElement | null {
  for (const node of conversationListNodes(doc)) {
    let current: HTMLElement | null = node.parentElement;
    while (current) {
      if (isScrollableY(current, view) && isVisibleElement(current, view)) return current;
      current = current.parentElement;
    }
  }

  const candidates = [...doc.querySelectorAll<HTMLElement>("*")].filter(
    (element) => isScrollableY(element, view) && isVisibleElement(element, view),
  );
  candidates.sort((left, right) => right.scrollHeight - left.scrollHeight);
  return candidates[0] ?? null;
}

function windowAtBottom(view: Window): boolean {
  return view.innerHeight + view.scrollY >= view.document.documentElement.scrollHeight - BOTTOM_GAP_PX;
}

function elementAtBottom(element: HTMLElement): boolean {
  return element.scrollTop + element.clientHeight >= element.scrollHeight - BOTTOM_GAP_PX;
}

function applyScroll(target: Window | HTMLElement, delta: number): void {
  if ("scrollBy" in target && typeof target.scrollBy === "function") {
    target.scrollBy(0, delta);
    return;
  }
  if (target instanceof HTMLElement) {
    target.scrollTop += delta;
  }
}

export function scrollPage(
  view: Window = window,
  pageUrl: string = view.location.href,
): ScrollPageResponse {
  const delta = scrollStepPx(view.innerHeight);
  const beforeWindow = view.scrollY;
  applyScroll(view, delta);
  const windowMoved = view.scrollY !== beforeWindow;

  if (windowMoved || !isMessagesPage(pageUrl)) {
    return {
      atBottom: windowAtBottom(view),
      scrolled: windowMoved,
      scrollY: view.scrollY,
    };
  }

  const container = findDmScrollContainer(view.document, view);
  if (!container) {
    return {
      atBottom: windowAtBottom(view),
      scrolled: false,
      scrollY: view.scrollY,
    };
  }

  const beforeInner = container.scrollTop;
  applyScroll(container, delta);
  return {
    atBottom: elementAtBottom(container),
    scrolled: container.scrollTop !== beforeInner,
    scrollY: container.scrollTop,
  };
}
