import { describe, expect, it } from "vitest";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { mergeCapture } from "../src/core/triage";
import { accountStorageKey } from "../src/core/types";
import { captureResult, replyItem } from "./helpers";

describe("account isolation", () => {
  it("keeps queue state namespaced per normalized handle", async () => {
    const adapter = new MemoryStorageAdapter();
    const store = new AccountStore(adapter);

    const vip = mergeCapture(
      await store.getAccount("@VipOliveiraXYZ"),
      captureResult({ items: [replyItem()] }),
    );
    await store.saveAccount(vip);

    const other = mergeCapture(
      await store.getAccount("outra_conta"),
      captureResult({
        items: [
          replyItem({
            authorHandle: "visitante",
            tweetId: "555",
            url: "https://x.com/visitante/status/555",
          }),
        ],
      }),
    );
    await store.saveAccount(other);

    const loadedVip = await store.getAccount("vipoliveiraxyz");
    const loadedOther = await store.getAccount("outra_conta");

    expect(Object.keys(loadedVip.items)).toEqual(["reply:1900000000000000001"]);
    expect(Object.keys(loadedOther.items)).toEqual(["reply:555"]);
    expect(adapter.keys()).toEqual(
      expect.arrayContaining([
        accountStorageKey("vipoliveiraxyz"),
        accountStorageKey("outra_conta"),
      ]),
    );
    expect(loadedVip.items["reply:555"]).toBeUndefined();
    expect(loadedOther.items["reply:1900000000000000001"]).toBeUndefined();
  });

  it("resolves the active handle from override before detection", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.setDetectedHandle("vipoliveiraxyz");
    await store.setHandleOverride("conta_piloto");
    expect(await store.resolveActiveHandle()).toBe("conta_piloto");
  });

  it("stores followUnlocked, starUnlocked, and gateUnlockedAt on meta", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    expect((await store.getMeta()).followUnlocked).toBe(false);
    await store.markFollowUnlocked("2026-12-27T15:00:00.000Z");
    expect((await store.getMeta()).followUnlocked).toBe(true);
    expect((await store.getMeta()).gateUnlockedAt).toBeNull();
    await store.markStarUnlocked("2026-12-27T15:01:00.000Z");
    const meta = await store.getMeta();
    expect(meta.starUnlocked).toBe(true);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T15:01:00.000Z");
  });
});
