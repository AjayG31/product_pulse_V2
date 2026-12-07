# ProductPulse Demo Mode implementation brief

**Prepared:** 7 December 2026  
**Status:** Approved milestone complete; PP-062, PP-063, PP-015/DAI-09, PP-064, and PP-065 are Done
**Scope:** PP-062 -> PP-063 -> PP-064 -> PP-065, with the Product Owner-approved PP-015/DAI-09 exact-ID linkage addendum completed before PP-064 closure
**Decision source:** Product Owner directions and 7 December DAI-09 approval, recorded in `DECISION_REGISTER.md` v2.6

## Original milestone approval and current scope amendment

The original approval authorized PP-062, PP-063, PP-064, and PP-065 in that dependency order. PP-062 and PP-063 are complete. On 7 December, the Product Owner approved the bounded PP-015/DAI-09 addendum within this milestone: exact-ID linkage reconciliation after successful product, supplier, or batch reference imports, using existing linkage/audit/reconciliation contracts. PP-015/DAI-09, PP-064, and PP-065 are complete; current evidence is consolidated in [the milestone report](evidence/demo/MILESTONE_REPORT.md).

Use the existing demo directory only. Do not reset or migrate it, reimport its 20 reviews, call OpenAI, send emails, activate production detection, or perform external publication, commit, push, merge, or deployment. DAI-09 requires no schema migration.

The milestone does not complete or bypass PP-016/PP-017, change production OpenAI requirements, approve production thresholds/calibration, activate detection, define PB-05 metrics, or permit incidents/notifications in LOCAL_DEMO.

PP-063/PP-064 deliver only the synthetic LOCAL_DEMO read and UI slice. They do not close PP-019/PP-020 or satisfy the full P0 dashboard/classification scope; those tickets retain their existing dependencies and acceptance gates.

## Approved decisions recorded

- `LOCAL_DEMO` is an additive Admin-selected path for the packaged hash-verified synthetic fixture in the isolated local demo database.
- Deterministic keyword/pattern rules use the approved apparel taxonomy. Demo ruleset version: `local-apparel-keywords-v1`. The demo fixture includes explicit zipper failures; only clearly supported non-defect phrases become `NO_DEFECT`; unsupported or ambiguous text is `NEEDS_REVIEW`.
- Each result retains source identity, exact evidence excerpt, taxonomy version, provider provenance, and local ruleset version. OpenAI and local results are separately selectable and never co-aggregated.
- Dashboard and product values come from persisted feedback/classification data. Undefined PB-05 values remain null/`PENDING_DEFINITION`. Keep the 30-second and manual refresh behavior.
- A read-only trend view uses the PRD UTC 7-day versus normalized prior 28-day method only for the exact complete synthetic coverage manifest and definitive classifications. Gaps stay visible. No production severity/threshold, detection activation, incident, or notification is produced.
- Responses and Batch requirements, final AI evaluation, P0 requirements, and PP-016/PP-017 are preserved.
- DAI-09 exact-ID reference-arrival reconciliation is approved and implemented under PP-015; missing/ambiguous/conflicting links remain pending, and no LOCAL_DEMO detection, incident, or notification side effect is permitted.

The coverage declaration is restricted to the exact fixture hashes, the single `P1001 / SUP01 / B101` REVIEW scope, and `[2026-11-02T00:00:00Z, 2026-12-07T00:00:00Z)`. It is not a general DAI-06 coverage policy. Its evaluation instant is `2026-12-07T00:00:00Z`; the comparison displays stored counts and a provisional direction, never severity. The exact apparel taxonomy source is `tests/fixtures/apparel_taxonomy.json`, pinned by the Product Owner's Demo Mode decision to SHA-256 `d09d0491f036f99020940ab61f64dbaa59d443c9809ba8ae45daa5b9a4524280`. The 20 synthetic review rows contain ten baseline records and ten observed-window records, including six planted zipper complaints. Counts and ratios displayed by the app must be queried from stored records, never copied from this fixture summary.

## Existing implementation inspected during original preparation

- Existing Admin login/session/RBAC, protected first-admin bootstrap, CSV mapping/validation/preview/confirmation, ingestion job status/retry, product aggregates/routes, taxonomy draft/approval/activation APIs, and SQLite worker runtime are reused.
- `productpulse/worker.py` currently registers only reconciliation; classification work is not executed.
- `productpulse/main.py` mounts product routes but has no dashboard or feedback routers. The API spec describes the dashboard and feedback contracts.
- The Vite config currently has no backend proxy. Frontend calls already use relative paths, include credentials, and send CSRF headers for state changes. Backend sessions use the host-only Secure/HttpOnly/SameSite=Lax `__Host-` cookie.
- The existing backend checks mutation Origin against the request base URL. PP-064 must preserve the browser Host and Origin (`changeOrigin: false`) through the Vite proxy so CSRF/origin checks continue to work on the same browser origin.
- The runtime schema has no `source_coverage` model/table even though the Data Model describes it. `ingestion_jobs.processing_mode` and `classifications.api_path` constraints reject `LOCAL_DEMO`; classifications lack explicit provider/ruleset columns.
- The current `scripts/check.ps1` ticket selector does not yet include PP-062..PP-065. PP-062 adds these local selectors before the listed ticket commands are used.
- M5 PP-038/PP-039 and their recorded 141-test backend regression are complete. This proposal does not repeat M1–M5 work.

## Tickets, readiness, and checks

