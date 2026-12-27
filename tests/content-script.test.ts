/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://x.com/notifications" }
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ENGAGE_CONTENT_SCRIPT_INIT_KEY,
  initContentScript,
  isExtensionContextValid,
  safeSendMessage,
  teardown,
  type EngageContentScriptGuard,
} from "../src/content/content-runtime";

type MessageListener = (
  message: { type: string },
  sender: unknown,
  sendResponse: (response?: unknown) => void,
) => boolean;

interface ChromeRuntimeMock {
  id?: string | undefined;
  sendMessage: ReturnType<typeof vi.fn>;
  onMessage: {
    addListener: ReturnType<typeof vi.fn>;
    removeListener: ReturnType<typeof vi.fn>;
    listeners: MessageListener[];
  };
}

function installChrome(options: {
  id?: string;
  sendMessage?: ChromeRuntimeMock["sendMessage"];
} = {}): ChromeRuntimeMock {
  const listeners: MessageListener[] = [];
  const runtime: ChromeRuntimeMock = {
    sendMessage: options.sendMessage ?? vi.fn(() => Promise.resolve()),
    onMessage: {
      listeners,
      addListener: vi.fn((listener: MessageListener) => {
        listeners.push(listener);
      }),
      removeListener: vi.fn((listener: MessageListener) => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      }),
    },
  };
  if (options.id !== undefined) runtime.id = options.id;
  vi.stubGlobal("chrome", { runtime });
  return runtime;
}

function currentGuard(): EngageContentScriptGuard | undefined {
  return (window as Window & { [ENGAGE_CONTENT_SCRIPT_INIT_KEY]?: EngageContentScriptGuard })[
    ENGAGE_CONTENT_SCRIPT_INIT_KEY
  ];
}

async function flushObserver(): Promise<void> {
  document.documentElement.appendChild(document.createElement("span"));
  await Promise.resolve();
  await Promise.resolve();
}

describe("content script runtime hardening", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "<main>Engage</main>";
    teardown();
    delete (window as Window & { [ENGAGE_CONTENT_SCRIPT_INIT_KEY]?: EngageContentScriptGuard })[
      ENGAGE_CONTENT_SCRIPT_INIT_KEY
    ];
  });

  afterEach(() => {
    teardown();
    delete (window as Window & { [ENGAGE_CONTENT_SCRIPT_INIT_KEY]?: EngageContentScriptGuard })[
      ENGAGE_CONTENT_SCRIPT_INIT_KEY
    ];
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("disconnects the observer, clears timers, and sends nothing after the context is invalidated", async () => {
    const runtime = installChrome({ id: "runtime-a" });
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");

    initContentScript();
    expect(runtime.onMessage.listeners).toHaveLength(1);
    expect(currentGuard()?.runtimeId).toBe("runtime-a");

    delete runtime.id;
    expect(isExtensionContextValid()).toBe(false);

    await expect(flushObserver()).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(800);

    expect(disconnect).toHaveBeenCalled();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    expect(runtime.sendMessage).not.toHaveBeenCalled();
    expect(currentGuard()).toBeUndefined();
    expect(runtime.onMessage.listeners).toHaveLength(0);
  });

  it("catches a synchronous sendMessage throw and tears down without throwing", async () => {
    const runtime = installChrome({
      id: "runtime-a",
      sendMessage: vi.fn(() => {
        throw new Error("Extension context invalidated.");
      }),
    });
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");

    initContentScript();

    await vi.advanceTimersByTimeAsync(800);

    expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
    expect(currentGuard()).toBeUndefined();
  });

  it("catches a synchronous sendMessage throw while the context is still marked valid", async () => {
    const runtime = installChrome({
      id: "runtime-a",
      sendMessage: vi.fn(() => {
        throw new Error("Extension context invalidated.");
      }),
    });
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");

    initContentScript();
    expect(() => {
      safeSendMessage({ type: "START_CAPTURE" });
    }).not.toThrow();

    expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
    expect(currentGuard()).toBeUndefined();
  });

  it("swallows a rejected sendMessage promise and tears down when the context is invalidated", async () => {
    const runtime = installChrome({ id: "runtime-a" });
    runtime.sendMessage.mockImplementation(() => {
      delete runtime.id;
      return Promise.reject(new Error("Extension context invalidated."));
    });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      initContentScript();
      safeSendMessage({ type: "START_CAPTURE" });
      await Promise.resolve();
      await Promise.resolve();

      expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
      expect(currentGuard()).toBeUndefined();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("swallows a rejected sendMessage promise for a closed channel without an unhandled rejection", async () => {
    const runtime = installChrome({
      id: "runtime-a",
      sendMessage: vi.fn(() =>
        Promise.reject(new Error("Could not establish connection. Receiving end does not exist.")),
      ),
    });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      initContentScript();
      await vi.advanceTimersByTimeAsync(800);
      await Promise.resolve();
      await Promise.resolve();

      expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
      expect(currentGuard()?.runtimeId).toBe("runtime-a");
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("does not register a duplicate observer or listener for the same runtime id", () => {
    const runtime = installChrome({ id: "runtime-a" });
    const observe = vi.spyOn(MutationObserver.prototype, "observe");

    initContentScript();
    initContentScript();

    expect(runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    expect(runtime.onMessage.listeners).toHaveLength(1);
    expect(observe).toHaveBeenCalledTimes(1);
    expect(currentGuard()?.runtimeId).toBe("runtime-a");
  });

  it("re-initializes when chrome.runtime.id changes", () => {
    const runtime = installChrome({ id: "runtime-a" });
    const observe = vi.spyOn(MutationObserver.prototype, "observe");

    initContentScript();
    runtime.id = "runtime-b";
    initContentScript();

    expect(runtime.onMessage.addListener).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenCalledTimes(2);
    expect(currentGuard()?.runtimeId).toBe("runtime-b");
    expect(runtime.onMessage.listeners).toHaveLength(1);
  });

  it("re-initializes after teardown clears the guard for the same runtime id", () => {
    const runtime = installChrome({ id: "runtime-a" });
    const observe = vi.spyOn(MutationObserver.prototype, "observe");

    initContentScript();
    teardown();
    expect(currentGuard()).toBeUndefined();

    initContentScript();

    expect(runtime.onMessage.addListener).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenCalledTimes(2);
    expect(currentGuard()?.runtimeId).toBe("runtime-a");
    expect(runtime.onMessage.listeners).toHaveLength(1);
  });

  it("fails silently when onMessage listener or sendResponse run after invalidation", () => {
    const runtime = installChrome({ id: "runtime-a" });
    initContentScript();

    const listener = runtime.onMessage.listeners[0];
    expect(listener).toBeDefined();

    delete runtime.id;
    const sendResponse = vi.fn(() => {
      throw new Error("Extension context invalidated.");
    });

    expect(() => listener?.({ type: "START_CAPTURE" }, {}, sendResponse)).not.toThrow();
    expect(sendResponse).not.toHaveBeenCalled();
    expect(currentGuard()).toBeUndefined();
  });
});
