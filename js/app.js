/**
 * Track-IT — Main UI & Application Controller.
 *
 * Follows Spendly's one-way architecture:
 *   app.js -> repository.js -> db.js / core.js / program.js
 *          -> supabase.js / sync.js / backup.js
 */

import {
  CHECKIN_MILESTONES,
  COOLDOWN_STEPS,
  PHASES,
  PROGRAM_META,
  PROGRESSION_LADDERS,
  SAFETY_AND_PROGRESSION_RULES,
  TEMPLATE_ORDER,
  WARMUP_STEPS,
  WEEKLY_SCHEDULE,
  CARDIO_PROGRESSION,
  WORKOUT_TEMPLATES,
  getScheduleForPhase,
  getTemplateExercises,
  getTemplatesForPhase
} from './program.js';

import {
  SYNC_STATUS,
  computeActivityChart,
  computeActivityStreak,
  computePersonalRecords,
  computeProgramStatus,
  computeWeeklyChecklist,
  dayOfWeekOf,
  defaultSettings,
  formatDuration,
  formatLongDate,
  formatMinutesLabel,
  formatShortDate,
  getActiveCheckins,
  getActiveDailyLogs,
  getActiveWorkouts,
  getLastExercisePerformance,
  getUserDbName,
  toISODate
} from './core.js';

import { createIndexedDBBackend, openTrackItDB } from './db.js';
import { TrackItRepository } from './repository.js';
import {
  buildBackupPayload,
  buildCheckinsCSV,
  buildWorkoutsCSV,
  downloadTextFile,
  validateBackupPayload
} from './backup.js';
import {
  formatAuthError,
  getSupabase,
  hasSupabaseConfig,
  parseOAuthErrorFromUrl,
  requestPasswordReset,
  signInUser,
  signInWithGoogle,
  signOutUser,
  signUpUser
} from './supabase.js';
import { SyncEngine } from './sync.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  view: 'today',
  planTab: 'routine',
  progressTab: 'history',
  chartPeriod: 'week',
  historyQuery: '',
  historyFilter: 'all',
  trendMetric: 'maxPushups',
  themePref: 'auto',

  user: null,
  syncStatus: SYNC_STATUS.LOCAL_ONLY,
  lastSyncAt: null,
  lastSyncError: null,

  settings: defaultSettings(),
  workouts: [],
  dailyLogs: [],
  checkins: [],
  meta: {},
  pendingOutboxCount: 0,

  // Active workout runner draft
  activeTemplate: 'full_body_a',
  draftDate: toISODate(),
  draftDeload: false,
  draftWarmupChecks: {},
  draftCooldownChecks: {},
  draftSets: {}, // exerciseId -> [{ setNumber, reps, seconds, loadKg, rir, completed }]
  draftNotes: '',
  editingWorkoutId: null,

  // Timers
  sessionSec: 0,
  sessionRunning: false,
  sessionIntervalId: null,

  restRemainingSec: 0,
  restIntervalId: null,

  cardioRunning: false,
  cardioPhaseIdx: 0,
  cardioSecLeft: 0,
  cardioQueue: [],
  cardioIntervalId: null,

  // Auth UI
  authMode: 'signin',

  // PWA install prompt
  deferredInstallPrompt: null,
  installTipDismissed: false
};

let repo = null;
let syncEngine = null;
let toastTimer = null;
let toastUndoFn = null;
let pendingRegistration = null;
const dialogTimers = new WeakMap();

const $ = id => document.getElementById(id);

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------------------
// Audio / Haptic Nudge (Rest & Cardio Timers)
// ---------------------------------------------------------------------------

function playTimerBeep() {
  try {
    if (typeof navigator?.vibrate === 'function') navigator.vibrate([120, 60, 120]);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // Silent fallback when audio is blocked
  }
}

// ---------------------------------------------------------------------------
// Theme Engine (auto | light | dark)
// ---------------------------------------------------------------------------

function resolveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(pref, { persist = true } = {}) {
  const valid = ['auto', 'light', 'dark'].includes(pref) ? pref : 'auto';
  state.themePref = valid;
  const resolved = resolveTheme(valid);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePref = valid;

  const meta = $('themeColorMeta');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0b110d' : '#176b3a');

  if (persist) {
    try { localStorage.setItem('trackit.theme', valid); } catch { /* ignore */ }
  }

  // Sync icon buttons and segmented controls
  const isDark = resolved === 'dark';
  const iconHref = isDark ? '#i-sun' : '#i-moon';
  $('quickThemeIcon')?.querySelector('use')?.setAttribute('href', iconHref);
  $('menuThemeIcon')?.querySelector('use')?.setAttribute('href', iconHref);
  const label = $('menuThemeLabel');
  if (label) label.textContent = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const qBtn = $('quickThemeBtn');
  if (qBtn) qBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');

  document.querySelectorAll('#themePrefTabs [data-theme-pref]').forEach(btn => {
    const active = btn.dataset.themePref === valid;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function toggleThemeQuick() {
  const currentlyDark = document.documentElement.dataset.theme === 'dark';
  applyTheme(currentlyDark ? 'light' : 'dark');
  renderProgressView(); // keep sparkline stroke contrast synced
  showToast(currentlyDark ? 'Light mode enabled' : 'Dark mode enabled');
}

// ---------------------------------------------------------------------------
// Dialog Helpers (with Spendly's reopen race guards)
// ---------------------------------------------------------------------------

function syncScrollLock() {
  const anyOpen = Boolean(document.querySelector('dialog[open]'));
  document.body.classList.toggle('sheet-open', anyOpen);
}

function openDialog(dialog) {
  if (!dialog) return;
  const pending = dialogTimers.get(dialog);
  if (pending) {
    clearTimeout(pending);
    dialogTimers.delete(dialog);
  }
  dialog.classList.remove('is-closing');
  if (dialog.open) dialog.close();
  dialog.dataset.session = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 6);
  dialog.showModal();
  syncScrollLock();
  return dialog.dataset.session;
}

function closeDialog(dialog) {
  if (!dialog || !dialog.open) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog.close();
    syncScrollLock();
    return;
  }
  dialog.classList.add('is-closing');
  const timer = setTimeout(() => {
    dialog.classList.remove('is-closing');
    if (dialog.open) dialog.close();
    dialogTimers.delete(dialog);
    syncScrollLock();
  }, 190);
  dialogTimers.set(dialog, timer);
}

function bindDialogBackdropAndCancel() {
  document.querySelectorAll('dialog.sheet').forEach(dialog => {
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeDialog(dialog);
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeDialog(dialog);
    });
    dialog.addEventListener('close', syncScrollLock);
  });

  document.querySelectorAll('[data-close-dialog]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeDialog($(btn.dataset.closeDialog));
    });
  });
}

function openActionSheet({ title, message = '', actions = [] }) {
  $('actionSheetTitle').textContent = title;
  const msgEl = $('actionSheetMessage');
  msgEl.textContent = message;
  msgEl.hidden = !message;
  const list = $('actionSheetList');
  list.innerHTML = '';

  for (const act of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `action-list__btn${act.danger ? ' action-list__btn--danger' : ''}`;
    btn.textContent = act.label;
    btn.addEventListener('click', () => {
      closeDialog($('actionSheet'));
      if (typeof act.onSelect === 'function') {
        setTimeout(() => act.onSelect(), act.delay ? 220 : 0);
      }
    });
    list.appendChild(btn);
  }
  openDialog($('actionSheet'));
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

function showToast(message, { undo = null, duration = 3400 } = {}) {
  const el = $('toast');
  $('toastMsg').textContent = message;
  const undoBtn = $('toastUndoBtn');
  toastUndoFn = undo;
  undoBtn.hidden = typeof undo !== 'function';
  el.hidden = false;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
    toastUndoFn = null;
  }, undo ? 5500 : duration);
}

// ---------------------------------------------------------------------------
// Database & Sync Lifecycle
// ---------------------------------------------------------------------------

async function openRepositoryForUser(user) {
  if (syncEngine) {
    syncEngine.dispose();
    syncEngine = null;
  }
  if (repo) {
    repo.close();
    repo = null;
  }

  const dbName = user?.id ? getUserDbName(user.id) : getUserDbName(null);
  const idb = await openTrackItDB(dbName);
  const backend = createIndexedDBBackend(idb);
  repo = new TrackItRepository(backend, { outboxEnabled: Boolean(user?.id) });

  if (user?.id && hasSupabaseConfig()) {
    state.syncStatus = navigator.onLine === false ? SYNC_STATUS.OFFLINE : SYNC_STATUS.SYNCING;
    syncEngine = new SyncEngine({
      supabase: getSupabase(),
      repo,
      onStatusChange: (status, meta) => {
        state.syncStatus = status;
        state.lastSyncAt = meta.lastSyncAt || state.lastSyncAt;
        state.lastSyncError = meta.lastError || null;
        renderConnectionBadge();
        renderSyncSettingsText();
      },
      onRemoteChange: async () => {
        await refreshAll();
      }
    });
    syncEngine.start();
  } else {
    state.syncStatus = SYNC_STATUS.LOCAL_ONLY;
  }

  await refreshAll();
  seedDefaultDraftIfEmpty();
  render();
}

function triggerSyncIfActive() {
  if (syncEngine) {
    void syncEngine.syncNow();
  }
}

async function refreshAll() {
  if (!repo) return;
  const snap = await repo.loadSnapshot();
  state.settings = snap.settings;
  state.workouts = snap.workouts;
  state.dailyLogs = snap.dailyLogs;
  state.checkins = snap.checkins;
  state.meta = snap.meta;
  state.pendingOutboxCount = snap.pendingOutboxCount;
  render();
}

// ---------------------------------------------------------------------------
// Navigation & Deep Links
// ---------------------------------------------------------------------------

const VIEW_TITLES = {
  today: 'Track-IT — 90-Day Calisthenics Tracker',
  workout: 'Workout — Track-IT',
  plan: '90-Day Plan — Track-IT',
  progress: 'Progress — Track-IT'
};

