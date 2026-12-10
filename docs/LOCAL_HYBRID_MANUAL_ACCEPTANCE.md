# LOCAL_HYBRID manual browser acceptance

**Status, 9 December 2026:** Not performed. The browser access host reported unavailable, so no page or responsive state could be observed. PP-070 remains blocked until the checklist below is completed and recorded. This checklist is a procedure, not a record of a pass.

## Safe test setup

1. Follow [LOCAL_HYBRID setup](LOCAL_HYBRID_SETUP.md) to explicitly install the pinned local model and configure the development threshold file.
2. Use a new, dedicated local data directory and a fresh disposable SQLite database. Do not point `PRODUCTPULSE_DATA_DIR` at the user's configured data directory. Apply migrations and provision a local Admin only in this isolated directory.
3. Start the backend, worker, and Vite frontend using the commands in the setup guide. Keep model and threshold paths identical for backend and worker. Use only the checked-in synthetic files below; real customer feedback is prohibited.
4. Sample downloads should resolve to `/samples/local-hybrid-samples-v1/reviews-v2.csv` and `/samples/local-hybrid-samples-v1/returns-v2.csv`. The source files and SHA-256 values are listed in `data/local-hybrid-samples-v1/manifest.json`.
5. Record browser, viewport, role, pages observed, keyboard steps, and outcomes. Do not record credentials or copy feedback text into screenshots or notes. Do not alter real users, conflicts, or settings.

## Manual checks

### Shared shell and PP-066 recheck

- [ ] At about 1365 × 768, inspect ProductPulse identity, page title, provider/taxonomy selectors, signed-in role, sign-out, selected navigation, and dashboard readability.
- [ ] Sign in as a Business User. Confirm Admin-only navigation entries are absent. Backend denial for protected ingestion is also covered automatically by PP-070 tests.
- [ ] At a narrow/mobile viewport, inspect navigation collapse, content reflow, chart readability, and horizontal overflow. Tab through controls and check focus visibility, order, and accessible labels.
- [ ] Inspect dashboard values, chart units/time windows, pending production warning metrics, refresh, provider label/provenance, and contributor navigation.
- [ ] Inspect Product Intelligence and Feedback Explorer search/filter, linkage context, evidence, provider provenance, source lineage, and navigation from a result to its contributors.
- [ ] Inspect Conflict Review and User Management presentation without modifying anything.
- [ ] Sign out and inspect the login presentation.

### LOCAL_HYBRID flow

- [ ] Confirm the analysis-engine selector keeps **OpenAI**, **Local Classification** (LOCAL_DEMO), and **Local Hybrid Classification** (LOCAL_HYBRID) as distinct choices. Selecting OpenAI must only scope read requests to its provider stream; it must not call OpenAI from the browser. Confirm Local Hybrid UI identifies the synthetic-only constraint and that acknowledgement is not proof of synthetic provenance.
- [ ] Download/open the Reviews-v2 and Returns-v2 samples. Confirm the files are independently selectable and the sample links use the manifest version.
- [ ] Select Reviews and upload only `reviews-v2.csv`. Verify preview rows, linked references, supported and unsupported cases, and that preview alone does not create feedback, references, or jobs. Verify Local Hybrid confirmation stays disabled until the synthetic-data acknowledgement is checked.
- [ ] Confirm the synthetic Reviews upload in the disposable database. Verify the job completes through the worker and the UI shows Local Hybrid provenance. Check product/supplier/batch and exact source evidence in Feedback Explorer.
- [ ] Repeat separately with only `returns-v2.csv`. Confirm the Returns workflow links and drills into its own source rows.
- [ ] Switch to LOCAL_DEMO and verify its dashboard and recent-import context do not include Local Hybrid jobs. Verify Local Hybrid views remain scoped to Local Hybrid results. Automated provider-scoping tests also cover this criterion.
- [ ] Sign in as Business User and verify the Admin ingestion action is absent and direct upload is denied without writes. Do not attempt any data upload as Business User.
- [ ] Confirm no OpenAI, detection, incident, email, or notification activity is created. Automated side-effect and worker-isolation checks cover this criterion.

## Observation record

| Field | Record |
|---|---|
| Date/time and browser | Pending |
| Viewports and roles | Pending |
| Pages and flows observed | Pending |
| Keyboard/navigation observations | Pending |
| Pass/fail and issues | Pending |
| Evidence location (no source feedback or credentials) | Pending |

Do not mark the visual acceptance complete until actual observations replace the pending entries and any issues are resolved or reported. Security or authorization findings must be held for explicit user direction under `AGENTS.md`.
