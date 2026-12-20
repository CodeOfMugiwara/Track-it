# Track-IT — Dedicated Supabase Project Setup

Create a **new dedicated Supabase project** (separate from Spendly), then push the schema:

```sh
npx --yes supabase@3.0.0 link --project-ref <trackit-project-ref>
npx --yes supabase@3.0.0 db push --dry-run --remote
npx --yes supabase@3.0.0 db push --remote
npx --yes supabase@3.0.0 db query --remote --yes --file supabase/tests/rls_security.sql
```

Then configure `.env.local` locally (and the same two variables in Netlify before deploying):

```env
VITE_SUPABASE_URL=https://<trackit-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
```

In Supabase Dashboard → **Authentication → URL Configuration**, add:
- Local dev: `http://127.0.0.1:5173`
- Netlify production: `https://<your-site>.netlify.app`
