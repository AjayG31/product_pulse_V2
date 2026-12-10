# LOCAL_HYBRID and self-contained ingestion milestone

**Prepared:** 9 December 2026  
**Milestone:** PP-067 → PP-068 → PP-069 → PP-070  
**Authorization:** The Product Owner's explicit prompt authorizes this bounded scope once specification updates and readiness checks are recorded. This brief records that condition as satisfied for PP-067 and the bounded milestone scope; each later ticket remains subject to its stated readiness and dependency checks. No separate per-ticket approval is requested.  
**Status:** PP-067, PP-068, and PP-069 are Done with evidence. PP-070 automated implementation and acceptance passed, but the ticket is Blocked on the required PP-066/PP-070 browser visual acceptance; the milestone remains incomplete.

## Scope and exclusions

Implement independently uploadable Reviews-v2 and Returns-v2 CSVs with preview-only embedded-reference outcomes, safe atomic confirmation, duplicate/conflict/linkage behavior, and the existing reference-management workflow. Add the separate offline LOCAL_HYBRID provider for explicitly acknowledged synthetic inputs, pinned local model setup, versioned examples, development evaluation, provider-scoped dashboard/feedback UI, reproducible synthetic samples, regression evidence, setup instructions, and a manual browser checklist.

Keep normalized SQLite tables, FastAPI, React/TypeScript, MUI, Recharts, and the single durable worker. Preserve v1 inputs and existing LOCAL_DEMO, OpenAI Responses/Batch, source lineage, taxonomy, RBAC, and fail-closed production gates.

Excluded: real customer data; OpenAI calls under this local mode; retraining; vector database/infrastructure; production model or quality claims; changes to PP-016/017; live detection, incident, notification, or email activation; external publication/deployment; database reset; migration of the user's configured database; Playwright/GitHub Actions; commit/push/merge/deploy.

## Governing approvals and contracts

