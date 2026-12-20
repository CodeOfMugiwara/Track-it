/**
 * Track-IT — Repository Layer with Atomic Outbox Pattern.
 *
 * Every mutation commits its domain record AND its synchronization outbox entry
 * inside the exact same IndexedDB transaction when an authenticated user is active.
 */

import {
  OUTBOX_STATUS,
  defaultSettings,
  generateId,
  normalizeSettingsInput,
  toISODate,
  validateCheckinInput,
  validateDailyLogInput,
  validateWorkoutInput
} from './core.js';

export class TrackItRepository {
  #backend;
  #clock;
  #idGen;
  #outboxEnabled;

  constructor(backend, {
    clock = () => new Date(),
    idGen = generateId,
    outboxEnabled = false
  } = {}) {
    this.#backend = backend;
    this.#clock = clock;
    this.#idGen = idGen;
    this.#outboxEnabled = Boolean(outboxEnabled);
  }

  get dbName() {
    return this.#backend.name;
  }

  get outboxEnabled() {
    return this.#outboxEnabled;
  }

  setOutboxEnabled(enabled) {
    this.#outboxEnabled = Boolean(enabled);
  }

  #nowISO() {
    return this.#clock().toISOString();
  }

  #storesWithOutbox(stores) {
    return this.#outboxEnabled ? [...new Set([...stores, 'outbox'])] : stores;
  }

  #enqueue(ops, { operationType, entityType, entityId, payload, createdAt }) {
    if (!this.#outboxEnabled) return null;
    const op = {
      id: this.#idGen(),
      operationType,
      entityType,
      entityId,
      payload,
      status: OUTBOX_STATUS.PENDING,
      attempts: 0,
      lastError: null,
      createdAt,
      updatedAt: createdAt
    };
    ops.put('outbox', op);
    return op;
  }

  // -------------------------------------------------------------------------
  // Snapshot reads
  // -------------------------------------------------------------------------

  async loadSnapshot() {
    const [settingsRec, workouts, dailyLogs, checkins, metaRows, outboxRows] = await Promise.all([
      this.#backend.get('program_settings', 'active'),
      this.#backend.getAll('workouts'),
      this.#backend.getAll('daily_logs'),
      this.#backend.getAll('checkins'),
      this.#backend.getAll('meta'),
      this.#backend.getAll('outbox')
    ]);

    const today = toISODate(this.#clock());
    const settings = settingsRec || defaultSettings(today);
    const meta = {};
    for (const row of metaRows) meta[row.key] = row.value;

    return {
      settings,
      workouts: workouts.sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)),
      dailyLogs: dailyLogs.sort((a, b) => b.date.localeCompare(a.date)),
      checkins: checkins.sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)),
      meta,
      pendingOutboxCount: outboxRows.filter(o =>
        o.status === OUTBOX_STATUS.PENDING || o.status === OUTBOX_STATUS.FAILED
      ).length
    };
  }

  async getMeta(key) {
    const rec = await this.#backend.get('meta', key);
    return rec ? rec.value : null;
  }

  async setMeta(key, value) {
    const now = this.#nowISO();
    await this.#backend.put('meta', { key, value, updatedAt: now });
    return value;
  }

  // -------------------------------------------------------------------------
  // Program Settings
  // -------------------------------------------------------------------------

  async saveSettings(input) {
    const now = this.#nowISO();
    const existing = await this.#backend.get('program_settings', 'active');
    const record = normalizeSettingsInput(input, existing, now);

    await this.#backend.transaction(this.#storesWithOutbox(['program_settings']), 'readwrite', ops => {
      ops.put('program_settings', record);
      this.#enqueue(ops, {
        operationType: 'settings:upsert',
        entityType: 'program_settings',
        entityId: 'active',
        payload: { settings: record },
        createdAt: now
      });
    });

    return record;
  }

  // -------------------------------------------------------------------------
  // Workouts
  // -------------------------------------------------------------------------

  async createWorkout(input) {
    const clean = validateWorkoutInput(input);
    const now = this.#nowISO();
    const record = {
      id: input.id || this.#idGen(),
      ...clean,
      createdAt: input.createdAt || now,
      updatedAt: now,
      deletedAt: null
    };

    await this.#backend.transaction(this.#storesWithOutbox(['workouts']), 'readwrite', ops => {
      ops.put('workouts', record);
      this.#enqueue(ops, {
        operationType: 'workout:upsert',
        entityType: 'workout',
        entityId: record.id,
        payload: { workout: record },
        createdAt: now
      });
    });

    return record;
  }

  async updateWorkout(id, input) {
    const existing = await this.#backend.get('workouts', id);
    if (!existing || existing.deletedAt) {
      throw new Error('Workout not found.');
    }
    const clean = validateWorkoutInput({ ...existing, ...input });
    const now = this.#nowISO();
    const record = {
      ...existing,
      ...clean,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: now,
      deletedAt: null
    };

    await this.#backend.transaction(this.#storesWithOutbox(['workouts']), 'readwrite', ops => {
      ops.put('workouts', record);
      this.#enqueue(ops, {
        operationType: 'workout:upsert',
        entityType: 'workout',
        entityId: record.id,
        payload: { workout: record },
        createdAt: now
      });
    });

    return record;
  }

  async deleteWorkout(id) {
    const existing = await this.#backend.get('workouts', id);
    if (!existing) return null;
    const now = this.#nowISO();
    const tombstoned = { ...existing, deletedAt: now, updatedAt: now };

    await this.#backend.transaction(this.#storesWithOutbox(['workouts']), 'readwrite', ops => {
      if (this.#outboxEnabled) {
        ops.put('workouts', tombstoned);
        this.#enqueue(ops, {
          operationType: 'workout:delete',
          entityType: 'workout',
          entityId: id,
          payload: { id, deletedAt: now },
          createdAt: now
        });
      } else {
        ops.remove('workouts', id);
      }
    });

    return existing;
  }

  async restoreWorkout(snapshot) {
    if (!snapshot?.id) return null;
    const now = this.#nowISO();
    const record = { ...snapshot, deletedAt: null, updatedAt: now };

    await this.#backend.transaction(this.#storesWithOutbox(['workouts']), 'readwrite', ops => {
      ops.put('workouts', record);
      this.#enqueue(ops, {
        operationType: 'workout:upsert',
        entityType: 'workout',
        entityId: record.id,
        payload: { workout: record },
        createdAt: now
      });
    });

    return record;
  }

  // -------------------------------------------------------------------------
  // Daily Logs (evening walk, mobility flag, sleep target)
  // -------------------------------------------------------------------------

  async upsertDailyLog(input) {
    const targetDate = String(input.date || toISODate(this.#clock())).trim();
    const now = this.#nowISO();
    let saved = null;

    await this.#backend.transaction(this.#storesWithOutbox(['daily_logs']), 'readwrite', async ops => {
      const existingAll = await ops.getAll('daily_logs');
      const existing = existingAll.find(l => l.date === targetDate) || null;
      const merged = {
        ...(existing || {}),
        ...input,
        date: targetDate
      };
      const clean = validateDailyLogInput(merged);

      saved = {
        id: existing?.id || input.id || this.#idGen(),
        ...clean,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        deletedAt: null
      };

      ops.put('daily_logs', saved);
      this.#enqueue(ops, {
        operationType: 'daily_log:upsert',
        entityType: 'daily_log',
        entityId: saved.id,
        payload: { dailyLog: saved },
        createdAt: now
      });
    });

    return saved;
  }

  // -------------------------------------------------------------------------
  // 30-Day Check-ins & Measurements
  // -------------------------------------------------------------------------

  async createCheckin(input) {
    const clean = validateCheckinInput(input);
    const now = this.#nowISO();
    const record = {
      id: input.id || this.#idGen(),
      ...clean,
      createdAt: input.createdAt || now,
      updatedAt: now,
      deletedAt: null
    };

    await this.#backend.transaction(this.#storesWithOutbox(['checkins']), 'readwrite', ops => {
      ops.put('checkins', record);
      this.#enqueue(ops, {
        operationType: 'checkin:upsert',
        entityType: 'checkin',
        entityId: record.id,
        payload: { checkin: record },
        createdAt: now
      });
    });

    return record;
  }

  async updateCheckin(id, input) {
    const existing = await this.#backend.get('checkins', id);
    if (!existing || existing.deletedAt) {
      throw new Error('Check-in not found.');
    }
    const clean = validateCheckinInput({ ...existing, ...input });
    const now = this.#nowISO();
    const record = {
      ...existing,
      ...clean,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: now,
      deletedAt: null
    };

    await this.#backend.transaction(this.#storesWithOutbox(['checkins']), 'readwrite', ops => {
      ops.put('checkins', record);
      this.#enqueue(ops, {
        operationType: 'checkin:upsert',
        entityType: 'checkin',
        entityId: record.id,
        payload: { checkin: record },
        createdAt: now
      });
    });

    return record;
  }

  async deleteCheckin(id) {
    const existing = await this.#backend.get('checkins', id);
    if (!existing) return null;
    const now = this.#nowISO();
    const tombstoned = { ...existing, deletedAt: now, updatedAt: now };

    await this.#backend.transaction(this.#storesWithOutbox(['checkins']), 'readwrite', ops => {
      if (this.#outboxEnabled) {
        ops.put('checkins', tombstoned);
        this.#enqueue(ops, {
          operationType: 'checkin:delete',
          entityType: 'checkin',
          entityId: id,
          payload: { id, deletedAt: now },
          createdAt: now
        });
      } else {
        ops.remove('checkins', id);
      }
    });

    return existing;
  }

  async restoreCheckin(snapshot) {
    if (!snapshot?.id) return null;
    const now = this.#nowISO();
    const record = { ...snapshot, deletedAt: null, updatedAt: now };

    await this.#backend.transaction(this.#storesWithOutbox(['checkins']), 'readwrite', ops => {
      ops.put('checkins', record);
      this.#enqueue(ops, {
        operationType: 'checkin:upsert',
        entityType: 'checkin',
        entityId: record.id,
        payload: { checkin: record },
        createdAt: now
      });
    });

    return record;
  }

  // -------------------------------------------------------------------------
  // Outbox & Sync Helpers
  // -------------------------------------------------------------------------

  async listPendingOutbox() {
    const rows = await this.#backend.getAll('outbox');
    return rows
      .filter(o => o.status === OUTBOX_STATUS.PENDING || o.status === OUTBOX_STATUS.FAILED)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async listFailedOutbox() {
    const rows = await this.#backend.getAll('outbox');
    return rows.filter(o => o.status === OUTBOX_STATUS.PERMANENT_ERROR);
  }

  async markOutboxSynced(ids = []) {
    if (!ids.length) return;
    await this.#backend.transaction(['outbox'], 'readwrite', ops => {
      for (const id of ids) ops.remove('outbox', id);
    });
  }

  async markOutboxError(id, { status = OUTBOX_STATUS.FAILED, message = '' } = {}) {
    const existing = await this.#backend.get('outbox', id);
    if (!existing) return null;
    const updated = {
      ...existing,
      status,
      attempts: (existing.attempts || 0) + 1,
      lastError: String(message || '').slice(0, 300),
      updatedAt: this.#nowISO()
    };
    await this.#backend.put('outbox', updated);
    return updated;
  }

  /**
   * Apply a batch of remote delta changes and persist the sync cursor atomically
   * inside one transaction without re-enqueueing outbox operations.
   */
  async applyRemoteChanges(changes = [], nextCursor = null) {
    const now = this.#nowISO();
    await this.#backend.transaction(
      ['program_settings', 'workouts', 'daily_logs', 'checkins', 'meta'],
      'readwrite',
      ops => {
        for (const change of changes) {
          const { entity_type: entityType, payload } = change;
          if (!payload) continue;
          if (entityType === 'program_settings' && payload.key === 'active') {
            ops.put('program_settings', payload);
          } else if (entityType === 'workout' && payload.id) {
            ops.put('workouts', payload);
          } else if (entityType === 'daily_log' && payload.id) {
            ops.put('daily_logs', payload);
          } else if (entityType === 'checkin' && payload.id) {
            ops.put('checkins', payload);
          }
        }
        if (nextCursor !== null && nextCursor !== undefined) {
          ops.put('meta', { key: 'lastSyncCursor', value: nextCursor, updatedAt: now });
        }
      }
    );
  }

  // -------------------------------------------------------------------------
  // Backup Replace & Local Erase
  // -------------------------------------------------------------------------

  async replaceAll({ settings, workouts = [], dailyLogs = [], checkins = [] }) {
    const now = this.#nowISO();
    const cleanSettings = normalizeSettingsInput(settings || defaultSettings(toISODate(this.#clock())), null, now);

    await this.#backend.transaction(
      ['program_settings', 'workouts', 'daily_logs', 'checkins', 'meta'],
      'readwrite',
      ops => {
        ops.clear('program_settings');
        ops.clear('workouts');
        ops.clear('daily_logs');
        ops.clear('checkins');
        ops.put('program_settings', cleanSettings);
        for (const w of workouts) ops.put('workouts', w);
        for (const d of dailyLogs) ops.put('daily_logs', d);
        for (const c of checkins) ops.put('checkins', c);
        ops.put('meta', { key: 'lastRestoredAt', value: now, updatedAt: now });
      }
    );
  }

  async eraseAll() {
    await this.#backend.transaction(
      ['program_settings', 'workouts', 'daily_logs', 'checkins', 'outbox', 'meta'],
      'readwrite',
      ops => {
        ops.clear('program_settings');
        ops.clear('workouts');
        ops.clear('daily_logs');
        ops.clear('checkins');
        ops.clear('outbox');
        ops.clear('meta');
      }
    );
  }

  close() {
    this.#backend.close();
  }
}
