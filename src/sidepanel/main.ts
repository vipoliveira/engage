import { displayHandle } from "../core/handles";
import { countByStatus, filterAndSortQueue } from "../core/queue";
import {
  formatLastSyncFooter,
  formatQueueAge,
  formatSyncRelative,
  isQueueAgeOld,
} from "../core/time";
import {
  createSyncGuard,
  emptyQueueView,
  headerSyncLabel,
  NOTIFICATIONS_SYNC_NOTICE,
  OPEN_NOTIFICATIONS_CTA,
  syncProgressPercent,
  type SyncProgressStage,
} from "../core/sync";
import type { ItemStatus, QueueItem, QueueSort, TypeFilter } from "../core/types";
import type { ExtensionMessage, PanelState, SyncResponse } from "../shared/messages";
import "./tokens.css";
import "./styles.css";

const SORT_LABEL: Record<QueueSort, string> = {
  oldest: "Mais antigos",
  newest: "Mais recentes",
  author: "Por autor",
};

const SORT_CYCLE: QueueSort[] = ["oldest", "newest", "author"];

interface UiState {
  panel: PanelState | null;
  status: ItemStatus;
  type: TypeFilter;
  sort: QueueSort;
  handleInput: string;
  notice: string | null;
  error: string | null;
  notificationsHint: boolean;
  syncing: boolean;
  syncStage: SyncProgressStage | null;
}

const ui: UiState = {
  panel: null,
  status: "pending",
  type: "all",
  sort: "oldest",
  handleInput: "",
  notice: null,
  error: null,
  notificationsHint: false,
  syncing: false,
  syncStage: null,
};

const syncGuard = createSyncGuard();

const app = document.querySelector<HTMLDivElement>("#app");

const ICONS = {
  refresh: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 8A5.2 5.2 0 1 1 11 3.7" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 1.8v2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  external: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8A1.5 1.5 0 0 0 13 12.5V10" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9 2h5v5M14 2 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  check: `<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.2 8.2 3 3 6.6-6.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
  lock: `<svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.2" y="7" width="9.6" height="6.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  reply: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 4.2 2.8 7.5l3.4 3.3M3.2 7.5H10a3.2 3.2 0 0 1 3.2 3.2V12" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  repost: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 6.2 2.5 8l1.7 1.8M11.8 9.8 13.5 8l-1.7-1.8M3 8h7.2M13 8H5.8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
};

async function send<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

function clearMessages(): void {
  ui.notice = null;
  ui.error = null;
  ui.notificationsHint = false;
}

