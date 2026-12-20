/**
 * Track-IT — Pure Domain Logic & Utilities.
 *
 * Dates, 90-day calendar math, validation/normalization, weekly checklist,
 * streaks, personal bests, and multi-period bar-chart analytics.
 * Zero DOM, zero storage, zero network.
 */

import {
  CHECKIN_MILESTONES,
  WORKOUT_TEMPLATES,
  getCardioForWeek,
  getPhaseForDay,
  getScheduleForDayOfWeek,
  getWeeklyChecklistForPhase,
  isDeloadWeek
} from './program.js';

export const DB_BASE_NAME = 'trackit';
export const DB_VERSION = 1;
export const BACKUP_VERSION = 1;

export const OUTBOX_STATUS = Object.freeze({
  PENDING: 'pending',
  SYNCING: 'syncing',
  FAILED: 'failed',
  PERMANENT_ERROR: 'permanent_error'
});

export const SYNC_STATUS = Object.freeze({
  IDLE: 'idle',
  SYNCING: 'syncing',
  SYNCED: 'synced',
  OFFLINE: 'offline',
  ERROR: 'error',
  LOCAL_ONLY: 'local_only'
});

export function getUserDbName(userId) {
  if (!userId || typeof userId !== 'string') return DB_BASE_NAME;
  return `${DB_BASE_NAME}_user_${userId.trim()}`;
}

// ---------------------------------------------------------------------------
// Date helpers (local timezone, YYYY-MM-DD)
// ---------------------------------------------------------------------------

export function toISODate(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return toISODate(new Date());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isISODate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, delta) {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + Number(delta || 0));
  return toISODate(dt);
}

export function diffDays(fromISO, toISO) {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

/** Return Monday (YYYY-MM-DD) of the week containing `iso`. */
export function startOfWeekMonday(iso) {
  const dt = parseISODate(iso);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + offset);
  return toISODate(dt);
}

