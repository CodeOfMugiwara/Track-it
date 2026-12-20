import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBackend } from '../../js/db.js';
import { TrackItRepository } from '../../js/repository.js';

function makeRepo(outboxEnabled = true) {
  let n = 0;
  return new TrackItRepository(createMemoryBackend('test'), {
    clock: () => new Date('2026-12-20T07:00:00.000Z'),
    idGen: () => `id-${++n}`,
    outboxEnabled
  });
}

test('repository commits workout and outbox entry atomically', async () => {
  const repo = makeRepo(true);
  const w = await repo.createWorkout({
    template: 'full_body_a',
    date: '2026-12-20',
    dayNumber: 1,
    phase: 1,
    durationSec: 2700,
    sets: [{ exerciseId: 'pushups_standard', setNumber: 1, reps: 10, completed: true }]
  });
  const snap = await repo.loadSnapshot();
  assert.equal(snap.workouts.length, 1);
  assert.equal(snap.pendingOutboxCount, 1);

  const pending = await repo.listPendingOutbox();
  assert.equal(pending[0].operationType, 'workout:upsert');
  assert.equal(pending[0].entityId, w.id);
});

test('delete and restore preserve undo semantics and tombstone in outbox mode', async () => {
  const repo = makeRepo(true);
  const w = await repo.createWorkout({ template: 'cardio', date: '2026-12-20', durationSec: 1200 });
  const removed = await repo.deleteWorkout(w.id);
  let snap = await repo.loadSnapshot();
  assert.ok(snap.workouts[0].deletedAt);
  assert.equal(snap.pendingOutboxCount, 2);

  await repo.restoreWorkout(removed);
  snap = await repo.loadSnapshot();
  assert.equal(snap.workouts[0].deletedAt, null);
  assert.equal(snap.pendingOutboxCount, 3);
});

test('daily log upserts cleanly by date and check-ins round-trip', async () => {
  const repo = makeRepo(false);
  await repo.upsertDailyLog({ date: '2026-12-20', eveningWalkDone: true, eveningWalkMin: 25 });
  await repo.upsertDailyLog({ date: '2026-12-20', sleepTargetMet: true });
  const snap = await repo.loadSnapshot();
  assert.equal(snap.dailyLogs.length, 1);
  assert.equal(snap.dailyLogs[0].eveningWalkDone, true);
  assert.equal(snap.dailyLogs[0].sleepTargetMet, true);

  await repo.createCheckin({ date: '2026-12-20', milestoneDay: 1, maxPushups: 12, maxPlankSec: 45 });
  const after = await repo.loadSnapshot();
  assert.equal(after.checkins.length, 1);
});

test('eraseAll clears every store atomically', async () => {
  const repo = makeRepo(true);
  await repo.createWorkout({ template: 'full_body_a', date: '2026-12-20' });
  await repo.upsertDailyLog({ date: '2026-12-20', eveningWalkDone: true, eveningWalkMin: 20 });
  await repo.createCheckin({ date: '2026-12-20', maxPushups: 15 });
  await repo.eraseAll();
  const snap = await repo.loadSnapshot();
  assert.equal(snap.workouts.length, 0);
  assert.equal(snap.dailyLogs.length, 0);
  assert.equal(snap.checkins.length, 0);
  assert.equal(snap.pendingOutboxCount, 0);
});
