/** @vitest-environment jsdom */

import { describe, expect, it } from "vitest";
import { findDmScrollContainer, scrollPage, scrollStepPx } from "../src/content/scroll";

function stubBox(
  element: HTMLElement,
  metrics: { clientHeight: number; scrollHeight: number; scrollTop?: number },
): void {
  let scrollTop = metrics.scrollTop ?? 0;
  Object.defineProperty(element, "clientHeight", { configurable: true, get: () => metrics.clientHeight });
  Object.defineProperty(element, "clientWidth", { configurable: true, get: () => 320 });
  Object.defineProperty(element, "scrollHeight", { configurable: true, get: () => metrics.scrollHeight });
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      const max = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
      scrollTop = Math.min(max, Math.max(0, value));
    },
  });
  element.scrollBy = ((...args: unknown[]) => {
    const top = typeof args[0] === "object" && args[0] !== null ? Number((args[0] as ScrollToOptions).top ?? 0) : Number(args[1] ?? 0);
    element.scrollTop += top;
  }) as typeof element.scrollBy;
}

function stubWindowScroll(options: {
  innerHeight: number;
  scrollHeight: number;
  scrollY?: number;
  movable: boolean;
}): { getScrollY: () => number } {
  let scrollY = options.scrollY ?? 0;
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => options.innerHeight });
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  Object.defineProperty(document.documentElement, "scrollHeight", {
    configurable: true,
    get: () => options.scrollHeight,
  });
  window.scrollBy = ((...args: unknown[]) => {
    if (!options.movable) return;
    const top = typeof args[0] === "object" && args[0] !== null ? Number((args[0] as ScrollToOptions).top ?? 0) : Number(args[1] ?? 0);
    const max = Math.max(0, options.scrollHeight - options.innerHeight);
    scrollY = Math.min(max, Math.max(0, scrollY + top));
  }) as typeof window.scrollBy;
  return { getScrollY: () => scrollY };
}

describe("page scroll helper", () => {
  it("uses the larger vertical scroll step", () => {
    expect(scrollStepPx(600)).toBe(700);
    expect(scrollStepPx(1000)).toBe(920);
  });

  it("scrolls the window on a notifications page and reports the window position", () => {
    document.body.innerHTML = `<main>${"<p>item</p>".repeat(20)}</main>`;
    const windowScroll = stubWindowScroll({ innerHeight: 800, scrollHeight: 4000, movable: true });

    const result = scrollPage(window, "https://x.com/notifications");
    expect(result.scrolled).toBe(true);
    expect(result.scrollY).toBe(scrollStepPx(800));
    expect(result.scrollY).toBe(windowScroll.getScrollY());
    expect(result.atBottom).toBe(false);
  });

  it("falls back to the DM list inner container when window scrolling does not advance", () => {
    document.body.innerHTML = `
      <div data-testid="dm-scroller" style="overflow-y: auto;">
        <div data-testid="conversation"><a href="/messages/111-222">Marina</a></div>
        <div data-testid="conversation"><a href="/messages/333-444">João</a></div>
      </div>
    `;
    stubWindowScroll({ innerHeight: 800, scrollHeight: 800, movable: false });
    const scroller = document.querySelector<HTMLElement>('[data-testid="dm-scroller"]');
    expect(scroller).not.toBeNull();
    stubBox(scroller!, { clientHeight: 400, scrollHeight: 1800, scrollTop: 0 });

    expect(findDmScrollContainer(document, window)).toBe(scroller);

    const result = scrollPage(window, "https://x.com/messages");
    expect(result.scrolled).toBe(true);
    expect(result.scrollY).toBe(scrollStepPx(800));
    expect(scroller!.scrollTop).toBe(scrollStepPx(800));
    expect(result.atBottom).toBe(false);
  });

  it("reports inner-container bottom after the DM list is fully scrolled", () => {
    document.body.innerHTML = `
      <div data-testid="dm-scroller" style="overflow-y: scroll;">
        <div data-testid="conversation"><a href="/messages/111-222">Marina</a></div>
      </div>
    `;
    stubWindowScroll({ innerHeight: 800, scrollHeight: 800, movable: false });
    const scroller = document.querySelector<HTMLElement>('[data-testid="dm-scroller"]');
    stubBox(scroller!, { clientHeight: 400, scrollHeight: 900, scrollTop: 480 });

    const result = scrollPage(window, "https://x.com/messages");
    expect(result.scrolled).toBe(true);
    expect(scroller!.scrollTop).toBe(500);
    expect(result.atBottom).toBe(true);
    expect(result.scrollY).toBe(500);
  });

  it("falls back to the inner chat container on /i/chat without conversation testids", () => {
    document.body.innerHTML = `
      <div data-chat-scroller style="overflow-y: auto;">
        <a href="/i/chat/111-222">Marina</a>
        <a href="/i/chat/333-444">João</a>
      </div>
    `;
    stubWindowScroll({ innerHeight: 800, scrollHeight: 800, movable: false });
    const scroller = document.querySelector<HTMLElement>("[data-chat-scroller]");
    expect(scroller).not.toBeNull();
    stubBox(scroller!, { clientHeight: 400, scrollHeight: 1800, scrollTop: 0 });

    expect(findDmScrollContainer(document, window)).toBe(scroller);

    const result = scrollPage(window, "https://x.com/i/chat");
    expect(result.scrolled).toBe(true);
    expect(result.scrollY).toBe(scrollStepPx(800));
    expect(scroller!.scrollTop).toBe(scrollStepPx(800));
  });
});
