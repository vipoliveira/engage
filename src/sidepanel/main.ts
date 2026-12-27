import {
  GATE_COPY,
  GATE_DONE_LABEL,
  GATE_FOLLOW_CTA,
  GATE_FOLLOW_SUB,
  GATE_FOOTER_REPO,
  GATE_PLAN_PILL,
  GATE_STAR_CTA,
  GATE_STAR_SUB,
  GATE_TITLE,
  GATE_TRUST_NOTE,
  GATE_VERIFY_CTA,
  nextIncompleteStep,
} from "../core/gate";
import { displayHandle, normalizeHandle } from "../core/handles";
import { moveFocusedIndex, nextTypeFilter, queueKeyAction } from "../core/keyboard";
import {
  EXCERPT_LESS_LABEL,
  EXCERPT_MORE_LABEL,
  syncExcerptToggle,
  syncExcerptToggles,
} from "./excerpt";
import {
  COMPACT_SORT_LABEL,
  EMPTY_SYNC_COPY,
  EMPTY_SYNC_TITLE,
  EMPTY_VERIFY_CTA,
  INBOX_ZERO_COPY,
  INBOX_ZERO_TITLE,
  LOGGED_OUT_COPY,
  MISSING_HANDLE_COPY,
  MISSING_HANDLE_ERROR,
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
import { filterAndSortQueue } from "../core/queue";
import type { ScanProgress } from "../core/scan";
import { formatQueueAge, formatSyncRelative, isQueueAgeOld } from "../core/time";
import { createSyncGuard, emptyQueueView } from "../core/sync";
import {
  TOAST_UNDO,
  UNDO_TOAST_MS,
  createUndoRecord,
  restoredStatus,
  type UndoRecord,
} from "../core/undo";
import { DM_MEDIA_FALLBACK, type ItemStatus, type QueueItem, type QueueSort, type TypeFilter } from "../core/types";
import type { ExtensionMessage, GateVerifyResponse, PanelState, SyncResponse } from "../shared/messages";
import "./tokens.css";
import "./styles.css";

const SORT_CYCLE: QueueSort[] = ["oldest", "newest", "author"];

interface UiState {
  panel: PanelState | null;
  type: TypeFilter;
  sort: QueueSort;
  handleInput: string;
  handleError: string | null;
  notice: string | null;
  error: string | null;
  gateNote: string | null;
  notificationsHint: boolean;
  syncing: boolean;
  scanProgress: ScanProgress | null;
  focusedId: string | null;
  toast: UndoRecord | null;
  enteringIds: Set<string>;
  previousPendingIds: Set<string>;
  previousCount: number;
  switchingTabs: boolean;
  animating: boolean;
  expandedIds: Set<string>;
}

const ui: UiState = {
  panel: null,
  type: "all",
  sort: "oldest",
  handleInput: "",
  handleError: null,
  notice: null,
  error: null,
  gateNote: null,
  notificationsHint: false,
  syncing: false,
  scanProgress: null,
  focusedId: null,
  toast: null,
  enteringIds: new Set(),
  previousPendingIds: new Set(),
  previousCount: 0,
  switchingTabs: false,
  animating: false,
  expandedIds: new Set(),
};

const syncGuard = createSyncGuard();
const app = document.querySelector<HTMLDivElement>("#app");
let toastTimer: number | undefined;
let toastPaused = false;
let excerptObserver: ResizeObserver | null = null;

const ICONS = {
  refresh: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.97"/><path d="M13.6 2.2v2.9h-2.9"/></svg>`,
  refreshSm: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.97"/><path d="M13.6 2.2v2.9h-2.9"/></svg>`,
  external: `<svg class="i-ext" width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 9.8 9.8 4.2"/><path d="M5.2 4.2h4.6v4.6"/></svg>`,
  externalCta: `<svg class="i-ext" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 9.8 9.8 4.2"/><path d="M5.2 4.2h4.6v4.6"/></svg>`,
  check: `<svg class="i-check" width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7.4 2.6 2.6 5.4-5.8"/></svg>`,
  checkSm: `<svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7.4 2.6 2.6 5.4-5.8"/></svg>`,
  checkMark: `<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7.4 2.6 2.6 5.4-5.8"/></svg>`,
  externalSm: `<svg class="i-ext" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 9.8 9.8 4.2"/><path d="M5.2 4.2h4.6v4.6"/></svg>`,
  chev: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.2 4.7 2.8 2.8 2.8-2.8"/></svg>`,
  reply: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.6 2.6 2.1 5.1l2.5 2.5"/><path d="M2.1 5.1h5.3A2.5 2.5 0 0 1 9.9 7.6v1.8"/></svg>`,
  quote: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.1 8.4c0-2.2 1.1-3.6 3-4.3"/><path d="M7.1 8.4c0-2.2 1.1-3.6 3-4.3"/><path d="M2.4 8.4h2.2v2.1H2.4z"/><path d="M6.4 8.4h2.2v2.1H6.4z"/></svg>`,
  dm: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.6" y="2.6" width="8.8" height="6.8" rx="1.4"/><path d="m2.2 3.4 3.8 3 3.8-3"/></svg>`,
  syncState: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.6 6.2A6 6 0 0 0 3.4 7.4"/><path d="M3.2 4.2v3.3h3.3"/><path d="M3.4 11.8a6 6 0 0 0 11.2-1.2"/><path d="M14.8 13.8v-3.3h-3.3"/></svg>`,
  at: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="2.6"/><path d="M11.6 6.4v3.4a1.9 1.9 0 0 0 3.8 0V9a6.4 6.4 0 1 0-2.5 5.1"/></svg>`,
  inbox: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.2 9.2 3.1 3.1 6.5-6.8"/></svg>`,
  lock: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="10" height="7" rx="1.6"/><path d="M6.2 8V6.2a2.8 2.8 0 0 1 5.6 0V8"/></svg>`,
  follow: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="6.4" r="2.3"/><path d="M3.4 14.2c.4-2.3 2-3.5 3.8-3.5s3.4 1.2 3.8 3.5"/><path d="M13.2 6.2v4.2M11.1 8.3h4.2"/></svg>`,
};

async function send<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, prefersReducedMotion() ? 1 : ms);
  });
}

