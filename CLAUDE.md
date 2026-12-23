# Wholesaling CRM

Three seats: admin (acquisitions), dispo, tc. One Supabase database, live on every screen. BUILD_PLAN.md has the phases; build one at a time and stop for review.

## Rules
- Data lives in Supabase only. Never store CRM records locally.
- The app is a static export (web, installable web app, Tauri). No server components that fetch data, no server actions, no API routes. Use `?id=` instead of dynamic routes. The Phase 5 webhook is a Supabase Edge Function.
- The database enforces permissions. Hiding something in the UI is not protection. Row security covers whole rows, so data one role must not see goes in its own table.
- Never use the service role key outside `scripts/`.
- Every new table needs row security, grants and tests in `supabase/tests`. Never set `replica identity full`: delete events skip row security.
- Schema changes are new migration files. Then run `npm run types && npm test`.

## Where things are
- `supabase/migrations`: schema, functions, permissions, storage and realtime. `supabase/setup.sql` is generated from them.
- `src/lib/use-live-table.ts`: live reads.
- `src/components/fields.tsx`: every edit form. Saves only changed fields and warns before replacing a teammate's change.
- `src/components/data.tsx`: shared deals, prices, people and the stage move.
- `src/lib/lead-import.ts`: column matching, stage mapping and duplicate rules for the lead import (`src/components/lead-import.tsx`).
- `src/lib/use-presence.ts`: who has a deal open.
- `public/config.js`: database URL and publishable key for hosted copies. Never the secret key.
- Handoff gates, checklist creation and notifications are triggers in the workflow migration.

## Permissions
- Dispo and TC see a deal once `contracted_at` is set (trigger on stage). They move stages only through `move_deal_stage()`.
- `deal_private` (lead source, motivation) is admin only. `deal_financials` is readable by TC, and by Dispo only when the team setting is on. PSA, addenda, payoffs and HUD follow the same setting.
- `tc_escrow` is admin and TC. Dispo reads `tc_transactions` (EMD, closing type) only.
- Activities default to admin-only. Shared notes need `visibility = 'team'`.

## Underwriting
Purchase plus rehab must be at or below 65% of ARV (`team_settings.max_all_in_pct`). This replaces the plan's 70% rule.
