import { GATE_REPO_NAME, GATE_REPO_OWNER } from "../core/gate";
import { queryAll, textOf } from "./dom";

function attrBlob(element: Element): string {
  return `${element.getAttribute("aria-label") ?? ""} ${element.getAttribute("title") ?? ""} ${element.getAttribute("data-ga-click") ?? ""}`.trim();
}

function isExplicitlyHidden(element: Element): boolean {
  if (element.hasAttribute("hidden")) return true;
  if (element.getAttribute("aria-hidden") === "true") return true;
  const style = element.getAttribute("style") ?? "";
  if (/display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style)) return true;

  const starred = element.closest(".starred");
  if (starred && !starred.classList.contains("on") && !starred.hasAttribute("open")) {
    const unstarredSibling = starred.parentElement?.querySelector(".unstarred");
    if (unstarredSibling) return true;
  }

  const unstarred = element.closest(".unstarred");
  if (unstarred && !unstarred.classList.contains("on") && starredContainerPresent(unstarred)) {
    return true;
  }

  const view = element.ownerDocument.defaultView;
  if (view) {
    try {
      const computed = view.getComputedStyle(element);
      if (computed.display === "none" || computed.visibility === "hidden") return true;
    } catch {
      // jsdom may not compute layout; fall through to attribute checks.
    }
  }

  return false;
}

function starredContainerPresent(unstarred: Element): boolean {
  return Boolean(unstarred.parentElement?.querySelector(".starred"));
}

export function isEngageRepoUrl(pageUrl: string): boolean {
  try {
    const url = new URL(pageUrl);
    if (url.protocol !== "https:" || url.hostname !== "github.com") return false;
    const parts = url.pathname.split("/").filter(Boolean);
    return parts[0] === GATE_REPO_OWNER && parts[1] === GATE_REPO_NAME;
  } catch {
    return false;
  }
}

export function detectRepoStarred(doc: Document, pageUrl: string): boolean | null {
  if (!isEngageRepoUrl(pageUrl)) return null;

  const controls = queryAll(doc, "button, a, [role='button'], summary");
  for (const control of controls) {
    if (isExplicitlyHidden(control)) continue;

    const blob = attrBlob(control).toLowerCase();
    const text = textOf(control).replace(/\s+/g, " ").trim().toLowerCase();
    const pressed = control.getAttribute("aria-pressed");

    if (blob.includes("unstar this repository") || /\bunstar\b/.test(blob)) {
      return true;
    }

    if (pressed === "true" && (blob.includes("star") || text.includes("star"))) {
      return true;
    }

    if (text === "starred" || text.startsWith("starred ")) {
      return true;
    }
  }

  const starredOn = doc.querySelector(".starred.on, .starred[open]");
  if (starredOn && !isExplicitlyHidden(starredOn)) {
    const label = `${attrBlob(starredOn)} ${textOf(starredOn)}`.toLowerCase();
    if (label.includes("unstar") || label.includes("starred")) return true;
  }

  return false;
}
