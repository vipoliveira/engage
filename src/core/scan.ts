import { isUsableCapture } from "./capture-guard";
import type { CaptureResult, ProfilePost } from "./types";
import { messagesUrl, notificationsUrl, profileUrl } from "../shared/urls";

export type RetroScanStage = 1 | 2 | 3;

export const SCAN_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

export const SCAN_MAX_SCROLLS = {
  notifications: 8,
  profile: 6,
  thread: 4,
  messages: 6,
} as const;

export const SCAN_MAX_THREADS = 8;

export const SCAN_DELAYS = {
  afterNavigateMs: [900, 1600] as const,
  afterScrollMs: [650, 1300] as const,
  betweenThreadsMs: [1000, 1800] as const,
};

export const SCAN_STAGE_COPY: Record<RetroScanStage, { index: string; description: string; label: string }> = {
  1: { index: "1/3", description: "Notificações…", label: "1/3 Notificações…" },
  2: { index: "2/3", description: "Posts e respostas…", label: "2/3 Posts e respostas…" },
  3: { index: "3/3", description: "Mensagens diretas…", label: "3/3 Mensagens diretas…" },
};

export const CHAT_LOCK_NOTICE =
  "X Chat pediu um PIN ou está indisponível. Replies e reposts foram sincronizados.";

export const SCAN_CANCELLED_NOTICE = "Varredura cancelada. Os itens já capturados foram mantidos.";

export interface ScanProgress {
  kind: "scan";
  stage: RetroScanStage;
  percent: number;
  label: string;
  index: string;
  description: string;
  cancellable: boolean;
}

export interface ScanScrollResult {
  atBottom: boolean;
}

export interface ScanDriver {
  now(): number;
  random(): number;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  ensureTab(signal: AbortSignal): Promise<{ tabId: number }>;
  navigate(tabId: number, url: string, signal: AbortSignal): Promise<void>;
  capture(tabId: number, signal: AbortSignal): Promise<CaptureResult | null>;
  scroll(tabId: number, signal: AbortSignal): Promise<ScanScrollResult>;
  applyCapture(capture: CaptureResult): Promise<void>;
  reportProgress(progress: ScanProgress): Promise<void>;
  getOwnerHandle(): Promise<string | null>;
}

export interface ScanOutcome {
  ok: boolean;
  cancelled: boolean;
  readNotifications: boolean;
  chatLocked: boolean;
  notice: string | null;
  error: string | null;
  captures: CaptureResult[];
}

export function scanStageLabel(stage: RetroScanStage): string {
  return SCAN_STAGE_COPY[stage].label;
}

export function scanProgressPercent(stage: RetroScanStage, stageFraction: number): number {
  const clamped = Math.min(1, Math.max(0, stageFraction));
  const start = (stage - 1) / 3;
  return Math.round((start + clamped / 3) * 100);
}

export function humanDelayMs(range: readonly [number, number], random: () => number): number {
  const [min, max] = range;
  return Math.round(min + (max - min) * random());
}

export function isOlderThanLookback(iso: string | null, nowMs: number, lookbackMs = SCAN_LOOKBACK_MS): boolean {
  if (!iso) return false;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return false;
  return nowMs - then > lookbackMs;
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && (error.name === "AbortError" || error.message === "Aborted"))
  );
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
}

export async function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function uniquePosts(posts: ProfilePost[], nowMs: number): ProfilePost[] {
  const seen = new Set<string>();
  const next: ProfilePost[] = [];
  for (const post of posts) {
    if (seen.has(post.tweetId)) continue;
    if (isOlderThanLookback(post.createdAt, nowMs)) continue;
    seen.add(post.tweetId);
    next.push(post);
    if (next.length >= SCAN_MAX_THREADS) break;
  }
  return next;
}

async function pacedDelay(
  driver: ScanDriver,
  range: readonly [number, number],
  signal: AbortSignal,
): Promise<void> {
  await driver.sleep(humanDelayMs(range, () => driver.random()), signal);
}

async function captureAndApply(
  driver: ScanDriver,
  tabId: number,
  signal: AbortSignal,
  captures: CaptureResult[],
): Promise<CaptureResult | null> {
  throwIfAborted(signal);
  const capture = await driver.capture(tabId, signal);
  if (!capture) return null;
  captures.push(capture);
  if (isUsableCapture(capture) || capture.chatLocked) {
    await driver.applyCapture(capture);
  }
  return capture;
}