function showView(view, { pushHistory = true } = {}) {
  const valid = ['today', 'workout', 'plan', 'progress'].includes(view) ? view : 'today';
  state.view = valid;

  for (const key of ['today', 'workout', 'plan', 'progress']) {
    const el = $(`view-${key}`);
    if (el) el.hidden = key !== valid;
  }

  document.querySelectorAll('.dock__tab').forEach(btn => {
    if (btn.dataset.view === valid) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  document.title = VIEW_TITLES[valid];
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (pushHistory) {
    const hash = `#/${valid}`;
    if (window.location.hash !== hash) {
      history.pushState(null, '', hash);
    }
  }
  render();
}

function handleLaunchParams() {
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  const actionParam = params.get('action');

  if (viewParam || actionParam) {
    history.replaceState(null, '', window.location.pathname + window.location.hash);
  }

  if (viewParam && ['today', 'workout', 'plan', 'progress'].includes(viewParam)) {
    showView(viewParam, { pushHistory: false });
  } else {
    const hashView = window.location.hash.replace(/^#\/?/, '').split('/')[0];
    if (['today', 'workout', 'plan', 'progress'].includes(hashView)) {
      showView(hashView, { pushHistory: false });
    }
  }

  if (actionParam === 'log-walk') {
    openDailyLogSheet('walk');
  } else if (actionParam === 'checkin') {
    openCheckinSheet();
  }
}

// ---------------------------------------------------------------------------
// Workout Draft Builder
// ---------------------------------------------------------------------------

function seedDefaultDraftIfEmpty() {
  const prog = computeProgramStatus(state.settings, toISODate());
  const recommended = prog.todaySchedule.morningTemplate || 'full_body_a';
  if (!state.editingWorkoutId && Object.keys(state.draftSets).length === 0) {
    loadTemplateDraft(recommended, { resetTimer: false });
  }
}

function loadTemplateDraft(templateId, { resetTimer = false, forceDate = null } = {}) {
  const prog = computeProgramStatus(state.settings, forceDate || state.draftDate || toISODate());
  state.activeTemplate = WORKOUT_TEMPLATES[templateId] ? templateId : 'full_body_a';
  state.draftDate = forceDate || toISODate();
  state.draftDeload = prog.isDeloadWeek;
  state.draftWarmupChecks = {};
  state.draftCooldownChecks = {};
  state.draftNotes = '';
  state.editingWorkoutId = null;

  const exercises = getTemplateExercises(state.activeTemplate, prog.phase.id, state.draftDeload);
  const setsMap = {};
  for (const ex of exercises) {
    setsMap[ex.id] = Array.from({ length: ex.targetSets }, (_, i) => ({
      exerciseId: ex.id,
      setNumber: i + 1,
      reps: ex.kind === 'reps' ? ex.minTarget : null,
      seconds: ex.kind === 'seconds' ? ex.minTarget : null,
      loadKg: ex.usesLoad ? 5 : null,
      rir: WORKOUT_TEMPLATES[state.activeTemplate].isStrength ? 2 : null,
      completed: false
    }));
  }
  state.draftSets = setsMap;
  if (resetTimer) {
    resetSessionTimer();
  }
  buildCardioQueueForWeek(prog.weekNumber);
}

function ensureSetRowsForTemplate(templateId, phaseId, isDeload, { trimExtra = false } = {}) {
  const exercises = getTemplateExercises(templateId, phaseId, isDeload);
  for (const ex of exercises) {
    const existing = state.draftSets[ex.id] || [];
    if (existing.length < ex.targetSets) {
      const next = [...existing];
      while (next.length < ex.targetSets) {
        next.push({
          exerciseId: ex.id,
          setNumber: next.length + 1,
          reps: ex.kind === 'reps' ? ex.minTarget : null,
          seconds: ex.kind === 'seconds' ? ex.minTarget : null,
          loadKg: ex.usesLoad ? (existing[existing.length - 1]?.loadKg ?? 5) : null,
          rir: WORKOUT_TEMPLATES[templateId]?.isStrength ? 2 : null,
          completed: false
        });
      }
      state.draftSets[ex.id] = next;
    } else if (trimExtra && existing.length > ex.targetSets && existing.slice(ex.targetSets).every(s => !s.completed)) {
      state.draftSets[ex.id] = existing.slice(0, ex.targetSets);
    }
  }
}

// ---------------------------------------------------------------------------
// Timers (Stopwatch, Rest Pill, Cardio Interval)
// ---------------------------------------------------------------------------

function toggleSessionTimer() {
  if (state.sessionRunning) {
    clearInterval(state.sessionIntervalId);
    state.sessionIntervalId = null;
    state.sessionRunning = false;
  } else {
    state.sessionRunning = true;
    state.sessionIntervalId = setInterval(() => {
      state.sessionSec += 1;
      $('sessionTimerDisplay').textContent = formatDuration(state.sessionSec);
    }, 1000);
  }
  renderSessionTimerButton();
}

function resetSessionTimer() {
  clearInterval(state.sessionIntervalId);
  state.sessionIntervalId = null;
  state.sessionRunning = false;
  state.sessionSec = 0;
  $('sessionTimerDisplay').textContent = '0:00';
  renderSessionTimerButton();
}

function renderSessionTimerButton() {
  $('sessionTimerToggleLabel').textContent = state.sessionRunning ? 'Pause' : (state.sessionSec > 0 ? 'Resume' : 'Start');
  const useEl = $('sessionTimerToggleBtn').querySelector('use');
  if (useEl) useEl.setAttribute('href', state.sessionRunning ? '#i-pause' : '#i-play');
}

function startRestTimer(seconds) {
  const dur = Math.max(10, Math.round(Number(seconds) || state.settings.restSecondsDefault || 75));
  clearInterval(state.restIntervalId);
  state.restRemainingSec = dur;
  renderRestPill();

  state.restIntervalId = setInterval(() => {
    state.restRemainingSec -= 1;
    if (state.restRemainingSec <= 0) {
      stopRestTimer();
      playTimerBeep();
      showToast('Rest complete — next set!');
      return;
    }
    renderRestPill();
  }, 1000);
}

function adjustRestTimer(delta) {
  if (!state.restIntervalId) return;
  state.restRemainingSec = Math.max(5, state.restRemainingSec + delta);
  renderRestPill();
}

function stopRestTimer() {
  clearInterval(state.restIntervalId);
  state.restIntervalId = null;
  state.restRemainingSec = 0;
  $('restTimerPill').hidden = true;
}

function renderRestPill() {
  const pill = $('restTimerPill');
  if (state.restRemainingSec > 0) {
    pill.hidden = false;
    $('restTimerDisplay').textContent = formatDuration(state.restRemainingSec);
  } else {
    pill.hidden = true;
  }
}

function buildCardioQueueForWeek(weekNum) {
  const w = Math.max(1, Math.min(13, Math.floor(Number(weekNum) || 1)));
  let queue = [];
  if (w <= 2) {
    queue = [{ label: 'Brisk Walk', sec: 22 * 60 }];
  } else if (w <= 4) {
    queue.push({ label: 'Warm-up Walk', sec: 5 * 60 });
    for (let i = 1; i <= 7; i++) {
      queue.push({ label: `Jog ${i}/7`, sec: 60 }, { label: `Walk ${i}/7`, sec: 120 });
    }
  } else if (w <= 6) {
    queue.push({ label: 'Warm-up Walk', sec: 5 * 60 });
    for (let i = 1; i <= 6; i++) {
      queue.push({ label: `Jog ${i}/6`, sec: 120 }, { label: `Walk ${i}/6`, sec: 120 });
    }
  } else if (w <= 8) {
    queue.push({ label: 'Warm-up Walk', sec: 5 * 60 });
    for (let i = 1; i <= 5; i++) {
      queue.push({ label: `Jog ${i}/5`, sec: 240 }, { label: `Walk ${i}/5`, sec: 120 });
    }
  } else if (w <= 10) {
    queue.push({ label: 'Warm-up Walk', sec: 5 * 60 });
    for (let i = 1; i <= 3; i++) {
      queue.push({ label: `Jog ${i}/3`, sec: 480 }, { label: `Walk ${i}/3`, sec: 120 });
    }
  } else {
    queue = [{ label: 'Warm-up Walk', sec: 5 * 60 }, { label: 'Continuous Run', sec: 20 * 60 }];
  }
  stopCardioTimer();
  state.cardioQueue = queue;
  state.cardioPhaseIdx = 0;
  state.cardioSecLeft = queue[0]?.sec || 1200;
  renderCardioClock();
}

function toggleCardioTimer() {
  if (state.cardioRunning) {
    clearInterval(state.cardioIntervalId);
    state.cardioIntervalId = null;
    state.cardioRunning = false;
    $('cardioStartBtn').textContent = 'Resume timer';
    return;
  }
  state.cardioRunning = true;
  $('cardioStartBtn').textContent = 'Pause timer';
  if (!state.sessionRunning) toggleSessionTimer();

  state.cardioIntervalId = setInterval(() => {
    state.cardioSecLeft -= 1;
    if (state.cardioSecLeft <= 0) {
      playTimerBeep();
      state.cardioPhaseIdx += 1;
      if (state.cardioPhaseIdx >= state.cardioQueue.length) {
        stopCardioTimer();
        showToast('Cardio session complete!');
        const totalMin = Math.round(state.cardioQueue.reduce((a, b) => a + b.sec, 0) / 60);
        $('cardioDurationInput').value = String(totalMin);
        return;
      }
      state.cardioSecLeft = state.cardioQueue[state.cardioPhaseIdx].sec;
      showToast(`Now: ${state.cardioQueue[state.cardioPhaseIdx].label}`);
    }
    renderCardioClock();
  }, 1000);
}

function stopCardioTimer() {
  clearInterval(state.cardioIntervalId);
  state.cardioIntervalId = null;
  state.cardioRunning = false;
  $('cardioStartBtn').textContent = 'Start cardio timer';
}

function renderCardioClock() {
  const seg = state.cardioQueue[state.cardioPhaseIdx] || { label: 'Ready' };
  $('cardioIntervalLabel').textContent = state.cardioRunning ? seg.label : `Next: ${seg.label}`;
  $('cardioClockDisplay').textContent = formatDuration(state.cardioSecLeft);
}

// ---------------------------------------------------------------------------
// Render Loop
// ---------------------------------------------------------------------------

function render() {
  renderConnectionBadge();
  renderProfileMenu();
  renderTodayView();
  renderWorkoutView();
  renderPlanView();
  renderProgressView();
  renderInstallTip();
}

function renderConnectionBadge() {
  const badge = $('connectionBadge');
  const label = $('connectionLabel');
  const map = {
    [SYNC_STATUS.SYNCED]: ['synced', 'Synced'],
    [SYNC_STATUS.SYNCING]: ['syncing', 'Syncing…'],
    [SYNC_STATUS.OFFLINE]: ['offline', 'Offline'],
    [SYNC_STATUS.ERROR]: ['error', 'Sync paused'],
    [SYNC_STATUS.IDLE]: ['synced', 'Connected'],
    [SYNC_STATUS.LOCAL_ONLY]: ['local', 'On this device']
  };
  const [attr, text] = map[state.syncStatus] || ['local', 'On this device'];
  badge.dataset.state = attr;
  label.textContent = text;
}

function renderProfileMenu() {
  const signed = Boolean(state.user);
  const avatarBtn = $('userProfileBtn');
  const initialEl = $('userAvatarInitial');
  avatarBtn.classList.toggle('avatar-btn--signed', signed);

  if (signed) {
    const ch = (state.user.email || 'U').trim().charAt(0).toUpperCase();
    initialEl.textContent = ch;
    $('dropdownAvatarLarge').textContent = ch;
    $('dropdownTitleLabel').textContent = 'Synced Account';
    $('dropdownEmailLabel').textContent = state.user.email || 'Signed in';
    $('menuSignInBtn').hidden = true;
    $('menuSyncNowBtn').hidden = !hasSupabaseConfig();
    $('headerSignOutButton').hidden = false;
  } else {
    initialEl.innerHTML = '<svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-user"/></svg>';
    $('dropdownAvatarLarge').textContent = 'T';
    $('dropdownTitleLabel').textContent = 'Local Mode';
    $('dropdownEmailLabel').textContent = 'Saved privately on this device';
    $('menuSignInBtn').hidden = false;
    $('menuSyncNowBtn').hidden = true;
    $('headerSignOutButton').hidden = true;
  }
  renderSyncSettingsText();
}

function renderSyncSettingsText() {
  const el = $('syncStatusDetail');
  const syncNowBtn = $('settingsSyncNowBtn');
  if (state.user && hasSupabaseConfig()) {
    syncNowBtn.hidden = false;
    const last = state.lastSyncAt ? `Last synced ${new Date(state.lastSyncAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.` : 'Connected and ready to sync.';
    el.textContent = state.lastSyncError
      ? `Sync issue: ${state.lastSyncError}`
      : `Signed in as ${state.user.email}. ${last}${state.pendingOutboxCount ? ` (${state.pendingOutboxCount} pending)` : ''}`;
  } else if (!hasSupabaseConfig()) {
    syncNowBtn.hidden = true;
    el.textContent = 'Supabase keys are not configured yet. Your workouts stay saved locally on this device.';
  } else {
    syncNowBtn.hidden = true;
    el.textContent = 'Sign in to back up and sync across devices using Supabase.';
  }
}

function renderTodayView() {
  const today = toISODate();
  const prog = computeProgramStatus(state.settings, today);
  const checklist = computeWeeklyChecklist(today, { workouts: state.workouts, dailyLogs: state.dailyLogs, phaseId: prog.phase.id });
  const streak = computeActivityStreak(today, { workouts: state.workouts, dailyLogs: state.dailyLogs });
  const todayLog = getActiveDailyLogs(state.dailyLogs).find(l => l.date === today) || null;
  const activeWorkouts = getActiveWorkouts(state.workouts);
  const todayWorkoutDone = activeWorkouts.some(w =>
    w.date === today && w.template === prog.todaySchedule.morningTemplate
  );

  $('heroDateLabel').textContent = formatLongDate(today);
  $('heroDayNum').textContent = prog.isBeforeStart ? 'Day 0' : (prog.isCompleted ? 'Day 90!' : `Day ${prog.dayNumber}`);
  $('heroPhasePill').textContent = `Phase ${prog.phase.id} · ${prog.phase.shortName}${prog.isDeloadWeek ? ' (Deload)' : ''}`;
  $('heroProgressFill').style.width = `${Math.max(2, prog.percent)}%`;
  $('heroWeekLabel').textContent = `Week ${prog.weekNumber} of 13`;
  $('heroPercentLabel').textContent = `${prog.percent}% complete`;

  const tpl = WORKOUT_TEMPLATES[prog.todaySchedule.morningTemplate];
  $('heroWorkoutTitle').textContent = prog.todaySchedule.morningTemplate === 'cardio'
    ? prog.cardioPlan.activity
    : tpl.shortLabel;
  $('heroWorkoutMeta').textContent = prog.todaySchedule.evening
    ? `${tpl.durationMin ? `${tpl.durationMin} min · ` : ''}Evening: ${prog.todaySchedule.evening}`
    : prog.todaySchedule.morning;
  $('heroStartBtnLabel').textContent = todayWorkoutDone ? 'View' : 'Start';

  // 3-cell summary
  $('weekStrengthVal').textContent = `${checklist.strengthCount}/${checklist.strengthTarget}`;
  $('weekWalksVal').textContent = `${checklist.walksCompleted}/7`;
  $('streakVal').textContent = `${streak}d`;

  // Quick toggles (concise labels so they never wrap on narrow screens)
  const walkBtn = $('quickWalkBtn');
  walkBtn.setAttribute('aria-pressed', String(Boolean(todayLog?.eveningWalkDone)));
  $('quickWalkSub').textContent = todayLog?.eveningWalkDone
    ? `Done · ${todayLog.eveningWalkMin || state.settings.eveningWalkGoalMin}m`
    : `${state.settings.eveningWalkGoalMin}m goal`;

  const sleepBtn = $('quickSleepBtn');
  sleepBtn.setAttribute('aria-pressed', String(Boolean(todayLog?.sleepTargetMet)));
  $('quickSleepSub').textContent = todayLog?.sleepTargetMet ? 'Logged' : '7–9 hrs';

  // 8-item weekly checklist
  $('checklistCountPill').textContent = `${checklist.completedCount}/${checklist.totalCount}`;
  $('checklistProgressFill').style.width = `${Math.round((checklist.completedCount / checklist.totalCount) * 100)}%`;

  const list = $('weeklyChecklist');
  list.innerHTML = checklist.items.map(item => `
    <li>
      <button type="button" class="checklist__item${item.done ? ' is-done' : ''}" data-checklist-id="${escapeHTML(item.id)}">
        <span class="checklist__box" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="icon icon--xs"><use href="#i-check"/></svg>
        </span>
        <span class="checklist__label">${escapeHTML(item.label)}</span>
        ${item.meta ? `<span class="checklist__meta">${escapeHTML(item.meta)}</span>` : ''}
      </button>
    </li>
  `).join('');

  list.querySelectorAll('[data-checklist-id]').forEach(btn => {
    btn.addEventListener('click', () => handleChecklistClick(btn.dataset.checklistId));
  });

  // Activity bar chart
  const chart = computeActivityChart(state.chartPeriod, today, {
    workouts: state.workouts,
    dailyLogs: state.dailyLogs
  });
  $('chartTotalVal').textContent = formatMinutesLabel(chart.totalMinutes);
  $('chartSummary').textContent = `${chart.totalSessions} session${chart.totalSessions === 1 ? '' : 's'} · ${chart.totalWalks} evening walk${chart.totalWalks === 1 ? '' : 's'}`;

  const chartEl = $('activityBarChart');
  chartEl.style.setProperty('--columns', String(chart.bars.length));
  chartEl.innerHTML = chart.bars.map((bar, idx) => `
    <div class="bar-col${bar.isToday ? ' is-today' : ''}" title="${escapeHTML(bar.meta)}: ${bar.value} min">
      <span class="bar-col__val">${bar.value > 0 ? `${bar.value}` : ''}</span>
      <div class="bar-col__track">
        <div class="bar-col__fill" style="height: ${bar.value > 0 ? Math.max(10, bar.pct) : 0}%; --bar-delay: ${idx * 0.04}s"></div>
      </div>
      <span class="bar-col__label">${escapeHTML(bar.label)}</span>
    </div>
  `).join('');
}

async function handleChecklistClick(id) {
  const prog = computeProgramStatus(state.settings, toISODate());
  const isMonth1 = prog.phase.id === 1;
  if (id === 'mon') { loadTemplateDraft(isMonth1 ? 'full_body_a' : 'push_a'); showView('workout'); return; }
  if (id === 'wed') { loadTemplateDraft(isMonth1 ? 'full_body_b' : 'legs_abs'); showView('workout'); return; }
  if (id === 'fri') { loadTemplateDraft(isMonth1 ? 'full_body_c' : 'pull_b'); showView('workout'); return; }
  if (id === 'sat_cardio') { loadTemplateDraft('cardio'); showView('workout'); return; }
  if (id === 'tue' || id === 'thu') {
    if (!isMonth1) {
      loadTemplateDraft(id === 'tue' ? 'pull_a' : 'push_b');
      showView('workout');
      return;
    }
    const today = toISODate();
    const existing = getActiveDailyLogs(state.dailyLogs).find(l => l.date === today);
    await repo.upsertDailyLog({ date: today, morningMobilityDone: !existing?.morningMobilityDone });
    triggerSyncIfActive();
    await refreshAll();
    showToast(!existing?.morningMobilityDone ? 'Mobility marked complete!' : 'Mobility unchecked');
    return;
  }
  if (id === 'evening_walks') { openDailyLogSheet('walk'); return; }
  if (id === 'recovery_sleep') { openDailyLogSheet('sleep'); }
}

function renderWorkoutView() {
  const prog = computeProgramStatus(state.settings, state.draftDate || toISODate());
  const tpl = WORKOUT_TEMPLATES[state.activeTemplate] || WORKOUT_TEMPLATES.full_body_a;

  // Template selector strip (auto-shows Month 1 3-day or Month 2–3 5-day split)
  const phaseTemplates = getTemplatesForPhase(prog.phase.id);
  const stripList = phaseTemplates.includes(state.activeTemplate)
    ? phaseTemplates
    : [state.activeTemplate, ...phaseTemplates];
  const strip = $('templateStrip');
  strip.innerHTML = stripList.map(id => {
    const t = WORKOUT_TEMPLATES[id];
    return `<button type="button" role="tab" aria-selected="${id === state.activeTemplate}" class="template-pill${id === state.activeTemplate ? ' is-active' : ''}" data-template="${id}">${escapeHTML(t.shortLabel)}</button>`;
  }).join('');

  strip.querySelectorAll('[data-template]').forEach(btn => {
    btn.addEventListener('click', () => {
      loadTemplateDraft(btn.dataset.template, { resetTimer: false, forceDate: state.draftDate });
      renderWorkoutView();
    });
  });

  $('workoutDateEyebrow').textContent = state.editingWorkoutId ? 'Editing saved workout' : `Day ${prog.dayNumber} · Week ${prog.weekNumber}`;
  $('sessionPhaseChip').textContent = `Phase ${prog.phase.id} · ${prog.phase.shortName}${state.draftDeload ? ' · Deload' : ''}`;
  $('sessionTitle').textContent = tpl.title;
  $('sessionSubtitle').textContent = tpl.subtitle;
  $('sessionDateInput').value = state.draftDate;
  $('sessionDeloadToggle').checked = state.draftDeload;
  $('deloadChip').hidden = !tpl.isStrength;
  $('sessionNotesInput').value = state.draftNotes;
  $('saveWorkoutBtnLabel').textContent = state.editingWorkoutId ? 'Update workout' : (tpl.id === 'rest' ? 'Log rest day' : 'Complete & save workout');

  // Warm-up & Cool-down sections
  const showWarmup = tpl.isStrength;
  $('warmupSection').hidden = !showWarmup;
  $('cooldownSection').hidden = !showWarmup;
  if (showWarmup) {
    const wuDone = WARMUP_STEPS.filter(s => state.draftWarmupChecks[s.id]).length;
    $('warmupCountPill').textContent = `${wuDone}/${WARMUP_STEPS.length}`;
    $('warmupList').innerHTML = WARMUP_STEPS.map(s => `
      <li>
        <label class="step-item">
          <input type="checkbox" data-wu="${s.id}" ${state.draftWarmupChecks[s.id] ? 'checked' : ''}>
          <span class="step-item__label">${escapeHTML(s.label)}</span>
          <span class="step-item__dur">${escapeHTML(s.duration)}</span>
        </label>
      </li>
    `).join('');
    $('warmupList').querySelectorAll('[data-wu]').forEach(cb => {
      cb.addEventListener('change', () => {
        state.draftWarmupChecks[cb.dataset.wu] = cb.checked;
        const done = WARMUP_STEPS.filter(s => state.draftWarmupChecks[s.id]).length;
        $('warmupCountPill').textContent = `${done}/${WARMUP_STEPS.length}`;
      });
    });

    const cdDone = COOLDOWN_STEPS.filter(s => state.draftCooldownChecks[s.id]).length;
    $('cooldownCountPill').textContent = `${cdDone}/${COOLDOWN_STEPS.length}`;
    $('cooldownList').innerHTML = COOLDOWN_STEPS.map(s => `
      <li>
        <label class="step-item">
          <input type="checkbox" data-cd="${s.id}" ${state.draftCooldownChecks[s.id] ? 'checked' : ''}>
          <span class="step-item__label">${escapeHTML(s.label)}</span>
          <span class="step-item__dur">${escapeHTML(s.duration)}</span>
        </label>
      </li>
    `).join('');
    $('cooldownList').querySelectorAll('[data-cd]').forEach(cb => {
      cb.addEventListener('change', () => {
        state.draftCooldownChecks[cb.dataset.cd] = cb.checked;
        const done = COOLDOWN_STEPS.filter(s => state.draftCooldownChecks[s.id]).length;
        $('cooldownCountPill').textContent = `${done}/${COOLDOWN_STEPS.length}`;
      });
    });
  }

  // Cardio / Rest / Exercises
  const exListEl = $('exerciseList');
  const cardioPanel = $('cardioPanel');
  const restPanel = $('restPanel');

  if (tpl.id === 'cardio') {
    exListEl.hidden = true;
    restPanel.hidden = true;
    cardioPanel.hidden = false;
    $('sessionProgressWrap').hidden = true;
    $('cardioWeekLabel').textContent = `Week ${prog.weekNumber} Saturday plan`;
    $('cardioPlanTitle').textContent = prog.cardioPlan.activity;
    $('cardioWarmupNote').textContent = prog.cardioPlan.warmup;
    $('cardioWarmupBadge').textContent = `${prog.cardioPlan.minutes} min`;
    if (!$('cardioDurationInput').value) {
      $('cardioDurationInput').placeholder = String(prog.cardioPlan.minutes);
    }
    renderCardioClock();
    return;
  }

  if (tpl.id === 'rest') {
    exListEl.hidden = true;
    cardioPanel.hidden = true;
    restPanel.hidden = false;
    $('sessionProgressWrap').hidden = true;
    return;
  }

  exListEl.hidden = false;
  cardioPanel.hidden = true;
  restPanel.hidden = true;

  const exercises = getTemplateExercises(state.activeTemplate, prog.phase.id, state.draftDeload);
  ensureSetRowsForTemplate(state.activeTemplate, prog.phase.id, state.draftDeload);

  // Live sets progress bar
  const allSets = exercises.flatMap(ex => state.draftSets[ex.id] || []);
  const setsDone = allSets.filter(s => s.completed).length;
  const setsPct = allSets.length ? Math.round((setsDone / allSets.length) * 100) : 0;
  $('sessionProgressWrap').hidden = false;
  $('sessionSetsDoneLabel').textContent = `${setsDone} / ${allSets.length} sets done`;
  $('sessionSetsPctLabel').textContent = `${setsPct}%`;
  $('sessionSetsFill').style.width = `${setsPct}%`;

  exListEl.innerHTML = exercises.map((ex, i) => {
    const sets = state.draftSets[ex.id] || [];
    const metricLabel = ex.kind === 'seconds' ? 'Sec' : (ex.perSide ? 'Reps/side' : 'Reps');
    const last = getLastExercisePerformance(state.workouts, ex.id);
    const lastLabel = last
      ? `Last: ${last.setsCount}×${ex.kind === 'seconds' ? `${last.seconds ?? 0}s` : `${last.reps ?? 0}`}${last.loadKg ? ` · ${last.loadKg} kg` : ''} (${formatShortDate(last.date)})`
      : '';
    return `
      <article class="card exercise-card">
        <div class="exercise-card__head">
          <div class="exercise-card__title-wrap">
            <span class="exercise-num">${i + 1}</span>
            <div>
              <h3 class="exercise-card__name">${escapeHTML(ex.name)}</h3>
              <p class="exercise-card__muscles">${escapeHTML(ex.muscles)}</p>
            </div>
          </div>
          <span class="exercise-target">${escapeHTML(ex.targetLabel)}</span>
        </div>
        ${lastLabel ? `<span class="exercise-last">${escapeHTML(lastLabel)}</span>` : ''}
        ${ex.note ? `<p class="exercise-note">${escapeHTML(ex.note)}${ex.restSec ? ` · Rest ${ex.restSec}s` : ''}</p>` : ''}
        <div class="set-rows">
          ${sets.map((s, si) => `
            <div class="set-row${ex.usesLoad ? '' : ' set-row--noload'}${s.completed ? ' is-done' : ''}">
              <span class="set-row__idx">S${si + 1}</span>
              <label class="set-input-wrap">
                <span>${metricLabel}</span>
                <input type="number" class="set-input" min="0" max="3600" inputmode="numeric"
                  data-ex="${ex.id}" data-si="${si}" data-field="${ex.kind === 'seconds' ? 'seconds' : 'reps'}"
                  value="${ex.kind === 'seconds' ? (s.seconds ?? '') : (s.reps ?? '')}">
              </label>
              ${ex.usesLoad ? `
                <label class="set-input-wrap">
                  <span>Load kg</span>
                  <input type="number" class="set-input" min="0" max="100" step="0.5" inputmode="decimal"
                    data-ex="${ex.id}" data-si="${si}" data-field="loadKg"
                    value="${s.loadKg ?? ''}">
                </label>` : ''}
              <label class="set-input-wrap">
                <span>RIR</span>
                <input type="number" class="set-input" min="0" max="10" inputmode="numeric"
                  data-ex="${ex.id}" data-si="${si}" data-field="rir"
                  value="${s.rir ?? ''}">
              </label>
              <button type="button" class="set-check" aria-label="Mark set ${si + 1} ${s.completed ? 'incomplete' : 'complete'}"
                aria-pressed="${s.completed}" data-toggle-ex="${ex.id}" data-toggle-si="${si}" data-rest="${ex.restSec || state.settings.restSecondsDefault}">
                <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-check"/></svg>
              </button>
            </div>
          `).join('')}
        </div>
        ${tpl.isStrength ? `
          <div class="exercise-card__foot">
            ${sets.length > 1 ? `<button type="button" class="btn btn--soft btn--xs" data-remove-set="${ex.id}">− Set</button>` : ''}
            <button type="button" class="btn btn--soft btn--xs" data-add-set="${ex.id}">+ Add set</button>
          </div>` : ''}
      </article>
    `;
  }).join('');

  exListEl.querySelectorAll('[data-add-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exId = btn.dataset.addSet;
      const list = state.draftSets[exId] || [];
      const prev = list[list.length - 1] || { reps: 10, seconds: null, loadKg: null, rir: 2 };
      list.push({ ...prev, exerciseId: exId, setNumber: list.length + 1, completed: false });
      state.draftSets[exId] = list;
      renderWorkoutView();
    });
  });

  exListEl.querySelectorAll('[data-remove-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exId = btn.dataset.removeSet;
      const list = state.draftSets[exId] || [];
      if (list.length > 1) {
        list.pop();
        renderWorkoutView();
      }
    });
  });

  exListEl.querySelectorAll('.set-input').forEach(inp => {
    inp.addEventListener('change', () => {
      const { ex, si, field } = inp.dataset;
      const row = state.draftSets[ex]?.[Number(si)];
      if (!row) return;
      row[field] = inp.value === '' ? null : Number(inp.value);
    });
  });

  exListEl.querySelectorAll('[data-toggle-ex]').forEach(btn => {
    btn.addEventListener('click', () => {
      const { toggleEx, toggleSi, rest } = btn.dataset;
      const row = state.draftSets[toggleEx]?.[Number(toggleSi)];
      if (!row) return;
      row.completed = !row.completed;
      if (row.completed) {
        if (!state.sessionRunning && !state.editingWorkoutId) toggleSessionTimer();
        startRestTimer(Number(rest));
      }
      renderWorkoutView();
    });
  });
}

