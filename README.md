# Track-IT — 90-Day Home Calisthenics Tracker

A private, offline-first, mobile-installable (PWA) workout tracker modeled on **Spendly's** Apple Liquid Glass design system, architecture, auth, and Supabase sync stack.

## Features
- **Light & Dark Mode (Auto / Light / Dark):** Apple Liquid Glass obsidian-emerald dark theme with one-tap toggle in the header/profile menu, segmented selector in Settings, and zero-flash persistence.
- **90-Day Full-Body Calisthenics Plan (0 pull-ups required):**
  - Full Body A (Mon), B (Wed), C (Fri) — 7 exercises each, shared 5-min warm-up & 5-min cool-down
  - Active Phase spotlight shown first with other phases cleanly collapsible
  - Automatic Phase 1 (Days 1–30), Phase 2 (Days 31–60), and Phase 3 (Days 61–90) target scaling
  - Week 4 deload toggle (−⅓ sets)
  - 5-step Progression Ladders (Push-ups, Legs, Core) with active level tracking
  - Saturday progressive walk-to-run schedule (Weeks 1–13) with spotlight card and built-in **Interval Timer**
- **Active Workout Runner:** Session stopwatch, live sets-progress bar, `"Last time"` progressive-overload hints, `+ Add set` / `− Set` controls, per-set logging (`reps`/`sec`, backpack `load kg`, `RIR`), automatic floating **Rest Timer** pill (`-15s`, `+15s`, `Skip`, gentle audio chime + vibrate)
- **Daily Recovery Tracking:** Crisp single-line Walk & Sleep quick toggles directly beneath the hero, pure numeric 3-cell weekly stats, **8-item Weekly Checklist**, and value-labeled wave activity bar chart
- **30-Day Check-ins & History:** History type filter pills (`All` / `Strength` / `Cardio` / `Walks`), Day 1 / 30 / 60 / 90 milestone tests first, PR cards, and switchable inline trend sparkline (`Push-ups` / `Plank` / `Weight` / `Waist`)
- **Offline-First + Sync:** Account-partitioned IndexedDB (`trackit_user_<id>` / `trackit`), atomic outbox queue, Supabase Auth (Email/Password + Google OAuth), RLS-secured PostgreSQL schema, JSON Backup/Restore, and CSV exports
- **Mobile PWA:** Host on Netlify, open in mobile browser → **Add to Home Screen** (`display: "standalone"`, `sw.js` offline shell)

## Local Development & Verification

```sh
npm install
npm run dev        # local desktop (http://127.0.0.1:5173)
npm run dev:lan    # test on your phone over Wi-Fi before deploying
npm test           # unit tests (19 tests)
npm run build      # production Vite build -> dist/
npm run test:e2e   # Playwright E2E + 320px/390px/1280px + Axe a11y audit
```

## Dedicated Supabase Project Setup

See [supabase/README.md](./supabase/README.md). Put your **Track-IT** project values into `.env.local` (never commit `.env.local`):

```env
VITE_SUPABASE_URL=https://<trackit-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
```

## Deploying to Netlify (Only After Local Verification)
1. Push this repo to GitHub.
2. Create a new Netlify site from the repo (`netlify.toml` is already configured: `npm run build` → `dist`).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Netlify Site Settings → Environment variables.
4. Add your Netlify URL under Supabase → Authentication → URL Configuration.
5. Open on your phone → **Share / Menu → Add to Home Screen**.
