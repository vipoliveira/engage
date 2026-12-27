/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filterAndSortQueue } from "../src/core/queue";
import { emptyMeta, type QueueItem } from "../src/core/types";
import type { PanelState } from "../src/shared/messages";

const LONG_REPLY =
  "Este reply e longo o bastante para passar de tres linhas no painel lateral, com detalhes sobre o lancamento, o rascunho e o pedido de revisao ainda hoje.";
const SHORT_REPLY = "Você vai cobrir o lançamento?";
const LONG_DM =
  "Mensagem direta bem longa para o card da fila, pedindo revisao do texto, confirmacao de horario e um retorno antes do fim do dia com os ajustes combinados.";

type StatusMessage = { type: "SET_ITEM_STATUS"; itemId: string; status: QueueItem["status"] };

interface ChromeHarness {
  sendMessage: ReturnType<typeof vi.fn>;
  storageListeners: Array<(changes: unknown, area: string) => void>;
}

const panel = {
  items: [] as QueueItem[],
  chrome: null as ChromeHarness | null,
};

function queueItem(overrides: Partial<QueueItem>): QueueItem {
  return {
    id: "reply:1",
    type: "reply",
    status: "pending",
    authorHandle: "marina_leitora",
    authorName: "Marina Leitora",
    excerpt: SHORT_REPLY,
    tweetId: "1",
    conversationId: null,
    inReplyToTweetId: null,
    url: "https://x.com/marina_leitora/status/1",
    createdAt: "2026-12-20T10:00:00.000Z",
    firstSeenAt: "2026-12-20T10:00:00.000Z",
    lastSeenAt: "2026-12-20T10:00:00.000Z",
    statusUpdatedAt: null,
    unreadCount: null,
    ...overrides,
  };
}

function panelState(items: QueueItem[]): PanelState {
  return {
    meta: emptyMeta(),
    activeHandle: "vipoliveiraxyz",
    lastSyncAt: "2026-12-27T12:00:00.000Z",
    items,
    pendingCount: items.filter((item) => item.status === "pending").length,
    xTabOpen: true,
    loggedIn: true,
    lastNotificationsSyncAt: "2026-12-27T12:00:00.000Z",
    missingHandle: false,
    followUnlocked: true,
    starUnlocked: true,
    gateUnlocked: true,
    gateUnlockedAt: "2026-12-27T12:00:00.000Z",
  };
}

function installMatchMedia(): void {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia;
}

function mockExcerptMetrics(overflowAfter = 80): void {
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      if (!(this instanceof HTMLElement) || !this.classList.contains("eg-text")) return 0;
      if (!this.classList.contains("is-clamp")) return this.scrollHeight;
      return 58;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get() {
      if (!(this instanceof HTMLElement) || !this.classList.contains("eg-text")) return 0;
      return (this.textContent ?? "").length > overflowAfter ? 160 : 40;
    },
  });
}

