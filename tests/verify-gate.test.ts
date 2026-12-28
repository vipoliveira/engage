import { beforeEach, describe, expect, it, vi } from "vitest";
import { GATE_FOLLOW_PENDING_NOTE } from "../src/core/gate";
import { META_STORAGE_KEY, emptyMeta, type AppMeta } from "../src/core/types";
import type { ExtensionMessage, GateVerifyResponse } from "../src/shared/messages";
import { captureResult } from "./helpers";

const PROFILE_URL = "https://x.com/vipoliveiraxyz";

type RuntimeListener = (
  message: ExtensionMessage,
  sender: unknown,
  sendResponse: (response: GateVerifyResponse) => void,
) => boolean;

async function verifyGateWith(options: { meta: Partial<AppMeta>; following: boolean }) {
  const data: Record<string, unknown> = {
    [META_STORAGE_KEY]: { ...emptyMeta(), lastDetectedHandle: "outra_conta", ...options.meta },
  };
  const profileTab = { id: 7, url: PROFILE_URL, status: "complete" };
  let listener: RuntimeListener | undefined;
  const event = { addListener: vi.fn() };
  const sendMessage = vi.fn(async () =>
    captureResult({ items: [], pageUrl: PROFILE_URL, followingCreator: options.following }),
  );
  const create = vi.fn(async () => profileTab);
  const query = vi.fn(async (_filter: { url: string[] }) => [profileTab]);

  vi.stubGlobal("chrome", {
    runtime: {
      onInstalled: event,
      onStartup: event,
      onMessage: { addListener: (next: RuntimeListener) => (listener = next) },
    },
    storage: {
      onChanged: event,
      local: {
        get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
        set: async (values: Record<string, unknown>) => void Object.assign(data, structuredClone(values)),
      },
    },
    tabs: { query, create, sendMessage },
  });

  await import("../src/background/service-worker");
  const response = await new Promise<GateVerifyResponse>((resolve) => {
    listener?.({ type: "VERIFY_GATE" }, {}, resolve);
  });
  const queriedUrls = query.mock.calls.flatMap(([filter]) => filter.url);
  return { response, sendMessage, create, queriedUrls };
}

describe("VERIFY_GATE", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("unlocks once the follow is confirmed and never looks for GitHub", async () => {
    const { response, create, queriedUrls } = await verifyGateWith({ meta: {}, following: true });
    expect(response).toMatchObject({ gateUnlocked: true, starUnlocked: false, note: null });
    expect(response.state?.gateUnlockedAt).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    expect(queriedUrls.some((url) => url.includes("github.com"))).toBe(false);
  });

  it("stays locked without the follow, even with the star, and asks only for the follow", async () => {
    const { response } = await verifyGateWith({ meta: { starUnlocked: true }, following: false });
    expect(response).toMatchObject({
      gateUnlocked: false,
      starUnlocked: true,
      note: GATE_FOLLOW_PENDING_NOTE,
    });
  });

  it("lets the owner in without checking any tab", async () => {
    const { response, sendMessage } = await verifyGateWith({
      meta: { lastDetectedHandle: "vipoliveiraxyz" },
      following: false,
    });
    expect(response).toMatchObject({ gateUnlocked: true, note: null });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
