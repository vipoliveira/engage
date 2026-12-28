/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GATE_STAR_INVITE, GATE_STAR_THANKS } from "../src/core/gate";
import { emptyMeta } from "../src/core/types";
import type { PanelState } from "../src/shared/messages";

function lockedPanel(starUnlocked: boolean): PanelState {
  return {
    meta: emptyMeta(),
    activeHandle: "outra_conta",
    lastSyncAt: null,
    items: [],
    pendingCount: 0,
    xTabOpen: true,
    loggedIn: true,
    lastNotificationsSyncAt: null,
    missingHandle: false,
    followUnlocked: false,
    starUnlocked,
    gateUnlocked: false,
    gateUnlockedAt: null,
  };
}

async function renderGate(starUnlocked: boolean) {
  const sendMessage = vi.fn(async (_message: { type: string }) => lockedPanel(starUnlocked));
  vi.stubGlobal("chrome", {
    runtime: { sendMessage, onMessage: { addListener: vi.fn() } },
    storage: { onChanged: { addListener: vi.fn() } },
  });
  await import("../src/sidepanel/main");
  await vi.waitFor(() => expect(document.querySelector("#verify-gate")).not.toBeNull());
  return sendMessage;
}

describe("side panel unlock gate", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = `<div id="app"></div>`;
  });

  it("shows the follow as the only step and the star as a separate optional shortcut", async () => {
    const sendMessage = await renderGate(false);
    const steps = document.querySelectorAll(".eg-step");
    expect(steps).toHaveLength(1);
    expect(steps[0]?.textContent).toContain("@vipoliveiraxyz");
    expect(document.querySelector(".eg-footer .status")?.textContent).toBe("0 de 1 concluído");

    const invite = document.querySelector<HTMLButtonElement>("#open-repo");
    expect(invite?.closest(".eg-steps")).toBeNull();
    expect(invite?.textContent?.trim()).toBe(GATE_STAR_INVITE);
    invite?.click();
    expect(sendMessage).toHaveBeenCalledWith({ type: "OPEN_ENGAGE_REPO" });
  });

  it("keeps the gate and progress unchanged when only the star is detected", async () => {
    await renderGate(true);
    expect(document.querySelector("#open-repo")).toBeNull();
    expect(document.querySelector(".eg-unlock")?.textContent).toContain(GATE_STAR_THANKS);
    expect(document.querySelector(".eg-footer .status")?.textContent).toBe("0 de 1 concluído");
  });
});