async function refresh(): Promise<void> {
  ui.panel = await send<PanelState>({ type: "GET_PANEL_STATE" });
  if (!ui.handleInput) {
    ui.handleInput = ui.panel.activeHandle ?? "";
  }
  render();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function typeCounts(items: QueueItem[], status: ItemStatus): Record<TypeFilter, number> {
  const scoped = items.filter((item) => item.status === status);
  return {
    all: scoped.length,
    reply: scoped.filter((item) => item.type === "reply").length,
    repost: scoped.filter((item) => item.type === "repost").length,
  };
}

function itemBody(item: QueueItem): { context: string | null; text: string; muted: boolean } {
  if (item.type === "repost") {
    if (!item.excerpt.trim()) {
      return { context: null, text: "Repostou seu post sem comentário.", muted: true };
    }
    return { context: null, text: `"${item.excerpt}"`, muted: false };
  }
  return {
    context: null,
    text: item.excerpt || "Sem texto capturado.",
    muted: false,
  };
}

function renderItem(item: QueueItem): string {
  const body = itemBody(item);
  const ageClass = isQueueAgeOld(item.createdAt) ? "item-age old" : "item-age";
  const pendingAction =
    item.status === "pending"
      ? ""
      : `<button type="button" class="btn btn-ghost" data-action="status" data-status="pending">Pendente</button>`;
  const repliedAction =
    item.status === "replied"
      ? ""
      : `<button type="button" class="btn btn-secondary" data-action="status" data-status="replied">${ICONS.check}Respondido</button>`;
  const ignoredAction =
    item.status === "ignored"
      ? ""
      : `<button type="button" class="btn btn-ghost" data-action="status" data-status="ignored">Ignorar</button>`;

  return `
    <article class="item" data-id="${escapeHtml(item.id)}">
      <div class="item-meta">
        <span class="item-type">${item.type === "reply" ? ICONS.reply : ICONS.repost}${item.type === "reply" ? "Reply" : "Repost"}</span>
        <span class="item-name">${escapeHtml(item.authorName)}</span>
        <span class="item-handle">${escapeHtml(displayHandle(item.authorHandle))}</span>
        <span class="${ageClass}">${escapeHtml(formatQueueAge(item.createdAt))}</span>
      </div>
      ${body.context ? `<p class="item-context">${escapeHtml(body.context)}</p>` : ""}
      <p class="item-text${body.muted ? " repost-empty" : ""}">${escapeHtml(body.text)}</p>
      <div class="item-actions">
        <a class="btn btn-primary" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Abrir no X ${ICONS.external}</a>
        ${repliedAction}
        ${ignoredAction}
        ${pendingAction}
      </div>
    </article>
  `;
}

function renderLoggedOut(panel: PanelState | null): string {
  return `
    <section class="panel">
      <header class="header">
        <div class="header-row">
          <div class="brand">
            <h1 class="wordmark">Engage</h1>
            <span class="count">—</span>
          </div>
        </div>
      </header>
      <div class="state">
        <div class="state-mid">
          <div class="state-mark lock">${ICONS.lock}</div>
          <h2>Você não está logado no X</h2>
          <p>O Engage lê seus replies e reposts pela sessão aberta no x.com deste navegador. Entre na sua conta para carregar a fila.</p>
          <div class="state-row">
            <button type="button" class="btn btn-primary" id="open-x">Abrir x.com ${ICONS.external}</button>
          </div>
          <p class="state-note">Nada é enviado em seu nome. O Engage só lê a fila e abre o post para você responder.</p>
          ${
            panel?.activeHandle
              ? ""
              : `<div class="handle-fallback">
                  <input id="handle-input" value="${escapeHtml(ui.handleInput)}" placeholder="vipoliveiraxyz" />
                  <button type="button" class="btn btn-secondary" id="save-handle">Salvar @</button>
                </div>`
          }
        </div>
        <div class="state-footer">
          <span>Última sincronização</span>
          <span class="mono">${escapeHtml(formatLastSyncFooter(panel?.lastSyncAt ?? null))}</span>
        </div>
      </div>
    </section>
  `;
}

function renderNotificationsNotice(): string {
  return `
    <div class="sync-hint">
      <p>${escapeHtml(ui.notice ?? NOTIFICATIONS_SYNC_NOTICE)}</p>
      <button type="button" class="btn btn-primary" id="open-notifications">${escapeHtml(OPEN_NOTIFICATIONS_CTA)} ${ICONS.external}</button>
    </div>
  `;
}

function renderNeedsNotifications(panel: PanelState, counts: ReturnType<typeof countByStatus>): string {
  return `
    <section class="panel">
      ${renderHeader(panel, 0, { all: 0, reply: 0, repost: 0 }, false)}
      <div class="state">
        <div class="state-mid">
          <h2>Sincronize pelas notificações</h2>
          <p>${escapeHtml(NOTIFICATIONS_SYNC_NOTICE)}</p>
          <div class="state-row">
            <button type="button" class="btn btn-primary" id="open-notifications">${escapeHtml(OPEN_NOTIFICATIONS_CTA)} ${ICONS.external}</button>
            <button type="button" class="btn btn-secondary" id="sync"${syncButtonAttrs()}>${ICONS.refresh}Verificar novamente</button>
          </div>
          <p class="state-note">A fila só fica completa depois de ler x.com/notifications. Esta página sozinha não confirma Inbox zero.</p>
        </div>
      </div>
      ${renderStatusSwitch(counts)}
    </section>
  `;
}

function renderInboxZero(panel: PanelState, counts: ReturnType<typeof countByStatus>): string {
  const handle = panel.activeHandle ? displayHandle(panel.activeHandle) : "@conta";
  return `
    <section class="panel">
      ${renderHeader(panel, 0, { all: 0, reply: 0, repost: 0 }, false)}
      <div class="state">
        <div class="state-mid">
          <div class="state-mark">${ICONS.check}</div>
          <h2>Inbox zero</h2>
          <p>Nenhum reply ou repost esperando resposta no ${escapeHtml(handle)}.</p>
          <div class="state-row">
            <button type="button" class="btn btn-secondary" id="sync"${syncButtonAttrs()}>${ICONS.refresh}Verificar novamente</button>
            <span class="sync">${escapeHtml(headerSyncLabel(ui.syncing, formatSyncRelative(panel.lastSyncAt)))}</span>
          </div>
        </div>
      </div>
      ${renderStatusSwitch(counts)}
    </section>
  `;
}

function syncButtonAttrs(): string {
  return ui.syncing ? ` disabled aria-busy="true"` : "";
}

function renderSyncProgress(): string {
  if (!ui.syncing) return "";
  const percent = syncProgressPercent(ui.syncStage);
  if (percent === null) {
    return `
      <div class="sync-progress indeterminate" role="progressbar" aria-label="Sincronizando" aria-busy="true">
        <span class="sync-progress-bar"></span>
      </div>
    `;
  }
  return `
    <div class="sync-progress" role="progressbar" aria-label="Sincronizando" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
      <span class="sync-progress-bar" style="width: ${percent}%"></span>
    </div>
  `;
}

function renderHeader(
  panel: PanelState,
  pending: number,
  types: Record<TypeFilter, number>,
  showSort: boolean,
): string {
  return `
    <header class="header">
      <div class="header-row">
        <div class="brand">
          <h1 class="wordmark">Engage</h1>
          <span class="count">
            ${pending > 0 ? `<span class="dot"></span>` : ""}
            <strong>${pending}</strong>
            pendentes
          </span>
        </div>
        <div class="sync">
          <span>${escapeHtml(headerSyncLabel(ui.syncing, formatSyncRelative(panel.lastSyncAt)))}</span>
          <button type="button" class="icon-btn" id="sync" aria-label="Atualizar"${syncButtonAttrs()}>${ICONS.refresh}</button>
        </div>
      </div>
      <div class="header-tools">
        <nav class="tabs" aria-label="Tipo">
          ${(["all", "reply", "repost"] as TypeFilter[])
            .map((type) => {
              const label = type === "all" ? "Todos" : type === "reply" ? "Replies" : "Reposts";
              return `<button type="button" class="tab" data-type="${type}" aria-selected="${ui.type === type}">${label} <span class="n">${types[type]}</span></button>`;
            })
            .join("")}
        </nav>
        ${
          showSort
            ? `<button type="button" class="sort" id="sort">${escapeHtml(SORT_LABEL[ui.sort])} ⌄</button>`
            : ""
        }
      </div>
      ${renderSyncProgress()}
    </header>
  `;
}

function renderStatusSwitch(counts: ReturnType<typeof countByStatus>): string {
  if (counts.replied === 0 && counts.ignored === 0 && ui.status === "pending") return "";
  return `
    <div class="status-switch">
      <button type="button" data-status-tab="pending" aria-pressed="${ui.status === "pending"}">Pendentes ${counts.pending}</button>
      <button type="button" data-status-tab="replied" aria-pressed="${ui.status === "replied"}">Respondidos ${counts.replied}</button>
      <button type="button" data-status-tab="ignored" aria-pressed="${ui.status === "ignored"}">Ignorados ${counts.ignored}</button>
    </div>
  `;
}

function render(): void {
  if (!app) return;
  const panel = ui.panel;
  const items = panel?.items ?? [];
  const counts = countByStatus(items);
  const pendingItems = items.filter((item) => item.status === "pending");
  const types = typeCounts(items, ui.status);
  const visible = filterAndSortQueue(items, {
    status: ui.status,
    type: ui.type,
    authorQuery: "",
    sort: ui.sort,
  });

  if (!panel?.loggedIn) {
    app.innerHTML = renderLoggedOut(panel);
    bind();
    return;
  }

  if (!panel.activeHandle) {
    app.innerHTML = `
      <section class="panel">
        <header class="header">
          <div class="header-row">
            <div class="brand">
              <h1 class="wordmark">Engage</h1>
              <span class="count">—</span>
            </div>
          </div>
        </header>
        <div class="state">
          <div class="state-mid">
            <h2>Informe o @ da conta</h2>
            <p>O Engage não detectou o handle logado. Salve o @ para isolar a fila desta conta.</p>
            <div class="handle-fallback">
              <input id="handle-input" value="${escapeHtml(ui.handleInput)}" placeholder="vipoliveiraxyz" />
              <button type="button" class="btn btn-secondary" id="save-handle">Salvar @</button>
            </div>
          </div>
        </div>
      </section>
    `;
    bind();
    return;
  }

  if (ui.status === "pending" && pendingItems.length === 0) {
    const emptyView = emptyQueueView({
      pendingCount: 0,
      lastNotificationsSyncAt: panel.lastNotificationsSyncAt,
    });
    app.innerHTML =
      emptyView === "needs-notifications" || ui.notificationsHint
        ? renderNeedsNotifications(panel, counts)
        : renderInboxZero(panel, counts);
    bind();
    return;
  }

  app.innerHTML = `
    <section class="panel">
      ${renderHeader(panel, counts.pending, types, visible.length > 0 || ui.status === "pending")}
      ${ui.error ? `<p class="notice error">${escapeHtml(ui.error)}</p>` : ""}
      ${
        ui.syncing
          ? ""
          : ui.notificationsHint
            ? renderNotificationsNotice()
            : ui.notice
              ? `<p class="notice">${escapeHtml(ui.notice)}</p>`
              : ""
      }
      ${
        visible.length === 0
          ? `<div class="state"><div class="state-mid"><p>Nenhum item neste filtro.</p></div></div>`
          : `<section class="queue">${visible.map(renderItem).join("")}</section>`
      }
      <div class="queue-footer">
        <span>${visible.length} ${visible.length === 1 ? "item" : "itens"}</span>
        <span class="mono">${visible.length} de ${types[ui.type]}</span>
      </div>
      ${renderStatusSwitch(counts)}
    </section>
  `;

  bind();
}

async function runSync(): Promise<void> {
  if (!syncGuard.tryStart()) return;
  ui.syncing = true;
  ui.syncStage = null;
  ui.notice = null;
  ui.error = null;
  render();
  try {
    const result = await send<SyncResponse>({ type: "SYNC" });
    if (result.state) ui.panel = result.state;
    ui.notificationsHint = Boolean(result.needsNotificationsTab);
    if (!result.ok) {
      ui.error = result.error ?? "Falha ao sincronizar.";
      ui.notice = result.notice ?? null;
    } else {
      ui.notice = result.notice ?? null;
      ui.error = null;
    }
  } finally {
    ui.syncing = false;
    ui.syncStage = null;
    syncGuard.finish();
    render();
  }
}

function bind(): void {
  document.querySelector("#sync")?.addEventListener("click", () => {
    if (ui.syncing) return;
    void runSync();
  });

  document.querySelector("#open-x")?.addEventListener("click", async () => {
    await send({ type: "OPEN_NOTIFICATIONS" });
  });

  document.querySelector("#open-notifications")?.addEventListener("click", async () => {
    await send({ type: "OPEN_NOTIFICATIONS" });
  });

  document.querySelector("#save-handle")?.addEventListener("click", async () => {
    const input = document.querySelector<HTMLInputElement>("#handle-input");
    ui.handleInput = input?.value ?? "";
    const result = await send<{ ok: boolean; error?: string; state?: PanelState }>({
      type: "SET_HANDLE_OVERRIDE",
      handle: ui.handleInput.trim() ? ui.handleInput : null,
    });
    if (result.state) ui.panel = result.state;
    if (!result.ok) ui.error = result.error ?? "Não foi possível salvar o handle.";
    render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-type]").forEach((button) => {
    button.addEventListener("click", () => {
      ui.type = button.dataset.type as TypeFilter;
      clearMessages();
      render();
    });
  });

  document.querySelector("#sort")?.addEventListener("click", () => {
    const index = SORT_CYCLE.indexOf(ui.sort);
    ui.sort = SORT_CYCLE[(index + 1) % SORT_CYCLE.length] ?? "oldest";
    clearMessages();
    render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-status-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      ui.status = button.dataset.statusTab as ItemStatus;
      ui.type = "all";
      clearMessages();
      render();
    });
  });

  document.querySelectorAll<HTMLElement>(".item").forEach((card) => {
    const itemId = card.dataset.id;
    if (!itemId) return;
    card.querySelectorAll<HTMLButtonElement>("[data-action='status']").forEach((button) => {
      button.addEventListener("click", async () => {
        const status = button.dataset.status as ItemStatus;
        const result = await send<{ state?: PanelState }>({
          type: "SET_ITEM_STATUS",
          itemId,
          status,
        });
        if (result.state) ui.panel = result.state;
        clearMessages();
        render();
      });
    });
  });
}

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") void refresh();
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message?.type !== "SYNC_PROGRESS" || !ui.syncing) return;
  ui.syncStage = message.stage;
  render();
});

void refresh();