async function handleSaveWorkout() {
  const prog = computeProgramStatus(state.settings, state.draftDate);
  const tpl = WORKOUT_TEMPLATES[state.activeTemplate];
  const flatSets = tpl.isStrength || tpl.id === 'mobility'
    ? Object.values(state.draftSets).flat()
    : [];

  let durationSec = state.sessionSec;
  if (tpl.id === 'cardio') {
    const manualMin = Number($('cardioDurationInput').value);
    if (manualMin > 0) durationSec = manualMin * 60;
    else if (durationSec === 0) durationSec = prog.cardioPlan.minutes * 60;
  } else if (durationSec === 0 && tpl.durationMin > 0) {
    durationSec = tpl.durationMin * 60;
  }

  const warmupDone = tpl.isStrength ? WARMUP_STEPS.every(s => state.draftWarmupChecks[s.id]) : false;
  const cooldownDone = tpl.isStrength ? COOLDOWN_STEPS.every(s => state.draftCooldownChecks[s.id]) : false;

  const payload = {
    template: state.activeTemplate,
    date: state.draftDate,
    dayNumber: prog.dayNumber,
    phase: prog.phase.id,
    status: 'completed',
    durationSec,
    warmupDone,
    cooldownDone,
    isDeload: Boolean(state.draftDeload && tpl.isStrength),
    warmupChecks: state.draftWarmupChecks,
    cooldownChecks: state.draftCooldownChecks,
    sets: flatSets,
    notes: $('sessionNotesInput').value.trim()
  };

  try {
    if (state.editingWorkoutId) {
      await repo.updateWorkout(state.editingWorkoutId, payload);
      showToast('Workout updated!');
    } else {
      await repo.createWorkout(payload);
      showToast(`${tpl.shortLabel} saved! Great work.`);
    }
    stopRestTimer();
    stopCardioTimer();
    resetSessionTimer();
    state.editingWorkoutId = null;
    loadTemplateDraft(state.activeTemplate, { resetTimer: false });
    triggerSyncIfActive();
    await refreshAll();
    showView('today');
  } catch (err) {
    showToast(err.message || 'Could not save workout');
  }
}

