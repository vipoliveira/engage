/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import { captureFromDocument } from "../src/extractors/capture";
import { detectChatLock, extractDirectMessages } from "../src/extractors/dm";
import { parseXPage } from "../src/extractors/page";
import { captureResult, dmItem, loadFixture } from "./helpers";

describe("DM page parsing", () => {
  it("recognizes messages and X Chat URLs", () => {
    expect(parseXPage("https://x.com/messages").kind).toBe("messages");
    expect(parseXPage("https://x.com/messages/111-222").conversationId).toBe("111-222");
    expect(parseXPage("https://x.com/i/chat").kind).toBe("messages");
    expect(parseXPage("https://x.com/i/chat/111-222").conversationId).toBe("111-222");
    expect(parseXPage("https://x.com/vipoliveiraxyz").kind).toBe("profile");
  });
});

describe("DM DOM extraction", () => {
  it("extracts unreplied conversations, media-only previews, and owner-last resolutions", () => {
    const doc = loadFixture("messages-inbox.html");
    const extracted = extractDirectMessages(doc, "https://x.com/messages", "vipoliveiraxyz");

    expect(extracted.lock.locked).toBe(false);
    expect(extracted.items.map((item) => item.conversationId).sort()).toEqual(["111-222", "555-666"]);
    expect(extracted.resolvedConversationIds).toEqual(["333-444"]);

    const marina = extracted.items.find((item) => item.authorHandle === "marina_leitora");
    expect(marina).toMatchObject({
      type: "dm",
      excerpt: "Consegue olhar o rascunho ainda hoje?",
      unreadCount: 2,
      url: "https://x.com/messages/111-222",
    });

    const media = extracted.items.find((item) => item.authorHandle === "ana_comment");
    expect(media?.excerpt).toBe("Enviou mídia/anexo.");
  });

  it("records a PIN lock without throwing", () => {
    const doc = loadFixture("messages-pin.html");
    expect(detectChatLock(doc, "https://x.com/messages")).toEqual({ locked: true, reason: "pin" });

    const capture = captureFromDocument(doc, "https://x.com/messages", "2026-12-27T12:00:00.000Z");
    expect(capture.chatLocked).toBe(true);
    expect(capture.items).toEqual([]);
    expect(capture.detectedHandle).toBe("vipoliveiraxyz");
  });

  it("extracts /i/chat conversations semantically without data-testid=conversation", () => {
    const doc = loadFixture("chat-inbox-no-testid.html");
    expect(doc.querySelector('[data-testid="conversation"]')).toBeNull();

    const extracted = extractDirectMessages(doc, "https://x.com/i/chat", "vipoliveiraxyz");
    expect(extracted.lock.locked).toBe(false);
    expect(extracted.items.map((item) => item.conversationId)).toEqual(["111-222"]);
    expect(extracted.resolvedConversationIds).toEqual(["333-444"]);
    expect(extracted.items[0]).toEqual(
      expect.objectContaining({
        type: "dm",
        authorHandle: "marina_leitora",
        excerpt: expect.stringContaining("rascunho"),
      }),
    );
  });

  it("records an unavailable X Chat state as a non-blocking lock", () => {
    const doc = loadFixture("messages-locked.html");
    const capture = captureFromDocument(doc, "https://x.com/i/chat", "2026-12-27T12:00:00.000Z");
    expect(capture.chatLocked).toBe(true);
    expect(capture.chatLockReason).toBe("unavailable");
    expect(capture.items).toEqual([]);
  });
});

describe("DM triage", () => {
  it("deduplicates DMs by conversation id and keeps unread counts", () => {
    const first = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({
        pageUrl: "https://x.com/messages",
        items: [dmItem({ unreadCount: 2 })],
      }),
    );
    const second = mergeCapture(
      first,
      captureResult({
        pageUrl: "https://x.com/messages",
        items: [dmItem({ excerpt: "Ainda preciso do ok.", unreadCount: 3 })],
        capturedAt: "2026-12-27T09:00:00.000Z",
      }),
    );

    expect(Object.keys(second.items)).toEqual(["dm:111-222"]);
    expect(second.items["dm:111-222"]?.excerpt).toBe("Ainda preciso do ok.");
    expect(second.items["dm:111-222"]?.unreadCount).toBe(3);
    expect(second.items["dm:111-222"]?.status).toBe("pending");
  });

  it("marks a pending DM as replied when the owner sent the latest message", () => {
    const pending = mergeCapture(
      emptyAccountState("vipoliveiraxyz"),
      captureResult({ items: [dmItem()] }),
    );
    const resolved = mergeCapture(
      pending,
      captureResult({
        items: [],
        resolvedDmConversationIds: ["111-222"],
        capturedAt: "2026-12-27T10:00:00.000Z",
      }),
    );
    expect(resolved.items["dm:111-222"]?.status).toBe("replied");
  });
});
