import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARDIO_PROGRESSION,
  PHASES,
  PROGRESSION_LADDERS,
  WEEKLY_CHECKLIST_ITEMS,
  WORKOUT_TEMPLATES,
  getCardioForWeek,
  getPhaseForDay,
  getScheduleForPhase,
  getTemplateExercises,
  getTemplatesForPhase,
  isDeloadWeek
} from '../../js/program.js';

test('Month 1 has 3 full-body templates (6 moves each) and Month 2–3 has 5-day V-taper split, zero pull-ups', () => {
  for (const id of ['full_body_a', 'full_body_b', 'full_body_c']) {
    const tpl = WORKOUT_TEMPLATES[id];
    assert.ok(tpl, `${id} should exist`);
    assert.equal(tpl.exercises.length, 6);
    for (const ex of tpl.exercises) {
      assert.doesNotMatch(ex.name.toLowerCase(), /pull[- ]?up/);
    }
  }
  const m2 = ['push_a', 'pull_a', 'legs_abs', 'push_b', 'pull_b'];
  for (const id of m2) {
    assert.ok(WORKOUT_TEMPLATES[id], `${id} should exist`);
    assert.equal(WORKOUT_TEMPLATES[id].isStrength, true);
  }
  assert.deepEqual(getTemplatesForPhase(1).slice(0, 3), ['full_body_a', 'full_body_b', 'full_body_c']);
  assert.deepEqual(getTemplatesForPhase(2).slice(0, 5), m2);
  assert.equal(getScheduleForPhase(1).length, 7);
  assert.equal(getScheduleForPhase(2).length, 7);
});

test('phase mapping and deload week rules match 90-day PDF plan', () => {
  assert.equal(PHASES.length, 3);
  assert.equal(getPhaseForDay(1).id, 1);
  assert.equal(getPhaseForDay(30).id, 1);
  assert.equal(getPhaseForDay(31).id, 2);
  assert.equal(getPhaseForDay(60).id, 2);
  assert.equal(getPhaseForDay(61).id, 3);
  assert.equal(getPhaseForDay(90).id, 3);

  assert.equal(isDeloadWeek(1), false);
  assert.equal(isDeloadWeek(4), true);
  assert.equal(isDeloadWeek(8), true);
  assert.equal(isDeloadWeek(12), true);
});

test('deload reduces strength set counts by ~1/3', () => {
  const normal = getTemplateExercises('full_body_a', 1, false);
  const deload = getTemplateExercises('full_body_a', 1, true);
  assert.equal(normal[0].targetSets, 3);
  assert.equal(deload[0].targetSets, 2);
  assert.match(deload[0].targetLabel, /deload/i);
});

test('cardio progression and ladders cover all 13 weeks and 3 tracks', () => {
  assert.equal(CARDIO_PROGRESSION.length, 6);
  assert.match(getCardioForWeek(1).activity, /brisk walking/i);
  assert.match(getCardioForWeek(3).activity, /1 min jog/i);
  assert.match(getCardioForWeek(12).activity, /continuous.*jog/i);
  assert.equal(PROGRESSION_LADDERS.length, 3);
  assert.equal(WEEKLY_CHECKLIST_ITEMS.length, 8);
});
