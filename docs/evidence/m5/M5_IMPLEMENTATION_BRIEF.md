# M5 implementation brief

**4 December 2026 · ProductPulse taxonomy draft and activation APIs**

**Implementation authorized on 4 December 2026.** The Product Owner approved PP-038 → PP-039 in order within this brief, and required a passing full backend regression including the worker-start test before M5 closure. The prior taxonomy contract approval remains the design basis. [Decision Register](../../DECISION_REGISTER.md#4-december-2026-follow-up-approval-for-pp-005-and-dai-04) · [Prior review and proposal](POST_M4_REVIEW_AND_M5_BRIEF.md)

**Execution update, 4 December 2026.** PP-038 resumed after the Product Owner authorized a transaction-time Admin recheck and regression tests. PP-039 started after PP-038 passed. [Security review and authorization](M5_SECURITY_HOLD.md)

**PP-038 checkpoint, 4 December 2026.** The final reviewed PP-038 run passed 41 tests, OpenAPI lint, and Bandit. PP-039 started after this gate. [PP-038 transcript](PP-038.txt)

**M5 completion, 4 December 2026.** PP-039 passed the focused tests, OpenAPI lint, Bandit, and the full 141-test backend regression including worker startup. [M5 verification report](M5_VERIFICATION_REPORT.md)

## Scope and order

| Order | Ticket | Readiness and implementation scope |
|---|---|---|
| 1 | [PP-038](../../../tickets/PP-038.md) | **Implementation Ready.** PP-005, PP-010 and PP-012 are complete. Implement Admin-only taxonomy list, detail and immutable draft creation. Validate and persist the canonical digest, category and issue mappings, global per-version issue-code uniqueness, stable IDs and immutable meanings. Include content-bound approval read metadata, audit and idempotency. Reuse the existing app factory, session and CSRF checks, SQLite transaction patterns and safe audit machinery. Exercise the approved nine categories and eleven initial codes through a local synthetic review fixture. |
| 2 | [PP-039](../../../tickets/PP-039.md) | **IR after PP-038.** PP-005 is complete. Recheck PP-038's evidence before any PP-039 work. Implement the existing Admin activation command and minimal server-side provisioning of trusted approval evidence. Verify the saved contents, recomputed digest and trusted approval before the switch. Retire the previous active version, activate the approved draft, record idempotency and append safe audit evidence atomically. Prove the workflow in isolated fixture databases. |

PP-010 and PP-012 passed their retained M1/M2 checks. PP-005 closed the within-version selection and explicit aggregation-version decisions. The 4 December approval resolves the scoped seed, Other representation and activation-attestation prerequisites. [M1 evidence](../../M1_MILESTONE_REPORT.md) · [M2 evidence](../m2/M2_MILESTONE_REPORT.md) · [PP-005](../../../tickets/PP-005.md) · [M4 security regression](../m4/M4_VERIFICATION_9c31399.md)

**Governing contracts.** PRD v1.7 F06, AC05 and §8.2. Decision Register v2.4 PP-005/DAI-04, API v1.5.5, Data Model v1.5.6, AI v1.3, UI v0.4.4 for interface compatibility only, Security v1.1 and the approved PP-007 local SQLite and verification policy. The expressly scoped Detection v1.1 clause describes downstream Other behavior. [PRD](../../PRD.md) · [API](../../API_SPEC.yaml) · [Data Model](../../DATA_MODEL.md) · [AI](../../AI_SPEC.md) · [UI](../../UI_SPEC.md) · [Security](../../SECURITY.md) · [Definition of Done](../../DEFINITION_OF_DONE.md)

### Operator approval command

The protected server-side command is `python -m productpulse.record_taxonomy_approval`. It uses the configured existing database and accepts `--taxonomy-version-id`, `--content-sha256`, `--approval-reference`, and `--approved-at` in UTC. It verifies the exact stored draft and records the supplied Product Owner evidence. For example, a digest reviewed for one draft cannot be used to record approval for a different draft. An Admin activates the reviewed draft separately through the taxonomy API. Milestone verification uses isolated synthetic records and databases.

## Ticket acceptance and evidence

| Ticket criteria | Mandatory checks |
|---|---|
| PP-038 C1–C2 | `tests/test_taxonomy_api.py` covers the normal Admin list/detail/draft flow and the reviewed apparel fixture. Assert paginated order and state filter, empty list, unknown IDs, exact schema, digest reproducibility under reordered input and change detection on semantic edits. Exercise invalid categories, duplicates across categories, wrong stable IDs and changed meanings, and manifest-to-persisted mapping. Test allowed Admin access and anonymous, Business User and CSRF denial. Confirm denied and invalid requests have no protected write or success audit. Exercise 8–200 character idempotency bounds, equivalent replay, key reuse conflicts, and audit redaction. |
| PP-038 C3–C4 | Verify fresh migration and upgrade from `pp015_reconciliation_001` with valid pre-existing data, SQLite integrity and foreign keys, and a safe migration stop on incompatible duplicate legacy codes. Preserve prior identities and exact-version reads, without inventing approval for old rows. Run existing auth, linkage and migration regression, OpenAPI lint, and Bandit. Retain the command output, criteria mapping, approved spec hashes and source fingerprint with the ticket. |
| PP-039 C1–C2 | `tests/test_taxonomy_activation.py` covers server-held approval of the exact synthetic draft, missing and mismatched approval, invalid and retired targets, denied roles and CSRF, immutable records and history, and safe audit of the switch. Exercise idempotent same-key replay including after retirement, key reuse with a changed target, concurrent calls and rollback on a persistence or audit failure. Assert one active version at most, correct prior retirement, and no classification dispatch, detection, incident or notification effects. |
| PP-039 C3–C4 | Recheck PP-038 and rerun both taxonomy suites, migrations, full locked backend suite, OpenAPI lint and Bandit at the final source fingerprint. Verify a synthetic restart/reopen retains the attestation and lifecycle. Retain the same evidence fields, failure dispositions and consolidated milestone review. |

When implementation is authorized, add these IDs to the existing PowerShell runner. The new test filenames in the matrix are planned. Run the ticket commands in order, using the approved local CPython/uv pins, existing dependencies and a unique isolated pytest directory. Use locked offline pytest and Bandit. Lint the OpenAPI file with the repository's verified Redocly command. Record dependency-advisory results separately if required for the subsequent pre-merge review. The milestone has no frontend acceptance surface. A formal pre-merge review still requires the applicable project checklist.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-038 -EvidencePath docs/evidence/m5/PP-038.txt
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-039 -EvidencePath docs/evidence/m5/PP-039.txt
```

PP-038's focused runner covers `tests/test_taxonomy_api.py`, `tests/test_migrations.py`, `tests/test_auth.py` and `tests/test_linkage_reconciliation.py`. PP-039's focused runner covers `tests/test_taxonomy_activation.py`, `tests/test_taxonomy_api.py` and `tests/test_migrations.py`, then runs the full locked backend regression. Both runners record exact commands and exit codes. Retain the source fingerprint, SHA-256 of the governing specs and any synthetic seed manifest, safe audit/test output, review disposition, and a consolidated report in this folder. Synthetic fixture approval proves the activation guard. Product Owner review of a real persisted version is a separate operational action. [Verification checklist](../../PRE_MERGE_CHECKLIST.md)

## Approval preparation checks

- The focused 4 December preflight ran locked, offline pytest against `tests/test_auth.py`, `tests/test_migrations.py` and `tests/test_database.py`. All **23 tests passed** with the existing Starlette/httpx deprecation warning. This check covers the existing auth, migration and SQLite stack for M5 preparation.
- Redocly CLI 2.82.0 lint passed for API v1.5.5 using `npm exec --offline --yes --package=@redocly/cli@2.82.0 -- redocly lint docs/API_SPEC.yaml`. The file's SHA-256 was `684A63A704AE7037F31E4FFB2839B96D663ED3F4CC33A4CD4E7D292CF12048A4`. A separate structured check verified the unchanged route inventory, the Admin/CSRF requirements, and response-only approval metadata.

## Hold points and exclusions

- The full backend will remain a required milestone check. The 4 December foundation baseline had one worker-start timeout at ten seconds, and the isolated worker smoke exited at 16.76 seconds. The frontend also had timing failures. Keep the previously accepted dependency evidence separate from this fresh baseline. If a required milestone check stays red and cannot be fixed within scope, stop affected work and report it. [Baseline and timing diagnostics](POST_M4_REVIEW_AND_M5_BRIEF.md#7-fresh-local-verification)
- Stop on any unapproved legacy-data correction, newly discovered security or authorization issue, or approved-spec change needed beyond the scoped amendment. Keep test migrations inside isolated databases. Any migration of an existing operational database requires its own authorization and the approved coordinated database/artifact backup.
- The requested scope covers backend taxonomy draft management, its schema/migrations and checks, and the reviewed activation guard. It excludes PP-040 UI, a public approval-write route, standalone retirement, real seed approval or activation, classifier work assignment or execution, model evaluation or live provider access, PP-041/043 detection drafts, detection or incident activation, notifications, deployment, and Git commit, push or merge.

