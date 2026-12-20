/**
 * Track-IT — IndexedDB Storage Layer.
 *
 * The only module aware of IndexedDB. Upgrades are strictly additive,
 * idempotent, and abort on error so half-migrated databases cannot happen.
 * Account-partitioned DB names prevent cross-account data leaks:
 *  - Signed out / local-only: "trackit"
 *  - Signed in:               "trackit_user_<userId>"
 */

import { DB_BASE_NAME, DB_VERSION } from './core.js';

export const STORES = Object.freeze([
  'program_settings',
  'workouts',
  'daily_logs',
  'checkins',
  'outbox',
  'meta'
]);

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function createSchemaV1(db, tx) {
  if (!db.objectStoreNames.contains('program_settings')) {
    db.createObjectStore('program_settings', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('workouts')) {
    const store = db.createObjectStore('workouts', { keyPath: 'id' });
    store.createIndex('by_date', 'date', { unique: false });
    store.createIndex('by_template', 'template', { unique: false });
    store.createIndex('by_createdAt', 'createdAt', { unique: false });
  }
  if (!db.objectStoreNames.contains('daily_logs')) {
    const store = db.createObjectStore('daily_logs', { keyPath: 'id' });
    store.createIndex('by_date', 'date', { unique: true });
    store.createIndex('by_updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains('checkins')) {
    const store = db.createObjectStore('checkins', { keyPath: 'id' });
    store.createIndex('by_date', 'date', { unique: false });
    store.createIndex('by_milestone', 'milestoneDay', { unique: false });
  }
  if (!db.objectStoreNames.contains('outbox')) {
    const store = db.createObjectStore('outbox', { keyPath: 'id' });
    store.createIndex('by_status', 'status', { unique: false });
    store.createIndex('by_createdAt', 'createdAt', { unique: false });
  }
  if (!db.objectStoreNames.contains('meta')) {
    db.createObjectStore('meta', { keyPath: 'key' });
  }
  void tx;
}

/**
 * Open (or upgrade) the account-scoped Track-IT IndexedDB database.
 */
export function openTrackItDB(dbName = DB_BASE_NAME) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }

    const request = indexedDB.open(dbName, DB_VERSION);
    let settled = false;

    request.onupgradeneeded = event => {
      const db = request.result;
      const tx = request.transaction;
      try {
        if (event.oldVersion < 1) {
          createSchemaV1(db, tx);
        }
      } catch (err) {
        try {
          tx?.abort();
        } catch {
          // ignore
        }
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
    };

    request.onblocked = () => {
      if (!settled) {
        settled = true;
        reject(new Error('Database upgrade is blocked by another open tab. Please close other Track-IT tabs and reload.'));
      }
    };

    request.onerror = () => {
      if (!settled) {
        settled = true;
        reject(request.error || new Error('Could not open local database.'));
      }
    };

    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
  });
}

function keyOf(storeName, record) {
  return storeName === 'program_settings' || storeName === 'meta' ? record.key : record.id;
}

/**
 * Wrap an open IDBDatabase in the uniform async backend interface used by
 * TrackItRepository.
 */
export function createIndexedDBBackend(db) {
  return {
    name: db.name,

    async getAll(storeName) {
      const tx = db.transaction(storeName, 'readonly');
      const result = await promisify(tx.objectStore(storeName).getAll());
      return result || [];
    },

    async get(storeName, key) {
      const tx = db.transaction(storeName, 'readonly');
      const result = await promisify(tx.objectStore(storeName).get(key));
      return result || null;
    },

    async put(storeName, record) {
      return this.transaction([storeName], 'readwrite', async ({ put }) => {
        put(storeName, record);
        return record;
      });
    },

    async delete(storeName, key) {
      return this.transaction([storeName], 'readwrite', async ({ remove }) => {
        remove(storeName, key);
      });
    },

    /**
     * Run an atomic readwrite (or readonly) multi-store transaction.
     * Callback receives synchronous `put(store, record)`, `remove(store, key)`,
     * `clear(store)` helpers queued directly inside the native IDBTransaction.
     */
    transaction(storeNames, mode = 'readwrite', fn) {
      const uniqueStores = [...new Set(storeNames)];
      return new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(uniqueStores, mode);
        } catch (err) {
          reject(err);
          return;
        }

        let fnResult;
        let failed = false;

        tx.oncomplete = () => {
          if (!failed) resolve(fnResult);
        };
        tx.onerror = () => {
          if (!failed) {
            failed = true;
            reject(tx.error || new Error('Database transaction failed'));
          }
        };
        tx.onabort = () => {
          if (!failed) {
            failed = true;
            reject(tx.error || new Error('Database transaction aborted'));
          }
        };

        const ops = {
          get: (storeName, key) => promisify(tx.objectStore(storeName).get(key)),
          getAll: storeName => promisify(tx.objectStore(storeName).getAll()),
          put: (storeName, record) => {
            tx.objectStore(storeName).put(record);
          },
          remove: (storeName, key) => {
            tx.objectStore(storeName).delete(key);
          },
          clear: storeName => {
            tx.objectStore(storeName).clear();
          }
        };

        try {
          fnResult = fn(ops);
          if (fnResult && typeof fnResult.then === 'function') {
            fnResult.catch(err => {
              if (!failed) {
                failed = true;
                try { tx.abort(); } catch { /* ignore */ }
                reject(err);
              }
            });
          }
        } catch (err) {
          failed = true;
          try {
            tx.abort();
          } catch {
            // ignore
          }
          reject(err);
        }
      });
    },

    close() {
      db.close();
    }
  };
}

/**
 * Pure in-memory backend with identical transactional semantics for unit tests.
 */
export function createMemoryBackend(name = 'memory') {
  const data = Object.fromEntries(STORES.map(s => [s, new Map()]));

  const clone = v => (v === undefined || v === null ? v : structuredClone(v));

  return {
    name,
    async getAll(storeName) {
      return [...(data[storeName]?.values() || [])].map(clone);
    },
    async get(storeName, key) {
      const val = data[storeName]?.get(key);
      return val ? clone(val) : null;
    },
    async put(storeName, record) {
      data[storeName].set(keyOf(storeName, record), clone(record));
      return clone(record);
    },
    async delete(storeName, key) {
      data[storeName].delete(key);
    },
    async transaction(storeNames, mode = 'readwrite', fn) {
      // Snapshot for rollback on error
      const snapshot = new Map();
      for (const s of storeNames) {
        snapshot.set(s, new Map([...data[s].entries()].map(([k, v]) => [k, clone(v)])));
      }
      const pending = [];
      const ops = {
        get: async (storeName, key) => clone(data[storeName].get(key) || null),
        getAll: async storeName => [...data[storeName].values()].map(clone),
        put: (storeName, record) => {
          if (mode === 'readonly') throw new Error('Readonly transaction');
          pending.push(() => data[storeName].set(keyOf(storeName, record), clone(record)));
        },
        remove: (storeName, key) => {
          if (mode === 'readonly') throw new Error('Readonly transaction');
          pending.push(() => data[storeName].delete(key));
        },
        clear: storeName => {
          if (mode === 'readonly') throw new Error('Readonly transaction');
          pending.push(() => data[storeName].clear());
        }
      };
      try {
        const result = await fn(ops);
        for (const apply of pending) apply();
        return result;
      } catch (err) {
        for (const [s, m] of snapshot.entries()) {
          data[s] = m;
        }
        throw err;
      }
    },
    close() {}
  };
}