async function scanSurface(input: {
  driver: ScanDriver;
  tabId: number;
  url: string;
  maxScrolls: number;
  signal: AbortSignal;
  captures: CaptureResult[];
  onCapture?: (capture: CaptureResult) => void;
}): Promise<CaptureResult | null> {
  const { driver, tabId, url, maxScrolls, signal, captures, onCapture } = input;
  await driver.navigate(tabId, url, signal);
  await pacedDelay(driver, SCAN_DELAYS.afterNavigateMs, signal);

  let last: CaptureResult | null = null;
  for (let step = 0; step <= maxScrolls; step += 1) {
    throwIfAborted(signal);
    const capture = await captureAndApply(driver, tabId, signal, captures);
    if (capture) {
      last = capture;
      onCapture?.(capture);
      if (capture.chatLocked) return capture;
      if (isOlderThanLookback(capture.oldestVisibleAt, driver.now())) break;
    }
    if (step === maxScrolls) break;
    const scrolled = await driver.scroll(tabId, signal);
    await pacedDelay(driver, SCAN_DELAYS.afterScrollMs, signal);
    if (scrolled.atBottom) {
      const tail = await captureAndApply(driver, tabId, signal, captures);
      if (tail) {
        last = tail;
        onCapture?.(tail);
      }
      break;
    }
  }
  return last;
}

export async function runRetroactiveScan(
  driver: ScanDriver,
  signal: AbortSignal,
): Promise<ScanOutcome> {
  const captures: CaptureResult[] = [];
  let readNotifications = false;
  let chatLocked = false;
  let notice: string | null = null;
  const profilePosts: ProfilePost[] = [];

  const report = async (stage: RetroScanStage, fraction: number): Promise<void> => {
    const copy = SCAN_STAGE_COPY[stage];
    await driver.reportProgress({
      kind: "scan",
      stage,
      percent: scanProgressPercent(stage, fraction),
      label: copy.label,
      index: copy.index,
      description: copy.description,
      cancellable: true,
    });
  };

  try {
    throwIfAborted(signal);
    const tab = await driver.ensureTab(signal);

    await report(1, 0.05);
    await scanSurface({
      driver,
      tabId: tab.tabId,
      url: notificationsUrl(),
      maxScrolls: SCAN_MAX_SCROLLS.notifications,
      signal,
      captures,
      onCapture: (capture) => {
        if (isUsableCapture(capture)) readNotifications = true;
      },
    });
    await report(1, 1);

    const ownerHandle = (await driver.getOwnerHandle()) ?? captures.find((capture) => capture.detectedHandle)?.detectedHandle ?? null;

    await report(2, 0.05);
    if (ownerHandle) {
      await scanSurface({
        driver,
        tabId: tab.tabId,
        url: profileUrl(ownerHandle),
        maxScrolls: SCAN_MAX_SCROLLS.profile,
        signal,
        captures,
        onCapture: (capture) => {
          profilePosts.push(...capture.profilePosts);
        },
      });

      const threads = uniquePosts(profilePosts, driver.now());
      for (let index = 0; index < threads.length; index += 1) {
        throwIfAborted(signal);
        const thread = threads[index];
        if (!thread) continue;
        await report(2, (index + 1) / (threads.length + 1));
        await scanSurface({
          driver,
          tabId: tab.tabId,
          url: thread.url,
          maxScrolls: SCAN_MAX_SCROLLS.thread,
          signal,
          captures,
        });
        if (index < threads.length - 1) {
          await pacedDelay(driver, SCAN_DELAYS.betweenThreadsMs, signal);
        }
      }
    }
    await report(2, 1);

    await report(3, 0.05);
    const dmCapture = await scanSurface({
      driver,
      tabId: tab.tabId,
      url: messagesUrl(),
      maxScrolls: SCAN_MAX_SCROLLS.messages,
      signal,
      captures,
    });
    if (dmCapture?.chatLocked || captures.some((capture) => capture.chatLocked)) {
      chatLocked = true;
      notice = CHAT_LOCK_NOTICE;
    }
    await report(3, 1);

    const usable = captures.some((capture) => isUsableCapture(capture) || capture.chatLocked);
    return {
      ok: usable || readNotifications,
      cancelled: false,
      readNotifications,
      chatLocked,
      notice,
      error: usable || readNotifications ? null : "Não foi possível ler as páginas do X. Tente sincronizar de novo.",
      captures,
    };
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      return {
        ok: captures.some((capture) => isUsableCapture(capture)),
        cancelled: true,
        readNotifications,
        chatLocked,
        notice: SCAN_CANCELLED_NOTICE,
        error: null,
        captures,
      };
    }
    return {
      ok: false,
      cancelled: false,
      readNotifications,
      chatLocked,
      notice,
      error: error instanceof Error ? error.message : "Falha ao sincronizar.",
      captures,
    };
  }
}
