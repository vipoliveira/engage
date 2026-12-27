import type { SyncProgressStage } from "../core/sync";
import type { AppMeta, CaptureResult, ItemStatus, QueueItem } from "../core/types";

export type ExtensionMessage =
  | { type: "GET_PANEL_STATE" }
  | { type: "SYNC" }
  | { type: "SYNC_PROGRESS"; stage: SyncProgressStage }
  | { type: "OPEN_NOTIFICATIONS" }
  | { type: "SET_HANDLE_OVERRIDE"; handle: string | null }
  | { type: "SET_ITEM_STATUS"; itemId: string; status: ItemStatus }
  | { type: "CAPTURE_RESULT"; payload: CaptureResult }
  | { type: "START_CAPTURE" };

export interface PanelState {
  meta: AppMeta;
  activeHandle: string | null;
  lastSyncAt: string | null;
  items: QueueItem[];
  pendingCount: number;
  xTabOpen: boolean;
  loggedIn: boolean;
  lastNotificationsSyncAt: string | null;
}

export interface SyncResponse {
  ok: boolean;
  needsNotificationsTab: boolean;
  error?: string;
  notice?: string;
  state?: PanelState;
}
