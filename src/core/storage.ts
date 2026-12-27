import {
  applyFollowUnlock,
  applyOwnerBypass,
  applyStarUnlock,
} from "./gate";
import { normalizeHandle } from "./handles";
import {
  META_STORAGE_KEY,
  accountStorageKey,
  dropLegacyPureReposts,
  emptyAccountState,
  emptyMeta,
  type AccountState,
  type AppMeta,
  type QueueItem,
} from "./types";

export interface StorageAdapter {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private readonly data = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.data.has(key)) return undefined;
    return structuredClone(this.data.get(key)) as T;
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value));
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key);
  }

  keys(): string[] {
    return [...this.data.keys()];
  }
}

export class ChromeLocalStorageAdapter implements StorageAdapter {
  async get<T>(key: string): Promise<T | undefined> {
    const result = await chrome.storage.local.get(key);
    if (!(key in result)) return undefined;
    return result[key] as T;
  }

  async set<T>(key: string, value: T): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }

  async remove(key: string): Promise<void> {
    await chrome.storage.local.remove(key);
  }
}

export class AccountStore {
  constructor(private readonly storage: StorageAdapter) {}

  async getMeta(): Promise<AppMeta> {
    const stored = await this.storage.get<AppMeta>(META_STORAGE_KEY);
    return stored ? { ...emptyMeta(), ...stored } : emptyMeta();
  }

  async saveMeta(meta: AppMeta): Promise<void> {
    await this.storage.set(META_STORAGE_KEY, meta);
  }

  async getAccount(handle: string): Promise<AccountState> {
    const normalized = normalizeHandle(handle);
    if (!normalized) {
      throw new Error("Handle inválido");
    }
    const stored = await this.storage.get<AccountState>(accountStorageKey(normalized));
    if (!stored) return emptyAccountState(normalized);
    const sanitized = dropLegacyPureReposts(stored.items ?? {});
    const account: AccountState = {
      handle: normalized,
      lastSyncAt: stored.lastSyncAt ?? null,
      items: sanitized.items,
    };
    if (sanitized.removed > 0) {
      await this.saveAccount(account);
    }
    return account;
  }

  async saveAccount(state: AccountState): Promise<void> {
    const normalized = normalizeHandle(state.handle);
    if (!normalized) {
      throw new Error("Handle inválido");
    }
    const sanitized = dropLegacyPureReposts(state.items ?? {});
    await this.storage.set(accountStorageKey(normalized), {
      ...state,
      handle: normalized,
      items: sanitized.items,
    });
  }

  async resolveActiveHandle(): Promise<string | null> {
    const meta = await this.getMeta();
    return (
      normalizeHandle(meta.handleOverride) ??
      normalizeHandle(meta.activeHandle) ??
      normalizeHandle(meta.lastDetectedHandle)
    );
  }

  async setDetectedHandle(handle: string): Promise<AppMeta> {
    const normalized = normalizeHandle(handle);
    const meta = await this.getMeta();
    if (!normalized) return meta;
    const next: AppMeta = {
      ...meta,
      lastDetectedHandle: normalized,
      activeHandle: meta.handleOverride ? meta.activeHandle : normalized,
      sessionLoggedIn: true,
    };
    if (!meta.handleOverride) {
      next.activeHandle = normalized;
    }
    await this.saveMeta(next);
    return next;
  }

  async setSessionLoggedIn(loggedIn: boolean): Promise<AppMeta> {
    const meta = await this.getMeta();
    const next = { ...meta, sessionLoggedIn: loggedIn };
    await this.saveMeta(next);
    return next;
  }

  async setLastNotificationsSyncAt(syncedAt: string): Promise<AppMeta> {
    const meta = await this.getMeta();
    const next = { ...meta, lastNotificationsSyncAt: syncedAt };
    await this.saveMeta(next);
    return next;
  }

  async setHandleOverride(handle: string | null): Promise<AppMeta> {
    const meta = await this.getMeta();
    const normalized = handle ? normalizeHandle(handle) : null;
    if (handle && !normalized) {
      throw new Error("Handle inválido");
    }
    const next: AppMeta = {
      ...meta,
      handleOverride: normalized,
      activeHandle: normalized ?? meta.lastDetectedHandle ?? meta.activeHandle,
    };
    await this.saveMeta(next);
    return next;
  }

  async markFollowUnlocked(nowIso = new Date().toISOString()): Promise<AppMeta> {
    const meta = await this.getMeta();
    const next = applyFollowUnlock(meta, nowIso);
    if (
      next.followUnlocked === meta.followUnlocked &&
      next.starUnlocked === meta.starUnlocked &&
      next.gateUnlockedAt === meta.gateUnlockedAt
    ) {
      return meta;
    }
    await this.saveMeta(next);
    return next;
  }

  async markStarUnlocked(nowIso = new Date().toISOString()): Promise<AppMeta> {
    const meta = await this.getMeta();
    const next = applyStarUnlock(meta, nowIso);
    if (
      next.followUnlocked === meta.followUnlocked &&
      next.starUnlocked === meta.starUnlocked &&
      next.gateUnlockedAt === meta.gateUnlockedAt
    ) {
      return meta;
    }
    await this.saveMeta(next);
    return next;
  }

  async persistOwnerBypass(activeHandle: string | null, nowIso = new Date().toISOString()): Promise<AppMeta> {
    const meta = await this.getMeta();
    const next = applyOwnerBypass(meta, activeHandle, nowIso);
    if (next === meta) return meta;
    await this.saveMeta(next);
    return next;
  }
}
