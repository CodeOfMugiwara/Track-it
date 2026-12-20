/**
 * Track-IT — 90-Day Home Calisthenics & V-Taper Program Catalog.
 *
 * Upgraded notebook routine combining both YouTube video transcripts:
 *  - Month 1 (Phase 1, Days 1–30):  3 days/week — Full Body A / B / C (6 moves each)
 *  - Month 2 & 3 (Phases 2–3, Days 31–90): 5 days/week V-Taper Split
 *      Mon: Chest, Shoulders & Triceps (Push A)
 *      Tue: Back & Biceps (Pull A)
 *      Wed: Legs & Abs
 *      Thu: Chest, Shoulders & Triceps (Push B)
 *      Fri: Back, Biceps & Abs (Pull B)
 *      Sat: Walking / Jogging Progression (Weeks 1–13)
 *      Sun: Rest & Recovery
 *
 * Transcript tweaks baked in:
 *  - Effort rule: first sets 1–2 RIR, final set close to technical failure.
 *  - Tempo control: 4-1-2 on slow push-ups, 4-2-2 on tempo squats.
 *  - V-taper shoulder width: slow, high-rep (15–25+) water bottle lateral raises.
 *  - Zero pull-ups required: heavy backpack rows + single-arm rows + snow angels.
 *
 * Pure data and lookup helpers — zero DOM, zero storage, zero network.
 */

export const PROGRAM_META = Object.freeze({
  name: '90-Day Home Calisthenics & V-Taper',
  totalDays: 90,
  totalWeeks: 13,
  strengthDaysPerWeek: 3,
  sessionMinutes: 45,
  pullUpsRequired: 0,
  equipment: Object.freeze([
    'Backpack with heavy books',
    'Two heavy water bottles',
    'Sturdy chair & wall',
    'Exercise / yoga mat',
    'Your own bodyweight'
  ]),
  baseline: Object.freeze({
    pushups: '10–15 reps',
    plank: '30–60 sec',
    experience: 'Beginner / restarting',
    goal: 'Fat loss, calisthenics strength, lean V-taper & abs'
  })
});