// ---------------------------------------------------------------------------
// Plan View
// ---------------------------------------------------------------------------

function renderPlanView() {
  for (const tab of ['routine', 'ladders', 'rules']) {
    const cap = tab.charAt(0).toUpperCase() + tab.slice(1);
    const panel = $(`planTab${cap}`);
    if (panel) panel.hidden = state.planTab !== tab;
  }
  document.querySelectorAll('#planTabs [data-tab]').forEach(btn => {
    const active = btn.dataset.tab === state.planTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const prog = computeProgramStatus(state.settings, toISODate());
  const todayDow = dayOfWeekOf(toISODate());

  // Active Phase Spotlight FIRST (then weekly rhythm, then collapsible other phases)
  const activePhase = PHASES.find(p => p.id === prog.phase.id) || PHASES[0];
  $('activePhaseSpotlight').innerHTML = `
    <article class="card phase-card is-current">
      <div class="card__head">
        <div>
          <p class="micro-label">${escapeHTML(activePhase.daysLabel)} · Active now</p>
          <h2>${escapeHTML(activePhase.name)}</h2>
        </div>
        <span class="count-pill">Week ${prog.weekNumber}</span>
      </div>
      <p class="muted">${escapeHTML(activePhase.subtitle)}</p>
      <div class="phase-card__targets">
        ${activePhase.summary.map(t => `<div class="target-row"><span>${escapeHTML(t.exercise)}</span><strong>${escapeHTML(t.target)}</strong></div>`).join('')}
      </div>
    </article>
  `;

  // Weekly schedule matches active phase (3-day Month 1 vs 5-day Month 2–3)
  const activeSchedule = getScheduleForPhase(prog.phase.id);
  $('weeklyScheduleList').innerHTML = activeSchedule.map(row => `
    <div class="schedule-row${row.dayOfWeek === todayDow ? ' is-today' : ''}">
      <span class="schedule-row__day">${escapeHTML(row.day)}</span>
      <div class="schedule-row__body">
        <strong>${escapeHTML(row.morning)}</strong>
        <span>Evening: ${escapeHTML(row.evening)}</span>
      </div>
    </div>
  `).join('');

  // Other phases collapsed neatly in accordions
  $('otherPhaseCards').innerHTML = PHASES.filter(p => p.id !== prog.phase.id).map(p => `
    <details class="card phase-accordion">
      <summary>
        <span>${escapeHTML(p.name)} <small class="muted">(${escapeHTML(p.daysLabel)})</small></span>
        <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-chevron-down"/></svg>
      </summary>
      <div class="phase-accordion__body">
        <p class="muted" style="margin-top: 10px;">${escapeHTML(p.subtitle)}</p>
        <div class="phase-card__targets">
          ${p.summary.map(t => `<div class="target-row"><span>${escapeHTML(t.exercise)}</span><strong>${escapeHTML(t.target)}</strong></div>`).join('')}
        </div>
      </div>
    </details>
  `).join('');

  // Ladders
  const levels = state.settings.ladderLevels || { pushup: 1, leg: 3, core: 2 };
  $('ladderCards').innerHTML = PROGRESSION_LADDERS.map(lad => {
    const cur = levels[lad.id] || 1;
    return `
      <article class="card">
        <div class="card__head">
          <div>
            <p class="micro-label">Level ${cur} of ${lad.steps.length}</p>
            <h3>${escapeHTML(lad.title)}</h3>
          </div>
        </div>
        <div class="ladder-steps">
          ${lad.steps.map((step, idx) => {
            const lv = idx + 1;
            const cls = lv === cur ? ' is-active' : (lv < cur ? ' is-done' : '');
            return `
              <button type="button" class="ladder-step${cls}" data-ladder="${lad.id}" data-level="${lv}">
                <span class="ladder-step__num">${lv}</span>
                <span>${escapeHTML(step)}</span>
                ${lv === cur ? '<span class="ladder-step__badge">Current</span>' : ''}
              </button>
            `;
          }).join('')}
        </div>
      </article>
    `;
  }).join('');

  $('ladderCards').querySelectorAll('[data-ladder]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const { ladder, level } = btn.dataset;
      await repo.saveSettings({
        ladderLevels: { ...state.settings.ladderLevels, [ladder]: Number(level) }
      });
      triggerSyncIfActive();
      await refreshAll();
      showToast(`Updated ${ladder} progression to Level ${level}`);
    });
  });

  // This week's Saturday cardio spotlight
  $('cardioSpotlightCard').innerHTML = `
    <div class="card__head">
      <div>
        <p class="micro-label">Week ${prog.weekNumber} Saturday target</p>
        <h2>${escapeHTML(prog.cardioPlan.activity)}</h2>
      </div>
      <span class="count-pill">${prog.cardioPlan.minutes} min</span>
    </div>
    <p class="muted">${escapeHTML(prog.cardioPlan.warmup)}</p>
  `;

  // Saturday running progression
  $('cardioProgressionList').innerHTML = CARDIO_PROGRESSION.map(row => {
    const isCur = prog.weekNumber >= row.minWeek && prog.weekNumber <= row.maxWeek;
    return `
      <div class="cardio-row${isCur ? ' is-current' : ''}">
        <span class="cardio-row__wk">Wk ${escapeHTML(row.weeks)}</span>
        <div>
          <strong>${escapeHTML(row.activity)}</strong>
          <span>${escapeHTML(row.warmup)}</span>
        </div>
      </div>
    `;
  }).join('');

  $('equipmentList').innerHTML = PROGRAM_META.equipment.map(item => `<li>${escapeHTML(item)}</li>`).join('');
  $('rulesList').innerHTML = SAFETY_AND_PROGRESSION_RULES.map(r => `
    <div class="rule-item">
      <strong>${escapeHTML(r.title)}</strong>
      <p>${escapeHTML(r.body)}</p>
    </div>
  `).join('');
}

