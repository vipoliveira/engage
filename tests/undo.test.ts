import { describe, expect, it } from "vitest";
import { AccountStore, MemoryStorageAdapter } from "../src/core/storage";
import { mergeCapture, setItemStatus } from "../src/core/triage";
import { createUndoRecord, restoredStatus, TOAST_IGNORED, TOAST_REPLIED } from "../src/core/undo";
import { emptyAccountState } from "../src/core/types";
import { captureResult, replyItem } from "./helpers";

describe("undo toast restore", () => {
  it("labels Respondido and Ignorar and restores the item to pending", async () => {
    const store = new AccountStore(new MemoryStorageAdapter());
    const merged = mergeCapture(emptyAccountState("conta_piloto"), captureResult({ items: [replyItem()] }));
    await store.saveAccount(merged);

    const itemId = "reply:1900000000000000001";
    const replied = createUndoRecord(itemId, "pending", "replied");
    expect(replied?.label).toBe(TOAST_REPLIED);

    let account = setItemStatus(await store.getAccount("conta_piloto"), itemId, "replied", "2026-12-27T12:00:00.000Z");
    await store.saveAccount(account);
    expect((await store.getAccount("conta_piloto")).items[itemId]?.status).toBe("replied");

    account = setItemStatus(account, itemId, restoredStatus(replied!), "2026-12-27T12:00:04.000Z");
    await store.saveAccount(account);
    expect((await store.getAccount("conta_piloto")).items[itemId]?.status).toBe("pending");

    const ignored = createUndoRecord(itemId, "pending", "ignored");
    expect(ignored?.label).toBe(TOAST_IGNORED);
    account = setItemStatus(await store.getAccount("conta_piloto"), itemId, "ignored", "2026-12-27T12:01:00.000Z");
    await store.saveAccount(account);
    account = setItemStatus(account, itemId, restoredStatus(ignored!), "2026-12-27T12:01:02.000Z");
    await store.saveAccount(account);
    expect((await store.getAccount("conta_piloto")).items[itemId]?.status).toBe("pending");
  });
});
