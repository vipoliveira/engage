import type { QueueItem, QueueSort, TypeFilter } from "./types";

export const TYPE_FILTERS: TypeFilter[] = ["all", "reply", "quote", "dm"];

export const TYPE_TAB_LABEL: Record<TypeFilter, string> = {
  all: "Todos",
  reply: "Replies",
  quote: "Citações",
  dm: "DMs",
};

export const COMPACT_SORT_LABEL: Record<QueueSort, string> = {
  oldest: "Antigos",
  newest: "Recentes",
  author: "Autor",
};

export const SORT_TITLE: Record<QueueSort, string> = {
  oldest: "Ordenar: mais antigos primeiro",
  newest: "Ordenar: mais recentes primeiro",
  author: "Por autor",
};

export const INBOX_ZERO_TITLE = "Tudo em dia";
export const INBOX_ZERO_COPY = "Nenhum reply, citação ou DM pendente na sua fila agora.";
export const EMPTY_VERIFY_CTA = "Verificar novamente";

export const LOGGED_OUT_COPY =
  "O Engage lê seus replies, citações e DMs pela sessão aberta no x.com deste navegador. Entre na sua conta para carregar a fila.";

export const SAFETY_NOTE =
  "Nada é enviado em seu nome. O Engage só lê a fila e abre o post para você responder.";

export const MISSING_HANDLE_PROMPT = "Qual seu @ no X?";
export const MISSING_HANDLE_COPY = "O Engage usa seu @ para saber quais respostas são suas.";
export const MISSING_HANDLE_PLACEHOLDER = "seuusuario";
export const MISSING_HANDLE_SAVE = "Salvar";
export const MISSING_HANDLE_ERROR = "Use só letras, números e _.";
export const EMPTY_SYNC_TITLE = "Sincronize pelas notificações";
export const EMPTY_SYNC_COPY =
  "Abra suas notificações no X para trazer replies, citações e DMs pendentes.";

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
    quote: scoped.filter((item) => item.type === "quote").length,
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
