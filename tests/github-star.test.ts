/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { detectRepoStarred, isEngageRepoUrl } from "../src/extractors/github-star";

function docFrom(html: string, url = "https://github.com/vipoliveira/engage"): Document {
  return new JSDOM(html, { url }).window.document;
}

describe("GitHub star DOM detection", () => {
  it("accepts only the Engage repository URL", () => {
    expect(isEngageRepoUrl("https://github.com/vipoliveira/engage")).toBe(true);
    expect(isEngageRepoUrl("https://github.com/vipoliveira/engage/issues")).toBe(true);
    expect(isEngageRepoUrl("https://github.com/vipoliveira/other")).toBe(false);
    expect(isEngageRepoUrl("https://github.com/other/engage")).toBe(false);
  });

  it("detects a visible Unstar this repository control", () => {
    const doc = docFrom(`
      <button aria-label="Unstar this repository (1)" title="Unstar this repository">Starred</button>
    `);
    expect(detectRepoStarred(doc, "https://github.com/vipoliveira/engage")).toBe(true);
  });

  it("reads GitHub's dual starred/unstarred containers and ignores the hidden toggle", () => {
    const unstarred = docFrom(`
      <div class="starring-container">
        <div class="starred" hidden>
          <button aria-label="Unstar this repository">Starred</button>
        </div>
        <div class="unstarred on">
          <button aria-label="Star this repository">Star</button>
        </div>
      </div>
    `);
    expect(detectRepoStarred(unstarred, "https://github.com/vipoliveira/engage")).toBe(false);

    const starred = docFrom(`
      <div class="starring-container">
        <div class="starred on">
          <button aria-label="Unstar this repository" data-ga-click="Repository, click unstar">Starred</button>
        </div>
        <div class="unstarred" hidden>
          <button aria-label="Star this repository">Star</button>
        </div>
      </div>
    `);
    expect(detectRepoStarred(starred, "https://github.com/vipoliveira/engage")).toBe(true);
  });

  it("treats aria-pressed Starred as unlocked and a plain Star button as locked", () => {
    const pressed = docFrom(`<button data-testid="star-button" aria-pressed="true">Starred</button>`);
    expect(detectRepoStarred(pressed, "https://github.com/vipoliveira/engage")).toBe(true);

    const idle = docFrom(`<button data-testid="star-button" aria-pressed="false">Star</button>`);
    expect(detectRepoStarred(idle, "https://github.com/vipoliveira/engage")).toBe(false);
  });

  it("returns null outside the Engage repository page", () => {
    const doc = docFrom(`<button aria-label="Unstar this repository">Starred</button>`, "https://github.com/vipoliveira/other");
    expect(detectRepoStarred(doc, "https://github.com/vipoliveira/other")).toBeNull();
  });
});
