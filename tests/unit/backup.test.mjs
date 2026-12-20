import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  buildCheckinsCSV,
  buildWorkoutsCSV,
  validateBackupPayload
} from '../../js/backup.js';
import { ValidationError, defaultSettings } from '../../js/core.js';

test('backup export and validation round-trip cleanly', () => {
  const payload = buildBackupPayload({
    settings: defaultSettings('2026-12-20'),
    workouts: [{
      id: 'w-1',
      template: 'full_body_a',
      date: '2026-12-20',
      dayNumber: 1,
      phase: 1,
      status: 'completed',
      durationSec: 2700,
      sets: [{ exerciseId: 'pushups_standard', setNumber: 1, reps: 10, completed: true }],
      notes: 'Clean form'
    }],
    dailyLogs: [{
      id: 'd-1',
      date: '2026-12-20',
      eveningWalkDone: true,
      eveningWalkMin: 25,
      sleepTargetMet: true
    }],
    checkins: [{
      id: 'c-1',
      date: '2026-12-20',
      milestoneDay: 1,
      maxPushups: 12,
      maxPlankSec: 45,
      weightKg: 70
    }]
  });

  const validated = validateBackupPayload(JSON.stringify(payload));
  assert.equal(validated.summary.workouts, 1);
  assert.equal(validated.summary.dailyLogs, 1);
  assert.equal(validated.summary.checkins, 1);

  assert.match(buildWorkoutsCSV(validated.workouts), /Full Body A/);
  assert.match(buildCheckinsCSV(validated.checkins), /12/);
});

test('validateBackupPayload rejects foreign or corrupt payloads', () => {
  assert.throws(() => validateBackupPayload('{bad json'), ValidationError);
  assert.throws(() => validateBackupPayload({ app: 'Spendly', version: 5 }), ValidationError);
});
