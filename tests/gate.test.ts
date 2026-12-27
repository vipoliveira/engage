import { describe, expect, it } from "vitest";
import {
  applyFollowUnlock,
  applyOwnerBypass,
  applyStarUnlock,
  gateSnapshot,
  isGateUnlocked,
} from "../src/core/gate";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { emptyMeta } from "../src/core/types";

describe("free unlock gate", () => {
  it("starts locked until both steps are complete", () => {
    const meta = emptyMeta();
    expect(isGateUnlocked(meta, "outra_conta")).toBe(false);
    expect(gateSnapshot(meta, "outra_conta")).toMatchObject({
      followUnlocked: false,
      starUnlocked: false,
      unlocked: false,
    });
  });

  it("bypasses both steps for the owner handle vipoliveiraxyz", () => {
    const meta = emptyMeta();
    expect(isGateUnlocked(meta, "vipoliveiraxyz")).toBe(true);
    expect(isGateUnlocked(meta, "@VipOliveiraXYZ")).toBe(true);
    expect(gateSnapshot(meta, "vipoliveiraxyz").ownerBypass).toBe(true);
  });

  it("persists each step independently and unlocks only when both pass", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.markFollowUnlocked("2026-12-27T12:00:00.000Z");
    let meta = await store.getMeta();
    expect(meta.followUnlocked).toBe(true);
    expect(meta.starUnlocked).toBe(false);
    expect(meta.gateUnlockedAt).toBeNull();
    expect(isGateUnlocked(meta, "outra_conta")).toBe(false);

    await store.markStarUnlocked("2026-12-27T12:01:00.000Z");
    meta = await store.getMeta();
    expect(meta.followUnlocked).toBe(true);
    expect(meta.starUnlocked).toBe(true);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T12:01:00.000Z");
    expect(isGateUnlocked(meta, "outra_conta")).toBe(true);
  });

  it("never locks again after gateUnlockedAt is stored", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.markFollowUnlocked("2026-12-27T12:00:00.000Z");
    await store.markStarUnlocked("2026-12-27T12:01:00.000Z");
    const meta = await store.getMeta();
    const later = applyFollowUnlock(applyStarUnlock(meta, "2026-12-27T13:00:00.000Z"), "2026-12-27T13:00:00.000Z");
    expect(later.gateUnlockedAt).toBe("2026-12-27T12:01:00.000Z");
    expect(isGateUnlocked(later, "outra_conta")).toBe(true);
  });

  it("persists the owner bypass so Vinicius is never blocked", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.setDetectedHandle("vipoliveiraxyz");
    const meta = await store.persistOwnerBypass("vipoliveiraxyz", "2026-12-27T12:00:00.000Z");
    expect(meta.followUnlocked).toBe(true);
    expect(meta.starUnlocked).toBe(true);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T12:00:00.000Z");
    expect(applyOwnerBypass(emptyMeta(), "outra_conta", "2026-12-27T12:00:00.000Z").followUnlocked).toBe(false);
  });
});
