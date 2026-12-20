/**
 * Track-IT — Client Synchronization Engine.
 *
 * Mirrors Spendly's account-scoped bidirectional sync pattern:
 *  - Pushes pending local outbox operations via idempotent RPC `apply_sync_operation`
 *  - Pulls remote delta feed via `pull_sync_changes(cursor, limit)`
 *  - Persists cursor & remote records atomically in one IndexedDB transaction
 *  - Handles offline detection, visibility wakeups, and exponential backoff
 */

import { OUTBOX_STATUS, SYNC_STATUS } from './core.js';

export { SYNC_STATUS };

export function isAuthError(error) {
  if (!error) return false;
  const status = error.status || error.code || error.statusCode;
  const msg = (error.message || String(error)).toLowerCase();
  if (status === 401 || status === '42501') return true;
  return /jwt expired|invalid token|token expired|not authenticated|auth.*session.*missing|unauthorized/i.test(msg);
}

export function isPermanentError(error) {
  if (!error) return false;
  const code = String(error.code || error.status || '');
  if (['23514', '23505', '23503', '22023', 'P0001', 'P0002'].includes(code)) return true;
  const numStatus = Number(error.status || error.statusCode);
  if (!Number.isNaN(numStatus) && numStatus >= 400 && numStatus < 500 && numStatus !== 401 && numStatus !== 429) {
    return true;
  }
  const msg = (error.message || String(error)).toLowerCase();
  return /check_violation|unique_violation|foreign key|invalid.*schema|already processed with different payload/i.test(msg);
}

export function computeBackoffDelay(attempt, baseDelay = 2000, maxDelay = 60000) {
  const clamped = Math.min(Math.max(0, attempt), 10);
  const exp = Math.min(baseDelay * Math.pow(2, clamped), maxDelay);
  return Math.floor(exp + Math.random() * 500);
}

export class SyncEngine {
  #supabase;
  #repo;
  #onStatusChange;
  #onRemoteChange;
  #isOnline;

  #status = SYNC_STATUS.IDLE;
  #isSyncing = false;
  #pendingSync = false;
  #retryAttempt = 0;
  #retryTimer = null;
  #lastSyncAt = null;
  #lastError = null;
  #disposed = false;
  #listeners = [];

  constructor({
    supabase,
    repo,
    onStatusChange = () => {},
    onRemoteChange = () => {},
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)
  }) {
    this.#supabase = supabase;
    this.#repo = repo;
    this.#onStatusChange = onStatusChange;
    this.#onRemoteChange = onRemoteChange;
    this.#isOnline = isOnline;
  }

  get status() {
    return this.#status;
  }

  get lastSyncAt() {
    return this.#lastSyncAt;
  }

  get lastError() {
    return this.#lastError;
  }

  #emit(status, meta = {}) {
    this.#status = status;
    this.#onStatusChange(status, {
      lastSyncAt: this.#lastSyncAt,
      lastError: this.#lastError,
      ...meta
    });
  }

  start() {
    if (this.#disposed || typeof window === 'undefined') return;
    const onOnline = () => {
      this.#retryAttempt = 0;
      this.syncNow();
    };
    const onOffline = () => {
      this.#clearRetry();
      this.#emit(SYNC_STATUS.OFFLINE);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && this.#isOnline()) {
        this.syncNow();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    this.#listeners = [
      () => window.removeEventListener('online', onOnline),
      () => window.removeEventListener('offline', onOffline),
      () => document.removeEventListener('visibilitychange', onVisibility)
    ];

    if (!this.#isOnline()) {
      this.#emit(SYNC_STATUS.OFFLINE);
    } else {
      this.syncNow();
    }
  }

  #clearRetry() {
    if (this.#retryTimer) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
    }
  }

  #scheduleRetry() {
    if (this.#disposed || !this.#isOnline()) return;
    this.#clearRetry();
    const delay = computeBackoffDelay(this.#retryAttempt);
    this.#retryAttempt += 1;
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = null;
      this.syncNow();
    }, delay);
  }

  async syncNow() {
    if (this.#disposed) return { status: 'disposed' };
    if (!this.#isOnline()) {
      this.#emit(SYNC_STATUS.OFFLINE);
      return { status: SYNC_STATUS.OFFLINE };
    }
    if (this.#isSyncing) {
      this.#pendingSync = true;
      return { status: SYNC_STATUS.SYNCING };
    }

    this.#isSyncing = true;
    this.#lastError = null;
    this.#emit(SYNC_STATUS.SYNCING);

    try {
      const pushed = await this.#pushPending();
      const pulled = await this.#pullRemote();
      this.#retryAttempt = 0;
      this.#lastSyncAt = new Date().toISOString();
      this.#emit(SYNC_STATUS.SYNCED, { pushed, pulled });
      if (pulled > 0) {
        await this.#onRemoteChange();
      }
      return { status: SYNC_STATUS.SYNCED, pushed, pulled };
    } catch (err) {
      this.#lastError = err?.message || String(err);
      if (isAuthError(err)) {
        this.#emit(SYNC_STATUS.ERROR, { authRequired: true });
      } else if (!this.#isOnline()) {
        this.#emit(SYNC_STATUS.OFFLINE);
      } else {
        this.#emit(SYNC_STATUS.ERROR);
        this.#scheduleRetry();
      }
      return { status: SYNC_STATUS.ERROR, error: this.#lastError };
    } finally {
      this.#isSyncing = false;
      if (this.#pendingSync && !this.#disposed && this.#isOnline()) {
        this.#pendingSync = false;
        void this.syncNow();
      }
    }
  }

  async #pushPending() {
    const ops = await this.#repo.listPendingOutbox();
    let pushed = 0;

    for (const op of ops) {
      const { error } = await this.#supabase.rpc('apply_sync_operation', {
        p_operation_id: op.id,
        p_operation_type: op.operationType,
        p_entity_type: op.entityType,
        p_entity_id: op.entityId,
        p_payload: op.payload,
        p_client_created_at: op.createdAt
      });

      if (error) {
        if (isAuthError(error)) throw error;
        if (isPermanentError(error)) {
          await this.#repo.markOutboxError(op.id, {
            status: OUTBOX_STATUS.PERMANENT_ERROR,
            message: error.message
          });
          continue;
        }
        await this.#repo.markOutboxError(op.id, {
          status: OUTBOX_STATUS.FAILED,
          message: error.message
        });
        throw error;
      }

      await this.#repo.markOutboxSynced([op.id]);
      pushed += 1;
    }

    return pushed;
  }

  async #pullRemote() {
    let cursor = Number((await this.#repo.getMeta('lastSyncCursor')) || 0);
    let totalPulled = 0;
    const limit = 200;

    while (true) {
      const { data, error } = await this.#supabase.rpc('pull_sync_changes', {
        p_after_cursor: cursor,
        p_limit: limit
      });
      if (error) throw error;
      const changes = Array.isArray(data) ? data : [];
      if (changes.length === 0) break;

      const nextCursor = Number(changes[changes.length - 1].seq_id || cursor);
      await this.#repo.applyRemoteChanges(changes, nextCursor);
      cursor = nextCursor;
      totalPulled += changes.length;

      if (changes.length < limit) break;
    }

    return totalPulled;
  }

  dispose() {
    this.#disposed = true;
    this.#clearRetry();
    for (const off of this.#listeners) off();
    this.#listeners = [];
  }
}
