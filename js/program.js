/**
 * Track-IT — 90-Day Home Calisthenics Program Catalog.
 *
 * Source of truth: user's 90-day calisthenics plan (PDF pages 29–44), inspired by:
 *  - Bro Pump: "FULL BODY WORKOUT AT HOME | Build Muscle At Home" (lDxXTI_JVo0)
 *  - "Quit the Gym, Do Calisthenics (especially if you're skinny)" (baYI6evKAks)
 *
 * Pure data and lookup helpers — zero DOM, zero storage, zero network.
 */

export const PROGRAM_META = Object.freeze({
  name: '90-Day Home Calisthenics',
  totalDays: 90,
  totalWeeks: 13,
  strengthDaysPerWeek: 3,
  sessionMinutes: 45,
  pullUpsRequired: 0,
  equipment: Object.freeze([
    'Backpack with books',
    'Water bottles',
    'Sturdy chair',
    'Exercise / yoga mat',
    'Your own bodyweight'
  ]),
  baseline: Object.freeze({
    pushups: '10–15 reps',
    plank: '30–60 sec',
    experience: 'Beginner / restarting',
    goal: 'Muscle & fat loss, strength & skills, endurance'
  })
});

export const WORKOUT_TEMPLATES = Object.freeze({
  full_body_a: Object.freeze({
    id: 'full_body_a',
    shortLabel: 'Full Body A',
    title: 'Monday — Full Body A',
    subtitle: 'Chest + back + legs + core + arms',
    focus: 'Foundation',
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 1, // Monday (0=Sun..6=Sat)
    exercises: Object.freeze([
      Object.freeze({
        id: 'pushups_standard',
        name: 'Standard push-ups',
        muscles: 'Chest, triceps & shoulders',
        kind: 'reps',
        restSec: 80,
        note: 'Straight body, controlled lowering, keep 1–3 reps in reserve.',
        ladderId: 'pushup',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 8–12 reps', min: 8, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15–20 reps', min: 15, max: 20 })
        })
      }),
      Object.freeze({
        id: 'backpack_rows',
        name: 'Backpack bent-over rows',
        muscles: 'Back, lats & biceps',
        kind: 'reps',
        usesLoad: true,
        restSec: 75,
        note: 'Primary pulling move (replaces pull-ups). Squeeze shoulder blades at top.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'bulgarian_split_squats',
        name: 'Bulgarian split squats',
        muscles: 'Quads & glutes',
        kind: 'reps',
        perSide: true,
        usesLoad: true,
        restSec: 75,
        note: 'Use a sturdy, stable chair. Count reps per leg.',
        ladderId: 'leg',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 8 each leg', min: 8, max: 8 }),
          2: Object.freeze({ sets: 3, label: '3 × 10 each leg', min: 10, max: 10 }),
          3: Object.freeze({ sets: 3, label: '3 × 12 each leg', min: 12, max: 12 })
        })
      }),
      Object.freeze({
        id: 'pike_pushups',
        name: 'Pike push-ups',
        muscles: 'Shoulder strength',
        kind: 'reps',
        restSec: 75,
        note: 'Hips high, lower head forward smoothly, press back to start.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 6–8 reps', min: 6, max: 8 }),
          2: Object.freeze({ sets: 3, label: '3 × 8–10 reps', min: 8, max: 10 }),
          3: Object.freeze({ sets: 3, label: '3 × 10–12 reps', min: 10, max: 12 })
        })
      }),
      Object.freeze({
        id: 'reverse_snow_angels',
        name: 'Reverse snow angels',
        muscles: 'Upper back & posture',
        kind: 'reps',
        restSec: 60,
        note: 'Lie prone on mat, lift chest lightly, sweep arms slowly.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 2, label: '2 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 })
        })
      }),
      Object.freeze({
        id: 'hollow_body_hold',
        name: 'Hollow body hold',
        muscles: 'Core strength',
        kind: 'seconds',
        restSec: 60,
        note: 'Keep lower back pressed flat against the mat.',
        ladderId: 'core',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 15–25 sec', min: 15, max: 25 }),
          2: Object.freeze({ sets: 3, label: '3 × 25–30 sec', min: 25, max: 30 }),
          3: Object.freeze({ sets: 3, label: '3 × 30–40 sec', min: 30, max: 40 })
        })
      }),
      Object.freeze({
        id: 'backpack_bicep_curls',
        name: 'Backpack bicep curls',
        muscles: 'Biceps',
        kind: 'reps',
        usesLoad: true,
        restSec: 60,
        note: 'Keep elbows pinned at your sides; control the lowering phase.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 2, label: '2 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 })
        })
      })
    ])
  }),

  full_body_b: Object.freeze({
    id: 'full_body_b',
    shortLabel: 'Full Body B',
    title: 'Wednesday — Full Body B',
    subtitle: 'Muscle development + control',
    focus: 'Tempo & Control',
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 3,
    exercises: Object.freeze([
      Object.freeze({
        id: 'pushups_slow_tempo',
        name: 'Slow-tempo push-ups',
        muscles: 'Chest, triceps & shoulders',
        kind: 'reps',
        restSec: 80,
        note: 'Lower for 3 seconds, pause briefly at bottom, push up smoothly.',
        ladderId: 'pushup',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 8 reps', min: 8, max: 8 }),
          2: Object.freeze({ sets: 3, label: '3 × 8–10 reps', min: 8, max: 10 }),
          3: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 10 })
        })
      }),
      Object.freeze({
        id: 'backpack_rows_b',
        name: 'Backpack rows',
        muscles: 'Back, lats & biceps',
        kind: 'reps',
        usesLoad: true,
        restSec: 75,
        note: 'Squeeze shoulder blades together at the top for 1 second.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'tempo_squats',
        name: 'Tempo squats',
        muscles: 'Quads & glutes',
        kind: 'reps',
        usesLoad: true,
        restSec: 75,
        note: '3 seconds down, 1 second pause at bottom, controlled rise.',
        ladderId: 'leg',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'lateral_raises',
        name: 'Water bottle lateral raises',
        muscles: 'Shoulder width development',
        kind: 'reps',
        usesLoad: true,
        restSec: 60,
        note: 'Soft elbow bend, raise to shoulder height without swinging.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12–15 reps', min: 12, max: 15 }),
          2: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'overhead_triceps',
        name: 'Backpack overhead triceps ext.',
        muscles: 'Triceps',
        kind: 'reps',
        usesLoad: true,
        restSec: 60,
        note: 'Hold backpack straps securely; keep elbows pointed forward.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 12 }),
          3: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 })
        })
      }),
      Object.freeze({
        id: 'reverse_crunches',
        name: 'Reverse crunches',
        muscles: 'Lower abdominal control',
        kind: 'reps',
        restSec: 60,
        note: 'Curl pelvis off mat slowly without swinging legs.',
        ladderId: 'core',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'wall_sit',
        name: 'Wall sit',
        muscles: 'Quadriceps endurance',
        kind: 'seconds',
        restSec: 60,
        note: 'Back flat on wall, thighs near parallel, breathe steadily.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 25–30 sec', min: 25, max: 30 }),
          2: Object.freeze({ sets: 3, label: '3 × 35–45 sec', min: 35, max: 45 }),
          3: Object.freeze({ sets: 3, label: '3 × 45–60 sec', min: 45, max: 60 })
        })
      })
    ])
  }),

  full_body_c: Object.freeze({
    id: 'full_body_c',
    shortLabel: 'Full Body C',
    title: 'Friday — Full Body C',
    subtitle: 'Strength + athleticism',
    focus: 'Strength',
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 5,
    exercises: Object.freeze([
      Object.freeze({
        id: 'pushups_incline_standard',
        name: 'Incline or standard push-ups',
        muscles: 'Chest, shoulders & triceps',
        kind: 'reps',
        restSec: 80,
        note: 'Choose the version that allows clean, controlled form.',
        ladderId: 'pushup',
        targets: Object.freeze({
          1: Object.freeze({ sets: 3, label: '3 × 10–12 reps', min: 10, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15–20 reps', min: 15, max: 20 })
        })
      }),
      Object.freeze({
        id: 'single_arm_backpack_rows',
        name: 'Single-arm backpack rows',
        muscles: 'Back & unilateral strength',
        kind: 'reps',
        perSide: true,
        usesLoad: true,
        restSec: 65,
        note: 'Brace free hand on a sturdy chair; keep torso level.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 10 each arm', min: 10, max: 10 }),
          2: Object.freeze({ sets: 3, label: '3 × 10–12 each arm', min: 10, max: 12 }),
          3: Object.freeze({ sets: 3, label: '3 × 12 each arm', min: 12, max: 12 })
        })
      }),
      Object.freeze({
        id: 'reverse_lunges',
        name: 'Reverse lunges',
        muscles: 'Legs, glutes & balance',
        kind: 'reps',
        perSide: true,
        usesLoad: true,
        restSec: 65,
        note: 'Step back softly; drive up through front heel.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 10 each leg', min: 10, max: 10 }),
          2: Object.freeze({ sets: 3, label: '3 × 12 each leg', min: 12, max: 12 }),
          3: Object.freeze({ sets: 3, label: '3 × 12 each leg (+load)', min: 12, max: 12 })
        })
      }),
      Object.freeze({
        id: 'pike_pushups_c',
        name: 'Pike push-ups',
        muscles: 'Shoulder development',
        kind: 'reps',
        restSec: 75,
        note: 'Stay tall in hips and press steadily overhead.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 6–8 reps', min: 6, max: 8 }),
          2: Object.freeze({ sets: 3, label: '3 × 8–10 reps', min: 8, max: 10 }),
          3: Object.freeze({ sets: 3, label: '3 × 10–12 reps', min: 10, max: 12 })
        })
      }),
      Object.freeze({
        id: 'backpack_rdl',
        name: 'Backpack Romanian deadlifts',
        muscles: 'Hamstrings & glutes',
        kind: 'reps',
        usesLoad: true,
        restSec: 70,
        note: 'Hinge at the hips with a flat back; feel the hamstring stretch.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 }),
          3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 })
        })
      }),
      Object.freeze({
        id: 'forearm_plank',
        name: 'Forearm plank',
        muscles: 'Core stability',
        kind: 'seconds',
        restSec: 60,
        note: 'Squeeze glutes and brace abs; avoid sagging lower back.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 40 sec', min: 40, max: 40 }),
          2: Object.freeze({ sets: 3, label: '3 × 45–60 sec', min: 45, max: 60 }),
          3: Object.freeze({ sets: 3, label: '3 × 60 sec', min: 60, max: 60 })
        })
      }),
      Object.freeze({
        id: 'backpack_bicep_curls_c',
        name: 'Backpack bicep curls',
        muscles: 'Arm development',
        kind: 'reps',
        usesLoad: true,
        restSec: 60,
        note: 'Full range of motion, slow eccentric down.',
        targets: Object.freeze({
          1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 12 }),
          2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 12 }),
          3: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 })
        })
      })
    ])
  }),

  mobility: Object.freeze({
    id: 'mobility',
    shortLabel: 'Mobility',
    title: 'Mobility + Easy Walk',
    subtitle: '15–20 min easy walk & gentle joint mobility',
    focus: 'Recovery',
    isStrength: false,
    durationMin: 25,
    exercises: Object.freeze([
      Object.freeze({ id: 'easy_morning_walk', name: 'Easy morning walk', muscles: 'Active recovery', kind: 'seconds', targets: { 1: { sets: 1, label: '15–20 min', min: 900, max: 1200 }, 2: { sets: 1, label: '15–20 min', min: 900, max: 1200 }, 3: { sets: 1, label: '15–20 min', min: 900, max: 1200 } }, note: 'Comfortable nasal-breathing pace.' }),
      Object.freeze({ id: 'shoulder_mobility', name: 'Shoulder mobility & chest opener', muscles: 'Shoulders & chest', kind: 'seconds', targets: { 1: { sets: 1, label: '3 min', min: 180, max: 180 }, 2: { sets: 1, label: '3 min', min: 180, max: 180 }, 3: { sets: 1, label: '3 min', min: 180, max: 180 } }, note: 'Slow circles and doorway chest stretch.' }),
      Object.freeze({ id: 'hip_hamstring_mobility', name: 'Hip & gentle hamstring stretches', muscles: 'Hips & hamstrings', kind: 'seconds', targets: { 1: { sets: 1, label: '5 min', min: 300, max: 300 }, 2: { sets: 1, label: '5 min', min: 300, max: 300 }, 3: { sets: 1, label: '5 min', min: 300, max: 300 } }, note: 'Hold gently; no bouncing or sharp pain.' })
    ])
  }),

  cardio: Object.freeze({
    id: 'cardio',
    shortLabel: 'Cardio / Run',
    title: 'Saturday — Cardio / Running',
    subtitle: 'Progressive walk-to-run endurance session',
    focus: 'Endurance',
    isStrength: false,
    durationMin: 30,
    exercises: Object.freeze([])
  }),

  rest: Object.freeze({
    id: 'rest',
    shortLabel: 'Rest',
    title: 'Sunday — Recovery & Rest',
    subtitle: 'Gentle mobility or full rest day',
    focus: 'Recovery',
    isStrength: false,
    durationMin: 0,
    exercises: Object.freeze([])
  })
});

