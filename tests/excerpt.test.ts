/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import {
  EXCERPT_LESS_LABEL,
  EXCERPT_MORE_LABEL,
  excerptOverflows,
  excerptToggleView,
  syncExcerptToggle,
  syncExcerptToggles,
} from "../src/sidepanel/excerpt";

function metrics(scrollHeight: number, clientHeight: number): Pick<HTMLElement, "scrollHeight" | "clientHeight"> {
  return { scrollHeight, clientHeight };
}

describe("queue excerpt clamp helpers", () => {
  it("detects overflow only when the clamped box is shorter than the full text", () => {
    expect(excerptOverflows(metrics(58, 58))).toBe(false);
    expect(excerptOverflows(metrics(59, 58))).toBe(false);
    expect(excerptOverflows(metrics(80, 58))).toBe(true);
  });

  it("hides the toggle on short cards and labels expand or collapse from overflow state", () => {
    expect(excerptToggleView(false, false)).toEqual({
      hidden: true,
      expanded: false,
      label: EXCERPT_MORE_LABEL,
    });
    expect(excerptToggleView(false, true)).toEqual({
      hidden: false,
      expanded: false,
      label: EXCERPT_MORE_LABEL,
    });
    expect(excerptToggleView(true, false)).toEqual({
      hidden: false,
      expanded: true,
      label: EXCERPT_LESS_LABEL,
    });
  });

  it("syncs clamp class, hidden state, and aria-expanded on a card toggle", () => {
    const text = document.createElement("div");
    text.className = "eg-text is-clamp";
    Object.defineProperty(text, "clientHeight", { configurable: true, get: () => 58 });
    Object.defineProperty(text, "scrollHeight", { configurable: true, get: () => 120 });
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.hidden = true;

    syncExcerptToggle(text, toggle, false);
    expect(text.classList.contains("is-clamp")).toBe(true);
    expect(toggle.hidden).toBe(false);
    expect(toggle.textContent).toBe("Ver mais");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.type).toBe("button");

    syncExcerptToggle(text, toggle, true);
    expect(text.classList.contains("is-clamp")).toBe(false);
    expect(toggle.hidden).toBe(false);
    expect(toggle.textContent).toBe("Ver menos");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps Ver mais hidden when a clamped card does not overflow", () => {
    document.body.innerHTML = `
      <article class="eg-item" data-id="reply:short">
        <div class="eg-text is-clamp">oi</div>
        <button type="button" data-action="excerpt" hidden>Ver mais</button>
      </article>
    `;
    const text = document.querySelector<HTMLElement>(".eg-text");
    if (!text) throw new Error("missing excerpt");
    Object.defineProperty(text, "clientHeight", { configurable: true, get: () => 40 });
    Object.defineProperty(text, "scrollHeight", { configurable: true, get: () => 40 });

    syncExcerptToggles(document, new Set());
    const toggle = document.querySelector<HTMLButtonElement>("[data-action='excerpt']");
    expect(toggle?.hidden).toBe(true);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  });
});