- Product Owner dispositions DAI-10 (self-contained CSVs), DAI-11 (LOCAL_HYBRID/model/offline/acknowledgement), and EV-06 (development-only evaluation) are recorded in Decision Register v2.7.
- Governing versions: PRD v2.0; AI_SPEC v1.5; API_SPEC v1.6.0; DATA_MODEL v1.7.0; UI_SPEC v0.5.0; SECURITY v1.2; TECH_STACK v1.3; EVALUATION_PLAN v0.7 (draft overall; scoped EV-06 method approved); DETECTION_SPEC v1.2 (draft, scoped non-activation statement); Definition of Done and AGENTS.md.
- Model: `sentence-transformers/all-MiniLM-L6-v2`, revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`, Apache-2.0, 90.9 MB pinned weight file with SHA-256 `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db`; CPU-only, no GPU. PP-068 materializes and verifies the optional `uv.lock` group with sentence-transformers 6.3.0, Transformers 5.1.0, NumPy 2.5.5, and PyTorch 2.9.1+cpu before classifier implementation.

## Ticket order, readiness, acceptance checks, and evidence

| Order | Ticket and readiness | Scope / dependency | Required automated checks and evidence |
|---|---|---|---|
| 1 | [PP-067](../tickets/PP-067.md) — Done with evidence | CSV v2/v1 parsing, template download, embedded-reference preview/outcomes, atomic confirm and idempotency; approved ingestion and conflict dependencies were Done at start. | `scripts/check.ps1 -Ticket PP-067` passed: 54 backend tests, one API contract test, 9 targeted frontend tests, and production build/type check. Temporary SQLite migration integrity/FK checks passed. See `docs/evidence/local_hybrid/PP-067.txt`. |
| 2 | [PP-068](../tickets/PP-068.md) — Done with evidence; readiness rechecked 9 Dec | Explicit model setup, CPU runtime pins, hybrid rules/semantic classification, durable worker, acknowledgement, strict validation/provenance. | Passed `scripts/check.ps1 -Ticket PP-068`: 71 focused tests, 3 setup/hash tests, 1 OpenAPI test, 1 real-model offline smoke, and Bandit. See `docs/evidence/local_hybrid/PP-068.txt`. |
| 3 | [PP-069](../tickets/PP-069.md) — Done with evidence | Versioned examples and separate 200-record development evaluation; compare Regex and hybrid, calibrate only on development data, and record disposition for provider exposure. | Passed `scripts/check.ps1 -Ticket PP-069`: 28 tests, five-fold offline model evaluation, and Bandit. Recommendation: LIMITED_SYNTHETIC_UI_EXPOSURE; multi-label exact match remains 0%. See `docs/evidence/local_hybrid/PP-069.txt` and `docs/LOCAL_HYBRID_EVALUATION.md`. |
| 4 | [PP-070](../tickets/PP-070.md) — Blocked on required browser acceptance; dependency/readiness rechecked 9 Dec | Conditional provider-scoped UI/dashboard integration, reproducible synthetic samples, full end-to-end verification, full regression, exact setup/start commands and manual checklist. | Automated acceptance passed: 201 backend tests, 27 frontend tests, build/typecheck, OpenAPI, offline pinned-model smoke/evaluation, and Bandit. Sample manifest, workflow results, and source snapshot are in `docs/evidence/local_hybrid/PP-070.txt`. The browser access host returned unavailable, so PP-066 and PP-070 visual acceptance remain pending; see `docs/LOCAL_HYBRID_MANUAL_ACCEPTANCE.md`. |

Checks are mapped in each ticket to its criteria. Execute tickets one at a time; recheck readiness and dependencies immediately before each starts. A failed required check blocks dependent work until fixed within scope. Do not use the user's existing database for migration tests or automated acceptance runs.

## Hold points and risks

- PP-066 implementation is complete but its required human visual acceptance remains pending (`docs/evidence/ui/PP-066-review.md`). The browser host reported unavailable on 9 December. PP-067 through PP-069 do not depend on browser observation and may proceed. PP-070 includes the PP-066 recheck plus new UI acceptance; if the browser remains unavailable then, PP-070 stays incomplete and the missing check is reported rather than marked passed.
- No numeric LOCAL_HYBRID production-quality or class-regression threshold is approved. The ~200-record evaluation is development-only. If coverage does not improve without unacceptable accuracy degradation, or evidence/source linkage is incorrect, keep Local Classification (LOCAL_DEMO) as the normal selectable provider and report the results; do not make a production-quality claim.
- User explicitly prohibits migration of the configured database without separate approval. Implement forward migration code and verify only against isolated temporary databases; do not run application bootstrap/migration against the existing user data directory.
- Keep OpenAI Batch/Responses, held-out evaluation, detection thresholds/coverage, incidents, notifications and email gates unchanged.

## Consolidated review status (9 December 2026)

- PP-067, PP-068, and PP-069 are Done with evidence. PP-070 implementation and automated acceptance are complete, but the ticket is Blocked pending the required human browser acceptance. The milestone is therefore not marked complete.
- The bounded PP-070 correction to include persisted `synthetic_data_acknowledged` in ingestion list/detail/retry responses was required by response schema validation and is covered by focused plus full regression checks. No approved requirement or specification changed.
- There are no migrations against the configured user database, commits, or external actions. Remaining holds are browser visual acceptance and all pre-existing production gates listed above. Consolidated per-ticket results and measured risks: `docs/evidence/local_hybrid/MILESTONE_COMPLETION_REPORT.md`.

## Evidence retention and completion report

Retain per-ticket command lines, exit codes, concise results, automated test output, code-review findings, migration checks, exact model/dependency hashes, evaluation metrics, and manual observations in `docs/evidence/local_hybrid/`. Do not store raw user data, secrets, API keys, filesystem paths, or real feedback in evidence. At milestone end provide one consolidated report with each ticket's status/evidence, code-review findings, deviations/approvals, unresolved gates, setup commands, limitations, and manual browser acceptance steps.