const EX = Object.freeze({
  pushups_standard: Object.freeze({
    id: 'pushups_standard',
    name: 'Standard push-ups',
    muscles: 'Chest, shoulders & triceps',
    kind: 'reps',
    restSec: 75,
    note: 'Straight body, full chest-to-floor range. First sets 1–2 RIR; final set close to failure.',
    ladderId: 'pushup',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 12 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15+ reps', min: 15, max: 20 })
    })
  }),
  pushups_slow_tempo: Object.freeze({
    id: 'pushups_slow_tempo',
    name: 'Slow-tempo push-ups',
    muscles: 'Chest, triceps & shoulders',
    kind: 'reps',
    restSec: 75,
    note: '4s down, 1s pause at bottom, 2s up. No bouncing — final set near failure.',
    ladderId: 'pushup',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 8 reps', min: 8, max: 10 }),
      2: Object.freeze({ sets: 2, label: '2 × 8 reps', min: 8, max: 10 }),
      3: Object.freeze({ sets: 2, label: '2 × 10 reps', min: 10, max: 12 })
    })
  }),
  pushups_slow_tempo_heavy: Object.freeze({
    id: 'pushups_slow_tempo',
    name: 'Slow-tempo push-ups',
    muscles: 'Chest, triceps & shoulders',
    kind: 'reps',
    restSec: 75,
    note: '4s down, 1s pause, 2s up. Wear a light backpack once 12+ reps feel easy.',
    ladderId: 'pushup',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 8 reps', min: 8, max: 10 }),
      2: Object.freeze({ sets: 3, label: '3 × 8 reps', min: 8, max: 10 }),
      3: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 12 })
    })
  }),
  pushups_standard_b: Object.freeze({
    id: 'pushups_standard',
    name: 'Standard push-ups',
    muscles: 'Chest, shoulders & triceps',
    kind: 'reps',
    restSec: 75,
    note: 'Keep elbows ~45°, full stretch. Final set close to technical failure.',
    ladderId: 'pushup',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 12 }),
      2: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 12 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 18 })
    })
  }),
  backpack_plate_press: Object.freeze({
    id: 'backpack_plate_press',
    name: 'Backpack plate press',
    muscles: 'Chest squeeze finisher',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'Press heavy backpack straight out from chest; squeeze hard for 1s at extension.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 1, label: '1 × 15 reps', min: 15, max: 20 }),
      2: Object.freeze({ sets: 1, label: '1 × 15 reps', min: 15, max: 20 }),
      3: Object.freeze({ sets: 2, label: '2 × 15 reps', min: 15, max: 20 })
    })
  }),
  pike_pushups: Object.freeze({
    id: 'pike_pushups',
    name: 'Pike push-ups',
    muscles: 'Shoulder size & strength',
    kind: 'reps',
    restSec: 75,
    note: 'Inverted-V hips high, 2–3s down, 1s pause. Elevate feet on chair in Phase 3.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 6 reps', min: 6, max: 8 }),
      2: Object.freeze({ sets: 3, label: '3 × 8 reps', min: 8, max: 10 }),
      3: Object.freeze({ sets: 3, label: '3 × 10 reps', min: 10, max: 12 })
    })
  }),
  pike_pushups_light: Object.freeze({
    id: 'pike_pushups',
    name: 'Pike push-ups',
    muscles: 'Shoulder size & strength',
    kind: 'reps',
    restSec: 75,
    note: 'Control the descent toward the floor between your hands; press smoothly.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 6 reps', min: 6, max: 8 }),
      2: Object.freeze({ sets: 2, label: '2 × 8 reps', min: 8, max: 10 }),
      3: Object.freeze({ sets: 3, label: '3 × 8–10 reps', min: 8, max: 10 })
    })
  }),
  lateral_raises: Object.freeze({
    id: 'lateral_raises',
    name: 'Water bottle lateral raises',
    muscles: 'Side delts (V-taper width)',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'Raise to shoulder height, 1s pause. Light bottles need high reps (15–25+) & slow tempo!',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 15–20 reps', min: 15, max: 20 }),
      2: Object.freeze({ sets: 3, label: '3 × 15–20 reps', min: 15, max: 20 }),
      3: Object.freeze({ sets: 3, label: '3 × 20–25 reps', min: 20, max: 25 })
    })
  }),
  lateral_raises_b: Object.freeze({
    id: 'lateral_raises',
    name: 'Water bottle lateral raises',
    muscles: 'Side delts (V-taper width)',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'Side delts grow from volume — push final set until shoulders burn.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 15 reps', min: 15, max: 20 }),
      2: Object.freeze({ sets: 2, label: '2 × 15–20 reps', min: 15, max: 20 }),
      3: Object.freeze({ sets: 3, label: '3 × 20–25 reps', min: 20, max: 25 })
    })
  }),
  overhead_triceps: Object.freeze({
    id: 'overhead_triceps',
    name: 'Backpack triceps extensions',
    muscles: 'Triceps (long head size)',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'Upper arms still, deep stretch behind head. Push-ups miss this long head.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 })
    })
  }),
  backpack_rows: Object.freeze({
    id: 'backpack_rows',
    name: 'Backpack bent-over rows',
    muscles: 'Back thickness & lats (V-taper)',
    kind: 'reps',
    usesLoad: true,
    restSec: 75,
    note: 'Primary pulling move (replaces pull-ups). Pack heavy, squeeze shoulder blades hard.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps (+load)', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 18 })
    })
  }),
  backpack_rows_15: Object.freeze({
    id: 'backpack_rows',
    name: 'Backpack bent-over rows',
    muscles: 'Back thickness & lats (V-taper)',
    kind: 'reps',
    usesLoad: true,
    restSec: 75,
    note: 'Chest hinged flat, pull straps to stomach, pause at the squeeze.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 18 })
    })
  }),
  single_arm_backpack_rows: Object.freeze({
    id: 'single_arm_backpack_rows',
    name: 'Single-arm backpack rows',
    muscles: 'Lats & unilateral back',
    kind: 'reps',
    perSide: true,
    usesLoad: true,
    restSec: 65,
    note: 'Brace free hand on sturdy chair; pull elbow back past torso.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 10 each arm', min: 10, max: 12 }),
      2: Object.freeze({ sets: 3, label: '3 × 10 each arm', min: 10, max: 12 }),
      3: Object.freeze({ sets: 3, label: '3 × 12 each arm', min: 12, max: 15 })
    })
  }),
  single_arm_backpack_rows_b: Object.freeze({
    id: 'single_arm_backpack_rows',
    name: 'Single-arm backpack rows',
    muscles: 'Lats & unilateral back',
    kind: 'reps',
    perSide: true,
    usesLoad: true,
    restSec: 65,
    note: 'Keep torso level and lower slowly for a full lat stretch.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 10 each arm', min: 10, max: 12 }),
      2: Object.freeze({ sets: 2, label: '2 × 12 each arm', min: 12, max: 12 }),
      3: Object.freeze({ sets: 3, label: '3 × 12 each arm', min: 12, max: 15 })
    })
  }),
  reverse_snow_angels: Object.freeze({
    id: 'reverse_snow_angels',
    name: 'Reverse snow angels',
    muscles: 'Upper back & posture',
    kind: 'reps',
    restSec: 60,
    note: 'Fixes rounded shoulders. Sweep arms slowly hovering above the floor.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 20 })
    })
  }),
  reverse_snow_angels_b: Object.freeze({
    id: 'reverse_snow_angels',
    name: 'Reverse snow angels',
    muscles: 'Upper back & posture',
    kind: 'reps',
    restSec: 60,
    note: 'Squeeze shoulder blades together; final set close to upper-back burn.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 2, label: '2 × 15 reps', min: 15, max: 18 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 20 })
    })
  }),
  backpack_bicep_curls: Object.freeze({
    id: 'backpack_bicep_curls',
    name: 'Backpack bicep curls',
    muscles: 'Biceps (heavy load)',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'Hold backpack bottom with elbows tucked; slow lower, squeeze at top.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 12–15 reps', min: 12, max: 15 })
    })
  }),
  water_bottle_curl_finisher: Object.freeze({
    id: 'water_bottle_curl_finisher',
    name: 'Water bottle curl finisher',
    muscles: 'Biceps pump set (Video 2)',
    kind: 'reps',
    usesLoad: true,
    restSec: 60,
    note: 'One brutal AMRAP set with full range until biceps fail.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 1, label: '1 × max reps', min: 20, max: 40 }),
      2: Object.freeze({ sets: 1, label: '1 × max reps', min: 20, max: 40 }),
      3: Object.freeze({ sets: 1, label: '1 × max reps', min: 25, max: 50 })
    })
  }),
  tempo_squats: Object.freeze({
    id: 'tempo_squats',
    name: 'Tempo squats',
    muscles: 'Quads & glutes',
    kind: 'reps',
    usesLoad: true,
    restSec: 75,
    note: '4s down, 2s pause at bottom, 2s up. Add backpack weight when 15 reps feel easy.',
    ladderId: 'leg',
    targets: Object.freeze({
      1: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 18 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps (+load)', min: 15, max: 20 })
    })
  }),
  bulgarian_split_squats: Object.freeze({
    id: 'bulgarian_split_squats',
    name: 'Bulgarian split squats',
    muscles: 'Quads & glutes (single leg)',
    kind: 'reps',
    perSide: true,
    usesLoad: true,
    restSec: 75,
    note: 'Back foot on sturdy chair; 2s down, drive up cleanly through front foot.',
    ladderId: 'leg',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 8 each leg', min: 8, max: 10 }),
      2: Object.freeze({ sets: 3, label: '3 × 10 each leg', min: 10, max: 12 }),
      3: Object.freeze({ sets: 3, label: '3 × 12 each leg', min: 12, max: 15 })
    })
  }),
  reverse_lunges: Object.freeze({
    id: 'reverse_lunges',
    name: 'Reverse lunges',
    muscles: 'Legs, glutes & balance',
    kind: 'reps',
    perSide: true,
    usesLoad: true,
    restSec: 65,
    note: 'Step back softly; drive up through front heel.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 10 each leg', min: 10, max: 12 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 each leg', min: 12, max: 12 }),
      3: Object.freeze({ sets: 3, label: '3 × 12 each leg (+load)', min: 12, max: 15 })
    })
  }),
  backpack_rdl: Object.freeze({
    id: 'backpack_rdl',
    name: 'Backpack Romanian deadlifts',
    muscles: 'Hamstrings & glutes',
    kind: 'reps',
    usesLoad: true,
    restSec: 70,
    note: 'Hinge hips back with flat back until hamstrings stretch deeply.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 15 })
    })
  }),
  wall_sit: Object.freeze({
    id: 'wall_sit',
    name: 'Wall sit',
    muscles: 'Quadriceps endurance',
    kind: 'seconds',
    restSec: 60,
    note: 'Thighs parallel, back flat on wall. Hold close to failure on the last set!',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 30 sec', min: 30, max: 40 }),
      2: Object.freeze({ sets: 2, label: '2 × 30–45 sec', min: 30, max: 45 }),
      3: Object.freeze({ sets: 2, label: '2 × 60 sec', min: 60, max: 90 })
    })
  }),
  reverse_crunches: Object.freeze({
    id: 'reverse_crunches',
    name: 'Reverse crunches',
    muscles: 'Lower abs',
    kind: 'reps',
    restSec: 60,
    note: 'Curl pelvis & tailbone off floor — do not just swing your legs.',
    ladderId: 'core',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 3, label: '3 × 12 reps', min: 12, max: 15 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 20 })
    })
  }),
  reverse_crunches_b: Object.freeze({
    id: 'reverse_crunches',
    name: 'Reverse crunches',
    muscles: 'Lower abs',
    kind: 'reps',
    restSec: 60,
    note: 'Slow controlled curl; exhale at the top squeeze.',
    ladderId: 'core',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 12 reps', min: 12, max: 15 }),
      2: Object.freeze({ sets: 2, label: '2 × 15 reps', min: 15, max: 18 }),
      3: Object.freeze({ sets: 3, label: '3 × 15 reps', min: 15, max: 20 })
    })
  }),
  forearm_plank: Object.freeze({
    id: 'forearm_plank',
    name: 'Forearm plank',
    muscles: 'Core stability',
    kind: 'seconds',
    restSec: 60,
    note: 'Brace abs & squeeze glutes; keep straight line head to heels.',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 30 sec', min: 30, max: 40 }),
      2: Object.freeze({ sets: 2, label: '2 × 40 sec', min: 40, max: 50 }),
      3: Object.freeze({ sets: 2, label: '2 × 60 sec', min: 60, max: 75 })
    })
  }),
  hollow_body_hold: Object.freeze({
    id: 'hollow_body_hold',
    name: 'Hollow body hold',
    muscles: 'Core tension (calisthenics)',
    kind: 'seconds',
    restSec: 60,
    note: 'Lower back glued flat to mat; tuck knees first if back arches.',
    ladderId: 'core',
    targets: Object.freeze({
      1: Object.freeze({ sets: 2, label: '2 × 20 sec', min: 20, max: 25 }),
      2: Object.freeze({ sets: 2, label: '2 × 30 sec', min: 30, max: 35 }),
      3: Object.freeze({ sets: 3, label: '3 × 35–40 sec', min: 35, max: 45 })
    })
  })
});

