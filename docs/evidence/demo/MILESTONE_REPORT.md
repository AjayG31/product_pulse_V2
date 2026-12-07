# ProductPulse leadership demo milestone review

**Overall status: Complete for the approved local-demo milestone.** PP-062 through PP-065 and the approved PP-015/DAI-09 addendum are Done. The existing demo database was preserved. No OpenAI call, email, production detection, incident, notification, commit, push, merge, or deployment occurred.

## Ticket outcomes

| Ticket | Status | Acceptance evidence |
|---|---|---|
| PP-062 | Done | Synthetic fixture hash allowlist, deterministic LOCAL_DEMO classification/worker, provenance, taxonomy bootstrap, and migration evidence: [review](PP-062-review.md), [checks](PP-062.txt), [temporary fresh-database initialization](PP-062-database-init.md). |
| PP-063 | Done | Database-backed dashboard/product/feedback API and provisional trend checks: [review](PP-063-review.md), [checks](PP-063.txt). |
| PP-015 / DAI-09 | Done | Approved exact-ID reference-arrival reconciliation; 26 focused tests pass. No migration was needed. See [PP-015 evidence](../m3/PP-015.txt). |
| PP-064 | Done | Proxy/security, dashboard/explorer/UI and build checks pass. Product Owner actual-browser acceptance is recorded in [review](PP-064-review.md); [check transcript](PP-064.txt). The attached chat screenshots show import/job state, Feedback Explorer, six contributing records, and Product Intelligence. |
| PP-065 | Done | [Full check transcript](PP-065.txt): 163 backend tests, 24 frontend tests, TypeScript/build, OpenAPI contract, and Bandit all pass. [Ticket review and criteria mapping](../../tickets/PP-065.md). |

## PP-064 manual acceptance

On 7 December 2026, the Product Owner reports successful Admin login; LOCAL_DEMO analysis of all 20 existing reviews at 100% classification coverage; six defect-bearing records; completed product, supplier, and batch imports; automatic linkage of all 20 reviews with no duplicates; and the expected source text, classification, evidence, lineage, and product details. The contributing-feedback view showed exactly six records. The exact Product Intelligence values are listed in [PP-064 review](PP-064-review.md).

The four browser screenshots were supplied with the Product Owner's message and remain attached to this chat; they were not copied into the repository. The supplied CSV Upload screenshot predates the PP-065 progress-display fix. The new `Imported / total` behavior has automated UI coverage and passed full frontend/build checks; it was not separately re-observed in a browser. Cookie attributes and CSRF behavior are supported by automated tests; no developer-tools inspection is claimed.

## PP-065 checks, findings, and security review

Final command: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-065` — passed all required checks. The full transcript includes exact commands and source snapshot SHA-256 `e99e2e60800b51a5fe72fc5afdc172e0294deea3480366407a3259dabacc32a1`. Git revision was unavailable because `git.exe` is not present in this execution environment.

- `tests/test_demo_workflow.py` covers synthetic reference imports, the hash-eligible review import, LOCAL_DEMO worker completion, database-derived dashboard/product/feedback results, provider separation, and provisional trends. It compares API values with rows and classifications queried from its isolated temporary database and confirms no detection results, incidents, or notification outbox writes.
- Migration regression checks use temporary databases. They verify `alembic upgrade head`, foreign-key/integrity checks, existing OpenAI provenance preservation, refusal to downgrade forward-only PP-062, and first-Admin bootstrap refusal on an already populated target. The old PP-018 downgrade tests now target PP-018 directly; the PP-062 forward-only migration safety was not weakened.
- Updated stale test expectations for the PP-062 Alembic head, API_SPEC v1.5.7, required provider context, and current ProductPulse heading. No approved requirement/specification changed.
- The Admin ingestion table previously displayed `0/1` for completed reference jobs because it showed `persisted_feedback`. It now displays accepted reference rows and persisted feedback for review/return jobs under **Imported / total**. `frontend/src/App.test.tsx` verifies all three reference kinds display `1/1` in the tested completed case.
- Security review found no unresolved issue in scope. Automated checks retain backend Admin/RBAC/CSRF enforcement, Secure cookie and no-localStorage-token coverage, fixture-hash denial, redacted output, same-origin proxy, and provider/ruleset separation. Production detection and notifications remain disabled and fail-closed.

Warnings are limited to the existing Starlette/httpx deprecation notice and Vite's advisory for a bundle chunk above 500 kB. No required check was skipped or unavailable.

## Demo data and startup

The approved demo directory is `%LOCALAPPDATA%\ProductPulse\leadership-demo-2026-12-07`. It already exists and contains the manually verified demo. Do not run Alembic, database initialization/bootstrap, reset/reseed, or import the review CSV again. PP-065 migration tests used temporary directories only. The one-time fresh-path guard and initialization evidence are documented in [PP-062 database initialization](PP-062-database-init.md).

Set this environment block in each of three PowerShell windows:

```powershell
Set-Location D:\product_pulse_V2
$env:UV_CACHE_DIR = Join-Path $PWD '.tools\cache'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $PWD '.tools\python'
$env:npm_config_cache = Join-Path $PWD '.tools\npm-cache'
$env:PRODUCTPULSE_DATA_DIR = Join-Path $env:LOCALAPPDATA 'ProductPulse\leadership-demo-2026-12-07'
$env:PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS = '5000'
```

Start one service per window:

```powershell
# Backend
& .\.tools\bin\uv.exe run --locked uvicorn productpulse.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Worker
& .\.tools\bin\uv.exe run --locked python -m productpulse.worker
```

```powershell
# Frontend
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

Open `http://localhost:5173` and sign in with the existing Admin credentials. Continue using the existing database; do not reimport its 20 reviews.

## Remaining gates outside this milestone

Production DAI-06 coverage calibration, PB-05 metric definitions, OpenAI evaluation and PP-016/PP-017 remain open under their owning decisions/tickets. This demo does not activate production detection, incident creation, or notifications. These are out of scope and are not reported as passed.