function clearMessages(): void {
  ui.notice = null;
  ui.error = null;
  ui.notificationsHint = false;
}

async function refresh(): Promise<void> {
  if (ui.animating) return;
  ui.panel = await send<PanelState>({ type: "GET_PANEL_STATE" });
  if (!ui.handleInput) {
    ui.handleInput = ui.panel.activeHandle ?? "";
  }
  const pendingIds = new Set((ui.panel.items ?? []).filter((item) => item.status === "pending").map((item) => item.id));
  if (ui.previousPendingIds.size > 0) {
    for (const id of pendingIds) {
      if (!ui.previousPendingIds.has(id)) ui.enteringIds.add(id);
    }
  }
  ui.previousPendingIds = pendingIds;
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
  if (type === "quote") return ICONS.quote;
  return ICONS.dm;
}

function itemTypeLabel(type: QueueItem["type"]): string {
  if (type === "reply") return "Reply";
  if (type === "quote") return "Citação";
  return "DM";
}

function itemBody(item: QueueItem): { context: string | null; text: string; muted: boolean } {
  if (item.type === "dm") {
    const mediaOnly = !item.excerpt.trim() || item.excerpt === DM_MEDIA_FALLBACK;
    return {
      context: dmUnreadSubline(item.unreadCount),
      text: mediaOnly ? DM_MEDIA_FALLBACK : item.excerpt,
      muted: mediaOnly,
    };
  }
  if (item.type === "quote") {
    if (!item.excerpt.trim()) {
      return { context: null, text: "Citou seu post.", muted: true };
    }
    return { context: null, text: item.excerpt, muted: false };
  }
  return {
    context: null,
    text: item.excerpt || "Sem texto capturado.",
    muted: false,
  };
}

function visiblePending(): QueueItem[] {
  return filterAndSortQueue(ui.panel?.items ?? [], {
    status: "pending",
    type: ui.type,
    authorQuery: "",
    sort: ui.sort,
  });
}

function excerptDomId(itemId: string): string {
  return `eg-excerpt-${itemId}`;
}

