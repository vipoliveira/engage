import { isReservedPathSegment, normalizeHandle } from "../core/handles";
import { isNotificationsPath } from "../shared/urls";

export type XPageKind =
  | "notifications"
  | "mentions"
  | "status"
  | "profile"
  | "messages"
  | "other";

export interface ParsedXPage {
  kind: XPageKind;
  handle: string | null;
  statusId: string | null;
  conversationId: string | null;
}

const EMPTY_PAGE: ParsedXPage = {
  kind: "other",
  handle: null,
  statusId: null,
  conversationId: null,
};

export function parseXPage(pageUrl: string): ParsedXPage {
  try {
    const url = new URL(pageUrl);
    const parts = url.pathname.split("/").filter(Boolean);

    if (isNotificationsPath(url.pathname) && parts[1] === "mentions") {
      return { kind: "mentions", handle: null, statusId: null, conversationId: null };
    }
    if (isNotificationsPath(url.pathname)) {
      return { kind: "notifications", handle: null, statusId: null, conversationId: null };
    }
    if (parts[0] === "messages") {
      return {
        kind: "messages",
        handle: null,
        statusId: null,
        conversationId: parts[1] ?? null,
      };
    }
    if (parts[0] === "i" && parts[1] === "chat") {
      return {
        kind: "messages",
        handle: null,
        statusId: null,
        conversationId: parts[2] ?? null,
      };
    }

    const handle = normalizeHandle(parts[0] ?? null);
    if (handle && !isReservedPathSegment(handle) && parts[1] === "status" && parts[2] && /^\d+$/.test(parts[2])) {
      return { kind: "status", handle, statusId: parts[2], conversationId: parts[2] };
    }

    if (handle && !isReservedPathSegment(handle) && (parts.length === 1 || parts[1] === "with_replies")) {
      return { kind: "profile", handle, statusId: null, conversationId: null };
    }

    return {
      kind: "other",
      handle: handle && !isReservedPathSegment(handle) ? handle : null,
      statusId: null,
      conversationId: null,
    };
  } catch {
    return EMPTY_PAGE;
  }
}

export function isMessagesPage(pageUrl: string): boolean {
  return parseXPage(pageUrl).kind === "messages";
}
