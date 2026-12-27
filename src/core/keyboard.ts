import { TYPE_FILTERS } from "./panel";
import type { TypeFilter } from "./types";

export type QueueKeyAction =
  | { type: "move"; delta: 1 | -1 }
  | { type: "open" }
  | { type: "replied" }
  | { type: "ignored" }
  | { type: "undo" }
  | { type: "tab"; delta: 1 | -1 };

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  const tag = element.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (element.isContentEditable) return true;
  if (typeof element.closest === "function" && element.closest("[contenteditable='true']")) return true;
  return false;
}

export function queueKeyAction(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "target">,
  options: { blocked: boolean; toastVisible: boolean },
): QueueKeyAction | null {
  if (options.blocked) return null;
  if (isTypingTarget(event.target)) return null;
  if (event.altKey) return null;

  const key = event.key;
  if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === "z") {
    return options.toastVisible ? { type: "undo" } : null;
  }
  if (event.metaKey || event.ctrlKey) return null;

  if (key === "ArrowDown") return { type: "move", delta: 1 };
  if (key === "ArrowUp") return { type: "move", delta: -1 };
  if (key === "ArrowRight") return { type: "tab", delta: 1 };
  if (key === "ArrowLeft") return { type: "tab", delta: -1 };
  if (key === "Enter") return { type: "open" };
  if (key === "e" || key === "E") return { type: "replied" };
  if (key === "i" || key === "I") return { type: "ignored" };
  return null;
}

export function nextTypeFilter(current: TypeFilter, delta: 1 | -1): TypeFilter {
  const index = TYPE_FILTERS.indexOf(current);
  const next = (index + delta + TYPE_FILTERS.length) % TYPE_FILTERS.length;
  return TYPE_FILTERS[next] ?? "all";
}

export function moveFocusedIndex(current: number, length: number, delta: 1 | -1): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return Math.max(0, Math.min(length - 1, current + delta));
}