export const TEMPLATE_ORDER = Object.freeze([
  'full_body_a',
  'full_body_b',
  'full_body_c',
  'mobility',
  'cardio',
  'rest'
]);

export const WARMUP_STEPS = Object.freeze([
  Object.freeze({ id: 'wu_arm_circles', label: 'Arm circles', duration: '30 sec', seconds: 30 }),
  Object.freeze({ id: 'wu_shoulder_rotations', label: 'Shoulder rotations', duration: '30 sec', seconds: 30 }),
  Object.freeze({ id: 'wu_marching', label: 'Marching in place', duration: '1 min', seconds: 60 }),
  Object.freeze({ id: 'wu_hip_circles', label: 'Hip circles', duration: '30 sec', seconds: 30 }),
  Object.freeze({ id: 'wu_squats', label: 'Bodyweight squats', duration: '10 reps', seconds: 45 }),
  Object.freeze({ id: 'wu_wrist_mobility', label: 'Wrist mobility', duration: '1 min', seconds: 60 })
]);

export const COOLDOWN_STEPS = Object.freeze([
  Object.freeze({ id: 'cd_chest', label: 'Chest stretch', duration: '1 min', seconds: 60 }),
  Object.freeze({ id: 'cd_shoulders', label: 'Shoulder stretch', duration: '1 min', seconds: 60 }),
  Object.freeze({ id: 'cd_hips', label: 'Hip flexor stretch', duration: '1 min', seconds: 60 }),
  Object.freeze({ id: 'cd_hamstrings', label: 'Hamstring stretch', duration: '1 min', seconds: 60 }),
  Object.freeze({ id: 'cd_calves', label: 'Calves stretch', duration: '1 min', seconds: 60 })
]);