function renderItem(item: QueueItem, index: number): string {
  const body = itemBody(item);
  const old = isQueueAgeOld(item.createdAt);
  const entering = ui.enteringIds.has(item.id);
  const focused = ui.focusedId === item.id;
  const expanded = ui.expandedIds.has(item.id);
  const excerptId = excerptDomId(item.id);
  return `
    <article class="eg-item${entering ? " is-entering" : ""}" data-id="${escapeHtml(item.id)}"${focused ? ' data-focused="true"' : ""}${entering ? ` style="--eg-i:${Math.min(index, 4)}"` : ""}>
      <div class="eg-meta">
        <span class="eg-type">${itemTypeIcon(item.type)}${itemTypeLabel(item.type)}</span>
        <span class="eg-name">${escapeHtml(item.authorName)}</span>
        <span class="eg-handle">${escapeHtml(displayHandle(item.authorHandle))}</span>
        <span class="eg-age">${old ? `<i class="eg-dot" title="Em aberto há 1 dia ou mais"></i>` : ""}${escapeHtml(formatQueueAge(item.createdAt))}</span>
      </div>
      ${body.context ? `<div class="eg-ctx">${escapeHtml(body.context)}</div>` : ""}
      <div class="eg-text${body.muted ? " is-muted" : ""}${expanded ? "" : " is-clamp"}" id="${escapeHtml(excerptId)}">${escapeHtml(body.text)}</div>
      <button type="button" class="eg-excerpt-toggle" data-action="excerpt" aria-expanded="${expanded ? "true" : "false"}" aria-controls="${escapeHtml(excerptId)}" hidden>${expanded ? EXCERPT_LESS_LABEL : EXCERPT_MORE_LABEL}</button>
      <div class="eg-actions">
        <a class="eg-btn eg-btn-primary" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Abrir no X ${ICONS.external}</a>
        <button type="button" class="eg-btn eg-btn-secondary" data-action="status" data-status="replied">${ICONS.check}Respondido</button>
        <button type="button" class="eg-btn eg-btn-ghost" data-action="status" data-status="ignored">Ignorar</button>
      </div>
    </article>
  `;
}

function pruneExpandedIds(visible: QueueItem[]): void {
  const visibleIds = new Set(visible.map((item) => item.id));
  for (const id of ui.expandedIds) {
    if (!visibleIds.has(id)) ui.expandedIds.delete(id);
  }
}

function refreshExcerptLayout(): void {
  if (!app) return;
  syncExcerptToggles(app, ui.expandedIds);
}

function observeExcerptLayout(): void {
  excerptObserver?.disconnect();
  if (typeof ResizeObserver === "undefined") return;
  excerptObserver = new ResizeObserver(() => {
    refreshExcerptLayout();
  });
  const list = document.querySelector(".eg-list");
  if (list) excerptObserver.observe(list);
  document.querySelectorAll(".eg-text").forEach((node) => {
    excerptObserver?.observe(node);
  });
}

function findCard(itemId: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(".eg-item")].find((card) => card.dataset.id === itemId) ?? null
  );
}

function toggleExcerpt(itemId: string): void {
  if (ui.expandedIds.has(itemId)) ui.expandedIds.delete(itemId);
  else ui.expandedIds.add(itemId);
  const card = findCard(itemId);
  const text = card?.querySelector<HTMLElement>(".eg-text");
  const toggle = card?.querySelector<HTMLButtonElement>("[data-action='excerpt']");
  if (!text || !toggle) return;
  syncExcerptToggle(text, toggle, ui.expandedIds.has(itemId));
}

function progressMode(): { active: boolean; mode: "indeterminate" | "determinate"; width: string } {
  if (!ui.syncing) return { active: false, mode: "indeterminate", width: "0" };
  if (ui.scanProgress) {
    return { active: true, mode: "determinate", width: `${ui.scanProgress.percent}%` };
  }
  return { active: true, mode: "indeterminate", width: "30%" };
}

