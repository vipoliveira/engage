import { describe, expect, it } from "vitest";
import {
  GATE_COPY,
  GATE_FOLLOW_PENDING_NOTE,
  GATE_STAR_INVITE,
  GATE_TITLE,
  GATE_VERIFY_CTA,
  applyOwnerBypass,
  gateSnapshot,
  isGateUnlocked,
} from "../src/core/gate";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { META_STORAGE_KEY, emptyMeta } from "../src/core/types";

describe("free unlock gate", () => {
  it("asks only for the follow and presents the star as optional", () => {
    expect(GATE_TITLE).toBe("Desbloqueie o Engage grátis");
    expect(GATE_COPY).toBe("Um passo rápido para liberar a fila completa sem custo de API.");
    expect(GATE_STAR_INVITE).toBe("Opcional: apoiar com uma estrela no GitHub");
    expect(GATE_VERIFY_CTA).toBe("Verificar e liberar");
    expect(GATE_FOLLOW_PENDING_NOTE).toContain("@vipoliveiraxyz");
    expect(GATE_FOLLOW_PENDING_NOTE).not.toMatch(/estrela|star|github/i);
  });

  it("starts locked for accounts other than the owner", () => {
    const meta = emptyMeta();
    expect(isGateUnlocked(meta, "outra_conta")).toBe(false);
    expect(isGateUnlocked(meta, null)).toBe(false);
    expect(gateSnapshot(meta, "outra_conta")).toMatchObject({
      followUnlocked: false,
      starUnlocked: false,
      unlocked: false,
    });
  });

  it("bypasses the gate for the owner handle vipoliveiraxyz", () => {
    const meta = emptyMeta();
    expect(isGateUnlocked(meta, "vipoliveiraxyz")).toBe(true);
    expect(isGateUnlocked(meta, "@VipOliveiraXYZ")).toBe(true);
    expect(gateSnapshot(meta, "vipoliveiraxyz").ownerBypass).toBe(true);
  });

  it("unlocks and persists with the follow alone, without the GitHub star", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.markFollowUnlocked("2026-12-27T12:00:00.000Z");
    const meta = await store.getMeta();
    expect(meta.followUnlocked).toBe(true);
    expect(meta.starUnlocked).toBe(false);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T12:00:00.000Z");
    expect(isGateUnlocked(meta, "outra_conta")).toBe(true);
  });

  it("stays locked with the GitHub star alone", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.markStarUnlocked();
    const meta = await store.getMeta();
    expect(meta.starUnlocked).toBe(true);
    expect(meta.followUnlocked).toBe(false);
    expect(meta.gateUnlockedAt).toBeNull();
    expect(isGateUnlocked(meta, "outra_conta")).toBe(false);
  });

  it("releases state stored by the old two-step gate when only the star was missing", async () => {
    const adapter = new MemoryStorageAdapter();
    await adapter.set(META_STORAGE_KEY, { ...emptyMeta(), followUnlocked: true, starUnlocked: false });
    const meta = await new AccountStore(adapter).getMeta();
    expect(meta.gateUnlockedAt).toBeNull();
    expect(isGateUnlocked(meta, "outra_conta")).toBe(true);
  });

  it("keeps the first gateUnlockedAt after later follow and star checks", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.markFollowUnlocked("2026-12-27T12:00:00.000Z");
    await store.markStarUnlocked();
    await store.markFollowUnlocked("2026-12-27T13:00:00.000Z");
    const meta = await store.getMeta();
    expect(meta.gateUnlockedAt).toBe("2026-12-27T12:00:00.000Z");
    expect(isGateUnlocked(meta, "outra_conta")).toBe(true);
  });

  it("persists the owner bypass without inventing a star", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    await store.setDetectedHandle("vipoliveiraxyz");
    const meta = await store.persistOwnerBypass("vipoliveiraxyz", "2026-12-27T12:00:00.000Z");
    expect(meta.followUnlocked).toBe(true);
    expect(meta.starUnlocked).toBe(false);
    expect(meta.gateUnlockedAt).toBe("2026-12-27T12:00:00.000Z");
    expect(applyOwnerBypass(emptyMeta(), "outra_conta", "2026-12-27T12:00:00.000Z").followUnlocked).toBe(false);
  });
});