All ticket files are under `tickets/`. Each file names its specific acceptance tests and evidence path. The table records the original plan. Current execution results and remaining gates are in `docs/evidence/demo/MILESTONE_REPORT.md`.

| Order | Ticket / status | Dependencies | Scope | Acceptance command and evidence |
|---|---|---|---|---|
| 1 | [PP-062](../tickets/PP-062.md) - Done | PP-011, PP-014, PP-018, PP-038, PP-039 | Hash-verified LOCAL_DEMO import, local deterministic classifier, provenance, worker handler, taxonomy bootstrap and source coverage. | `scripts/check.ps1 -Ticket PP-062`; `docs/evidence/demo/PP-062.txt` |
| 2 | [PP-063](../tickets/PP-063.md) - Done | PP-015, PP-018, PP-062 | DB-backed dashboard, product and feedback APIs; explicit provider/taxonomy scope; read-only provisional trend. | `scripts/check.ps1 -Ticket PP-063`; `docs/evidence/demo/PP-063.txt` |
| 3 | [PP-015 DAI-09 addendum](../tickets/PP-015.md) - Done | PP-011, PP-014, PP-004, PP-018; Product Owner approval | Exact-ID linkage after successful reference imports; existing linkage/audit/reconciliation contracts; no schema migration. | Focused PP-015 pytest checks; `docs/evidence/m3/PP-015.txt` |
| 4 | [PP-064](../tickets/PP-064.md) - Done | PP-012, PP-014, PP-062, PP-063 | Shared five-kind upload flow, dashboard, Product Intelligence, Feedback Explorer and same-origin proxy. | `scripts/check.ps1 -Ticket PP-064`; `docs/evidence/demo/PP-064.txt`; Product Owner browser evidence in `docs/evidence/demo/PP-064-review.md` |
| 5 | [PP-065](../tickets/PP-065.md) - Done | PP-062, PP-063, PP-064 | End-to-end and security checks; no external calls; consolidated review. | `scripts/check.ps1 -Ticket PP-065`; `docs/evidence/demo/PP-065.txt`; `docs/evidence/demo/MILESTONE_REPORT.md` |

`PP-062–PP-065` acceptance checks are mapped in their ticket files to focused pytest/FastAPI TestClient tests, Vitest/React Testing Library checks, applicable migration/security checks, and the single reproducible manual UI observation where browser cookie/proxy behavior requires it. PP-065 also runs the full backend regression, frontend tests/build, and applicable local Bandit checks. No GitHub Actions or Playwright is used. Every ticket retains commands, results, revision identity, review findings, and applicable manual evidence.

### Governing specifications

| Ticket | Governing baseline |
|---|---|
| PP-015 DAI-09 | PRD v1.9 F07/Section 7.3/AC19; API_SPEC v1.5.7; DATA_MODEL v1.6.1; UI_SPEC v0.4.6; Decision Register v2.6; OPS-02 |
| PP-062 | PRD v1.9 Section 16.1; AI_SPEC v1.4; API_SPEC v1.5.7; DATA_MODEL v1.6.1; Decision Register v2.6; Architecture v1.6 |
| PP-063 | PRD v1.9 Sections 6, 9, 16.1; API_SPEC v1.5.7; DATA_MODEL v1.6.1; UI_SPEC v0.4.6; DETECTION_SPEC v1.2 scoped Section 17; Decision Register v2.6 |
| PP-064 | PRD v1.9 Sections 5-6, 16.1; UI_SPEC v0.4.6; API_SPEC v1.5.7; SECURITY v1.1; ARC-01; DAI-09 |
| PP-065 | AGENTS.md; PRD v1.9 AC02/05/08/12/16/20/21/24; API_SPEC v1.5.7; SECURITY v1.1; DETECTION_SPEC v1.2 scoped Section 17; Definition of Done |

## Migration and database safety

The existing demo database has already received the approved PP-062 migration and was bootstrapped. Do not run Alembic, reset/reseed, or overwrite it. DAI-09 reuses existing feedback linkage-event, audit, and durable reconciliation-job fields; no schema migration is required. The forward-only PP-062 migration is documented in its ticket evidence and is not part of this addendum.

## Exact local setup and run commands

Locked dependencies are already present in the workspace. Run the common environment block in each PowerShell window:

```powershell
Set-Location D:\product_pulse_V2
$env:UV_CACHE_DIR = Join-Path $PWD '.tools\cache'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $PWD '.tools\python'
$env:npm_config_cache = Join-Path $PWD '.tools\npm-cache'
$env:PRODUCTPULSE_DATA_DIR = Join-Path $env:LOCALAPPDATA 'ProductPulse\leadership-demo-2026-12-07'
$env:PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS = '5000'
```

Do not run database initialization or bootstrap commands for this already existing demo directory.

Start these in separate PowerShell windows, each with the common environment block above:

```powershell
# Backend
& .\.tools\bin\uv.exe run --locked uvicorn productpulse.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Worker
& .\.tools\bin\uv.exe run --locked python -m productpulse.worker
```

```powershell
# Frontend; Vite serves localhost:5173 and proxies API paths to 127.0.0.1:8000
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

The demo is already populated and browser-verified. Start the services against the existing directory; no fixture import or preview confirmation is required for the current demo.

## Remaining production gates outside this milestone

Production DAI-06 coverage calibration, PB-05 metric definitions, OpenAI evaluation and PP-016/PP-017 remain open under their owning decisions/tickets. Detection activation, incident creation, and notifications remain disabled. These gates are separate from the completed local-demo milestone.