function renderHeader(pending: number, showSort: boolean, showRefresh = true, planPill = false): string {
  const progress = progressMode();
  const roll = pending !== ui.previousCount && pending > 0 ? " eg-roll" : "";
  return `
    <header class="eg-header">
      <div class="eg-brand">
        <h1 class="eg-wordmark">Engage</h1>
        <span class="eg-count${roll}" data-zero="${pending > 0 ? "false" : "true"}">${pending > 0 ? pending : ""}</span>
      </div>
      <div class="eg-header-actions">
        ${
          planPill
            ? `<span class="eg-plan-pill">${escapeHtml(GATE_PLAN_PILL)}</span>`
            : ""
        }
        ${
          showSort
            ? `<button type="button" class="eg-ghost" id="sort" title="${escapeHtml(SORT_TITLE[ui.sort])}">${escapeHtml(COMPACT_SORT_LABEL[ui.sort])} ${ICONS.chev}</button>`
            : ""
        }
        ${
          showRefresh
            ? `<button type="button" class="eg-iconbtn" id="sync" title="Atualizar" aria-label="Atualizar"${ui.syncing ? ' aria-busy="true"' : ""}>${ICONS.refresh}</button>`
            : ""
        }
      </div>
      <div class="eg-progress" data-active="${progress.active ? "true" : "false"}" data-mode="${progress.mode}">
        <i style="width:${progress.width}"></i>
      </div>
    </header>
  `;
}

function renderTabs(types: Record<TypeFilter, number>): string {
  const index = TYPE_FILTERS.indexOf(ui.type);
  return `
    <div class="eg-tabs-wrap">
      <div class="eg-seg" role="tablist" aria-label="Tipo" style="--eg-seg-index:${index}">
        <span class="eg-seg-pill"></span>
        ${TYPE_FILTERS.map((type) => {
          const count = types[type];
          return `<button type="button" class="eg-tab" role="tab" data-type="${type}" aria-selected="${ui.type === type}">${TYPE_TAB_LABEL[type]}${count > 0 ? ` <span class="n">${count}</span>` : ` <span class="n" data-zero="true">0</span>`}</button>`;
        }).join("")}
      </div>
    </div>
  `;
}

function footerStatus(panel: PanelState | null): string {
  if (ui.syncing && ui.scanProgress) {
    return `<i class="sync-dot"></i><span><b>${escapeHtml(ui.scanProgress.index)}</b> ${escapeHtml(ui.scanProgress.description)}</span>`;
  }
  if (ui.syncing) {
    return `<i class="sync-dot"></i><span>Sincronizando…</span>`;
  }
  return `<span>${escapeHtml(formatSyncRelative(panel?.lastSyncAt ?? null))}</span>`;
}

function renderFooter(panel: PanelState | null, showHandle = true): string {
  const handle = panel?.activeHandle ? displayHandle(panel.activeHandle) : "";
  const cancel =
    ui.syncing && ui.scanProgress?.cancellable !== false
      ? `<button type="button" class="cancel" id="cancel-scan">Cancelar</button>`
      : showHandle && handle
        ? `<span class="handle">${escapeHtml(handle)}</span>`
        : `<span></span>`;
  return `
    <footer class="eg-footer">
      <span class="status">${footerStatus(panel)}</span>
      ${cancel}
    </footer>
  `;
}

function renderToast(): string {
  if (!ui.toast) return "";
  return `
    <div class="eg-toast" role="status" aria-live="polite">
      <span>${escapeHtml(ui.toast.label)}</span>
      <button type="button" class="undo" id="undo-toast">${TOAST_UNDO}</button>
    </div>
  `;
}

function renderStateShell(options: {
  panel: PanelState | null;
  title: string;
  text: string;
  actions: string;
  extra?: string;
  art?: string;
  showTabs?: boolean;
  showRefresh?: boolean;
}): string {
  const types = { all: 0, reply: 0, quote: 0, dm: 0 };
  return `
    <section class="eg-panel">
      ${renderHeader(0, false, options.showRefresh ?? true)}
      ${options.showTabs ? renderTabs(types) : ""}
      <div class="eg-state-area">
        <div class="eg-state">
          ${options.art ? `<img class="eg-art" src="${escapeHtml(options.art)}" alt="">` : ""}
          <h1 class="eg-state-title">${escapeHtml(options.title)}</h1>
          <p class="eg-state-text">${escapeHtml(options.text)}</p>
          ${options.extra ?? ""}
          <div class="eg-state-actions">${options.actions}</div>
        </div>
      </div>
      ${renderFooter(options.panel)}
    </section>
  `;
}

