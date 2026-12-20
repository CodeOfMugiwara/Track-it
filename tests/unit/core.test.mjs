import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ValidationError,
  addDays,
  computeActivityChart,
  computeActivityStreak,
  computeCheckinDeltas,
  computeConsistencyHeatmap,
  computePersonalRecords,
  computeProgramStatus,
  computeWeeklyChecklist,
  defaultSettings,
  diffDays,
  getLastExercisePerformance,
  startOfWeekMonday,
  validateCheckinInput,
  validateWorkoutInput
} from '../../js/core.js';

test('date math and Monday week start work consistently', () => {
  assert.equal(diffDays('2026-12-01', '2026-12-31'), 30);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  // 2026-12-20 is Sunday -> week starts Monday 2026-12-14
  assert.equal(startOfWeekMonday('2026-12-20'), '2026-12-14');
});

test('computeProgramStatus calculates day, week, phase, and deload', () => {
  const s = defaultSettings('2026-12-01');
  const day1 = computeProgramStatus(s, '2026-12-01');
  assert.equal(day1.dayNumber, 1);
  assert.equal(day1.weekNumber, 1);
  assert.equal(day1.phase.id, 1);

  const day25 = computeProgramStatus(s, '2026-12-25');
  assert.equal(day25.dayNumber, 25);
  assert.equal(day25.weekNumber, 4);
  assert.equal(day25.isDeloadWeek, true);

  const day35 = computeProgramStatus(s, '2027-01-04');
  assert.equal(day35.phase.id, 2);
});

test('weekly checklist, streak, chart, and personal records derive accurately', () => {
  const workouts = [
    { id: '1', template: 'full_body_a', date: '2026-12-14', status: 'completed', durationSec: 2700, sets: [{ exerciseId: 'pushups_standard', reps: 14, completed: true }] },
    { id: '2', template: 'full_body_b', date: '2026-12-16', status: 'completed', durationSec: 2400, sets: [] },
    { id: '3', template: 'cardio', date: '2026-12-19', status: 'completed', durationSec: 1500, sets: [] }
  ];
  const dailyLogs = [
    { id: 'd1', date: '2026-12-14', eveningWalkDone: true, eveningWalkMin: 25, sleepTargetMet: true },
    { id: 'd2', date: '2026-12-15', eveningWalkDone: true, eveningWalkMin: 25, morningMobilityDone: true, sleepTargetMet: true },
    { id: 'd3', date: '2026-12-16', eveningWalkDone: true, eveningWalkMin: 20, sleepTargetMet: true }
  ];
  const checkins = [
    { id: 'c1', date: '2026-12-14', milestoneDay: 1, maxPushups: 12, maxPlankSec: 40, weightKg: 70.0, runDurationMin: 5 },
    { id: 'c2', date: '2026-12-20', milestoneDay: null, maxPushups: 16, maxPlankSec: 50, weightKg: 69.2, runDurationMin: 10 }
  ];

  const cl = computeWeeklyChecklist('2026-12-20', { workouts, dailyLogs, phaseId: 1 });
  assert.equal(cl.strengthCount, 2);
  assert.equal(cl.strengthTarget, 3);
  assert.equal(cl.cardioDone, true);
  assert.equal(cl.walksCompleted, 3);
  assert.equal(cl.items.find(i => i.id === 'mon').done, true);
  assert.equal(cl.items.find(i => i.id === 'tue').done, true);

  const cl2 = computeWeeklyChecklist('2026-12-20', {
    workouts: [{ id: 'p1', template: 'push_a', date: '2026-12-14', status: 'completed', durationSec: 2700, sets: [] }],
    dailyLogs,
    phaseId: 2
  });
  assert.equal(cl2.strengthTarget, 5);
  assert.equal(cl2.items.find(i => i.id === 'mon').done, true);

  assert.equal(computeActivityStreak('2026-12-16', { workouts, dailyLogs }), 3);

  const chart = computeActivityChart('week', '2026-12-20', { workouts, dailyLogs });
  assert.equal(chart.bars.length, 7);
  assert.equal(chart.totalSessions, 3);
  assert.equal(chart.totalWalks, 3);

  const prs = computePersonalRecords({ workouts, checkins });
  assert.equal(prs.bestPushups, 16);
  assert.equal(prs.bestPlankSec, 50);
  assert.equal(prs.longestRunMin, 10);
  assert.equal(prs.latestWeightKg, 69.2);
});

test('validators reject invalid workout and empty check-in inputs', () => {
  assert.throws(() => validateWorkoutInput({ template: 'nope', date: '2026-12-20' }), ValidationError);
  assert.throws(() => validateCheckinInput({ date: '2026-12-20' }), ValidationError);
});

test('getLastExercisePerformance returns latest completed set for progressive overload', () => {
  const workouts = [
    { id: 'w1', template: 'full_body_a', date: '2026-12-10', createdAt: '2026-12-10T07:00:00Z', status: 'completed', sets: [{ exerciseId: 'backpack_rows', reps: 10, loadKg: 4, completed: true }] },
    { id: 'w2', template: 'full_body_a', date: '2026-12-17', createdAt: '2026-12-17T07:00:00Z', status: 'completed', sets: [{ exerciseId: 'backpack_rows', reps: 12, loadKg: 5, completed: true }] }
  ];
  const last = getLastExercisePerformance(workouts, 'backpack_rows');
  assert.equal(last.reps, 12);
  assert.equal(last.loadKg, 5);
  assert.equal(getLastExercisePerformance(workouts, 'unknown_ex'), null);
});

test('heatmap builds 90 days with intensity levels and check-in deltas compute signed diffs', () => {
  const hm = computeConsistencyHeatmap('2026-12-01', '2026-12-03', {
    workouts: [{ id: 'w1', template: 'full_body_a', date: '2026-12-01', status: 'completed' }],
    dailyLogs: [{ id: 'd1', date: '2026-12-02', eveningWalkDone: true, sleepTargetMet: false }]
  });
  assert.equal(hm.length, 90);
  assert.equal(hm[0].level, 3);
  assert.equal(hm[1].level, 1);
  assert.equal(hm[2].isToday, true);
  assert.equal(hm[3].isFuture, true);

  const deltas = computeCheckinDeltas([
    { id: 'c1', date: '2026-12-01', createdAt: '2026-12-01T07:00:00Z', maxPushups: 10, maxPlankSec: 30, weightKg: 70.0 },
    { id: 'c2', date: '2026-12-30', createdAt: '2026-12-30T07:00:00Z', maxPushups: 15, maxPlankSec: 45, weightKg: 69.2 }
  ]);
  assert.equal(deltas.get('c2').maxPushups, 5);
  assert.equal(deltas.get('c2').maxPlankSec, 15);
  assert.equal(deltas.get('c2').weightKg, -0.8);
});
