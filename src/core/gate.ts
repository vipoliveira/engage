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
  "Um passo rápido para liberar a fila completa sem custo de API.";
export const GATE_FOLLOW_STEP = "Seguir @vipoliveiraxyz no X";
export const GATE_FOLLOW_SUB = "Perfil oficial no X";
export const GATE_FOLLOW_CTA = "Abrir perfil";
export const GATE_STAR_INVITE = "Opcional: apoiar com uma estrela no GitHub";
export const GATE_STAR_THANKS = "Obrigado pela estrela no GitHub.";
export const GATE_VERIFY_CTA = "Verificar e liberar";
export const GATE_TRUST_NOTE = "Sem senha nem chave. Tudo roda na sua sessão do Chrome.";
export const GATE_PLAN_PILL = "Grátis";
export const GATE_FOOTER_REPO = "vipoliveira/engage";
export const GATE_PROGRESS_LABEL = "0 de 1 concluído";
export const GATE_FOLLOW_PENDING_NOTE =
  "Ainda não vimos o follow em @vipoliveiraxyz. Abra o perfil, toque em Seguir e verifique de novo.";

export interface GateSnapshot {
  followUnlocked: boolean;
  /** Optional support signal. Never a condition for `unlocked`. */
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
  const followUnlocked = ownerBypass || meta.followUnlocked;
  return {
    followUnlocked,
    starUnlocked: meta.starUnlocked,
    gateUnlockedAt: meta.gateUnlockedAt,
    ownerBypass,
    unlocked: followUnlocked,
  };
}

export function isGateUnlocked(meta: AppMeta, activeHandle: string | null): boolean {
  return gateSnapshot(meta, activeHandle).unlocked;
}

export function applyFollowUnlock(meta: AppMeta, nowIso: string): AppMeta {
  return {
    ...meta,
    followUnlocked: true,
    gateUnlockedAt: meta.gateUnlockedAt ?? nowIso,
  };
}

export function applyStarUnlock(meta: AppMeta): AppMeta {
  return { ...meta, starUnlocked: true };
}

export function applyOwnerBypass(meta: AppMeta, activeHandle: string | null, nowIso: string): AppMeta {
  if (!isOwnerHandle(activeHandle)) return meta;
  if (meta.followUnlocked && meta.gateUnlockedAt) return meta;
  return applyFollowUnlock(meta, nowIso);
}

export function normalizeGateHandle(handle: string | null | undefined): string | null {
  return normalizeHandle(handle);
}