function renderLoggedOut(panel: PanelState | null): string {
  return renderStateShell({
    panel,
    title: "Você não está logado no X",
    text: LOGGED_OUT_COPY,
    actions: `<button type="button" class="eg-cta eg-cta-primary" id="open-x">Abrir x.com ${ICONS.externalCta}</button>`,
    extra: `<p class="eg-gate-note">${escapeHtml(SAFETY_NOTE)}</p>`,
    showRefresh: false,
  });
}

function renderHandlePrompt(panel: PanelState | null): string {
  const empty = !ui.handleInput.trim();
  return `
    <section class="eg-panel">
      ${renderHeader(0, false, false)}
      <div class="eg-state-area">
        <div class="eg-state">
          <h1 class="eg-state-title">${escapeHtml(MISSING_HANDLE_PROMPT)}</h1>
          <p class="eg-state-text">${escapeHtml(MISSING_HANDLE_COPY)}</p>
          <form class="eg-handle-form" id="handle-form">
            <label class="eg-input${ui.handleError ? " is-error" : ""}">
              <span class="at">@</span>
              <input id="handle-input" value="${escapeHtml(ui.handleInput.replace(/^@+/, ""))}" placeholder="${escapeHtml(MISSING_HANDLE_PLACEHOLDER)}" aria-label="Seu @ no X" />
            </label>
            <button class="eg-cta eg-cta-primary" type="submit" id="save-handle"${empty ? " disabled" : ""}>${escapeHtml(MISSING_HANDLE_SAVE)}</button>
          </form>
          ${ui.handleError ? `<p class="eg-handle-error">${escapeHtml(ui.handleError)}</p>` : ""}
        </div>
      </div>
      ${renderFooter(panel, false)}
    </section>
  `;
}

function gateStepState(done: boolean, active: boolean): string {
  if (done) return "is-done";
  if (active) return "is-active";
  return "is-pending";
}

function renderGateStep(options: {
  index: number;
  done: boolean;
  active: boolean;
  titleHtml: string;
  subtitle: string;
  actionId: string;
  actionLabel: string;
}): string {
  const state = gateStepState(options.done, options.active);
  const mark = options.done ? ICONS.checkMark : String(options.index);
  const trailing = options.done
    ? `<span class="eg-done-pill">${ICONS.checkSm}${escapeHtml(GATE_DONE_LABEL)}</span>`
    : "";
  const body = options.done
    ? `<span class="eg-step-title">${options.titleHtml}</span>`
    : `<span class="eg-step-title">${options.titleHtml}</span>
            <span class="eg-step-row">
              <span class="eg-step-sub">${escapeHtml(options.subtitle)}</span>
              <button type="button" class="eg-step-btn" id="${options.actionId}">${escapeHtml(options.actionLabel)} ${ICONS.externalSm}</button>
            </span>`;
  return `
        <li class="eg-step ${state}">
          <span class="eg-step-mark" aria-hidden="true">${mark}</span>
          <span class="eg-step-body">
            ${body}
          </span>
          ${trailing}
        </li>`;
}

