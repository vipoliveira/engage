import { handlesEqual, normalizeHandle } from "./handles";
import type { AppMeta } from "./types";

export const GATE_CREATOR_HANDLE = "vipoliveiraxyz";
export const GATE_CREATOR_PROFILE_URL = "https://x.com/vipoliveiraxyz";
export const GATE_REPO_OWNER = "vipoliveira";
export const GATE_REPO_NAME = "engage";
export const GATE_REPO_URL = "https://github.com/vipoliveira/engage";
export const GATE_REPO_HOST_MATCH = "https://github.com/vipoliveira/engage*";

export const GATE_TITLE = "Desbloqueie o Engage grátis";
export const GATE_COPY =
  "Dois passos rápidos para liberar a fila completa sem custo de API.";
export const GATE_FOLLOW_STEP = "Seguir @vipoliveiraxyz no X";
export const GATE_STAR_STEP = "Dar star em vipoliveira/engage";
export const GATE_FOLLOW_SUB = "Perfil oficial no X";
export const GATE_STAR_SUB = "Repositório oficial no GitHub";
export const GATE_FOLLOW_CTA = "Abrir perfil";
export const GATE_STAR_CTA = "Abrir GitHub";
export const GATE_VERIFY_CTA = "Verificar e liberar";
export const GATE_TRUST_NOTE = "Sem senha nem chave. Tudo roda na sua sessão do Chrome.";
export const GATE_PLAN_PILL = "Grátis";
export const GATE_FOOTER_REPO = "vipoliveira/engage";
export const GATE_DONE_LABEL = "Concluído";
export const GATE_VERIFY_PENDING_NOTE =
  "Ainda não confirmamos os dois passos. Abra o perfil e o repositório, conclua e verifique de novo.";
export const GATE_FOLLOW_PENDING_NOTE =
  "Ainda não vimos o follow em @vipoliveiraxyz. Abra o perfil, toque em Seguir e verifique de novo.";
export const GATE_STAR_PENDING_NOTE =
  "Ainda não vimos a estrela em vipoliveira/engage. Abra o repositório, toque em Star e verifique de novo.";

export type GateStep = "follow" | "star";

export interface GateSnapshot {
  followUnlocked: boolean;
  starUnlocked: boolean;
  gateUnlockedAt: string | null;
  ownerBypass: boolean;
  unlocked: boolean;
}

export function isOwnerHandle(handle: string | null | undefined): boolean {
  return handlesEqual(handle, GATE_CREATOR_HANDLE);
}

export function gateSnapshot(meta: AppMeta, activeHandle: string | null): GateSnapshot {
  const ownerBypass = isOwnerHandle(activeHandle);
  const persisted = Boolean(meta.gateUnlockedAt) && meta.followUnlocked && meta.starUnlocked;
  const followUnlocked = ownerBypass || meta.followUnlocked || persisted;
  const starUnlocked = ownerBypass || meta.starUnlocked || persisted;
  const unlocked = ownerBypass || persisted || (followUnlocked && starUnlocked);
  return {
    followUnlocked,
    starUnlocked,
    gateUnlockedAt: meta.gateUnlockedAt,
    ownerBypass,
    unlocked,
  };
}

export function isGateUnlocked(meta: AppMeta, activeHandle: string | null): boolean {
  return gateSnapshot(meta, activeHandle).unlocked;
}

export function nextIncompleteStep(snapshot: GateSnapshot): GateStep | null {
  if (!snapshot.followUnlocked) return "follow";
  if (!snapshot.starUnlocked) return "star";
  return null;
}

export function applyFollowUnlock(meta: AppMeta, nowIso: string): AppMeta {
  const next: AppMeta = {
    ...meta,
    followUnlocked: true,
  };
  return completeGateIfReady(next, nowIso);
}

export function applyStarUnlock(meta: AppMeta, nowIso: string): AppMeta {
  const next: AppMeta = {
    ...meta,
    starUnlocked: true,
  };
  return completeGateIfReady(next, nowIso);
}

export function applyOwnerBypass(meta: AppMeta, activeHandle: string | null, nowIso: string): AppMeta {
  if (!isOwnerHandle(activeHandle)) return meta;
  if (meta.followUnlocked && meta.starUnlocked && meta.gateUnlockedAt) return meta;
  return completeGateIfReady(
    {
      ...meta,
      followUnlocked: true,
      starUnlocked: true,
    },
    nowIso,
  );
}

export function completeGateIfReady(meta: AppMeta, nowIso: string): AppMeta {
  if (!meta.followUnlocked || !meta.starUnlocked) return meta;
  if (meta.gateUnlockedAt) return meta;
  return {
    ...meta,
    gateUnlockedAt: nowIso,
  };
}

export function normalizeGateHandle(handle: string | null | undefined): string | null {
  return normalizeHandle(handle);
}
