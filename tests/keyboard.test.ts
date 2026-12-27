/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { isTypingTarget, moveFocusedIndex, nextTypeFilter, queueKeyAction } from "../src/core/keyboard";

function key(partial: Partial<KeyboardEvent> & { key: string; target?: EventTarget | null }): KeyboardEvent {
  return {
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    target: document.body,
    ...partial,
  } as KeyboardEvent;
}

describe("queue keyboard shortcuts", () => {
  it("maps arrows, Enter, E, and I to queue actions", () => {
    expect(queueKeyAction(key({ key: "ArrowDown" }), { blocked: false, toastVisible: false })).toEqual({
      type: "move",
      delta: 1,
    });
    expect(queueKeyAction(key({ key: "ArrowUp" }), { blocked: false, toastVisible: false })).toEqual({
      type: "move",
      delta: -1,
    });
    expect(queueKeyAction(key({ key: "Enter" }), { blocked: false, toastVisible: false })).toEqual({ type: "open" });
    expect(queueKeyAction(key({ key: "e" }), { blocked: false, toastVisible: false })).toEqual({ type: "replied" });
    expect(queueKeyAction(key({ key: "I" }), { blocked: false, toastVisible: false })).toEqual({ type: "ignored" });
  });

  it("ignores shortcuts when an input is focused", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    expect(isTypingTarget(input)).toBe(true);
    expect(queueKeyAction(key({ key: "e", target: input }), { blocked: false, toastVisible: false })).toBeNull();
    expect(queueKeyAction(key({ key: "ArrowDown", target: input }), { blocked: false, toastVisible: false })).toBeNull();
    input.remove();
  });

  it("ignores shortcuts while the follow gate or handle prompt is blocking", () => {
    expect(queueKeyAction(key({ key: "Enter" }), { blocked: true, toastVisible: false })).toBeNull();
  });

  it("moves focus and cycles tabs", () => {
    expect(moveFocusedIndex(-1, 3, 1)).toBe(0);
    expect(moveFocusedIndex(0, 3, 1)).toBe(1);
    expect(moveFocusedIndex(2, 3, 1)).toBe(2);
    expect(nextTypeFilter("all", 1)).toBe("reply");
    expect(nextTypeFilter("all", -1)).toBe("dm");
  });
});
