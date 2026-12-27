import type { QueueItem, QueueSort, TypeFilter } from "./types";

export const TYPE_FILTERS: TypeFilter[] = ["all", "reply", "repost", "dm"];

export const TYPE_TAB_LABEL: Record<TypeFilter, string> = {
  all: "Todos",
  reply: "Replies",
  repost: "Reposts",
  dm: "DMs",
};

export const COMPACT_SORT_LABEL: Record<QueueSort, string> = {
  oldest: "Antigos",
  newest: "Recentes",
  author: "Autor",
};

export const SORT_TITLE: Record<QueueSort, string> = {
  oldest: "Ordenar: Mais antigos",
  newest: "Ordenar: Mais recentes",
  author: "Por autor",
};

export const INBOX_ZERO_COPY = (handle: string): string =>
  `Nenhum reply, repost ou DM esperando resposta no ${handle}.`;

export const LOGGED_OUT_COPY =
  "O Engage lê seus replies, reposts e DMs pela sessão aberta no x.com deste navegador. Entre na sua conta para carregar a fila.";

export const SAFETY_NOTE =
  "Nada é enviado em seu nome. O Engage só lê a fila e abre o post para você responder.";

export const MISSING_HANDLE_PROMPT = "Qual seu @ no X?";
export const MISSING_HANDLE_PLACEHOLDER = "@vipoliveiraxyz";
export const MISSING_HANDLE_SAVE = "Salvar e sincronizar";

export function shouldPromptMissingHandle(panel: {
  loggedIn: boolean;
  activeHandle: string | null;
  missingHandle?: boolean;
}): boolean {
  if (!panel.loggedIn) return false;
  return Boolean(panel.missingHandle) || panel.activeHandle === null;
}

export async function saveHandleOverrideAndSync(input: {
  handle: string;
  save: (handle: string) => Promise<{ ok: boolean }>;
  sync: () => Promise<void>;
}): Promise<{ ok: boolean }> {
  const result = await input.save(input.handle);
  if (result.ok) await input.sync();
  return result;
}

export function typeCounts(items: QueueItem[], status: QueueItem["status"]): Record<TypeFilter, number> {
  const scoped = items.filter((item) => item.status === status);
  return {
    all: scoped.length,
    reply: scoped.filter((item) => item.type === "reply").length,
    repost: scoped.filter((item) => item.type === "repost").length,
    dm: scoped.filter((item) => item.type === "dm").length,
  };
}

export function compactSortLabel(sort: QueueSort, collapsed: boolean): string {
  return collapsed ? "⇅" : `${COMPACT_SORT_LABEL[sort]} ⌄`;
}

export function dmUnreadSubline(unreadCount: number | null | undefined): string | null {
  if (!unreadCount || unreadCount <= 1) return null;
  return `${unreadCount} mensagens sem resposta`;
}

export function queueFooterCopy(visibleCount: number, totalInFilter: number): {
  left: string;
  right: string;
} {
  const remaining = Math.max(0, totalInFilter - visibleCount);
  return {
    left: remaining > 0 ? `Mais ${remaining} pendentes abaixo` : `${visibleCount} ${visibleCount === 1 ? "item" : "itens"}`,
    right: `${visibleCount} de ${totalInFilter}`,
  };
}