export const WEEKLY_SCHEDULE = Object.freeze([
  Object.freeze({ dayOfWeek: 1, day: 'Mon', label: 'Monday', morningTemplate: 'full_body_a', morning: 'Full Body A (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 2, day: 'Tue', label: 'Tuesday', morningTemplate: 'mobility', morning: '15–20 min walk + mobility', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 3, day: 'Wed', label: 'Wednesday', morningTemplate: 'full_body_b', morning: 'Full Body B (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 4, day: 'Thu', label: 'Thursday', morningTemplate: 'mobility', morning: '15–20 min walk + mobility', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 5, day: 'Fri', label: 'Friday', morningTemplate: 'full_body_c', morning: 'Full Body C (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 6, day: 'Sat', label: 'Saturday', morningTemplate: 'cardio', morning: 'Walk / jog session', evening: 'Easy walk if comfortable' }),
  Object.freeze({ dayOfWeek: 0, day: 'Sun', label: 'Sunday', morningTemplate: 'rest', morning: 'Gentle mobility or rest', evening: 'Relax' })
]);

export const PHASES = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'Phase 1: Foundation',
    shortName: 'Foundation',
    daysLabel: 'Days 1–30',
    minDay: 1,
    maxDay: 30,
    subtitle: 'Learn technique & build the habit',
    rules: Object.freeze([
      'Learn proper form on every movement.',
      'Start with a manageable backpack weight.',
      'Keep 2–3 reps in reserve on most sets.',
      'Never train through sharp joint pain.',
      'Consistency beats intensity.'
    ]),
    summary: Object.freeze([
      { exercise: 'Push-ups', target: '3 × 8–12' },
      { exercise: 'Backpack rows', target: '3 × 12' },
      { exercise: 'Bulgarian split squats', target: '2 × 8 / leg' },
      { exercise: 'Pike push-ups', target: '2 × 6–8' },
      { exercise: 'Tempo squats', target: '3 × 12' },
      { exercise: 'Hollow body hold', target: '2 × 15–25 sec' },
      { exercise: 'Forearm plank', target: '2 × 40 sec' }
    ])
  }),
  Object.freeze({
    id: 2,
    name: 'Phase 2: Strength Development',
    shortName: 'Strength',
    daysLabel: 'Days 31–60',
    minDay: 31,
    maxDay: 60,
    subtitle: 'Increase resistance & volume',
    rules: Object.freeze([
      'Add books to your backpack when the weight becomes easy.',
      'Use a slower lowering (eccentric) phase.',
      'Increase range of motion gradually.',
      'Try harder variations only once standard form is rock solid.'
    ]),
    summary: Object.freeze([
      { exercise: 'Push-ups', target: '3 × 12–15' },
      { exercise: 'Backpack rows', target: '3 × 15' },
      { exercise: 'Bulgarian split squats', target: '3 × 10 / leg' },
      { exercise: 'Pike push-ups', target: '3 × 8–10' },
      { exercise: 'Tempo squats', target: '3 × 15' },
      { exercise: 'Hollow body hold', target: '3 × 25–30 sec' },
      { exercise: 'Forearm plank', target: '3 × 45–60 sec' }
    ])
  }),
  Object.freeze({
    id: 3,
    name: 'Phase 3: Intermediate Calisthenics',
    shortName: 'Intermediate',
    daysLabel: 'Days 61–90',
    minDay: 61,
    maxDay: 90,
    subtitle: 'Build strength, control & athleticism',
    rules: Object.freeze([
      'Targets are goals, not forced jumps.',
      'If you cannot hold clean form, stay at your previous level.',
      'Increase load, tempo, or leverage — one variable at a time.'
    ]),
    summary: Object.freeze([
      { exercise: 'Push-ups', target: '3 × 15–20' },
      { exercise: 'Slow push-ups', target: '3 × 10' },
      { exercise: 'Backpack rows', target: '3 × 15 (+load)' },
      { exercise: 'Bulgarian split squats', target: '3 × 12 / leg' },
      { exercise: 'Pike push-ups', target: '3 × 10–12' },
      { exercise: 'Backpack RDLs', target: '3 × 15' },
      { exercise: 'Hollow body hold', target: '3 × 30–40 sec' },
      { exercise: 'Reverse crunches', target: '3 × 15' }
    ])
  })
]);

