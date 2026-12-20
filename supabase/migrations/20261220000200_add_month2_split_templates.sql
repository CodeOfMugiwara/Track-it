-- Track-IT: Allow Month 2 & 3 5-day V-taper split workout templates.
-- Additive, non-destructive migration; preserves all existing Month 1 rows.

alter table public.workouts
  drop constraint if exists workouts_template_check;

alter table public.workouts
  add constraint workouts_template_check
  check (template in (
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
  ));