export function getWeekDates(iso) {
  const monday = startOfWeekMonday(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function dayOfWeekOf(iso) {
  return parseISODate(iso).getDay();
}

export function formatShortDate(iso) {
  if (!isISODate(iso)) return String(iso || '');
  return parseISODate(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short'
  });
}

export function formatLongDate(iso) {
  if (!isISODate(iso)) return String(iso || '');
  return parseISODate(iso).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatMinutesLabel(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h ${rem}m` : `${h}h`;
  }
  return `${m} min`;
}

// ---------------------------------------------------------------------------
// 90-day progress math
// ---------------------------------------------------------------------------

export function defaultSettings(todayISO = toISODate()) {
  return {
    key: 'active',
    startDate: todayISO,
    phaseOverride: null, // null = auto from day number, or 1 | 2 | 3
    deloadAuto: true,
    ladderLevels: { pushup: 1, leg: 3, core: 2 },
    eveningWalkGoalMin: 25,
    restSecondsDefault: 75,
    updatedAt: new Date().toISOString()
  };
}

export function computeProgramStatus(settings, todayISO = toISODate()) {
  const startDate = isISODate(settings?.startDate) ? settings.startDate : todayISO;
  const elapsed = diffDays(startDate, todayISO);
  const rawDay = elapsed + 1;
  const dayNumber = Math.max(1, Math.min(90, rawDay));
  const weekNumber = Math.max(1, Math.min(13, Math.ceil(dayNumber / 7)));
  const isBeforeStart = rawDay < 1;
  const isCompleted = rawDay > 90;

  const autoPhase = getPhaseForDay(dayNumber);
  const phaseOverride = [1, 2, 3].includes(Number(settings?.phaseOverride))
    ? Number(settings.phaseOverride)
    : null;
  const activePhase = phaseOverride ? getPhaseForDay(phaseOverride === 1 ? 1 : phaseOverride === 2 ? 31 : 61) : autoPhase;
  const deload = Boolean(settings?.deloadAuto !== false && isDeloadWeek(weekNumber));
  const schedule = getScheduleForDayOfWeek(dayOfWeekOf(todayISO), activePhase.id);
  const cardioPlan = getCardioForWeek(weekNumber);

  return {
    startDate,
    todayISO,
    rawDay,
    dayNumber,
    weekNumber,
    percent: Math.round((Math.max(0, Math.min(90, rawDay)) / 90) * 100),
    isBeforeStart,
    isCompleted,
    phase: activePhase,
    autoPhase,
    isPhaseOverridden: phaseOverride !== null,
    isDeloadWeek: deload,
    todaySchedule: schedule,
    cardioPlan
  };
}

// ---------------------------------------------------------------------------
// Validation & Normalization
// ---------------------------------------------------------------------------

export class ValidationError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export function normalizeSettingsInput(input = {}, existing = null, nowISO = new Date().toISOString()) {
  const base = existing || defaultSettings(toISODate(nowISO));
  const startDate = input.startDate !== undefined ? String(input.startDate).trim() : base.startDate;
  if (!isISODate(startDate)) {
    throw new ValidationError('Choose a valid program start date.', 'startDate');
  }
  const phaseOverride = input.phaseOverride === null || input.phaseOverride === '' || input.phaseOverride === undefined
    ? (input.phaseOverride === undefined ? base.phaseOverride : null)
    : Number(input.phaseOverride);
  if (phaseOverride !== null && ![1, 2, 3].includes(phaseOverride)) {
    throw new ValidationError('Phase must be 1, 2, or 3.', 'phaseOverride');
  }
  const walkGoal = input.eveningWalkGoalMin !== undefined ? Number(input.eveningWalkGoalMin) : base.eveningWalkGoalMin;
  if (!Number.isFinite(walkGoal) || walkGoal < 5 || walkGoal > 180) {
    throw new ValidationError('Evening walk goal must be between 5 and 180 minutes.', 'eveningWalkGoalMin');
  }
  const restSec = input.restSecondsDefault !== undefined ? Number(input.restSecondsDefault) : base.restSecondsDefault;
  if (!Number.isFinite(restSec) || restSec < 15 || restSec > 300) {
    throw new ValidationError('Rest timer must be between 15 and 300 seconds.', 'restSecondsDefault');
  }
  const ladders = {
    pushup: clampInt(input.ladderLevels?.pushup ?? base.ladderLevels?.pushup ?? 1, 1, 5),
    leg: clampInt(input.ladderLevels?.leg ?? base.ladderLevels?.leg ?? 3, 1, 5),
    core: clampInt(input.ladderLevels?.core ?? base.ladderLevels?.core ?? 2, 1, 5)
  };
  return {
    key: 'active',
    startDate,
    phaseOverride,
    deloadAuto: input.deloadAuto !== undefined ? Boolean(input.deloadAuto) : Boolean(base.deloadAuto !== false),
    ladderLevels: ladders,
    eveningWalkGoalMin: Math.round(walkGoal),
    restSecondsDefault: Math.round(restSec),
    updatedAt: nowISO
  };
}

function clampInt(val, min, max) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function normalizeWorkoutSet(s = {}, idx = 0) {
  const exerciseId = String(s.exerciseId || '').trim();
  if (!exerciseId) {
    throw new ValidationError('Workout set requires an exercise ID.', 'sets');
  }
  const reps = s.reps === null || s.reps === '' || s.reps === undefined ? null : Math.max(0, Math.round(Number(s.reps)));
  const seconds = s.seconds === null || s.seconds === '' || s.seconds === undefined ? null : Math.max(0, Math.round(Number(s.seconds)));
  const loadKg = s.loadKg === null || s.loadKg === '' || s.loadKg === undefined ? null : Math.max(0, Math.round(Number(s.loadKg) * 10) / 10);
  const rir = s.rir === null || s.rir === '' || s.rir === undefined ? null : Math.max(0, Math.min(10, Math.round(Number(s.rir))));
  return {
    exerciseId,
    setNumber: clampInt(s.setNumber ?? idx + 1, 1, 20),
    reps: Number.isFinite(reps) ? reps : null,
    seconds: Number.isFinite(seconds) ? seconds : null,
    loadKg: Number.isFinite(loadKg) ? loadKg : null,
    rir: Number.isFinite(rir) ? rir : null,
    completed: Boolean(s.completed)
  };
}

export function validateWorkoutInput(input = {}) {
  const template = String(input.template || '').trim();
  if (!WORKOUT_TEMPLATES[template]) {
    throw new ValidationError('Select a valid workout template.', 'template');
  }
  const date = String(input.date || toISODate()).trim();
  if (!isISODate(date)) {
    throw new ValidationError('Enter a valid workout date.', 'date');
  }
  const status = input.status === 'in_progress' ? 'in_progress' : 'completed';
  const durationMinRaw = input.durationMin !== undefined ? Number(input.durationMin) : null;
  const durationSec = input.durationSec !== undefined && input.durationSec !== null
    ? Math.max(0, Math.round(Number(input.durationSec)))
    : (Number.isFinite(durationMinRaw) && durationMinRaw >= 0 ? Math.round(durationMinRaw * 60) : 0);
  if (durationSec > 18000) {
    throw new ValidationError('Workout duration looks too long (max 300 minutes).', 'durationMin');
  }
  const notes = String(input.notes || '').trim().slice(0, 500);
  const sets = Array.isArray(input.sets) ? input.sets.map((s, i) => normalizeWorkoutSet(s, i)) : [];
  const phase = [1, 2, 3].includes(Number(input.phase)) ? Number(input.phase) : 1;
  const dayNumber = clampInt(input.dayNumber ?? 1, 1, 90);

  return {
    template,
    date,
    dayNumber,
    phase,
    status,
    durationSec,
    warmupDone: Boolean(input.warmupDone),
    cooldownDone: Boolean(input.cooldownDone),
    isDeload: Boolean(input.isDeload),
    warmupChecks: input.warmupChecks && typeof input.warmupChecks === 'object' ? { ...input.warmupChecks } : {},
    cooldownChecks: input.cooldownChecks && typeof input.cooldownChecks === 'object' ? { ...input.cooldownChecks } : {},
    sets,
    notes
  };
}

export function validateDailyLogInput(input = {}) {
  const date = String(input.date || toISODate()).trim();
  if (!isISODate(date)) {
    throw new ValidationError('Enter a valid date.', 'date');
  }
  const walkMin = input.eveningWalkMin === null || input.eveningWalkMin === '' || input.eveningWalkMin === undefined
    ? 0
    : Math.max(0, Math.min(300, Math.round(Number(input.eveningWalkMin))));
  const bedtime = input.bedtime ? String(input.bedtime).trim().slice(0, 10) : '';
  const wakeTime = input.wakeTime ? String(input.wakeTime).trim().slice(0, 10) : '';
  const notes = String(input.notes || '').trim().slice(0, 300);

  return {
    date,
    eveningWalkMin: Number.isFinite(walkMin) ? walkMin : 0,
    eveningWalkDone: Boolean(input.eveningWalkDone || walkMin > 0),
    morningMobilityDone: Boolean(input.morningMobilityDone),
    sleepTargetMet: Boolean(input.sleepTargetMet),
    bedtime,
    wakeTime,
    notes
  };
}

export function validateCheckinInput(input = {}) {
  const date = String(input.date || toISODate()).trim();
  if (!isISODate(date)) {
    throw new ValidationError('Enter a valid check-in date.', 'date');
  }
  const milestoneRaw = input.milestoneDay === null || input.milestoneDay === '' || input.milestoneDay === undefined
    ? null
    : Number(input.milestoneDay);
  if (milestoneRaw !== null && !CHECKIN_MILESTONES.includes(milestoneRaw)) {
    throw new ValidationError('Milestone day must be 1, 30, 60, or 90.', 'milestoneDay');
  }

  const maxPushups = parseOptionalNumber(input.maxPushups, 0, 500, 'Max push-ups must be 0–500.', 'maxPushups', true);
  const maxPlankSec = parseOptionalNumber(input.maxPlankSec, 0, 3600, 'Max plank must be 0–3600 seconds.', 'maxPlankSec', true);
  const weightKg = parseOptionalNumber(input.weightKg, 25, 300, 'Weight must be 25–300 kg.', 'weightKg', false);
  const waistCm = parseOptionalNumber(input.waistCm, 40, 200, 'Waist must be 40–200 cm.', 'waistCm', false);
  const runDurationMin = parseOptionalNumber(input.runDurationMin, 0, 300, 'Run duration must be 0–300 minutes.', 'runDurationMin', false);

  if (maxPushups === null && maxPlankSec === null && weightKg === null && waistCm === null && runDurationMin === null) {
    throw new ValidationError('Enter at least one measurement or test result.', 'maxPushups');
  }

  return {
    date,
    milestoneDay: milestoneRaw,
    maxPushups,
    maxPlankSec,
    weightKg,
    waistCm,
    runDurationMin,
    formVideoRecorded: Boolean(input.formVideoRecorded),
    photosRecorded: Boolean(input.photosRecorded),
    notes: String(input.notes || '').trim().slice(0, 400)
  };
}

function parseOptionalNumber(val, min, max, errMsg, field, integer) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ValidationError(errMsg, field);
  }
  return integer ? Math.round(num) : Math.round(num * 10) / 10;
}

// ---------------------------------------------------------------------------
// Derived Stats, Weekly Checklist & Streaks
// ---------------------------------------------------------------------------

export function getActiveWorkouts(workouts = []) {
  return workouts.filter(w => !w.deletedAt && w.status === 'completed');
}

export function getActiveCheckins(checkins = []) {
  return checkins.filter(c => !c.deletedAt);
}

export function getActiveDailyLogs(dailyLogs = []) {
  return dailyLogs.filter(d => !d.deletedAt);
}

/**
 * Compute the 8-item Weekly Workout Tracker dynamically for Month 1 (3-day)
 * or Month 2 & 3 (5-day V-taper split).
 */
export function computeWeeklyChecklist(weekAnchorISO, { workouts = [], dailyLogs = [], phaseId = 1 } = {}) {
  const dates = getWeekDates(weekAnchorISO);
  const [mon, tue, wed, thu, fri, sat, sun] = dates;
  const activeWorkouts = getActiveWorkouts(workouts);
  const logByDate = new Map(getActiveDailyLogs(dailyLogs).map(l => [l.date, l]));
  const isMonth1 = Number(phaseId) === 1;

  const hasWorkout = (date, templates) =>
    activeWorkouts.some(w => w.date === date && templates.includes(w.template));

  const monDone = isMonth1
    ? hasWorkout(mon, ['full_body_a'])
    : hasWorkout(mon, ['push_a', 'full_body_a']);
  const tueDone = isMonth1
    ? (hasWorkout(tue, ['mobility']) || Boolean(logByDate.get(tue)?.morningMobilityDone))
    : hasWorkout(tue, ['pull_a']);
  const wedDone = isMonth1
    ? hasWorkout(wed, ['full_body_b'])
    : hasWorkout(wed, ['legs_abs', 'full_body_b']);
  const thuDone = isMonth1
    ? (hasWorkout(thu, ['mobility']) || Boolean(logByDate.get(thu)?.morningMobilityDone))
    : hasWorkout(thu, ['push_b']);
  const friDone = isMonth1
    ? hasWorkout(fri, ['full_body_c'])
    : hasWorkout(fri, ['pull_b', 'full_body_c']);
  const satDone = hasWorkout(sat, ['cardio']);

  const walksCompleted = dates.filter(d => Boolean(logByDate.get(d)?.eveningWalkDone)).length;
  const sleepDaysMet = dates.filter(d => Boolean(logByDate.get(d)?.sleepTargetMet)).length;
  const eveningWalksDone = walksCompleted >= 5;
  const sleepDone = sleepDaysMet >= 5;

  const statusMap = {
    mon: monDone,
    tue: tueDone,
    wed: wedDone,
    thu: thuDone,
    fri: friDone,
    sat_cardio: satDone,
    evening_walks: eveningWalksDone,
    recovery_sleep: sleepDone
  };

  const items = getWeeklyChecklistForPhase(phaseId).map(item => {
    let meta = '';
    if (item.id === 'evening_walks') meta = `${walksCompleted}/7 days`;
    if (item.id === 'recovery_sleep') meta = `${sleepDaysMet}/7 nights`;
    return { ...item, done: Boolean(statusMap[item.id]), meta };
  });

  const strengthCount = activeWorkouts.filter(w =>
    w.date >= mon && w.date <= sun && WORKOUT_TEMPLATES[w.template]?.isStrength
  ).length;

  return {
    weekStart: mon,
    weekEnd: sun,
    dates,
    items,
    completedCount: items.filter(i => i.done).length,
    totalCount: items.length,
    strengthCount,
    strengthTarget: isMonth1 ? 3 : 5,
    walksCompleted,
    sleepDaysMet,
    cardioDone: satDone
  };
}

/**
 * Consecutive active days ending today (or yesterday if today isn't logged yet).
 * A day counts as active if it has a completed workout, mobility, evening walk, or sleep check-in.
 */
export function computeActivityStreak(todayISO = toISODate(), { workouts = [], dailyLogs = [] } = {}) {
  const activeDates = new Set();
  for (const w of getActiveWorkouts(workouts)) {
    activeDates.add(w.date);
  }
  for (const l of getActiveDailyLogs(dailyLogs)) {
    if (l.eveningWalkDone || l.morningMobilityDone || l.sleepTargetMet) {
      activeDates.add(l.date);
    }
  }
  let cursor = activeDates.has(todayISO) ? todayISO : addDays(todayISO, -1);
  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * Multi-period bar chart analytics matching Spendly's Spending at a Glance pattern.
 * Periods: 'week' (7 days), 'month' (4–5 buckets), 'quarter' (3 months), 'year' (12 months).
 */
export function computeActivityChart(period = 'week', todayISO = toISODate(), { workouts = [], dailyLogs = [] } = {}) {
  const activeWorkouts = getActiveWorkouts(workouts);
  const activeLogs = getActiveDailyLogs(dailyLogs);

  const minutesForDate = iso => {
    const wMin = activeWorkouts
      .filter(w => w.date === iso)
      .reduce((acc, w) => acc + Math.round((w.durationSec || 0) / 60), 0);
    const lMin = activeLogs
      .filter(l => l.date === iso)
      .reduce((acc, l) => acc + (l.eveningWalkMin || 0), 0);
    return wMin + lMin;
  };

  const countSessionsInRange = (start, end) =>
    activeWorkouts.filter(w => w.date >= start && w.date <= end).length;

  const countWalksInRange = (start, end) =>
    activeLogs.filter(l => l.date >= start && l.date <= end && l.eveningWalkDone).length;

  const sumMinutesInRange = (start, end) => {
    const wMin = activeWorkouts
      .filter(w => w.date >= start && w.date <= end)
      .reduce((acc, w) => acc + Math.round((w.durationSec || 0) / 60), 0);
    const lMin = activeLogs
      .filter(l => l.date >= start && l.date <= end)
      .reduce((acc, l) => acc + (l.eveningWalkMin || 0), 0);
    return wMin + lMin;
  };

  let bars = [];
  let rangeStart = todayISO;
  let rangeEnd = todayISO;

  if (period === 'week') {
    const dates = getWeekDates(todayISO);
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    rangeStart = dates[0];
    rangeEnd = dates[6];
    bars = dates.map((d, i) => ({
      label: labels[i],
      value: minutesForDate(d),
      isToday: d === todayISO,
      meta: `${formatShortDate(d)}`
    }));
  } else if (period === 'month') {
    const dt = parseISODate(todayISO);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const mk = `${y}-${String(m + 1).padStart(2, '0')}`;
    rangeStart = `${mk}-01`;
    rangeEnd = `${mk}-${String(lastDay).padStart(2, '0')}`;
    const buckets = [
      [1, 7, '1–7'],
      [8, 14, '8–14'],
      [15, 21, '15–21'],
      [22, 28, '22–28'],
      ...(lastDay > 28 ? [[29, lastDay, '29+']] : [])
    ];
    bars = buckets.map(([s, e, label]) => {
      const start = `${mk}-${String(s).padStart(2, '0')}`;
      const end = `${mk}-${String(Math.min(e, lastDay)).padStart(2, '0')}`;
      return {
        label,
        value: sumMinutesInRange(start, end),
        isToday: todayISO >= start && todayISO <= end,
        meta: `${label} ${dt.toLocaleDateString('en-IN', { month: 'short' })}`
      };
    });
  } else if (period === 'quarter') {
    const dt = parseISODate(todayISO);
    const months = [-2, -1, 0].map(offset => new Date(dt.getFullYear(), dt.getMonth() + offset, 1));
    rangeStart = toISODate(months[0]);
    const endDt = new Date(months[2].getFullYear(), months[2].getMonth() + 1, 0);
    rangeEnd = toISODate(endDt);
    bars = months.map((md, idx) => {
      const y = md.getFullYear();
      const m = md.getMonth();
      const lastDay = new Date(y, m + 1, 0).getDate();
      const mk = `${y}-${String(m + 1).padStart(2, '0')}`;
      return {
        label: md.toLocaleDateString('en-IN', { month: 'short' }),
        value: sumMinutesInRange(`${mk}-01`, `${mk}-${String(lastDay).padStart(2, '0')}`),
        isToday: idx === 2,
        meta: md.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
      };
    });
  } else {
    const year = parseISODate(todayISO).getFullYear();
    const curMonth = parseISODate(todayISO).getMonth();
    rangeStart = `${year}-01-01`;
    rangeEnd = `${year}-12-31`;
    bars = Array.from({ length: 12 }, (_, m) => {
      const md = new Date(year, m, 1);
      const lastDay = new Date(year, m + 1, 0).getDate();
      const mk = `${year}-${String(m + 1).padStart(2, '0')}`;
      return {
        label: md.toLocaleDateString('en-IN', { month: 'short' }).slice(0, 1),
        value: sumMinutesInRange(`${mk}-01`, `${mk}-${String(lastDay).padStart(2, '0')}`),
        isToday: m === curMonth,
        meta: md.toLocaleDateString('en-IN', { month: 'long' })
      };
    });
  }

  const maxValue = Math.max(1, ...bars.map(b => b.value));
  const totalMinutes = sumMinutesInRange(rangeStart, rangeEnd);
  const totalSessions = countSessionsInRange(rangeStart, rangeEnd);
  const totalWalks = countWalksInRange(rangeStart, rangeEnd);

  return {
    period,
    bars: bars.map(b => ({ ...b, pct: Math.round((b.value / maxValue) * 100) })),
    totalMinutes,
    totalSessions,
    totalWalks,
    maxValue
  };
}

/**
 * Compute best recorded metrics from check-ins & workout sets.
 */
export function computePersonalRecords({ workouts = [], checkins = [] } = {}) {
  let bestPushups = 0;
  let bestPlankSec = 0;
  let longestRunMin = 0;
  let latestWeightKg = null;
  let latestWaistCm = null;

  const sortedCheckins = [...getActiveCheckins(checkins)].sort((a, b) => a.date.localeCompare(b.date));
  for (const c of sortedCheckins) {
    if (typeof c.maxPushups === 'number' && c.maxPushups > bestPushups) bestPushups = c.maxPushups;
    if (typeof c.maxPlankSec === 'number' && c.maxPlankSec > bestPlankSec) bestPlankSec = c.maxPlankSec;
    if (typeof c.runDurationMin === 'number' && c.runDurationMin > longestRunMin) longestRunMin = c.runDurationMin;
    if (typeof c.weightKg === 'number') latestWeightKg = c.weightKg;
    if (typeof c.waistCm === 'number') latestWaistCm = c.waistCm;
  }

  for (const w of getActiveWorkouts(workouts)) {
    for (const s of (w.sets || [])) {
      if (!s.completed) continue;
      if (['pushups_standard', 'pushups_incline_standard', 'pushups_slow_tempo'].includes(s.exerciseId)) {
        if (typeof s.reps === 'number' && s.reps > bestPushups) bestPushups = s.reps;
      }
      if (['forearm_plank'].includes(s.exerciseId)) {
        if (typeof s.seconds === 'number' && s.seconds > bestPlankSec) bestPlankSec = s.seconds;
      }
    }
  }

  return {
    bestPushups,
    bestPlankSec,
    longestRunMin,
    latestWeightKg,
    latestWaistCm
  };
}

/**
 * Look up the most recent completed performance for an exercise to surface
 * progressive-overload cues ("Last: 10 reps · 5 kg") right in the workout runner.
 */
export function getLastExercisePerformance(workouts = [], exerciseId) {
  const completed = [...getActiveWorkouts(workouts)]
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));

  for (const w of completed) {
    const sets = (w.sets || []).filter(s => s.exerciseId === exerciseId && s.completed);
    if (!sets.length) continue;
    const best = sets[sets.length - 1];
    return {
      date: w.date,
      setsCount: sets.length,
      reps: best.reps,
      seconds: best.seconds,
      loadKg: best.loadKg,
      rir: best.rir
    };
  }
  return null;
}

/**
 * Compute a 90-day consistency heatmap starting from program `startDate`.
 * Intensity: 0=inactive, 1=walk/sleep only, 2=mobility/cardio, 3=strength (or multi).
 */
export function computeConsistencyHeatmap(startDate, todayISO = toISODate(), { workouts = [], dailyLogs = [] } = {}) {
  const start = isISODate(startDate) ? startDate : todayISO;
  const activeWorkouts = getActiveWorkouts(workouts);
  const logByDate = new Map(getActiveDailyLogs(dailyLogs).map(l => [l.date, l]));

  return Array.from({ length: 90 }, (_, idx) => {
    const date = addDays(start, idx);
    const dayWorkouts = activeWorkouts.filter(w => w.date === date);
    const log = logByDate.get(date);
    const hasStrength = dayWorkouts.some(w => WORKOUT_TEMPLATES[w.template]?.isStrength);
    const hasOtherWorkout = dayWorkouts.some(w => !WORKOUT_TEMPLATES[w.template]?.isStrength);
    const hasWalk = Boolean(log?.eveningWalkDone);
    const hasSleep = Boolean(log?.sleepTargetMet);

    let level = 0;
    if (hasStrength) level = 3;
    else if (hasOtherWorkout || (hasWalk && hasSleep)) level = 2;
    else if (hasWalk || hasSleep || log?.morningMobilityDone) level = 1;

    return {
      dayNumber: idx + 1,
      date,
      level,
      isToday: date === todayISO,
      isFuture: date > todayISO
    };
  });
}

/**
 * Compute signed deltas comparing each check-in to the immediately preceding one
 * (input can be any order; returns Map of checkin.id -> delta object).
 */
export function computeCheckinDeltas(checkins = []) {
  const sorted = [...getActiveCheckins(checkins)].sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  const map = new Map();
  let prev = null;
  for (const c of sorted) {
    const d = {};
    if (prev) {
      for (const k of ['maxPushups', 'maxPlankSec', 'weightKg', 'waistCm', 'runDurationMin']) {
        if (typeof c[k] === 'number' && typeof prev[k] === 'number') {
          d[k] = Math.round((c[k] - prev[k]) * 10) / 10;
        }
      }
    }
    map.set(c.id, d);
    prev = c;
  }
  return map;
}

export function generateId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = Math.floor(Math.random() * 16);
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function escapeCSV(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
