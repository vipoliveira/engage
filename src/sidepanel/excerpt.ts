export const EXCERPT_CLAMP_CLASS = "is-clamp";
export const EXCERPT_MORE_LABEL = "Ver mais";
export const EXCERPT_LESS_LABEL = "Ver menos";
export const EXCERPT_OVERFLOW_SLACK_PX = 1;

export function excerptOverflows(
  element: Pick<HTMLElement, "scrollHeight" | "clientHeight">,
): boolean {
  return element.scrollHeight - element.clientHeight > EXCERPT_OVERFLOW_SLACK_PX;
}

export function excerptToggleView(
  expanded: boolean,
  overflows: boolean,
): { hidden: boolean; expanded: boolean; label: string } {
  if (expanded) {
    return { hidden: false, expanded: true, label: EXCERPT_LESS_LABEL };
  }
  return {
    hidden: !overflows,
    expanded: false,
    label: EXCERPT_MORE_LABEL,
  };
}

export function applyExcerptClamp(text: HTMLElement, expanded: boolean): void {
  text.classList.toggle(EXCERPT_CLAMP_CLASS, !expanded);
}

export function syncExcerptToggle(
  text: HTMLElement,
  toggle: HTMLButtonElement,
  expanded: boolean,
): void {
  applyExcerptClamp(text, expanded);
  const overflows = expanded ? true : excerptOverflows(text);
  const view = excerptToggleView(expanded, overflows);
  toggle.hidden = view.hidden;
  toggle.textContent = view.label;
  toggle.setAttribute("aria-expanded", view.expanded ? "true" : "false");
}

export function syncExcerptToggles(root: ParentNode, expandedIds: ReadonlySet<string>): void {
  root.querySelectorAll<HTMLElement>(".eg-item").forEach((card) => {
    const itemId = card.dataset.id;
    const text = card.querySelector<HTMLElement>(".eg-text");
    const toggle = card.querySelector<HTMLButtonElement>("[data-action='excerpt']");
    if (!itemId || !text || !toggle) return;
    syncExcerptToggle(text, toggle, expandedIds.has(itemId));
  });
}