export const WORKOUT_TEMPLATES = Object.freeze({
  // ---------------- Month 1 (Phase 1): 3 Days Full Body ----------------
  full_body_a: Object.freeze({
    id: 'full_body_a',
    shortLabel: 'Full Body A',
    title: 'Monday — Full Body A',
    subtitle: 'Chest, back, legs, shoulders, posture & core',
    focus: 'Month 1',
    phases: Object.freeze([1]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 1,
    exercises: Object.freeze([
      EX.pushups_standard,
      EX.backpack_rows,
      EX.bulgarian_split_squats,
      EX.pike_pushups,
      EX.reverse_snow_angels,
      EX.forearm_plank
    ])
  }),
  full_body_b: Object.freeze({
    id: 'full_body_b',
    shortLabel: 'Full Body B',
    title: 'Wednesday — Full Body B',
    subtitle: 'Slow tempo, legs, width, triceps & lower abs',
    focus: 'Month 1',
    phases: Object.freeze([1]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 3,
    exercises: Object.freeze([
      EX.pushups_slow_tempo,
      EX.backpack_rows,
      EX.tempo_squats,
      EX.lateral_raises,
      EX.overhead_triceps,
      EX.reverse_crunches
    ])
  }),
  full_body_c: Object.freeze({
    id: 'full_body_c',
    shortLabel: 'Full Body C',
    title: 'Friday — Full Body C',
    subtitle: 'Strength, unilateral back, hinges & core tension',
    focus: 'Month 1',
    phases: Object.freeze([1]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 5,
    exercises: Object.freeze([
      EX.pushups_standard,
      EX.single_arm_backpack_rows,
      EX.reverse_lunges,
      EX.pike_pushups,
      EX.backpack_rdl,
      EX.hollow_body_hold
    ])
  }),

  // ---------------- Month 2 & 3 (Phases 2–3): 5 Days V-Taper Split ----------------
  push_a: Object.freeze({
    id: 'push_a',
    shortLabel: 'Push A',
    title: 'Monday — Chest, Shoulders & Triceps',
    subtitle: 'V-taper push day · stretch, tempo, width & squeeze',
    focus: 'Month 2–3',
    phases: Object.freeze([2, 3]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 1,
    exercises: Object.freeze([
      EX.pushups_standard,
      EX.pike_pushups,
      EX.pushups_slow_tempo,
      EX.lateral_raises,
      EX.overhead_triceps,
      EX.backpack_plate_press
    ])
  }),
  pull_a: Object.freeze({
    id: 'pull_a',
    shortLabel: 'Back & Bi A',
    title: 'Tuesday — Back & Biceps',
    subtitle: 'V-taper back thickness, posture & arm pump',
    focus: 'Month 2–3',
    phases: Object.freeze([2, 3]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 2,
    exercises: Object.freeze([
      EX.backpack_rows,
      EX.single_arm_backpack_rows,
      EX.reverse_snow_angels,
      EX.backpack_bicep_curls,
      EX.water_bottle_curl_finisher
    ])
  }),
  legs_abs: Object.freeze({
    id: 'legs_abs',
    shortLabel: 'Legs & Abs',
    title: 'Wednesday — Legs & Abs',
    subtitle: 'Single-leg strength, tempo, isometric burn & core',
    focus: 'Month 2–3',
    phases: Object.freeze([2, 3]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 3,
    exercises: Object.freeze([
      EX.tempo_squats,
      EX.bulgarian_split_squats,
      EX.backpack_rdl,
      EX.wall_sit,
      EX.reverse_crunches,
      EX.forearm_plank
    ])
  }),
  push_b: Object.freeze({
    id: 'push_b',
    shortLabel: 'Push B',
    title: 'Thursday — Chest, Shoulders & Triceps',
    subtitle: 'Slow tempo focus, shoulder width & triceps',
    focus: 'Month 2–3',
    phases: Object.freeze([2, 3]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 4,
    exercises: Object.freeze([
      EX.pushups_slow_tempo_heavy,
      EX.pushups_standard_b,
      EX.pike_pushups_light,
      EX.lateral_raises_b,
      EX.overhead_triceps
    ])
  }),
  pull_b: Object.freeze({
    id: 'pull_b',
    shortLabel: 'Back & Abs B',
    title: 'Friday — Back, Biceps & Abs',
    subtitle: 'High-rep rows, posture, curls & lower/hollow core',
    focus: 'Month 2–3',
    phases: Object.freeze([2, 3]),
    isStrength: true,
    durationMin: 45,
    dayOfWeek: 5,
    exercises: Object.freeze([
      EX.backpack_rows_15,
      EX.single_arm_backpack_rows_b,
      EX.reverse_snow_angels_b,
      EX.backpack_bicep_curls,
      EX.reverse_crunches_b,
      EX.hollow_body_hold
    ])
  }),

  // ---------------- Shared Recovery & Cardio ----------------
  mobility: Object.freeze({
    id: 'mobility',
    shortLabel: 'Mobility',
    title: 'Mobility + Easy Walk',
    subtitle: '15–20 min easy walk & gentle joint mobility',
    focus: 'Recovery',
    phases: Object.freeze([1, 2, 3]),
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
    title: 'Saturday — Walking / Jogging',
    subtitle: 'Progressive walk-to-run endurance session',
    focus: 'Endurance',
    phases: Object.freeze([1, 2, 3]),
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
    phases: Object.freeze([1, 2, 3]),
    isStrength: false,
    durationMin: 0,
    exercises: Object.freeze([])
  })
});

export const TEMPLATE_ORDER = Object.freeze([
  'full_body_a',
  'full_body_b',
  'full_body_c',
  'push_a',
  'pull_a',
  'legs_abs',
  'push_b',
  'pull_b',
  'mobility',
  'cardio',
  'rest'
]);

export function getTemplatesForPhase(phaseId = 1) {
  return Number(phaseId) === 1
    ? ['full_body_a', 'full_body_b', 'full_body_c', 'mobility', 'cardio', 'rest']
    : ['push_a', 'pull_a', 'legs_abs', 'push_b', 'pull_b', 'cardio', 'rest'];
}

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

export const WEEKLY_SCHEDULE_MONTH_1 = Object.freeze([
  Object.freeze({ dayOfWeek: 1, day: 'Mon', label: 'Monday', morningTemplate: 'full_body_a', morning: 'Full Body A (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 2, day: 'Tue', label: 'Tuesday', morningTemplate: 'mobility', morning: '15–20 min walk + mobility', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 3, day: 'Wed', label: 'Wednesday', morningTemplate: 'full_body_b', morning: 'Full Body B (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 4, day: 'Thu', label: 'Thursday', morningTemplate: 'mobility', morning: '15–20 min walk + mobility', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 5, day: 'Fri', label: 'Friday', morningTemplate: 'full_body_c', morning: 'Full Body C (45 min)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 6, day: 'Sat', label: 'Saturday', morningTemplate: 'cardio', morning: 'Walking / jogging', evening: 'Easy walk if comfortable' }),
  Object.freeze({ dayOfWeek: 0, day: 'Sun', label: 'Sunday', morningTemplate: 'rest', morning: 'Rest & recovery', evening: 'Relax' })
]);

export const WEEKLY_SCHEDULE_MONTH_2_3 = Object.freeze([
  Object.freeze({ dayOfWeek: 1, day: 'Mon', label: 'Monday', morningTemplate: 'push_a', morning: 'Chest, Shoulders & Triceps (45m)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 2, day: 'Tue', label: 'Tuesday', morningTemplate: 'pull_a', morning: 'Back & Biceps (45m)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 3, day: 'Wed', label: 'Wednesday', morningTemplate: 'legs_abs', morning: 'Legs & Abs (45m)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 4, day: 'Thu', label: 'Thursday', morningTemplate: 'push_b', morning: 'Chest, Shoulders & Triceps (45m)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 5, day: 'Fri', label: 'Friday', morningTemplate: 'pull_b', morning: 'Back, Biceps & Abs (45m)', evening: '20–30 min walk' }),
  Object.freeze({ dayOfWeek: 6, day: 'Sat', label: 'Saturday', morningTemplate: 'cardio', morning: 'Walking / jogging', evening: 'Easy walk if comfortable' }),
  Object.freeze({ dayOfWeek: 0, day: 'Sun', label: 'Sunday', morningTemplate: 'rest', morning: 'Rest & recovery', evening: 'Relax' })
]);

// Keep default export alias for backwards compatibility
export const WEEKLY_SCHEDULE = WEEKLY_SCHEDULE_MONTH_1;

export function getScheduleForPhase(phaseId = 1) {
  return Number(phaseId) === 1 ? WEEKLY_SCHEDULE_MONTH_1 : WEEKLY_SCHEDULE_MONTH_2_3;
}

export const PHASES = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'Month 1: Foundation (3 Days/Wk)',
    shortName: '3-Day Full Body',
    daysLabel: 'Days 1–30',
    minDay: 1,
    maxDay: 30,
    strengthDays: 3,
    subtitle: 'Build form, work capacity & the daily habit',
    rules: Object.freeze([
      'Mon / Wed / Fri full-body sessions (6 moves each).',
      'First sets 1–2 RIR; final set close to technical failure.',
      'High reps (15–20+) on water bottle lateral raises for shoulder width.',
      'Daily 20–30 min evening walk + 7–9 hrs sleep.'
    ]),
    summary: Object.freeze([
      { exercise: 'Monday', target: 'Full Body A (6 moves)' },
      { exercise: 'Wednesday', target: 'Full Body B (6 moves)' },
      { exercise: 'Friday', target: 'Full Body C (6 moves)' },
      { exercise: 'Tue / Thu', target: 'Mobility + easy walk' },
      { exercise: 'Saturday', target: 'Brisk walk → jog intervals' },
      { exercise: 'Sunday', target: 'Rest & recovery' }
    ])
  }),
  Object.freeze({
    id: 2,
    name: 'Month 2: V-Taper Build (5 Days/Wk)',
    shortName: '5-Day Split',
    daysLabel: 'Days 31–60',
    minDay: 31,
    maxDay: 60,
    strengthDays: 5,
    subtitle: 'Higher weekly volume for chest, shoulders & wide back',
    rules: Object.freeze([
      'Graduate to Mon–Fri 5-day split (4 upper days + 1 leg/abs day).',
      'Add books to your backpack as rows & curls get easier.',
      'Keep 4–1–2 tempo on slow push-ups & 4–2–2 on tempo squats.',
      'Push final set of every move close to technical failure.'
    ]),
    summary: Object.freeze([
      { exercise: 'Monday', target: 'Chest, Shoulders & Triceps' },
      { exercise: 'Tuesday', target: 'Back & Biceps (+pump)' },
      { exercise: 'Wednesday', target: 'Legs & Abs' },
      { exercise: 'Thursday', target: 'Chest, Shoulders & Triceps' },
      { exercise: 'Friday', target: 'Back, Biceps & Abs' },
      { exercise: 'Saturday', target: 'Walk/jog intervals' }
    ])
  }),
  Object.freeze({
    id: 3,
    name: 'Month 3: Definition & Overload (5 Days/Wk)',
    shortName: '5-Day Peak',
    daysLabel: 'Days 61–90',
    minDay: 61,
    maxDay: 90,
    strengthDays: 5,
    subtitle: 'Heavier backpack, feet-elevated angles & 20–25m runs',
    rules: Object.freeze([
      'Same clean 5-day split with higher reps & heavier backpack.',
      'Try feet-elevated pike push-ups & weighted push-ups once ready.',
      'Push lateral raises to 20–25+ slow reps for shoulder cap width.',
      'Work towards a continuous 20–25 min Saturday run.'
    ]),
    summary: Object.freeze([
      { exercise: 'Push-ups', target: '3 × 15+ (weighted opt.)' },
      { exercise: 'Backpack rows', target: '3 × 15 (+heavy load)' },
      { exercise: 'Lateral raises', target: '3 × 20–25 slow reps' },
      { exercise: 'Bulgarian splits', target: '3 × 12 / leg' },
      { exercise: 'Hollow body / Plank', target: '3 × 35–40s / 2 × 60s' },
      { exercise: 'Saturday run', target: '20–25 min continuous' }
    ])
  })
]);

export const PROGRESSION_LADDERS = Object.freeze([
  Object.freeze({
    id: 'pushup',
    title: 'Push-up progression',
    steps: Object.freeze([
      'Standard push-ups',
      'Slow-tempo push-ups (4-1-2)',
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
      'Tempo squats (4-2-2)',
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
  Object.freeze({ minWeek: 1, maxWeek: 2, weeks: '1–2', activity: '20–25 min brisk walking', minutes: 22, warmup: 'None needed — build daily walk habit' }),
  Object.freeze({ minWeek: 3, maxWeek: 4, weeks: '3–4', activity: '1 min jog + 2 min walk × 7', minutes: 26, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 5, maxWeek: 6, weeks: '5–6', activity: '2 min jog + 2 min walk × 6', minutes: 29, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 7, maxWeek: 8, weeks: '7–8', activity: '4 min jog + 2 min walk × 5', minutes: 35, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 9, maxWeek: 10, weeks: '9–10', activity: '8 min jog + 2 min walk × 3', minutes: 35, warmup: '5 min brisk walk warm-up first' }),
  Object.freeze({ minWeek: 11, maxWeek: 13, weeks: '11–13', activity: '20–25 min continuous comfortable jog', minutes: 25, warmup: '5 min brisk walk warm-up first' })
]);

export const SAFETY_AND_PROGRESSION_RULES = Object.freeze([
  Object.freeze({
    title: 'Effort rule (1–2 RIR + last set)',
    body: 'First sets stop with 1–2 good reps left. On the final set of each exercise, push close to technical failure — if you could do 10 more, the set was too easy.'
  }),
  Object.freeze({
    title: 'Warm up 5 min, stretch 5 min',
    body: 'Always warm up wrists, shoulders, hips, and knees before strength work, and cool down with 5 minutes of light stretching.'
  }),
  Object.freeze({
    title: 'V-taper keys (no pull-ups needed)',
    body: 'Add books to your backpack progressively for rows, and use slow, high-rep (15–25+) water bottle lateral raises to widen side shoulders.'
  }),
  Object.freeze({
    title: 'Make every week slightly harder',
    body: 'Add 1–2 reps, slow your tempo (4s lowering), add backpack books, or move up one ladder step. Never repeat the exact same easy workout for months.'
  }),
  Object.freeze({
    title: 'Rest 60–90 seconds & respect recovery',
    body: 'Rest enough for quality reps. Use a deload (−⅓ sets) every 4th week if fatigue builds, and prioritize 7–9 hrs sleep for muscle, jawline & clearer skin.'
  }),
  Object.freeze({
    title: 'Safe home equipment',
    body: 'Pack the backpack securely. Never use unstable chairs or loose stacks of books. Skip chair dips if your shoulders feel uncomfortable.'
  })
]);

export const CHECKIN_MILESTONES = Object.freeze([1, 30, 60, 90]);

export const WEEKLY_CHECKLIST_MONTH_1 = Object.freeze([
  Object.freeze({ id: 'mon', label: 'Monday — Full Body A completed' }),
  Object.freeze({ id: 'tue', label: 'Tuesday — Mobility completed' }),
  Object.freeze({ id: 'wed', label: 'Wednesday — Full Body B completed' }),
  Object.freeze({ id: 'thu', label: 'Thursday — Mobility completed' }),
  Object.freeze({ id: 'fri', label: 'Friday — Full Body C completed' }),
  Object.freeze({ id: 'sat_cardio', label: 'Saturday — Walk / jog completed' }),
  Object.freeze({ id: 'evening_walks', label: 'Daily evening walks completed' }),
  Object.freeze({ id: 'recovery_sleep', label: 'Maintained recovery and sleep routine' })
]);

export const WEEKLY_CHECKLIST_MONTH_2_3 = Object.freeze([
  Object.freeze({ id: 'mon', label: 'Monday — Chest, Shoulders & Triceps' }),
  Object.freeze({ id: 'tue', label: 'Tuesday — Back & Biceps' }),
  Object.freeze({ id: 'wed', label: 'Wednesday — Legs & Abs' }),
  Object.freeze({ id: 'thu', label: 'Thursday — Chest, Shoulders & Triceps' }),
  Object.freeze({ id: 'fri', label: 'Friday — Back, Biceps & Abs' }),
  Object.freeze({ id: 'sat_cardio', label: 'Saturday — Walk / jog completed' }),
  Object.freeze({ id: 'evening_walks', label: 'Daily evening walks completed' }),
  Object.freeze({ id: 'recovery_sleep', label: 'Maintained recovery and sleep routine' })
]);

export const WEEKLY_CHECKLIST_ITEMS = WEEKLY_CHECKLIST_MONTH_1;

export function getWeeklyChecklistForPhase(phaseId = 1) {
  return Number(phaseId) === 1 ? WEEKLY_CHECKLIST_MONTH_1 : WEEKLY_CHECKLIST_MONTH_2_3;
}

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

export function getScheduleForDayOfWeek(dayOfWeek, phaseId = 1) {
  const list = getScheduleForPhase(phaseId);
  return list.find(row => row.dayOfWeek === dayOfWeek) || list[0];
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