function renderGate(panel: PanelState): string {
  const snapshot = {
    followUnlocked: panel.followUnlocked,
    starUnlocked: panel.starUnlocked,
    gateUnlockedAt: panel.gateUnlockedAt,
    ownerBypass: false,
    unlocked: panel.gateUnlocked,
  };
  const next = nextIncompleteStep(snapshot);
  const doneCount = Number(panel.followUnlocked) + Number(panel.starUnlocked);
  const bothDone = doneCount === 2;
  return `
    <section class="eg-panel">
      ${renderHeader(0, false, false, true)}
      <div class="eg-unlock-area">
        <div class="eg-unlock">
          <img class="eg-art" src="assets/antique-key.png" alt="">
          <h1>${escapeHtml(GATE_TITLE)}</h1>
          <p class="eg-unlock-sub">${escapeHtml(GATE_COPY)}</p>
          <ol class="eg-steps" aria-label="Passos para desbloquear">
            ${renderGateStep({
              index: 1,
              done: panel.followUnlocked,
              active: next === "follow",
              titleHtml: `Seguir <span class="mono">@vipoliveiraxyz</span> no X`,
              subtitle: GATE_FOLLOW_SUB,
              actionId: "open-creator",
              actionLabel: GATE_FOLLOW_CTA,
            })}
            ${renderGateStep({
              index: 2,
              done: panel.starUnlocked,
              active: next === "star",
              titleHtml: `Dar star em <span class="mono">vipoliveira/engage</span>`,
              subtitle: GATE_STAR_SUB,
              actionId: "open-repo",
              actionLabel: GATE_STAR_CTA,
            })}
          </ol>
          <button type="button" class="eg-cta ${bothDone ? "eg-cta-primary" : "eg-cta-secondary"} eg-unlock-cta" id="verify-gate">${escapeHtml(GATE_VERIFY_CTA)}</button>
          <p class="eg-unlock-note">${escapeHtml(GATE_TRUST_NOTE)}</p>
          ${ui.gateNote ? `<p class="eg-gate-note">${escapeHtml(ui.gateNote)}</p>` : ""}
        </div>
      </div>
      <footer class="eg-footer">
        <span class="status">${doneCount} de 2 concluídos</span>
        <span class="handle">${escapeHtml(GATE_FOOTER_REPO)}</span>
      </footer>
    </section>
  `;
}

function renderNeedsNotifications(panel: PanelState): string {
  return renderStateShell({
    panel,
    art: "assets/laurel-crown.png",
    title: EMPTY_SYNC_TITLE,
    text: EMPTY_SYNC_COPY,
    showTabs: true,
    actions: `
      <button type="button" class="eg-cta eg-cta-primary" id="open-notifications">Abrir notificações no X ${ICONS.externalCta}</button>
      <button type="button" class="eg-textlink" id="sync">${escapeHtml(EMPTY_VERIFY_CTA)}</button>
    `,
  });
}

function renderInboxZero(panel: PanelState): string {
  return renderStateShell({
    panel,
    art: "assets/laurel-crown.png",
    title: INBOX_ZERO_TITLE,
    text: INBOX_ZERO_COPY,
    showTabs: true,
    actions: `
      <button type="button" class="eg-cta eg-cta-primary" id="open-notifications">Abrir notificações no X ${ICONS.externalCta}</button>
      <button type="button" class="eg-textlink" id="sync">${escapeHtml(EMPTY_VERIFY_CTA)}</button>
    `,
  });
}

function render(): void {
  if (!app) return;
  excerptObserver?.disconnect();
  const panel = ui.panel;
  const items = panel?.items ?? [];
  const pendingItems = items.filter((item) => item.status === "pending");
  const types = typeCounts(items, "pending");
  const visible = visiblePending();

  if (!panel?.loggedIn) {
    app.innerHTML = renderLoggedOut(panel);
    bind();
    return;
  }

  if (shouldPromptMissingHandle(panel)) {
    app.innerHTML = renderHandlePrompt(panel);
    bind();
    return;
  }

  if (panel && !panel.gateUnlocked) {
    app.innerHTML = renderGate(panel);
    bind();
    return;
  }

  if (pendingItems.length === 0 && !ui.syncing) {
    const emptyView = emptyQueueView({
      pendingCount: 0,
      lastNotificationsSyncAt: panel.lastNotificationsSyncAt,
    });
    app.innerHTML =
      emptyView === "needs-notifications" || ui.notificationsHint
        ? renderNeedsNotifications(panel)
        : renderInboxZero(panel);
    bind();
    ui.previousCount = 0;
    ui.enteringIds.clear();
    return;
  }

  if (ui.focusedId && !visible.some((item) => item.id === ui.focusedId)) {
    ui.focusedId = visible[0]?.id ?? null;
  }
  pruneExpandedIds(visible);

  app.innerHTML = `
    <section class="eg-panel">
      ${renderHeader(pendingItems.length, pendingItems.length > 0)}
      ${renderTabs(types)}
      ${ui.error ? `<p class="eg-notice">${escapeHtml(ui.error)}</p>` : ""}
      ${ui.notice && !ui.syncing ? `<p class="eg-notice">${escapeHtml(ui.notice)}</p>` : ""}
      ${
        visible.length === 0
          ? `<div class="eg-state-area"><div class="eg-state"><p class="eg-state-text">Nenhum item neste filtro.</p></div></div>`
          : `<section class="eg-list${ui.switchingTabs ? " is-switching" : ""}">${visible.map(renderItem).join("")}</section>`
      }
      ${renderToast()}
      ${renderFooter(panel)}
    </section>
  `;

  ui.previousCount = pendingItems.length;
  ui.enteringIds.clear();
  ui.switchingTabs = false;
  bind();
  refreshExcerptLayout();
  observeExcerptLayout();
  void document.fonts?.ready.then(() => {
    refreshExcerptLayout();
  });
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
    await refresh();
  }
}