export const PROGRESSION_LADDERS = Object.freeze([
  Object.freeze({
    id: 'pushup',
    title: 'Push-up progression',
    steps: Object.freeze([
      'Standard push-ups',
      'Slow-tempo push-ups',
      'Backpack weighted push-ups',
      'Feet-elevated push-ups',
      'Archer push-up preparation'
    ])
  }),
  Object.freeze({
    id: 'leg',
    title: 'Leg progression',
    steps: Object.freeze([
      'Bodyweight squats',
      'Tempo squats',
      'Bulgarian split squats',
      'Backpack-loaded split squats',
      'Assisted pistol squat preparation'
    ])
  }),
  Object.freeze({
    id: 'core',
    title: 'Core progression',
    steps: Object.freeze([
      'Dead bugs',
      'Reverse crunches',
      'Hollow body tuck hold',
      'Full hollow body hold',
      'Hollow body rocks'
    ])
  })
]);

export const CARDIO_PROGRESSION = Object.freeze([
  Object.freeze({ minWeek: 1, maxWeek: 2, weeks: '1–2', activity: '20–25 min brisk walking', minutes: 22, warmup: 'None needed — build walking habit' }),
  Object.freeze({ minWeek: 3, maxWeek: 4, weeks: '3–4', activity: '1 min jog + 2 min walk × 7', minutes: 26, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 5, maxWeek: 6, weeks: '5–6', activity: '2 min jog + 2 min walk × 6', minutes: 29, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 7, maxWeek: 8, weeks: '7–8', activity: '4 min jog + 2 min walk × 5', minutes: 35, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 9, maxWeek: 10, weeks: '9–10', activity: '8 min jog + 2 min walk × 3', minutes: 35, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 11, maxWeek: 13, weeks: '11–13', activity: '20–25 min comfortable continuous run', minutes: 25, warmup: '5 min brisk walk warm-up first' })
]);

