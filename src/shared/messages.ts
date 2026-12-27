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
  | { type: "SCROLL_PAGE" };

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