function hideToast(): void {
  ui.toast = null;
  if (toastTimer !== undefined) {
    window.clearTimeout(toastTimer);
    toastTimer = undefined;
  }
  render();
}

function armToastTimer(): void {
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (toastPaused) {
      armToastTimer();
      return;
    }
    hideToast();
  }, UNDO_TOAST_MS);
}

function showToast(record: UndoRecord): void {
  ui.toast = record;
  toastPaused = false;
  armToastTimer();
}

async function undoToast(): Promise<void> {
  const record = ui.toast;
  if (!record) return;
  const result = await send<{ state?: PanelState }>({
    type: "SET_ITEM_STATUS",
    itemId: record.itemId,
    status: restoredStatus(record),
  });
  if (result.state) ui.panel = result.state;
  ui.focusedId = record.itemId;
  hideToast();
}

async function dismissItem(itemId: string, status: ItemStatus): Promise<void> {
  const item = ui.panel?.items.find((entry) => entry.id === itemId);
  if (!item || item.status !== "pending") return;
  const record = createUndoRecord(itemId, item.status, status);
  const card = findCard(itemId);
  ui.animating = true;

  if (card && !prefersReducedMotion()) {
    const height = card.offsetHeight;
    const siblings: HTMLElement[] = [];
    for (let el = card.nextElementSibling; el; el = el.nextElementSibling) {
      if (el instanceof HTMLElement) siblings.push(el);
    }
    card.classList.add("is-leaving");
    await wait(160);
    card.remove();
    for (const sibling of siblings) {
      sibling.style.transform = `translateY(${height}px)`;
      sibling.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
    }
    await wait(16);
    for (const sibling of siblings) {
      sibling.style.transform = "translateY(0)";
    }
    await wait(200);
  }

  const result = await send<{ state?: PanelState }>({
    type: "SET_ITEM_STATUS",
    itemId,
    status,
  });
  if (result.state) ui.panel = result.state;
  ui.animating = false;
  if (record) showToast(record);
  clearMessages();
  render();
}

function openFocusedItem(): void {
  const item = visiblePending().find((entry) => entry.id === ui.focusedId) ?? visiblePending()[0];
  if (!item) return;
  window.open(item.url, "_blank", "noopener,noreferrer");
}

function keyboardBlocked(): boolean {
  const panel = ui.panel;
  if (!panel?.loggedIn) return true;
  if (shouldPromptMissingHandle(panel)) return true;
  if (!panel.gateUnlocked) return true;
  return false;
}