export const SAFETY_AND_PROGRESSION_RULES = Object.freeze([
  Object.freeze({
    title: "Don't chase repetitions blindly",
    body: 'If your max is 12 clean push-ups, stop there instead of forcing 20 with poor form.'
  }),
  Object.freeze({
    title: 'Increase one variable at a time',
    body: 'Add 1 rep per week (e.g., 10 → 11 → 12), then progress to a harder variation or slightly heavier backpack.'
  }),
  Object.freeze({
    title: "Don't train every set to failure",
    body: 'Keep 1–3 clean repetitions in reserve on most sets. Save max-effort tests for Day 30, 60, and 90.'
  }),
  Object.freeze({
    title: 'Recovery & Week 4 deload',
    body: 'Every 4th week, reduce sets by about one-third if fatigue is building. Sleep comes before squeezing in extra reps.'
  }),
  Object.freeze({
    title: 'Safe home equipment',
    body: 'Use a securely packed backpack. Never use unstable chairs or loose stacks of books. Skip chair dips if shoulders feel uncomfortable.'
  }),
  Object.freeze({
    title: "Back work matters (no pull-ups)",
    body: 'Since pull-ups are not possible at home, backpack rows are essential every week. Resistance bands are an optional future upgrade.'
  })
]);

export const CHECKIN_MILESTONES = Object.freeze([1, 30, 60, 90]);

