/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { emptyAccountState } from "../src/core/types";
import { mergeCapture } from "../src/core/triage";
import { captureFromDocument } from "../src/extractors/capture";
import { detectLoggedInHandle } from "../src/extractors/handle";
import { loadFixture } from "./helpers";

describe("DOM extraction", () => {
  it("detects the logged-in handle from the X chrome", () => {
    const doc = loadFixture("chrome-shell.html");
    expect(detectLoggedInHandle(doc)).toBe("vipoliveiraxyz");
  });

  it("extracts replies from notifications and skips the owner self-reply", () => {
    const doc = loadFixture("notifications-replies.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.detectedHandle).toBe("vipoliveiraxyz");
    expect(result.items.map((item) => item.tweetId).sort()).toEqual([
      "1900000000000000001",
      "1900000000000000002",
    ]);
    expect(result.items.every((item) => item.type === "reply")).toBe(true);
    expect(result.items.find((item) => item.authorHandle === "marina_leitora")?.excerpt).toContain(
      "lançamento",
    );

    const mentions = captureFromDocument(
      doc,
      "https://x.com/notifications/mentions",
      "2026-12-22T12:00:00.000Z",
    );
    expect(mentions.items).toHaveLength(2);
  });

  it("extracts reposts from social context and notification cells", () => {
    const doc = loadFixture("notifications-reposts.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/notifications",
      "2026-12-22T12:00:00.000Z",
    );

    const reposts = result.items.filter((item) => item.type === "repost");
    expect(reposts.map((item) => `${item.authorHandle}:${item.tweetId}`).sort()).toEqual([
      "carla_repost:1900000000000000100",
      "pedro_share:1900000000000000102",
    ]);
  });

  it("extracts thread comments and owner replies from a status page", () => {
    const doc = loadFixture("status-thread.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz/status/1900000000000000200",
      "2026-12-22T12:00:00.000Z",
    );

    expect(result.items.map((item) => item.authorHandle).sort()).toEqual([
      "ana_comment",
      "bruno_comment",
    ]);
    expect(result.ownerReplies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tweetId: "1900000000000000202",
          inReplyToHandle: "ana_comment",
          conversationId: "1900000000000000200",
        }),
      ]),
    );

    const state = mergeCapture(emptyAccountState("vipoliveiraxyz"), result);
    expect(state.items["reply:1900000000000000201"]?.status).toBe("replied");
    expect(state.items["reply:1900000000000000203"]?.status).toBe("pending");
  });

  it("collects recent owner posts from the profile timeline", () => {
    const doc = loadFixture("profile-posts.html");
    const result = captureFromDocument(
      doc,
      "https://x.com/vipoliveiraxyz",
      "2026-12-27T12:00:00.000Z",
    );
    expect(result.profilePosts.map((post) => post.tweetId)).toEqual([
      "1900000000000000200",
      "1900000000000000300",
    ]);
  });
});
