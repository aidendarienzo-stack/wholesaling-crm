# Build plan

- [x] Phase 0: project setup
- [x] Phase 1: database, logins, permissions, live-sync foundation
- [x] Phase 2, Acquisitions: live Kanban and table; create/edit deal for every asset class and exit strategy; seller tab; activity timeline with @mentions; follow-up queue; calculators (SFR at 65% all-in, commercial NOI / cap rate, land price per acre); KPI bar. Gate: a move in one window shows in another without refreshing.
- [x] Phase 3, Dispo: buyers table; chunked CSV import for 100k+ rows; buyer matching by asset class, area, price and POF under 30 days old (never filter on outside buyer scores); offer comparison; accept offer (one database function that sets the accepted price, moves the deal to Assigned and starts the EMD clock); copyable deal sheet. Gate: import, match, accept, and see it live.
- [x] Phase 4, TC: moving to Under Contract requires contract price, inspection deadline, closing date and signed PSA, then creates the closing checklist; Assigned requires the assignment agreement and a dated POF, then starts the 24-48 hour EMD countdown; document vault; critical dates; closing calendar; notification bell. Gate: one deal from new lead to closed across all three logins.
- [x] Phase 5a: CSV export, installable web app, ready-to-host build.
- [ ] Phase 5b: lead webhook (Edge Function), push alerts when the app is closed.
- [ ] Phase 6: Tauri desktop app (.dmg and .exe) with auto-update.

Default checklist: open title; order lien/municipal search; order payoff/HOA estoppel; verify seller ID and vesting; confirm EMD receipt; review ALTA/HUD; schedule closing; confirm wire disbursement.
