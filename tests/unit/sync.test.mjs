import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBackend } from '../../js/db.js';
import { TrackItRepository } from '../../js/repository.js';
import { SYNC_STATUS, SyncEngine, isAuthError, isPermanentError } from '../../js/sync.js';

test('sync error classifiers categorize auth and permanent errors accurately', () => {
  assert.equal(isAuthError({ status: 401 }), true);
  assert.equal(isAuthError({ message: 'JWT expired' }), true);
  assert.equal(isPermanentError({ code: '23514' }), true);
  assert.equal(isPermanentError({ status: 400 }), true);
  assert.equal(isPermanentError({ status: 503 }), false);
});

test('SyncEngine pushes outbox operations and pulls remote deltas', async () => {
  const repo = new TrackItRepository(createMemoryBackend('sync-test'), {
    clock: () => new Date('2026-12-20T07:00:00.000Z'),
    outboxEnabled: true
  });
  await repo.createWorkout({ template: 'full_body_a', date: '2026-12-20', durationSec: 2700 });

  const calls = [];
  const mockSupabase = {
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'apply_sync_operation') {
        return { data: { status: 'applied' }, error: null };
      }
      if (name === 'pull_sync_changes') {
        return {
          data: [
            {
              seq_id: 7,
              entity_type: 'daily_log',
              entity_id: 'remote-log-1',
              operation_type: 'daily_log:upsert',
              payload: {
                id: 'remote-log-1',
                date: '2026-12-19',
                eveningWalkDone: true,
                eveningWalkMin: 30,
                morningMobilityDone: false,
                sleepTargetMet: true,
                bedtime: '',
                wakeTime: '',
                notes: 'synced',
                createdAt: '2026-12-19T15:00:00.000Z',
                updatedAt: '2026-12-19T15:00:00.000Z',
                deletedAt: null
              }
            }
          ],
          error: null
        };
      }
      return { data: null, error: null };
    }
  };

  let remoteRefreshed = 0;
  const engine = new SyncEngine({
    supabase: mockSupabase,
    repo,
    isOnline: () => true,
    onRemoteChange: async () => { remoteRefreshed += 1; }
  });

  const result = await engine.syncNow();
  assert.equal(result.status, SYNC_STATUS.SYNCED);
  assert.equal(result.pushed, 1);
  assert.equal(result.pulled, 1);
  assert.equal(remoteRefreshed, 1);

  const snap = await repo.loadSnapshot();
  assert.equal(snap.pendingOutboxCount, 0);
  assert.equal(snap.dailyLogs.length, 1);
  assert.equal(await repo.getMeta('lastSyncCursor'), 7);
});
