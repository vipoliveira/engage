import { displayHandle } from "../core/handles";
import { countByStatus, filterAndSortQueue } from "../core/queue";
import { formatRelativeAge, formatSyncTimestamp } from "../core/time";
import type { ItemStatus, QueueItem, QueueSort, TypeFilter } from "../core/types";
import type { ExtensionMessage, PanelState, SyncResponse } from "../shared/messages";

const STATUS_LABEL: Record<ItemStatus, string> = {
  pending: "Pendente",
  replied: "Respondido",
  ignored: "Ignorado",
};

const TAB_LABEL: Record<ItemStatus, string> = {
  pending: "Pendentes",
  replied: "Respondidos",
  ignored: "Ignorados",
};

interface UiState {
  panel: PanelState | null;
  status: ItemStatus;
  type: TypeFilter;
  authorQuery: string;
  sort: QueueSort;
  handleInput: string;
  notice: string | null;
  error: string | null;
}

const ui: UiState = {
  panel: null,
  status: "pending",
  type: "all",
  authorQuery: "",
  sort: "oldest",
  handleInput: "",
  notice: null,
  error: null,
};

const app = document.querySelector<HTMLDivElement>("#app");

async function send<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

function clearMessages(): void {
  ui.notice = null;
  ui.error = null;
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

function renderCard(item: QueueItem): string {
  const pendingAction =
    item.status === "pending"
      ? ""
      : `<button type="button" data-action="status" data-status="pending">Pendente</button>`;
  const repliedAction =
    item.status === "replied"
      ? ""
      : `<button type="button" data-action="status" data-status="replied">Respondido</button>`;
  const ignoredAction =
    item.status === "ignored"
      ? ""
      : `<button type="button" data-action="status" data-status="ignored">Ignorar</button>`;

  return `
    <article class="card" data-id="${escapeHtml(item.id)}">
      <div class="card-top">
        <div>
          <span class="badge">${item.type === "reply" ? "Reply" : "Repost"}</span>
          <div class="author">${escapeHtml(item.authorName)} · ${escapeHtml(displayHandle(item.authorHandle))}</div>
        </div>
        <span class="muted">${escapeHtml(formatRelativeAge(item.createdAt))}</span>
      </div>
      <p class="excerpt">${escapeHtml(item.excerpt || "Sem texto capturado.")}</p>
      <div class="card-actions">
        <a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Abrir no X</a>
        ${repliedAction}
        ${ignoredAction}
        ${pendingAction}
      </div>
    </article>
  `;
}

function render(): void {
  if (!app) return;
  const panel = ui.panel;
  const items = panel?.items ?? [];
  const counts = countByStatus(items);
  const visible = filterAndSortQueue(items, {
    status: ui.status,
    type: ui.type,
    authorQuery: ui.authorQuery,
    sort: ui.sort,
  });

  const handleLabel = panel?.activeHandle ? displayHandle(panel.activeHandle) : "conta não definida";

  app.innerHTML = `
    <header class="header">
      <div class="brand">
        <h1>Engaje</h1>
        <span class="muted">${escapeHtml(handleLabel)}</span>
      </div>
      <div class="handle-row">
        <label for="handle-input">Conta ativa</label>
        <input id="handle-input" class="handle-input" value="${escapeHtml(ui.handleInput)}" placeholder="vipoliveiraxyz" />
        <button type="button" id="save-handle">Salvar</button>
      </div>
      <div class="sync-row">
        <span class="muted">Última sync: ${escapeHtml(formatSyncTimestamp(panel?.lastSyncAt ?? null))}</span>
        <button type="button" class="primary" id="sync">Sincronizar</button>
        ${
          panel && !panel.xTabOpen
            ? `<button type="button" id="open-notifications">Abrir notificações do X</button>`
            : ""
        }
      </div>
    </header>
    <nav class="tabs" aria-label="Status">
      ${(["pending", "replied", "ignored"] as ItemStatus[])
        .map(
          (status) =>
            `<button type="button" class="tab" data-status-tab="${status}" aria-selected="${ui.status === status}">${TAB_LABEL[status]} (${counts[status]})</button>`,
        )
        .join("")}
    </nav>
    <div class="filters">
      <button type="button" class="chip" data-type="all" aria-pressed="${ui.type === "all"}">Todos</button>
      <button type="button" class="chip" data-type="reply" aria-pressed="${ui.type === "reply"}">Replies</button>
      <button type="button" class="chip" data-type="repost" aria-pressed="${ui.type === "repost"}">Reposts</button>
      <input class="author-input" id="author-filter" placeholder="Filtrar autor" value="${escapeHtml(ui.authorQuery)}" />
      <select id="sort">
        <option value="oldest" ${ui.sort === "oldest" ? "selected" : ""}>Mais antigos</option>
        <option value="newest" ${ui.sort === "newest" ? "selected" : ""}>Mais recentes</option>
      </select>
    </div>
    ${ui.error ? `<p class="notice error">${escapeHtml(ui.error)}</p>` : ""}
    ${ui.notice ? `<p class="notice">${escapeHtml(ui.notice)}</p>` : ""}
    ${
      !panel?.activeHandle
        ? `<p class="empty">Abra o X logado ou informe o @ da conta para começar a triagem.</p>`
        : visible.length === 0
          ? `<p class="empty">Nenhum item ${STATUS_LABEL[ui.status].toLowerCase()} neste filtro.</p>`
          : `<section class="queue">${visible.map(renderCard).join("")}</section>`
    }
  `;

  bind();
}

function bind(): void {
  document.querySelector("#save-handle")?.addEventListener("click", async () => {
    const input = document.querySelector<HTMLInputElement>("#handle-input");
    ui.handleInput = input?.value ?? "";
    const result = await send<{ ok: boolean; error?: string; state?: PanelState }>({
      type: "SET_HANDLE_OVERRIDE",
      handle: ui.handleInput.trim() ? ui.handleInput : null,
    });
    if (!result.ok) {
      ui.error = result.error ?? "Não foi possível salvar o handle.";
    } else {
      ui.error = null;
      ui.notice = "Conta atualizada.";
      if (result.state) ui.panel = result.state;
    }
    render();
  });

  document.querySelector("#sync")?.addEventListener("click", async () => {
    ui.notice = "Sincronizando…";
    ui.error = null;
    render();
    const result = await send<SyncResponse>({ type: "SYNC" });
    if (result.state) ui.panel = result.state;
    if (!result.ok) {
      ui.error = result.error ?? "Falha ao sincronizar.";
      ui.notice = result.needsNotificationsTab
        ? "Abra as notificações do X e sincronize de novo."
        : null;
    } else {
      ui.notice = "Sincronização concluída.";
      ui.error = null;
    }
    render();
  });

  document.querySelector("#open-notifications")?.addEventListener("click", async () => {
    await send({ type: "OPEN_NOTIFICATIONS" });
    ui.notice = "Abra a aba do X, aguarde carregar e clique em Sincronizar.";
    render();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-status-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      ui.status = button.dataset.statusTab as ItemStatus;
      clearMessages();
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-type]").forEach((button) => {
    button.addEventListener("click", () => {
      ui.type = button.dataset.type as TypeFilter;
      clearMessages();
      render();
    });
  });

  document.querySelector("#author-filter")?.addEventListener("input", (event) => {
    ui.authorQuery = (event.target as HTMLInputElement).value;
    clearMessages();
    render();
    const input = document.querySelector<HTMLInputElement>("#author-filter");
    input?.focus();
    input?.setSelectionRange(ui.authorQuery.length, ui.authorQuery.length);
  });

  document.querySelector("#sort")?.addEventListener("change", (event) => {
    ui.sort = (event.target as HTMLSelectElement).value as QueueSort;
    clearMessages();
    render();
  });

  document.querySelectorAll<HTMLElement>(".card").forEach((card) => {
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

void refresh();
