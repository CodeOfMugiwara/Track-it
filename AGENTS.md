# Track-IT — Project Guidelines

1. **Architecture:** Keep dependencies one-way: `js/app.js` → `js/repository.js` → `js/db.js`, `js/core.js`, `js/program.js`.
2. **Design System:** Apple Liquid Glass matching Spendly (`#f3f6f2` paper, `#ffffff` opaque cards, `#176b3a` forest green in light mode; obsidian forest `#0b110d`, `#121b15` opaque cards, `#2e9e5f` emerald in dark mode; glass only on floating chrome). Supports `Auto / Light / Dark` modes with zero-flash init. No icon fonts.
3. **Database & Sync:** Every mutation in `TrackItRepository` writes the domain record and `outbox` entry in the **exact same transaction**. Separate dedicated Supabase project from Spendly.
4. **Vite CSS Safety:** Never remove `devCssMiddleware` in `vite.config.js` or CSS MIME checks in `sw.js`.
5. **Local-First Verification:** Run `npm test`, `npm run build`, `npm run test:e2e`, and `git diff --check` before any push or Netlify deploy. Never deploy without explicit approval.
6. **Future Extension Seams:** Additional trackers (daily skincare, protein/meals, custom habits) should be added as additive IndexedDB v2 stores + matching Supabase tables/RLS without altering existing stores.