export const WEEKLY_CHECKLIST_ITEMS = Object.freeze([
  Object.freeze({ id: 'mon_a', label: 'Monday — Full Body A completed' }),
  Object.freeze({ id: 'tue_mob', label: 'Tuesday — Mobility completed' }),
  Object.freeze({ id: 'wed_b', label: 'Wednesday — Full Body B completed' }),
  Object.freeze({ id: 'thu_mob', label: 'Thursday — Mobility completed' }),
  Object.freeze({ id: 'fri_c', label: 'Friday — Full Body C completed' }),
  Object.freeze({ id: 'sat_cardio', label: 'Saturday — Cardio completed' }),
  Object.freeze({ id: 'evening_walks', label: 'Daily evening walks completed' }),
  Object.freeze({ id: 'recovery_sleep', label: 'Maintained recovery and sleep routine' })
]);

export function getPhaseById(phaseId) {
  return PHASES.find(p => p.id === Number(phaseId)) || PHASES[0];
}

export function getPhaseForDay(dayNumber) {
  const clamped = Math.max(1, Math.min(90, Math.floor(Number(dayNumber) || 1)));
  if (clamped <= 30) return PHASES[0];
  if (clamped <= 60) return PHASES[1];
  return PHASES[2];
}

export function getCardioForWeek(weekNumber) {
  const week = Math.max(1, Math.min(13, Math.floor(Number(weekNumber) || 1)));
  return CARDIO_PROGRESSION.find(row => week >= row.minWeek && week <= row.maxWeek) || CARDIO_PROGRESSION[CARDIO_PROGRESSION.length - 1];
}

export function getScheduleForDayOfWeek(dayOfWeek) {
  return WEEKLY_SCHEDULE.find(row => row.dayOfWeek === dayOfWeek) || WEEKLY_SCHEDULE[0];
}

/**
 * Return exercises with phase-adjusted and optional deload-adjusted set counts.
 */
export function getTemplateExercises(templateId, phaseId = 1, isDeload = false) {
  const template = WORKOUT_TEMPLATES[templateId];
  if (!template) return [];
  const phase = [1, 2, 3].includes(Number(phaseId)) ? Number(phaseId) : 1;

  return template.exercises.map(ex => {
    const base = ex.targets[phase] || ex.targets[1];
    const targetSets = isDeload && template.isStrength
      ? Math.max(1, Math.round(base.sets * (2 / 3)))
      : base.sets;
    return {
      ...ex,
      phase,
      targetSets,
      baseSets: base.sets,
      targetLabel: isDeload && template.isStrength && targetSets < base.sets
        ? `${targetSets} sets (deload · was ${base.sets})`
        : base.label,
      minTarget: base.min,
      maxTarget: base.max
    };
  });
}

export function isDeloadWeek(weekNumber) {
  const week = Math.floor(Number(weekNumber) || 1);
  return week >= 4 && week % 4 === 0;
}

export function findExerciseById(exerciseId) {
  for (const template of Object.values(WORKOUT_TEMPLATES)) {
    const match = template.exercises.find(ex => ex.id === exerciseId);
    if (match) return { ...match, templateId: template.id };
  }
  return null;
}