// ---------------------------------------------------------------------------
// Progress View (History & Check-ins)
// ---------------------------------------------------------------------------

function renderProgressView() {
  for (const tab of ['history', 'checkins']) {
    const cap = tab.charAt(0).toUpperCase() + tab.slice(1);
    const panel = $(`progressTab${cap}`);
    if (panel) panel.hidden = state.progressTab !== tab;
  }
  document.querySelectorAll('#progressTabs [data-tab]').forEach(btn => {
    const active = btn.dataset.tab === state.progressTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const activeWorkouts = getActiveWorkouts(state.workouts);
  const activeLogs = getActiveDailyLogs(state.dailyLogs).filter(l => l.eveningWalkDone || l.sleepTargetMet);
  const totalMin = activeWorkouts.reduce((a, w) => a + Math.round((w.durationSec || 0) / 60), 0)
    + getActiveDailyLogs(state.dailyLogs).reduce((a, l) => a + (l.eveningWalkMin || 0), 0);

  $('totalSessionsVal').textContent = String(activeWorkouts.length);
  $('totalWalksVal').textContent = String(getActiveDailyLogs(state.dailyLogs).filter(l => l.eveningWalkDone).length);
  $('totalTimeVal').textContent = formatMinutesLabel(totalMin);

  // Build combined ledger entries with type filter + search
  const q = state.historyQuery.trim().toLowerCase();
  const filter = state.historyFilter || 'all';
  const entries = [
    ...activeWorkouts.map(w => ({
      type: 'workout',
      category: w.template === 'cardio' ? 'cardio' : 'strength',
      id: w.id,
      date: w.date,
      title: WORKOUT_TEMPLATES[w.template]?.shortLabel || w.template,
      meta: `Day ${w.dayNumber} · Phase ${w.phase}${(w.sets || []).filter(s => s.completed).length ? ` · ${(w.sets || []).filter(s => s.completed).length} sets` : ''}${w.notes ? ` · ${w.notes}` : ''}`,
      value: formatMinutesLabel(Math.round((w.durationSec || 0) / 60)),
      raw: w
    })),
    ...activeLogs.map(l => ({
      type: 'daily',
      category: 'walks',
      id: l.id,
      date: l.date,
      title: l.eveningWalkDone ? 'Evening walk' : 'Sleep & recovery',
      meta: [
        l.eveningWalkDone ? `${l.eveningWalkMin || state.settings.eveningWalkGoalMin} min walk` : '',
        l.morningMobilityDone ? 'Mobility' : '',
        l.sleepTargetMet ? 'Sleep met' : '',
        l.notes || ''
      ].filter(Boolean).join(' · '),
      value: l.eveningWalkDone ? `${l.eveningWalkMin || state.settings.eveningWalkGoalMin}m` : 'Rest',
      raw: l
    }))
  ].filter(e => filter === 'all' || e.category === filter)
    .filter(e => !q || `${e.title} ${e.meta} ${e.date}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date));

  const ledgerEl = $('historyLedger');
  if (!entries.length) {
    ledgerEl.innerHTML = `<div class="card empty-state"><strong>No entries yet</strong>Complete your first workout or evening walk to see it logged here.</div>`;
  } else {
    const groups = new Map();
    for (const e of entries) {
      if (!groups.has(e.date)) groups.set(e.date, []);
      groups.get(e.date).push(e);
    }
    ledgerEl.innerHTML = [...groups.entries()].map(([date, list]) => `
      <div class="ledger-group">
        <p class="ledger-group__label">${escapeHTML(formatLongDate(date))}</p>
        <div class="ledger-group__card">
          ${list.map(item => `
            <div class="entry">
              <span class="entry__avatar${item.type === 'daily' ? ' entry__avatar--walk' : (item.raw.template === 'cardio' ? ' entry__avatar--cardio' : '')}" aria-hidden="true">
                <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#${item.type === 'daily' ? 'i-walk' : (item.raw.template === 'cardio' ? 'i-run' : 'i-dumbbell')}"/></svg>
              </span>
              <div class="entry__body">
                <p class="entry__title">${escapeHTML(item.title)}</p>
                <p class="entry__meta">${escapeHTML(item.meta || 'Completed')}</p>
              </div>
              <span class="entry__value">${escapeHTML(item.value)}</span>
              <button type="button" class="icon-btn icon-btn--sm" aria-label="More options for ${escapeHTML(item.title)}" data-entry-type="${item.type}" data-entry-id="${item.id}">
                <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-more"/></svg>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    ledgerEl.querySelectorAll('[data-entry-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const { entryType, entryId } = btn.dataset;
        if (entryType === 'workout') openWorkoutActions(entryId);
        else openDailyLogActions(entryId);
      });
    });
  }

  // Check-ins tab
  const prs = computePersonalRecords({ workouts: state.workouts, checkins: state.checkins });
  $('prPushupsVal').textContent = prs.bestPushups ? `${prs.bestPushups}` : '—';
  $('prPlankVal').textContent = prs.bestPlankSec ? `${prs.bestPlankSec}s` : '—';
  $('prRunVal').textContent = prs.longestRunMin ? `${prs.longestRunMin}m` : '—';
  $('prWeightVal').textContent = prs.latestWeightKg ? `${prs.latestWeightKg} kg` : '—';

  const checkins = [...getActiveCheckins(state.checkins)].sort((a, b) => b.date.localeCompare(a.date));
  const doneMilestones = new Set(checkins.map(c => c.milestoneDay).filter(Boolean));
  $('milestoneRow').innerHTML = CHECKIN_MILESTONES.map(day => `
    <button type="button" class="milestone-chip${doneMilestones.has(day) ? ' is-done' : ''}" data-milestone="${day}">
      <span>Day ${day}</span>
      <span class="muted">${doneMilestones.has(day) ? 'Done' : 'Log'}</span>
    </button>
  `).join('');
  $('milestoneRow').querySelectorAll('[data-milestone]').forEach(btn => {
    btn.addEventListener('click', () => openCheckinSheet(null, Number(btn.dataset.milestone)));
  });

  // Switchable Trend Sparkline (Push-ups, Plank, Weight, Waist)
  const metricMeta = {
    maxPushups: { title: 'Push-ups progression', suffix: '' },
    maxPlankSec: { title: 'Plank hold progression', suffix: 's' },
    weightKg: { title: 'Body weight trend', suffix: ' kg' },
    waistCm: { title: 'Waist measurement trend', suffix: ' cm' }
  };
  const activeMetric = metricMeta[state.trendMetric] ? state.trendMetric : 'maxPushups';
  const trendPoints = [...checkins].reverse().filter(c => typeof c[activeMetric] === 'number');
  if (checkins.length >= 2 || trendPoints.length >= 2) {
    $('trendCard').hidden = false;
    $('trendTitle').textContent = metricMeta[activeMetric].title;
    $('trendSparkline').innerHTML = trendPoints.length >= 2
      ? buildSparklineSVG(trendPoints.map(p => ({ label: formatShortDate(p.date), value: p[activeMetric] })), metricMeta[activeMetric].suffix)
      : `<p class="muted" style="padding: 18px 0; text-align: center;">Log at least 2 check-ins with this metric to see the trend.</p>`;
  } else {
    $('trendCard').hidden = true;
  }

  const checkinsEl = $('checkinsList');
  if (!checkins.length) {
    checkinsEl.innerHTML = `<div class="card empty-state"><strong>No check-ins logged yet</strong>Record your Day 1 push-ups, plank, weight, and waist to track real transformation.</div>`;
  } else {
    checkinsEl.innerHTML = `<div class="ledger-group__card">${checkins.map(c => {
      const bits = [
        c.maxPushups !== null ? `${c.maxPushups} push-ups` : '',
        c.maxPlankSec !== null ? `${c.maxPlankSec}s plank` : '',
        c.weightKg !== null ? `${c.weightKg} kg` : '',
        c.waistCm !== null ? `${c.waistCm} cm waist` : '',
        c.runDurationMin !== null ? `${c.runDurationMin}m run` : ''
      ].filter(Boolean).join(' · ');
      return `
        <div class="entry">
          <span class="entry__avatar entry__avatar--checkin" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-trophy"/></svg>
          </span>
          <div class="entry__body">
            <p class="entry__title">${c.milestoneDay ? `Day ${c.milestoneDay} check-in` : formatShortDate(c.date)}</p>
            <p class="entry__meta">${escapeHTML(bits)}${c.formVideoRecorded ? ' · Video ✓' : ''}${c.photosRecorded ? ' · Photos ✓' : ''}</p>
          </div>
          <button type="button" class="icon-btn icon-btn--sm" aria-label="Check-in options" data-checkin-id="${c.id}">
            <svg viewBox="0 0 24 24" class="icon icon--sm"><use href="#i-more"/></svg>
          </button>
        </div>
      `;
    }).join('')}</div>`;
    checkinsEl.querySelectorAll('[data-checkin-id]').forEach(btn => {
      btn.addEventListener('click', () => openCheckinActions(btn.dataset.checkinId));
    });
  }
}

function buildSparklineSVG(points, suffix = '') {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const stroke = isDark ? '#49c47f' : '#176b3a';
  const dotFill = isDark ? '#121b15' : '#ffffff';
  const textFill = isDark ? '#eef4ef' : '#14251b';
  const w = 320;
  const h = 104;
  const pad = 18;
  const maxV = Math.max(...points.map(p => p.value), 1);
  const minV = Math.min(...points.map(p => p.value), 0);
  const span = Math.max(1, maxV - minV);
  const coords = points.map((p, i) => {
    const x = pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.value - minV) / span) * (h - pad * 2);
    return { x, y, ...p };
  });
  const d = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  return `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Metric progression chart">
      <path d="${d}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${coords.map(c => `
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="${dotFill}" stroke="${stroke}" stroke-width="2.5"/>
        <text x="${c.x.toFixed(1)}" y="${(c.y - 9).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${textFill}">${c.value}${escapeHTML(suffix)}</text>
      `).join('')}
    </svg>
  `;
}

// ---------------------------------------------------------------------------
// Row Actions & Edit Sheets
// ---------------------------------------------------------------------------

function openWorkoutActions(id) {
  const w = state.workouts.find(x => x.id === id);
  if (!w) return;
  openActionSheet({
    title: WORKOUT_TEMPLATES[w.template]?.shortLabel || 'Workout',
    message: formatLongDate(w.date),
    actions: [
      {
        label: 'Edit workout',
        onSelect: () => {
          state.editingWorkoutId = w.id;
          state.activeTemplate = w.template;
          state.draftDate = w.date;
          state.draftDeload = Boolean(w.isDeload);
          state.draftWarmupChecks = { ...(w.warmupChecks || {}) };
          state.draftCooldownChecks = { ...(w.cooldownChecks || {}) };
          state.draftNotes = w.notes || '';
          const grouped = {};
          for (const s of (w.sets || [])) {
            if (!grouped[s.exerciseId]) grouped[s.exerciseId] = [];
            grouped[s.exerciseId].push({ ...s });
          }
          state.draftSets = grouped;
          state.sessionSec = w.durationSec || 0;
          $('sessionTimerDisplay').textContent = formatDuration(state.sessionSec);
          showView('workout');
        }
      },
      {
        label: 'Delete workout',
        danger: true,
        delay: true,
        onSelect: () => openActionSheet({
          title: 'Delete workout?',
          message: 'You can undo right after deleting.',
          actions: [
            {
              label: 'Delete',
              danger: true,
              onSelect: async () => {
                const removed = await repo.deleteWorkout(w.id);
                triggerSyncIfActive();
                await refreshAll();
                showToast('Workout deleted', {
                  undo: async () => {
                    await repo.restoreWorkout(removed);
                    triggerSyncIfActive();
                    await refreshAll();
                  }
                });
              }
            },
            { label: 'Cancel' }
          ]
        })
      }
    ]
  });
}

function openDailyLogActions(id) {
  const l = state.dailyLogs.find(x => x.id === id);
  if (!l) return;
  openDailyLogSheet('walk', l.date);
}

function openDailyLogSheet(focus = 'walk', dateISO = toISODate()) {
  const existing = getActiveDailyLogs(state.dailyLogs).find(l => l.date === dateISO);
  $('dailyLogError').hidden = true;
  $('dailyDateInput').value = dateISO;
  $('dailyWalkMinInput').value = existing?.eveningWalkMin || (focus === 'walk' ? state.settings.eveningWalkGoalMin : '');
  $('dailyWalkDoneInput').checked = Boolean(existing?.eveningWalkDone || focus === 'walk');
  $('dailyMobilityDoneInput').checked = Boolean(existing?.morningMobilityDone);
  $('dailySleepMetInput').checked = Boolean(existing?.sleepTargetMet || focus === 'sleep');
  $('dailyBedtimeInput').value = existing?.bedtime || '';
  $('dailyWakeTimeInput').value = existing?.wakeTime || '';
  $('dailyNotesInput').value = existing?.notes || '';
  openDialog($('dailyLogSheet'));
}

function openCheckinSheet(existing = null, presetMilestone = null) {
  $('checkinError').hidden = true;
  $('checkinIdInput').value = existing?.id || '';
  $('checkinDateInput').value = existing?.date || toISODate();
  $('checkinMilestoneInput').value = existing?.milestoneDay ? String(existing.milestoneDay) : (presetMilestone ? String(presetMilestone) : '');
  $('checkinPushupsInput').value = existing?.maxPushups ?? '';
  $('checkinPlankInput').value = existing?.maxPlankSec ?? '';
  $('checkinWeightInput').value = existing?.weightKg ?? '';
  $('checkinWaistInput').value = existing?.waistCm ?? '';
  $('checkinRunInput').value = existing?.runDurationMin ?? '';
  $('checkinVideoInput').checked = Boolean(existing?.formVideoRecorded);
  $('checkinPhotosInput').checked = Boolean(existing?.photosRecorded);
  $('checkinNotesInput').value = existing?.notes || '';
  $('checkinTitle').textContent = existing ? 'Edit check-in' : 'Log 30-day check-in';
  openDialog($('checkinSheet'));
}

function openCheckinActions(id) {
  const c = state.checkins.find(x => x.id === id);
  if (!c) return;
  openActionSheet({
    title: c.milestoneDay ? `Day ${c.milestoneDay} check-in` : formatShortDate(c.date),
    actions: [
      { label: 'Edit check-in', onSelect: () => openCheckinSheet(c) },
      {
        label: 'Delete check-in',
        danger: true,
        delay: true,
        onSelect: () => openActionSheet({
          title: 'Delete check-in?',
          actions: [
            {
              label: 'Delete',
              danger: true,
              onSelect: async () => {
                const removed = await repo.deleteCheckin(c.id);
                triggerSyncIfActive();
                await refreshAll();
                showToast('Check-in deleted', {
                  undo: async () => {
                    await repo.restoreCheckin(removed);
                    triggerSyncIfActive();
                    await refreshAll();
                  }
                });
              }
            },
            { label: 'Cancel' }
          ]
        })
      }
    ]
  });
}

function openSettingsSheet() {
  $('settingsError').hidden = true;
  $('settingStartDate').value = state.settings.startDate;
  $('settingPhaseOverride').value = state.settings.phaseOverride ? String(state.settings.phaseOverride) : '';
  $('settingRestSec').value = String(state.settings.restSecondsDefault || 75);
  $('settingWalkGoal').value = String(state.settings.eveningWalkGoalMin || 25);
  $('settingDeloadAuto').checked = Boolean(state.settings.deloadAuto !== false);
  renderSyncSettingsText();
  openDialog($('settingsSheet'));
}

function openAuthSheet() {
  $('authError').hidden = true;
  $('authSuccess').hidden = true;
  $('authConfigNotice').hidden = hasSupabaseConfig();
  setAuthMode('signin');
  openDialog($('authSheet'));
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll('#authModeTabs [data-mode]').forEach(btn => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  $('authPasswordField').hidden = mode === 'reset';
  $('authSubmitBtn').textContent = mode === 'signup' ? 'Create account' : (mode === 'reset' ? 'Send reset link' : 'Sign in');
  $('authPasswordInput').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
}

// ---------------------------------------------------------------------------
// PWA Install Tip & Service Worker
// ---------------------------------------------------------------------------

function renderInstallTip() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const card = $('installTipCard');
  if (isStandalone || state.installTipDismissed) {
    card.hidden = true;
    return;
  }
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const hasPrompt = Boolean(state.deferredInstallPrompt);
  if (!isIOS && !hasPrompt) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  $('installPwaBtn').hidden = !hasPrompt;
  $('installTipText').textContent = hasPrompt
    ? 'Install Track-IT on your home screen for one-tap offline access.'
    : 'In Safari, tap Share → Add to Home Screen to run Track-IT like a native app.';
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    if (reg.waiting) {
      pendingRegistration = reg;
      $('updateBanner').hidden = false;
    }
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          pendingRegistration = reg;
          $('updateBanner').hidden = false;
        }
      });
    });
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

function bindEvents() {
  bindDialogBackdropAndCancel();

  // Dock navigation
  document.querySelectorAll('.dock__tab').forEach(btn => {
    btn.addEventListener('click', () => showView(btn.dataset.view));
  });
  window.addEventListener('popstate', () => {
    const hashView = window.location.hash.replace(/^#\/?/, '').split('/')[0];
    if (['today', 'workout', 'plan', 'progress'].includes(hashView)) {
      showView(hashView, { pushHistory: false });
    }
  });

  // Hero Start CTA
  $('heroStartBtn').addEventListener('click', () => {
    const prog = computeProgramStatus(state.settings, toISODate());
    loadTemplateDraft(prog.todaySchedule.morningTemplate, { resetTimer: false });
    showView('workout');
  });

  // Quick walk / sleep toggles
  $('quickWalkBtn').addEventListener('click', async () => {
    const today = toISODate();
    const existing = getActiveDailyLogs(state.dailyLogs).find(l => l.date === today);
    const nextDone = !existing?.eveningWalkDone;
    await repo.upsertDailyLog({
      date: today,
      eveningWalkDone: nextDone,
      eveningWalkMin: nextDone ? (existing?.eveningWalkMin || state.settings.eveningWalkGoalMin) : 0
    });
    triggerSyncIfActive();
    await refreshAll();
    showToast(nextDone ? 'Evening walk logged!' : 'Evening walk cleared');
  });

  $('quickSleepBtn').addEventListener('click', async () => {
    const today = toISODate();
    const existing = getActiveDailyLogs(state.dailyLogs).find(l => l.date === today);
    const nextDone = !existing?.sleepTargetMet;
    await repo.upsertDailyLog({ date: today, sleepTargetMet: nextDone });
    triggerSyncIfActive();
    await refreshAll();
    showToast(nextDone ? 'Sleep routine logged!' : 'Sleep check cleared');
  });

  // Chart period tabs
  document.querySelectorAll('#chartPeriodTabs [data-period]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.chartPeriod = btn.dataset.period;
      document.querySelectorAll('#chartPeriodTabs [data-period]').forEach(b => {
        const active = b.dataset.period === state.chartPeriod;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderTodayView();
    });
  });

  // Plan & Progress segmented tabs
  document.querySelectorAll('#planTabs [data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.planTab = btn.dataset.tab;
      renderPlanView();
    });
  });
  document.querySelectorAll('#progressTabs [data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.progressTab = btn.dataset.tab;
      renderProgressView();
    });
  });

  // Theme controls (quick icon, profile dropdown, settings segmented control)
  $('quickThemeBtn').addEventListener('click', toggleThemeQuick);
  $('menuThemeToggleBtn').addEventListener('click', () => { toggleProfileDropdown(false); toggleThemeQuick(); });
  document.querySelectorAll('#themePrefTabs [data-theme-pref]').forEach(btn => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.themePref);
      renderProgressView();
    });
  });

  // History filter pills
  document.querySelectorAll('#historyFilterPills [data-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.historyFilter = btn.dataset.filter;
      document.querySelectorAll('#historyFilterPills [data-filter]').forEach(b => {
        b.classList.toggle('is-active', b.dataset.filter === state.historyFilter);
      });
      renderProgressView();
    });
  });

  // Trend metric tabs
  document.querySelectorAll('#trendMetricTabs [data-metric]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.trendMetric = btn.dataset.metric;
      document.querySelectorAll('#trendMetricTabs [data-metric]').forEach(b => {
        const active = b.dataset.metric === state.trendMetric;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderProgressView();
    });
  });

  // Search history
  $('historySearchInput').addEventListener('input', e => {
    state.historyQuery = e.target.value;
    renderProgressView();
  });

  // Quick log FAB
  $('dockAddBtn').addEventListener('click', () => openDialog($('quickLogSheet')));
  document.querySelectorAll('[data-quick-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeDialog($('quickLogSheet'));
      const act = btn.dataset.quickAction;
      setTimeout(() => {
        if (act === 'workout') showView('workout');
        else if (act === 'walk') openDailyLogSheet('walk');
        else if (act === 'sleep') openDailyLogSheet('sleep');
        else if (act === 'checkin') openCheckinSheet();
      }, 150);
    });
  });

  // Workout runner controls
  $('sessionTimerToggleBtn').addEventListener('click', toggleSessionTimer);
  $('sessionDateInput').addEventListener('change', e => {
    state.draftDate = e.target.value || toISODate();
    renderWorkoutView();
  });
  $('sessionDeloadToggle').addEventListener('change', e => {
    state.draftDeload = e.target.checked;
    const prog = computeProgramStatus(state.settings, state.draftDate);
    ensureSetRowsForTemplate(state.activeTemplate, prog.phase.id, state.draftDeload, { trimExtra: true });
    renderWorkoutView();
  });
  $('sessionNotesInput').addEventListener('input', e => { state.draftNotes = e.target.value; });
  $('saveWorkoutBtn').addEventListener('click', handleSaveWorkout);

  $('warmupToggleBtn').addEventListener('click', () => {
    const body = $('warmupBody');
    body.hidden = !body.hidden;
    $('warmupToggleBtn').setAttribute('aria-expanded', String(!body.hidden));
  });
  $('cooldownToggleBtn').addEventListener('click', () => {
    const body = $('cooldownBody');
    body.hidden = !body.hidden;
    $('cooldownToggleBtn').setAttribute('aria-expanded', String(!body.hidden));
  });

  // Rest pill controls
  $('restMinusBtn').addEventListener('click', () => adjustRestTimer(-15));
  $('restPlusBtn').addEventListener('click', () => adjustRestTimer(15));
  $('restSkipBtn').addEventListener('click', stopRestTimer);

  // Cardio timer
  $('cardioStartBtn').addEventListener('click', toggleCardioTimer);
  $('cardioResetBtn').addEventListener('click', () => {
    const prog = computeProgramStatus(state.settings, state.draftDate);
    buildCardioQueueForWeek(prog.weekNumber);
  });

  // Check-ins
  $('addCheckinBtn').addEventListener('click', () => openCheckinSheet());

  // Daily log submit
  $('dailyLogForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('dailyLogError');
    errEl.hidden = true;
    try {
      await repo.upsertDailyLog({
        date: $('dailyDateInput').value,
        eveningWalkMin: $('dailyWalkMinInput').value ? Number($('dailyWalkMinInput').value) : 0,
        eveningWalkDone: $('dailyWalkDoneInput').checked,
        morningMobilityDone: $('dailyMobilityDoneInput').checked,
        sleepTargetMet: $('dailySleepMetInput').checked,
        bedtime: $('dailyBedtimeInput').value,
        wakeTime: $('dailyWakeTimeInput').value,
        notes: $('dailyNotesInput').value
      });
      closeDialog($('dailyLogSheet'));
      triggerSyncIfActive();
      await refreshAll();
      showToast('Daily log saved!');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  });

  // Check-in submit
  $('checkinForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('checkinError');
    errEl.hidden = true;
    const payload = {
      date: $('checkinDateInput').value,
      milestoneDay: $('checkinMilestoneInput').value || null,
      maxPushups: $('checkinPushupsInput').value,
      maxPlankSec: $('checkinPlankInput').value,
      weightKg: $('checkinWeightInput').value,
      waistCm: $('checkinWaistInput').value,
      runDurationMin: $('checkinRunInput').value,
      formVideoRecorded: $('checkinVideoInput').checked,
      photosRecorded: $('checkinPhotosInput').checked,
      notes: $('checkinNotesInput').value
    };
    try {
      const id = $('checkinIdInput').value;
      if (id) {
        await repo.updateCheckin(id, payload);
        showToast('Check-in updated!');
      } else {
        await repo.createCheckin(payload);
        showToast('Check-in saved!');
      }
      closeDialog($('checkinSheet'));
      triggerSyncIfActive();
      await refreshAll();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  });

  // Profile dropdown & connection badge
  const toggleProfileDropdown = force => {
    const dd = $('profileDropdown');
    const open = force !== undefined ? force : dd.hidden;
    dd.hidden = !open;
    $('userProfileBtn').setAttribute('aria-expanded', String(open));
  };

  $('userProfileBtn').addEventListener('click', e => {
    e.stopPropagation();
    toggleProfileDropdown();
  });
  document.addEventListener('click', e => {
    if (!$('profileDropdown').hidden && !e.target.closest('.app-bar__actions')) {
      toggleProfileDropdown(false);
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('profileDropdown').hidden) {
      toggleProfileDropdown(false);
      $('userProfileBtn').focus();
    }
  });

  $('connectionBadge').addEventListener('click', openSettingsSheet);
  $('menuSyncSettingsBtn').addEventListener('click', () => { toggleProfileDropdown(false); openSettingsSheet(); });
  $('menuSyncNowBtn').addEventListener('click', () => { toggleProfileDropdown(false); triggerSyncIfActive(); });
  $('menuSignInBtn').addEventListener('click', () => { toggleProfileDropdown(false); openAuthSheet(); });
  $('headerSignOutButton').addEventListener('click', async () => {
    toggleProfileDropdown(false);
    if (hasSupabaseConfig()) await signOutUser();
    state.user = null;
    await openRepositoryForUser(null);
    showToast('Signed out. Switched to local mode.');
  });

  // Settings form
  $('settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('settingsError');
    errEl.hidden = true;
    try {
      await repo.saveSettings({
        startDate: $('settingStartDate').value,
        phaseOverride: $('settingPhaseOverride').value || null,
        restSecondsDefault: Number($('settingRestSec').value),
        eveningWalkGoalMin: Number($('settingWalkGoal').value),
        deloadAuto: $('settingDeloadAuto').checked
      });
      closeDialog($('settingsSheet'));
      triggerSyncIfActive();
      await refreshAll();
      showToast('Settings saved');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  });

  $('settingsOpenAuthBtn').addEventListener('click', () => { closeDialog($('settingsSheet')); setTimeout(openAuthSheet, 180); });
  $('settingsSyncNowBtn').addEventListener('click', triggerSyncIfActive);

  // Backup / CSV / Erase
  $('exportBackupBtn').addEventListener('click', () => {
    const payload = buildBackupPayload({
      settings: state.settings,
      workouts: state.workouts,
      dailyLogs: state.dailyLogs,
      checkins: state.checkins
    });
    downloadTextFile(`track-it-backup-${toISODate()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    showToast('Backup downloaded');
  });

  $('importBackupInput').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateBackupPayload(text);
      openActionSheet({
        title: 'Restore backup?',
        message: `Replace local data with ${validated.summary.workouts} workouts, ${validated.summary.dailyLogs} daily logs, and ${validated.summary.checkins} check-ins?`,
        actions: [
          {
            label: 'Replace & restore',
            onSelect: async () => {
              await repo.replaceAll(validated);
              await refreshAll();
              showToast('Backup restored!');
            }
          },
          { label: 'Cancel' }
        ]
      });
    } catch (err) {
      showToast(err.message || 'Invalid backup file');
    }
  });

  $('exportWorkoutsCsvBtn').addEventListener('click', () => {
    downloadTextFile(`track-it-workouts-${toISODate()}.csv`, buildWorkoutsCSV(state.workouts), 'text/csv');
    showToast('Workouts CSV exported');
  });
  $('exportCheckinsCsvBtn').addEventListener('click', () => {
    downloadTextFile(`track-it-checkins-${toISODate()}.csv`, buildCheckinsCSV(state.checkins), 'text/csv');
    showToast('Check-ins CSV exported');
  });

  $('eraseAllBtn').addEventListener('click', () => {
    closeDialog($('settingsSheet'));
    setTimeout(() => {
      openActionSheet({
        title: 'Erase all local data?',
        message: 'This clears all workouts, daily logs, and check-ins stored in this browser. Export a backup first if needed.',
        actions: [
          {
            label: 'Erase everything',
            danger: true,
            onSelect: async () => {
              await repo.eraseAll();
              await refreshAll();
              seedDefaultDraftIfEmpty();
              showToast('Local data erased');
            }
          },
          { label: 'Cancel' }
        ]
      });
    }, 200);
  });

  // Auth sheet
  document.querySelectorAll('#authModeTabs [data-mode]').forEach(btn => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.mode));
  });
  $('forgotPasswordBtn').addEventListener('click', () => setAuthMode('reset'));
  $('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('authError');
    const okEl = $('authSuccess');
    errEl.hidden = true;
    okEl.hidden = true;

    if (!hasSupabaseConfig()) {
      errEl.textContent = 'Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local to enable cloud auth.';
      errEl.hidden = false;
      return;
    }

    const email = $('authEmailInput').value.trim();
    const password = $('authPasswordInput').value;
    const btn = $('authSubmitBtn');
    btn.disabled = true;

    try {
      if (state.authMode === 'reset') {
        await requestPasswordReset(email);
        okEl.textContent = 'Password reset link sent. Check your inbox.';
        okEl.hidden = false;
      } else if (state.authMode === 'signup') {
        await signUpUser({ email, password });
        okEl.textContent = 'Account created! Check your email to verify, then sign in.';
        okEl.hidden = false;
      } else {
        const data = await signInUser({ email, password });
        state.user = data.user;
        closeDialog($('authSheet'));
        await openRepositoryForUser(data.user);
        showToast('Signed in — syncing!');
      }
    } catch (err) {
      errEl.textContent = formatAuthError(err);
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $('googleAuthBtn').addEventListener('click', async () => {
    const errEl = $('authError');
    errEl.hidden = true;
    if (!hasSupabaseConfig()) {
      errEl.textContent = 'Supabase keys are not configured yet.';
      errEl.hidden = false;
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      errEl.textContent = formatAuthError(err);
      errEl.hidden = false;
    }
  });

  // Toast undo
  $('toastUndoBtn').addEventListener('click', async () => {
    const fn = toastUndoFn;
    $('toast').hidden = true;
    toastUndoFn = null;
    if (fn) await fn();
  });

  // Install prompt & update banner
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    renderInstallTip();
  });
  $('installPwaBtn').addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    renderInstallTip();
  });
  $('dismissInstallTipBtn').addEventListener('click', () => {
    state.installTipDismissed = true;
    renderInstallTip();
  });
  $('updateRefreshBtn').addEventListener('click', () => {
    if (pendingRegistration?.waiting) {
      pendingRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  });
  $('reloadAppBtn').addEventListener('click', () => window.location.reload());
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

async function boot() {
  // Apply saved theme preference & listen to OS theme changes in Auto mode
  let savedPref = 'auto';
  try { savedPref = localStorage.getItem('trackit.theme') || 'auto'; } catch { /* ignore */ }
  applyTheme(savedPref, { persist: false });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (state.themePref === 'auto') {
      applyTheme('auto', { persist: false });
      renderProgressView();
    }
  });

  bindEvents();

  try {
    const oauthError = parseOAuthErrorFromUrl(window.location.href);
    if (oauthError) {
      showToast(oauthError);
      history.replaceState(null, '', window.location.pathname);
    }

    if (hasSupabaseConfig()) {
      const supabase = getSupabase();
      const { data } = await supabase.auth.getSession();
      state.user = data?.session?.user || null;

      supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user && session.user.id !== state.user?.id) {
          state.user = session.user;
          await openRepositoryForUser(session.user);
        } else if (event === 'SIGNED_OUT' && state.user) {
          state.user = null;
          await openRepositoryForUser(null);
        }
      });
    }

    await openRepositoryForUser(state.user);
    handleLaunchParams();
    registerServiceWorker();
  } catch (err) {
    console.error('Track-IT boot error:', err);
    $('fatalError').hidden = false;
    $('fatalErrorMsg').textContent = err?.message || 'Please reload Track-IT.';
  }
}

boot();
