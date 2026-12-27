/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { detectFollowingCreator, isCreatorProfileUrl } from "../src/extractors/follow";
import { captureFromDocument } from "../src/extractors/capture";

function docFrom(html: string, url: string): Document {
  return new JSDOM(html, { url }).window.document;
}

describe("semantic follow detection on the creator profile", () => {
  it("accepts only the vipoliveiraxyz profile URL", () => {
    expect(isCreatorProfileUrl("https://x.com/vipoliveiraxyz")).toBe(true);
    expect(isCreatorProfileUrl("https://twitter.com/vipoliveiraxyz")).toBe(true);
    expect(isCreatorProfileUrl("https://x.com/outra_conta")).toBe(false);
    expect(isCreatorProfileUrl("https://x.com/vipoliveiraxyz/status/1")).toBe(false);
  });

  it("detects English Following without data-testid", () => {
    const doc = docFrom(
      `<main><div data-testid="primaryColumn"><button aria-label="Following @vipoliveiraxyz">Following</button></div></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(doc, "https://x.com/vipoliveiraxyz")).toBe(true);
  });

  it("detects PT-BR Seguindo and Deixar de seguir @vipoliveiraxyz", () => {
    const seguindo = docFrom(
      `<main><button>Seguindo</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(seguindo, "https://x.com/vipoliveiraxyz")).toBe(true);

    const deixar = docFrom(
      `<main><div role="button" aria-label="Deixar de seguir @vipoliveiraxyz">Seguindo</div></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(deixar, "https://x.com/vipoliveiraxyz")).toBe(true);
  });

  it("keeps a legacy unfollow test id as a fallback on the creator profile", () => {
    const doc = docFrom(
      `<main><button data-testid="12345-unfollow">Following</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(doc, "https://x.com/vipoliveiraxyz")).toBe(true);
  });

  it("does not treat Follow / Seguir as unlocked", () => {
    const follow = docFrom(
      `<main><button aria-label="Follow @vipoliveiraxyz">Follow</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(follow, "https://x.com/vipoliveiraxyz")).toBe(false);

    const seguir = docFrom(
      `<main><button>Seguir</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(seguir, "https://x.com/vipoliveiraxyz")).toBe(false);
  });

  it("ignores Following buttons on another profile or inside a tweet", () => {
    const other = docFrom(
      `<main><button aria-label="Following @outra_conta">Following</button></main>`,
      "https://x.com/outra_conta",
    );
    expect(detectFollowingCreator(other, "https://x.com/outra_conta")).toBeNull();

    const tweet = docFrom(
      `<main><article><button>Following</button></article><button>Seguir</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    expect(detectFollowingCreator(tweet, "https://x.com/vipoliveiraxyz")).toBe(false);
  });

  it("includes followingCreator on capture results from the creator profile", () => {
    const doc = docFrom(
      `<main><button aria-label="Unfollow @vipoliveiraxyz">Following</button></main>`,
      "https://x.com/vipoliveiraxyz",
    );
    const result = captureFromDocument(doc, "https://x.com/vipoliveiraxyz", "2026-12-27T12:00:00.000Z");
    expect(result.followingCreator).toBe(true);
  });
});
