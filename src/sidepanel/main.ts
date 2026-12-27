import { displayHandle } from "../core/handles";
import {
  COMPACT_SORT_LABEL,
  INBOX_ZERO_COPY,
  LOGGED_OUT_COPY,
  MISSING_HANDLE_PLACEHOLDER,
  MISSING_HANDLE_PROMPT,
  MISSING_HANDLE_SAVE,
  SAFETY_NOTE,
  SORT_TITLE,
  TYPE_FILTERS,
  TYPE_TAB_LABEL,
  dmUnreadSubline,
  saveHandleOverrideAndSync,
  shouldPromptMissingHandle,
  typeCounts,
} from "../core/panel";
import { countByStatus, filterAndSortQueue } from "../core/queue";
import type { ScanProgress } from "../core/scan";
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
} from "../core/sync";
import { DM_MEDIA_FALLBACK, type ItemStatus, type QueueItem, type QueueSort, type TypeFilter } from "../core/types";
import type { ExtensionMessage, PanelState, SyncResponse } from "../shared/messages";
import "./tokens.css";
import "./styles.css";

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
  scanProgress: ScanProgress | null;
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
  scanProgress: null,
};

const syncGuard = createSyncGuard();

const app = document.querySelector<HTMLDivElement>("#app");

const ICONS = {
  refresh: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 8A5.2 5.2 0 1 1 11 3.7" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 1.8v2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  external: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 13 12.5V10" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9 2h5v5M14 2 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  check: `<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.2 8.2 3 3 6.6-6.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
  lock: `<svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.2" y="7" width="9.6" height="6.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  reply: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 4.2 2.8 7.5l3.4 3.3M3.2 7.5H10a3.2 3.2 0 0 1 3.2 3.2V12" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  repost: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 6.2 2.5 8l1.7 1.8M11.8 9.8 13.5 8l-1.7-1.8M3 8h7.2M13 8H5.8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  dm: `<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="3.4" width="11.6" height="9.2" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="m2.6 4.2 5.4 4.1 5.4-4.1" fill="none" stroke="currentColor" stroke-width="1.25"/></svg>`,
  sort: `<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6M5 3.2 3.2 5.2M5 3.2 6.8 5.2M11 12.8V3.2M11 12.8 9.2 10.8M11 12.8l1.8-2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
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

function itemTypeIcon(type: QueueItem["type"]): string {
  if (type === "reply") return ICONS.reply;
  if (type === "repost") return ICONS.repost;
  return ICONS.dm;
}

function itemTypeLabel(type: QueueItem["type"]): string {
  if (type === "reply") return "Reply";
  if (type === "repost") return "Repost";
  return "DM";
}

function itemBody(item: QueueItem): { context: string | null; text: string; muted: boolean; clamp: boolean } {
  if (item.type === "dm") {
    const mediaOnly = !item.excerpt.trim() || item.excerpt === DM_MEDIA_FALLBACK;
    return {
      context: dmUnreadSubline(item.unreadCount),
      text: mediaOnly ? DM_MEDIA_FALLBACK : item.excerpt,
      muted: mediaOnly,
      clamp: true,
    };
  }
  if (item.type === "repost") {
    if (!item.excerpt.trim()) {
      return { context: null, text: "Repostou seu post sem comentário.", muted: true, clamp: false };
    }
    return { context: null, text: `"${item.excerpt}"`, muted: false, clamp: false };
  }
  return {
    context: null,
    text: item.excerpt || "Sem texto capturado.",
    muted: false,
    clamp: false,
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
        <span class="item-type">${itemTypeIcon(item.type)}${itemTypeLabel(item.type)}</span>
        <span class="item-name">${escapeHtml(item.authorName)}</span>
        <span class="item-handle">${escapeHtml(displayHandle(item.authorHandle))}</span>
        <span class="${ageClass}">${escapeHtml(formatQueueAge(item.createdAt))}</span>
      </div>
      ${body.context ? `<p class="item-context">${escapeHtml(body.context)}</p>` : ""}
      <p class="item-text${body.muted ? " muted" : ""}${body.clamp ? " clamp" : ""}">${escapeHtml(body.text)}</p>
      <div class="item-actions">
        <a class="btn btn-primary" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Abrir no X ${ICONS.external}</a>
        ${repliedAction}
        ${ignoredAction}
        ${pendingAction}
      </div>
    </article>
  `;
}