function installPolyfills(): void {
  if (typeof CSS === "undefined" || typeof CSS.escape !== "function") {
    vi.stubGlobal("CSS", {
      escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`),
    });
  }
  if (typeof HTMLElement.prototype.scrollIntoView !== "function") {
    HTMLElement.prototype.scrollIntoView = () => undefined;
  }
}

function installChrome(): ChromeHarness {
  const storageListeners: Array<(changes: unknown, area: string) => void> = [];
  const sendMessage = vi.fn(async (message: { type: string; itemId?: string; status?: QueueItem["status"] }) => {
    if (message.type === "GET_PANEL_STATE") return panelState(panel.items);
    if (message.type === "SET_ITEM_STATUS" && message.itemId && message.status) {
      panel.items = panel.items.map((item) =>
        item.id === message.itemId ? { ...item, status: message.status ?? item.status } : item,
      );
      return { state: panelState(panel.items) };
    }
    return {};
  });

  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage,
      onMessage: { addListener: vi.fn() },
    },
    storage: {
      onChanged: {
        addListener: (listener: (changes: unknown, area: string) => void) => {
          storageListeners.push(listener);
        },
      },
    },
  });

  return { sendMessage, storageListeners };
}

async function showQueue(items: QueueItem[]): Promise<void> {
  panel.items = items.map((item) => ({ ...item, status: "pending" }));
  mockExcerptMetrics();
  panel.chrome?.storageListeners[0]?.({}, "local");
  const expectedIds = filterAndSortQueue(panel.items, {
    status: "pending",
    type: "all",
    authorQuery: "",
    sort: "oldest",
  }).map((item) => item.id);
  await vi.waitFor(() => {
    const rendered = [...document.querySelectorAll<HTMLElement>(".eg-item")].map((entry) => entry.dataset.id);
    expect(rendered).toEqual(expectedIds);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-action='excerpt']").forEach((toggle) => {
    if (toggle.getAttribute("aria-expanded") === "true") toggle.click();
  });
}

function card(id: string): HTMLElement {
  const node = [...document.querySelectorAll<HTMLElement>(".eg-item")].find((entry) => entry.dataset.id === id);
  if (!node) throw new Error(`missing card ${id}`);
  return node;
}

function excerptToggle(id: string): HTMLButtonElement {
  const node = card(id).querySelector<HTMLButtonElement>("[data-action='excerpt']");
  if (!node) throw new Error(`missing excerpt toggle ${id}`);
  return node;
}

function press(key: string): void {
  document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

describe("side panel queue excerpt clamp", () => {
  beforeAll(async () => {
    document.body.innerHTML = `<div id="app"></div>`;
    installPolyfills();
    installMatchMedia();
    mockExcerptMetrics();
    panel.items = [
      queueItem({ id: "reply:short", tweetId: "short", excerpt: SHORT_REPLY }),
    ];
    panel.chrome = installChrome();
    vi.stubGlobal("open", vi.fn());
    await import("../src/sidepanel/main");
    await vi.waitFor(() => {
      expect(document.querySelectorAll(".eg-item").length).toBe(1);
    });
  });

  beforeEach(async () => {
    panel.chrome?.sendMessage.mockClear();
    vi.mocked(window.open).mockClear();
  });

  afterEach(() => {
    mockExcerptMetrics();
  });

  it("clamps every card and shows Ver mais only when the excerpt overflows", async () => {
    await showQueue([
      queueItem({ id: "reply:short", tweetId: "short", excerpt: SHORT_REPLY }),
      queueItem({
        id: "reply:long",
        tweetId: "long",
        excerpt: LONG_REPLY,
        url: "https://x.com/marina_leitora/status/long",
      }),
      queueItem({
        id: "dm:long",
        type: "dm",
        tweetId: "111-222",
        conversationId: "111-222",
        excerpt: LONG_DM,
        url: "https://x.com/messages/111-222",
      }),
    ]);

    expect(card("reply:short").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(true);
    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(true);
    expect(card("dm:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(true);

    expect(excerptToggle("reply:short").hidden).toBe(true);
    expect(excerptToggle("reply:long").hidden).toBe(false);
    expect(excerptToggle("reply:long").textContent).toBe("Ver mais");
    expect(excerptToggle("reply:long").type).toBe("button");
    expect(excerptToggle("reply:long").getAttribute("aria-expanded")).toBe("false");
    expect(excerptToggle("dm:long").hidden).toBe(false);
  });

  it("expands and collapses a long card with Ver mais and Ver menos", async () => {
    await showQueue([
      queueItem({
        id: "reply:long",
        tweetId: "long",
        excerpt: LONG_REPLY,
      }),
    ]);

    const toggle = excerptToggle("reply:long");
    toggle.click();

    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(false);
    expect(toggle.hidden).toBe(false);
    expect(toggle.textContent).toBe("Ver menos");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    toggle.click();

    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(true);
    expect(toggle.textContent).toBe("Ver mais");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("remeasures overflow after a Side Panel resize and keeps an expanded card open", async () => {
    await showQueue([
      queueItem({
        id: "reply:long",
        tweetId: "long",
        excerpt: LONG_REPLY,
      }),
    ]);

    excerptToggle("reply:long").click();
    expect(excerptToggle("reply:long").textContent).toBe("Ver menos");

    mockExcerptMetrics(400);
    window.dispatchEvent(new Event("resize"));

    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(false);
    expect(excerptToggle("reply:long").textContent).toBe("Ver menos");
    expect(excerptToggle("reply:long").getAttribute("aria-expanded")).toBe("true");

    excerptToggle("reply:long").click();
    expect(excerptToggle("reply:long").hidden).toBe(true);
    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(true);
  });

  it("preserves expanded cards across a queue refresh", async () => {
    await showQueue([
      queueItem({
        id: "reply:long",
        tweetId: "long",
        excerpt: LONG_REPLY,
      }),
      queueItem({
        id: "reply:short",
        tweetId: "short",
        excerpt: SHORT_REPLY,
        createdAt: "2026-12-21T10:00:00.000Z",
      }),
    ]);

    excerptToggle("reply:long").click();
    panel.chrome?.storageListeners[0]?.({}, "local");
    await vi.waitFor(() => {
      expect(excerptToggle("reply:long").textContent).toBe("Ver menos");
    });
    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(false);
    expect(excerptToggle("reply:short").hidden).toBe(true);

    press("ArrowDown");
    expect(excerptToggle("reply:long").textContent).toBe("Ver menos");
    expect(card("reply:long").querySelector(".eg-text")?.classList.contains("is-clamp")).toBe(false);
  });

  it("keeps arrow, E, I, and open keyboard navigation working with the excerpt toggle", async () => {
    await showQueue([
      queueItem({
        id: "reply:short",
        tweetId: "short",
        excerpt: SHORT_REPLY,
        url: "https://x.com/marina_leitora/status/short",
      }),
      queueItem({
        id: "reply:long",
        tweetId: "long",
        excerpt: LONG_REPLY,
        createdAt: "2026-12-21T10:00:00.000Z",
        url: "https://x.com/marina_leitora/status/long",
      }),
    ]);

    card("reply:short").click();
    excerptToggle("reply:long").focus();
    press("ArrowDown");
    expect(card("reply:long").dataset.focused).toBe("true");

    press("ArrowUp");
    expect(card("reply:short").dataset.focused).toBe("true");

    press("o");
    press("O");
    expect(panel.chrome?.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "SET_ITEM_STATUS" }),
    );

    press("Enter");
    expect(window.open).toHaveBeenCalledWith(
      "https://x.com/marina_leitora/status/short",
      "_blank",
      "noopener,noreferrer",
    );

    press("e");
    await vi.waitFor(() => {
      expect(panel.chrome?.sendMessage).toHaveBeenCalledWith({
        type: "SET_ITEM_STATUS",
        itemId: "reply:short",
        status: "replied",
      } satisfies StatusMessage);
    });

    await vi.waitFor(() => {
      expect(document.querySelector('.eg-item[data-id="reply:long"]')).toBeTruthy();
      expect(document.querySelector('.eg-item[data-id="reply:short"]')).toBeNull();
    });

    press("i");
    await vi.waitFor(() => {
      expect(panel.chrome?.sendMessage).toHaveBeenCalledWith({
        type: "SET_ITEM_STATUS",
        itemId: "reply:long",
        status: "ignored",
      } satisfies StatusMessage);
    });
  });
});
