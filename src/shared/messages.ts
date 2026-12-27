import type { ScanProgress } from "../core/scan";
import type { AppMeta, CaptureResult, ItemStatus, QueueItem } from "../core/types";

export type ExtensionMessage =
  | { type: "GET_PANEL_STATE" }
  | { type: "SYNC" }
  | { type: "CANCEL_SCAN" }
  | { type: "SCAN_PROGRESS"; progress: ScanProgress }
  | { type: "OPEN_NOTIFICATIONS" }
  | { type: "SET_HANDLE_OVERRIDE"; handle: string | null }
  | { type: "SET_ITEM_STATUS"; itemId: string; status: ItemStatus }
  | { type: "CAPTURE_RESULT"; payload: CaptureResult }
  | { type: "START_CAPTURE" }
  | { type: "SCROLL_PAGE" }
  | { type: "OPEN_CREATOR_PROFILE" }
  | { type: "OPEN_ENGAGE_REPO" }
  | { type: "VERIFY_GATE" }
  | { type: "GATE_STAR_RESULT"; starred: boolean; pageUrl: string }
  | { type: "START_STAR_CHECK" };

export interface PanelState {
  meta: AppMeta;
  activeHandle: string | null;
  lastSyncAt: string | null;
  items: QueueItem[];
  pendingCount: number;
  xTabOpen: boolean;
  loggedIn: boolean;
  lastNotificationsSyncAt: string | null;
  missingHandle: boolean;
  followUnlocked: boolean;
  starUnlocked: boolean;
  gateUnlocked: boolean;
  gateUnlockedAt: string | null;
}

export interface GateVerifyResponse {
  ok: boolean;
  followUnlocked: boolean;
  starUnlocked: boolean;
  gateUnlocked: boolean;
  note: string | null;
  state?: PanelState;
}

export interface StarCheckResult {
  starred: boolean;
  pageUrl: string;
}

export interface SyncResponse {
  ok: boolean;
  cancelled: boolean;
  needsNotificationsTab: boolean;
  error?: string;
  notice?: string;
  state?: PanelState;
}

export interface ScrollPageResponse {
  atBottom: boolean;
  scrolled: boolean;
  scrollY: number;
}
