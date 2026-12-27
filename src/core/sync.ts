import { parseXPage } from "../extractors/page";

export const NOTIFICATIONS_SYNC_NOTICE =
  "Replies, citações e DMs são sincronizados a partir de x.com/notifications, do perfil e das mensagens.";

export const OPEN_NOTIFICATIONS_CTA = "Abrir notificações no X";

export const SYNCING_LABEL = "Sincronizando…";

export type SyncProgressStage = "locating" | "injecting" | "reading" | "updating";

export const SYNC_PROGRESS_VALUE: Record<SyncProgressStage, number> = {
  locating: 20,
  injecting: 45,
  reading: 70,
  updating: 90,
};

export function headerSyncLabel(syncing: boolean, idleLabel: string): string {
  return syncing ? SYNCING_LABEL : idleLabel;
}

export function syncProgressPercent(stage: SyncProgressStage | null): number | null {
  if (!stage) return null;
  return SYNC_PROGRESS_VALUE[stage];
}

export function createSyncGuard(): {
  tryStart: () => boolean;
  finish: () => void;
  isSyncing: () => boolean;
} {
  let syncing = false;
  return {
    tryStart() {
      if (syncing) return false;
      syncing = true;
      return true;
    },
    finish() {
      syncing = false;
    },
    isSyncing() {
      return syncing;
    },
  };
}

export interface SyncTabLike {
  id?: number | undefined;
  url?: string | undefined;
  active?: boolean | undefined;
}

export function isNotificationsUrl(pageUrl: string | undefined): boolean {
  if (!pageUrl) return false;
  const kind = parseXPage(pageUrl).kind;
  return kind === "notifications" || kind === "mentions";
}

export function tabSyncRank(pageUrl: string | undefined): number {
  if (!pageUrl) return 3;
  const kind = parseXPage(pageUrl).kind;
  if (kind === "notifications" || kind === "mentions") return 0;
  if (kind === "status") return 1;
  return 2;
}

export function orderTabsForSync<T extends SyncTabLike>(tabs: T[]): T[] {
  return [...tabs].sort((left, right) => {
    const rank = tabSyncRank(left.url) - tabSyncRank(right.url);
    if (rank !== 0) return rank;
    if (Boolean(left.active) !== Boolean(right.active)) return left.active ? -1 : 1;
    return 0;
  });
}

export function capturesIncludeNotifications(pageUrls: Array<string | undefined>): boolean {
  return pageUrls.some((pageUrl) => isNotificationsUrl(pageUrl));
}

export function emptyQueueView(input: {
  pendingCount: number;
  lastNotificationsSyncAt: string | null;
}): "inbox-zero" | "needs-notifications" | "queue" {
  if (input.pendingCount > 0) return "queue";
  if (!input.lastNotificationsSyncAt) return "needs-notifications";
  return "inbox-zero";
}

export async function captureFromTabWithInjection<T>(
  send: () => Promise<T | undefined>,
  inject: () => Promise<void>,
): Promise<T | null> {
  const attempt = async (): Promise<T | undefined> => {
    try {
      return await send();
    } catch {
      return undefined;
    }
  };

  const first = await attempt();
  if (first !== undefined) return first;

  try {
    await inject();
  } catch {
    return null;
  }

  const second = await attempt();
  return second ?? null;
}
