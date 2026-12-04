# ProductPulse M5 verification report

**4 December 2026 · M5 complete · PP-038 → PP-039**

The Product Owner authorized the bounded milestone and separately authorized the transaction-time authorization guard and regression tests. PP-038 passed before PP-039 began. The final source fingerprint was `d1a67f5ada88fbadf43bf6f9d7e8958e9b450fccbb9e0f542d13dc6f732ebf92` across 97 files. The post-run fingerprint matched. [Approved brief](M5_IMPLEMENTATION_BRIEF.md) · [Security review and authorization](M5_SECURITY_HOLD.md)

## Ticket acceptance

| Ticket | Scope verified | Evidence |
|---|---|---|
| [PP-038](../../../tickets/PP-038.md) | **Done.** Admin list, detail, and immutable draft creation. The synthetic apparel registry covers canonical digests, stable identities, version-scoped reads, replay and audit, and fresh and legacy migrations. The guarded write verifies current session and account state before saving a draft or returning a stored success. Denials leave protected rows untouched. | **41 passed** in 43.66 seconds. OpenAPI lint and Bandit passed. The checkpoint fingerprint was `ad0f239378271d0982713bb1ede5cef55a730a809ac98734ddb2d55d9ffc2544` across 95 files. [PP-038 commands and exit codes](PP-038.txt) |
| [PP-039](../../../tickets/PP-039.md) | **Done.** The protected operator CLI records evidence for the exact saved valid draft. The Admin write verifies current authorization and commits activation, prior retirement, audit, and replay together. Tests cover authorization changes, missing and mismatched approval, legacy identity conflicts, replay after retirement, concurrency, restart, rollback, and absence of downstream dispatch. | **36 focused tests passed** in 56.41 seconds. OpenAPI lint and Bandit passed. The full backend suite passed **141 tests**, including worker startup. [PP-039 commands and exit codes](PP-039.txt) |

The runner used CPython 3.12.16, uv 0.13.9, Node 24.19.0, and npm 11.20.0. The transcripts retain invocations, exit codes, and specification and fixture hashes. The native pytest counts, durations, and worker result were captured from the validation terminal output. [Verification runner](../../../scripts/check.ps1) · [Synthetic apparel fixture](../../../tests/fixtures/apparel_taxonomy.json)

## Full backend regression and worker startup

The locked offline `pytest -v -p no:cacheprovider --basetemp <isolated-directory>` run collected 141 items and exited 0. Relevant terminal output follows.

```text
tests/test_worker_entry.py::test_worker_entry_uses_configured_database_without_provider_key PASSED [ 92%]
================= 141 passed, 1 warning in 134.38s (0:02:14) ==================
```

The worker test file matched the archived baseline SHA-256 `E15CD28EE9CE1E8BE8D50D133AB9B05025A8BE83DBA810FAA71925D4AB78F67C`, including its 10-second child-process timeout. Earlier baseline checks timed out on both Windows paths. The final standard suite passed with the existing worker implementation, test, and dependency pins. The sole warning was the existing Starlette/httpx TestClient deprecation. [Original worker test](../../../tests/test_worker_entry.py) · [Baseline diagnostics](M5_SECURITY_HOLD.md#worker-start-baseline-qualification) · [Final test invocation](PP-039.txt)

## Review dispositions and remaining gates

- Both taxonomy writes take the SQLite write lock and read current session and account data before protected reads or writes. Role denials are attributed to the taxonomy route. Authorization and no-protected-write tests passed. [Taxonomy API](../../../productpulse/taxonomy_api.py) · [Draft tests](../../../tests/test_taxonomy_api.py) · [Activation tests](../../../tests/test_taxonomy_activation.py)
- Draft sealing prevents later child-row appends for both fresh and migrated versions. Activation and approval provisioning recheck persisted issue identity and exact digests. Persistence failures return redacted responses and roll back. An issue code retains its assigned logical-defect identity across saved versions, including drafts. [Migration](../../../migrations/versions/20261204_pp038_taxonomy.py) · [Protected approval command](../../../productpulse/record_taxonomy_approval.py)
- The fingerprint now includes ordinary OneDrive-backed files while excluding symbolic links and junctions inside source trees. Approved process access and isolated test databases resolved the earlier pytest permission failures. [Fingerprint script](../../../scripts/source-fingerprint.ps1)
- M5 acceptance uses synthetic databases. Operational activation requires separate authorization and approval evidence for the exact real version. Admin UI, classification, detection and notification activation, deployment, and Git integration remain separately scoped.
