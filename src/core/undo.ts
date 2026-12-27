import type { ItemStatus } from "./types";

export const UNDO_TOAST_MS = 4000;
export const TOAST_REPLIED = "Marcado como respondido";
export const TOAST_IGNORED = "Item ignorado";
export const TOAST_UNDO = "Desfazer";

export interface UndoRecord {
  itemId: string;
  previousStatus: ItemStatus;
  nextStatus: ItemStatus;
  label: string;
}

export function toastLabelForStatus(status: ItemStatus): string | null {
  if (status === "replied") return TOAST_REPLIED;
  if (status === "ignored") return TOAST_IGNORED;
  return null;
}

export function createUndoRecord(
  itemId: string,
  previousStatus: ItemStatus,
  nextStatus: ItemStatus,
): UndoRecord | null {
  const label = toastLabelForStatus(nextStatus);
  if (!label) return null;
  return { itemId, previousStatus, nextStatus, label };
}

export function restoredStatus(record: UndoRecord): ItemStatus {
  return record.previousStatus;
}
