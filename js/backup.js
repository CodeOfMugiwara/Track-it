/**
 * Track-IT — JSON Backup/Restore & CSV Export.
 *
 * Pure serialization, validation, and browser download helpers.
 */

import {
  BACKUP_VERSION,
  ValidationError,
  escapeCSV,
  normalizeSettingsInput,
  validateCheckinInput,
  validateDailyLogInput,
  validateWorkoutInput
} from './core.js';
import { WORKOUT_TEMPLATES } from './program.js';

export function buildBackupPayload({ settings, workouts = [], dailyLogs = [], checkins = [] }, nowISO = new Date().toISOString()) {
  return {
    app: 'Track-IT',
    version: BACKUP_VERSION,
    exportedAt: nowISO,
    settings,
    workouts: workouts.filter(w => !w.deletedAt),
    dailyLogs: dailyLogs.filter(d => !d.deletedAt),
    checkins: checkins.filter(c => !c.deletedAt)
  };
}

export function validateBackupPayload(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new ValidationError('This file is not valid JSON.');
    }
  }
  if (!data || typeof data !== 'object' || data.app !== 'Track-IT') {
    throw new ValidationError('This file is not a valid Track-IT backup.');
  }
  if (!Number.isInteger(data.version) || data.version < 1 || data.version > BACKUP_VERSION) {
    throw new ValidationError(`Unsupported backup version: ${data.version}.`);
  }

  const settings = data.settings ? normalizeSettingsInput(data.settings) : null;
  const workouts = Array.isArray(data.workouts) ? data.workouts.map((w, i) => {
    const clean = validateWorkoutInput(w);
    if (!w.id) throw new ValidationError(`Workout #${i + 1} is missing an id.`);
    return {
      id: String(w.id),
      ...clean,
      createdAt: w.createdAt || new Date().toISOString(),
      updatedAt: w.updatedAt || new Date().toISOString(),
      deletedAt: null
    };
  }) : [];

  const dailyLogs = Array.isArray(data.dailyLogs) ? data.dailyLogs.map((d, i) => {
    const clean = validateDailyLogInput(d);
    if (!d.id) throw new ValidationError(`Daily log #${i + 1} is missing an id.`);
    return {
      id: String(d.id),
      ...clean,
      createdAt: d.createdAt || new Date().toISOString(),
      updatedAt: d.updatedAt || new Date().toISOString(),
      deletedAt: null
    };
  }) : [];

  const checkins = Array.isArray(data.checkins) ? data.checkins.map((c, i) => {
    const clean = validateCheckinInput(c);
    if (!c.id) throw new ValidationError(`Check-in #${i + 1} is missing an id.`);
    return {
      id: String(c.id),
      ...clean,
      createdAt: c.createdAt || new Date().toISOString(),
      updatedAt: c.updatedAt || new Date().toISOString(),
      deletedAt: null
    };
  }) : [];

  return {
    settings,
    workouts,
    dailyLogs,
    checkins,
    summary: {
      workouts: workouts.length,
      dailyLogs: dailyLogs.length,
      checkins: checkins.length
    }
  };
}

export function buildWorkoutsCSV(workouts = []) {
  const header = ['Date', 'Day #', 'Phase', 'Workout', 'Duration (min)', 'Sets Completed', 'Warm-up', 'Cool-down', 'Deload', 'Notes'];
  const rows = workouts
    .filter(w => !w.deletedAt && w.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(w => [
      w.date,
      w.dayNumber,
      w.phase,
      WORKOUT_TEMPLATES[w.template]?.shortLabel || w.template,
      Math.round((w.durationSec || 0) / 60),
      (w.sets || []).filter(s => s.completed).length,
      w.warmupDone ? 'Yes' : 'No',
      w.cooldownDone ? 'Yes' : 'No',
      w.isDeload ? 'Yes' : 'No',
      w.notes || ''
    ].map(escapeCSV).join(','));
  return [header.join(','), ...rows].join('\n');
}

export function buildCheckinsCSV(checkins = []) {
  const header = ['Date', 'Milestone Day', 'Max Push-ups', 'Max Plank (sec)', 'Weight (kg)', 'Waist (cm)', 'Run (min)', 'Form Video', 'Photos', 'Notes'];
  const rows = checkins
    .filter(c => !c.deletedAt)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(c => [
      c.date,
      c.milestoneDay || '',
      c.maxPushups ?? '',
      c.maxPlankSec ?? '',
      c.weightKg ?? '',
      c.waistCm ?? '',
      c.runDurationMin ?? '',
      c.formVideoRecorded ? 'Yes' : 'No',
      c.photosRecorded ? 'Yes' : 'No',
      c.notes || ''
    ].map(escapeCSV).join(','));
  return [header.join(','), ...rows].join('\n');
}

export function downloadTextFile(filename, content, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