function renderScanChrome(): string {
  if (!ui.syncing) return "";
  const progress = ui.scanProgress;
  const percent = progress?.percent ?? 6;
  const status = progress
    ? `<strong>${escapeHtml(progress.index)}</strong> ${escapeHtml(progress.description)}`
    : "Sincronizando…";
  return `
    <div class="scan-chrome">
      <div class="sync-progress" role="progressbar" aria-label="${escapeHtml(progress?.label ?? "Sincronizando")}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
        <span class="sync-progress-bar" style="width: ${percent}%"></span>
      </div>
      <div class="scan-status">
        <span class="scan-status-text">${status}</span>
        ${
          progress?.cancellable !== false
            ? `<button type="button" class="scan-cancel" id="cancel-scan">Cancelar</button>`
            : ""
        }
      </div>
    </div>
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
          <p>${escapeHtml(LOGGED_OUT_COPY)}</p>
          <div class="state-row">
            <button type="button" class="btn btn-primary" id="open-x">Abrir x.com ${ICONS.external}</button>
          </div>
          <p class="state-note">${escapeHtml(SAFETY_NOTE)}</p>
          ${
            panel?.activeHandle
              ? ""
              : `<div class="handle-fallback">
                  <input id="handle-input" value="${escapeHtml(ui.handleInput)}" placeholder="${escapeHtml(MISSING_HANDLE_PLACEHOLDER)}" />
                  <button type="button" class="btn btn-accent" id="save-handle">${escapeHtml(MISSING_HANDLE_SAVE)}</button>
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
      ${renderHeader(panel, 0, { all: 0, reply: 0, repost: 0, dm: 0 }, false)}
      ${renderScanChrome()}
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
      ${renderHeader(panel, 0, { all: 0, reply: 0, repost: 0, dm: 0 }, false)}
      ${renderScanChrome()}
      <div class="state">
        <div class="state-mid">
          <div class="state-mark">${ICONS.check}</div>
          <h2>Inbox zero</h2>
          <p>${escapeHtml(INBOX_ZERO_COPY(handle))}</p>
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
          ${TYPE_FILTERS.map((type) => {
            return `<button type="button" class="tab" data-type="${type}" aria-selected="${ui.type === type}">${TYPE_TAB_LABEL[type]} <span class="n">${types[type]}</span></button>`;
          }).join("")}
        </nav>
        ${
          showSort
            ? `<button type="button" class="sort" id="sort" title="${escapeHtml(SORT_TITLE[ui.sort])}" aria-label="${escapeHtml(SORT_TITLE[ui.sort])}"><span class="sort-label">${escapeHtml(COMPACT_SORT_LABEL[ui.sort])} ⌄</span><span class="sort-compact" aria-hidden="true">${ICONS.sort}</span></button>`
            : ""
        }
      </div>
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

  if (shouldPromptMissingHandle(panel)) {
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
            <h2>${escapeHtml(MISSING_HANDLE_PROMPT)}</h2>
            <p>O Engage não detectou o handle logado. Salve o @ para isolar a fila desta conta.</p>
            <div class="handle-fallback">
              <input id="handle-input" value="${escapeHtml(ui.handleInput)}" placeholder="${escapeHtml(MISSING_HANDLE_PLACEHOLDER)}" />
              <button type="button" class="btn btn-accent" id="save-handle">${escapeHtml(MISSING_HANDLE_SAVE)}</button>
            </div>
            ${ui.error ? `<p class="notice error">${escapeHtml(ui.error)}</p>` : ""}
          </div>
        </div>
      </section>
    `;
    bind();
    return;
  }

  if (ui.status === "pending" && pendingItems.length === 0 && !ui.syncing) {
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
      ${renderHeader(panel, counts.pending, types, visible.length > 0 || ui.status === "pending" || pendingItems.length > 0)}
      ${renderScanChrome()}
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
  ui.scanProgress = null;
  ui.notice = null;
  ui.error = null;
  render();
  try {
    const result = await send<SyncResponse>({ type: "SYNC" });
    if (result.state) ui.panel = result.state;
    ui.notificationsHint = Boolean(result.needsNotificationsTab);
    if (result.cancelled) {
      ui.notice = result.notice ?? "Varredura cancelada. Os itens já capturados foram mantidos.";
      ui.error = null;
    } else if (!result.ok) {
      ui.error = result.error ?? "Falha ao sincronizar.";
      ui.notice = result.notice ?? null;
    } else {
      ui.notice = result.notice ?? null;
      ui.error = null;
    }
  } finally {
    ui.syncing = false;
    ui.scanProgress = null;
    syncGuard.finish();
    render();
  }
}

function bind(): void {
  document.querySelector("#sync")?.addEventListener("click", () => {
    if (ui.syncing) return;
    void runSync();
  });

  document.querySelector("#cancel-scan")?.addEventListener("click", async () => {
    await send({ type: "CANCEL_SCAN" });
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
    const handle = ui.handleInput.trim();
    if (!handle) {
      ui.error = "Handle inválido";
      render();
      return;
    }
    const result = await saveHandleOverrideAndSync({
      handle,
      save: async (value) => {
        const saved = await send<{ ok: boolean; error?: string; state?: PanelState }>({
          type: "SET_HANDLE_OVERRIDE",
          handle: value,
        });
        if (saved.state) ui.panel = saved.state;
        if (!saved.ok) ui.error = saved.error ?? "Não foi possível salvar o handle.";
        return saved;
      },
      sync: async () => {
        await runSync();
      },
    });
    if (!result.ok) render();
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
  if (message?.type !== "SCAN_PROGRESS" || !ui.syncing) return;
  ui.scanProgress = message.progress;
  render();
});

void refresh();
