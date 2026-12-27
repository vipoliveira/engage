import { isReservedPathSegment, normalizeHandle } from "../core/handles";

export type XPageKind = "notifications" | "mentions" | "status" | "other";

export interface ParsedXPage {
  kind: XPageKind;
  handle: string | null;
  statusId: string | null;
}

export function parseXPage(pageUrl: string): ParsedXPage {
  try {
    const url = new URL(pageUrl);
    const parts = url.pathname.split("/").filter(Boolean);

    if (parts[0] === "notifications" && parts[1] === "mentions") {
      return { kind: "mentions", handle: null, statusId: null };
    }
    if (parts[0] === "notifications") {
      return { kind: "notifications", handle: null, statusId: null };
    }

    const handle = normalizeHandle(parts[0] ?? null);
    if (handle && !isReservedPathSegment(handle) && parts[1] === "status" && parts[2] && /^\d+$/.test(parts[2])) {
      return { kind: "status", handle, statusId: parts[2] };
    }

    return { kind: "other", handle: handle && !isReservedPathSegment(handle) ? handle : null, statusId: null };
  } catch {
    return { kind: "other", handle: null, statusId: null };
  }
}
