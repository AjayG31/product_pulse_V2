# PP-067–PP-070 milestone review

**Review date:** 9 December 2026  
**Milestone outcome:** PP-067 through PP-069 complete with evidence. PP-070 automated implementation checks pass, but the ticket and milestone remain blocked/incomplete because required browser visual acceptance was unavailable.

## Ticket outcomes

| Ticket | Status | Review and acceptance evidence |
|---|---|---|
| PP-067 — Self-contained Reviews and Returns ingestion | Done | `scripts/check.ps1 -Ticket PP-067` passed: 54 backend tests, 1 OpenAPI test, 9 targeted frontend tests, typecheck/build, and isolated temporary-SQLite migration integrity/FK checks. Evidence: [PP-067.txt](PP-067.txt). Source snapshot: 123 files, SHA-256 `19db02b24f76e95c0067bc0636e41d41a4234236e69c1b0a9b9620f851e911ec`. |
| PP-068 — Offline hybrid classifier and worker | Done | `scripts/check.ps1 -Ticket PP-068` passed: 71 backend tests, 3 setup/hash tests, 1 OpenAPI test, 1 separate offline pinned-model smoke, and Bandit. Model revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`; weights SHA-256 `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db`. Evidence: [PP-068.txt](PP-068.txt). |
| PP-069 — Development evaluation | Done | `scripts/check.ps1 -Ticket PP-069` passed: 28 tests, five-fold offline evaluation, Bandit. On the 200-record synthetic set, Local Hybrid definitive coverage was 73.0% vs Regex 9.5%; single-label exact accuracy 65.7% vs 8.6%; macro F1 66.6% vs 12.9%. Evidence substring and source identity checks passed; multi-label exact set accuracy was 0% for both. Recommendation: limited synthetic UI exposure only. Evidence: [PP-069.txt](PP-069.txt) and [evaluation report](../../LOCAL_HYBRID_EVALUATION.md). |
| PP-070 — Samples, end-to-end verification, handoff | Blocked on browser acceptance | Full command passed: 201 backend tests (1 base-suite test skipped because explicit model setup is opt-in), 27 frontend tests, TypeScript/build, 1 OpenAPI test, 4 offline model tests, evaluation replay, and Bandit. UI checks cover separate OpenAI/LOCAL_DEMO/LOCAL_HYBRID contexts. The generator produced two linked, synthetic 12-row samples; manifest hashes are recorded in [PP-070.txt](PP-070.txt). Manual browser acceptance could not be performed because the browser host was unavailable. Checklist: [LOCAL_HYBRID_MANUAL_ACCEPTANCE.md](../../LOCAL_HYBRID_MANUAL_ACCEPTANCE.md). |

## Review findings, deviations, and unresolved gates

- Full PP-070 regression initially exposed that the shared ingestion-job response serializer omitted the required `synthetic_data_acknowledged` field. The serializer now returns the persisted value, and Local Demo list/detail/retry plus Local Hybrid list regression checks pass. The subsequent full check passed. This correction stayed within PP-070 scope and did not alter an approved specification.
- Contract review found that the shared UI analysis-engine selector omitted the separately selectable OpenAI provider specified in UI_SPEC v0.5.0. The existing provider-scoped read context is now selectable and tested; this makes no browser-side OpenAI calls and does not change processing. No specification deviation was needed.
- The browser inventory on 9 December returned `Browsers: Error: The browser access host is unavailable`. No pages were observed. PP-066 visual acceptance and PP-070's shared-shell, responsive, and Local Hybrid visual checks remain pending; neither has been reported as passed.
- One Starlette/httpx deprecation warning and Vite's large-bundle advisory remain. The main generated JavaScript bundle was about 1.1 MB minified (about 326 kB gzip). The build succeeded.
- A Git diff/status review was unavailable in this environment; source snapshots and automated checks were retained. No commit, push, merge, deployment, or configured-user-database migration was performed.

## Remaining risks and limits

- Local Hybrid evaluation and thresholds are development-only, not production acceptance. Its multi-label exact set accuracy is 0%; on the uncertain synthetic subset, Local Hybrid made 11 definitive assertions among 30 records. The UI must remain constrained to explicitly acknowledged synthetic data.
- Model and pinned runtime distributions total about 667 MB; measured peak working set was about 474 MB. Setup is explicit and inference is offline.
- PP-016/PP-017, OpenAI evaluation requirements, held-out evaluation, detection/alert calibration and activation, incidents, notifications, and email remain outside the milestone and gated as before.
- Do not mark PP-070 or this milestone complete until the manual browser checklist is actually performed and recorded. No other approval or specification deviation is outstanding.

## Reproduction commands

- Per-ticket automated checks: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-067`, then `PP-068`, `PP-069`, and `PP-070`.
- Local setup and application commands: [LOCAL_HYBRID_SETUP.md](../../LOCAL_HYBRID_SETUP.md).
- Manual visual checks: [LOCAL_HYBRID_MANUAL_ACCEPTANCE.md](../../LOCAL_HYBRID_MANUAL_ACCEPTANCE.md).