async function saveHandle(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>("#handle-input");
  ui.handleInput = input?.value ?? "";
  const normalized = normalizeHandle(ui.handleInput);
  if (!normalized) {
    ui.handleError = MISSING_HANDLE_ERROR;
    render();
    return;
  }
  ui.handleError = null;
  const result = await saveHandleOverrideAndSync({
    handle: normalized,
    save: async (value) => {
      const saved = await send<{ ok: boolean; error?: string; state?: PanelState }>({
        type: "SET_HANDLE_OVERRIDE",
        handle: value,
      });
      if (saved.state) ui.panel = saved.state;
      if (!saved.ok) ui.handleError = saved.error ?? MISSING_HANDLE_ERROR;
      return saved;
    },
    sync: async () => {
      await runSync();
    },
  });
  if (!result.ok) render();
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

  document.querySelectorAll("#open-creator").forEach((node) => {
    node.addEventListener("click", async () => {
      await send({ type: "OPEN_CREATOR_PROFILE" });
    });
  });
  document.querySelectorAll("#open-repo").forEach((node) => {
    node.addEventListener("click", async () => {
      await send({ type: "OPEN_ENGAGE_REPO" });
    });
  });

  document.querySelector("#verify-gate")?.addEventListener("click", async () => {
    const result = await send<GateVerifyResponse>({ type: "VERIFY_GATE" });
    if (result.state) ui.panel = result.state;
    ui.gateNote = result.gateUnlocked ? null : result.note;
    render();
  });

  document.querySelector("#handle-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void saveHandle();
  });

  document.querySelector<HTMLInputElement>("#handle-input")?.addEventListener("input", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    ui.handleInput = input.value;
    const save = document.querySelector<HTMLButtonElement>("#save-handle");
    if (save) save.disabled = !input.value.trim();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-type]").forEach((button) => {
    button.addEventListener("click", () => {
      ui.type = button.dataset.type as TypeFilter;
      ui.switchingTabs = true;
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

  document.querySelectorAll<HTMLElement>(".eg-item").forEach((card) => {
    const itemId = card.dataset.id;
    if (!itemId) return;
    card.addEventListener("click", () => {
      ui.focusedId = itemId;
      document.querySelectorAll<HTMLElement>(".eg-item").forEach((node) => {
        node.dataset.focused = node.dataset.id === itemId ? "true" : "false";
      });
    });
    card.querySelectorAll<HTMLButtonElement>("[data-action='status']").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const status = button.dataset.status as ItemStatus;
        void dismissItem(itemId, status);
      });
    });
    card.querySelector<HTMLButtonElement>("[data-action='excerpt']")?.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleExcerpt(itemId);
    });
  });

  const toast = document.querySelector<HTMLElement>(".eg-toast");
  toast?.addEventListener("mouseenter", () => {
    toastPaused = true;
  });
  toast?.addEventListener("mouseleave", () => {
    toastPaused = false;
  });
  toast?.addEventListener("focusin", () => {
    toastPaused = true;
  });
  toast?.addEventListener("focusout", () => {
    toastPaused = false;
  });
  document.querySelector("#undo-toast")?.addEventListener("click", () => {
    void undoToast();
  });
}

document.addEventListener("keydown", (event) => {
  const action = queueKeyAction(event, {
    blocked: keyboardBlocked(),
    toastVisible: Boolean(ui.toast),
  });
  if (!action) return;
  if (
    action.type === "open" &&
    event.target instanceof HTMLElement &&
    event.target.closest("[data-action='excerpt']")
  ) {
    return;
  }
  event.preventDefault();

  if (action.type === "undo") {
    void undoToast();
    return;
  }
  if (action.type === "tab") {
    ui.type = nextTypeFilter(ui.type, action.delta);
    ui.switchingTabs = true;
    render();
    return;
  }

  const visible = visiblePending();
  if (action.type === "move") {
    const current = visible.findIndex((item) => item.id === ui.focusedId);
    const next = moveFocusedIndex(current, visible.length, action.delta);
    ui.focusedId = visible[next]?.id ?? null;
    render();
    document.querySelector<HTMLElement>('.eg-item[data-focused="true"]')?.scrollIntoView({ block: "nearest" });
    return;
  }

  if (!ui.focusedId) ui.focusedId = visible[0]?.id ?? null;
  if (!ui.focusedId) return;
  if (action.type === "open") {
    openFocusedItem();
    return;
  }
  if (action.type === "replied") {
    void dismissItem(ui.focusedId, "replied");
    return;
  }
  if (action.type === "ignored") {
    void dismissItem(ui.focusedId, "ignored");
  }
});

window.addEventListener("resize", () => {
  refreshExcerptLayout();
});

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") void refresh();
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message?.type !== "SCAN_PROGRESS" || !ui.syncing) return;
  ui.scanProgress = message.progress;
  render();
});

void refresh();
