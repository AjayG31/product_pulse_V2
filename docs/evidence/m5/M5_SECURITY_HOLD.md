# M5 security hold

**4 December 2026 · PP-038 paused · PP-039 waits for PP-038**

Static review of the in-progress draft API found that its authorization decision can precede the SQLite write transaction. The existing authentication dependency reads the current session and account, then commits to record session activity. The draft command opens a separate transaction and uses the earlier decision. A session revocation or relevant account change committed before that transaction can therefore leave the draft write authorized by stale state. This conflicts with Security §13, which requires a mutation-time recheck. No exploit was attempted. [Security requirement](../../SECURITY.md#L175) · [Authentication dependency](../../../productpulse/auth_api.py#L150) · [Draft write](../../../productpulse/taxonomy_api.py#L268)

Proposed remediation pending Product Owner direction: re-read and validate the current authenticated session and Admin account inside the taxonomy write transaction before any protected write. The guard should preserve the existing session expiry, revocation, account, role, password-change and CSRF requirements. Add regression tests for an intervening session or account change and confirm denial leaves no protected draft, command result or success audit. PP-039 should use the same guard once PP-038 has passed its acceptance checks.

The Product Owner authorized this remediation and its regression tests on 4 December 2026. PP-038 resumed under that direction. PP-039 remains behind the PP-038 acceptance gate, and M5 closure requires a passing full backend regression including worker startup.

PP-038 implementation was interrupted as soon as the finding was reported. Changes in the working tree are in progress and acceptance checks have not passed. PP-039 implementation has not started. The M5 full backend regression and completion remain pending. [Authorized milestone scope](M5_IMPLEMENTATION_BRIEF.md) · [PP-038](../../../tickets/PP-038.md) · [PP-039](../../../tickets/PP-039.md)

## Worker-start baseline qualification

Before the PP-038 application changes, the existing worker-start test timed out at its unchanged ten-second limit in the checkout. The same test also timed out against a separate C: archive of ProductPulse `88e196f`, using local CPython 3.12.16, uv 0.13.9, the same lock, and normal child-process execution. The archive test file matched the checkout at SHA-256 `E15CD28EE9CE1E8BE8D50D133AB9B05025A8BE83DBA810FAA71925D4AB78F67C`.

The isolated command used `uv run --directory <C-baseline> --locked --offline --no-python-downloads pytest` with the original `test_worker_entry_uses_configured_database_without_provider_key` node selected and a separate temporary database. It reported **1 failed** in 33.11 seconds with `subprocess.TimeoutExpired`. An earlier direct one-shot smoke exited successfully in 16.76 seconds. That diagnostic does not replace a passing test. The full backend regression with the unchanged worker check remains required before M5 completion. [Worker test](../../../tests/test_worker_entry.py) · [Earlier diagnostics](POST_M4_REVIEW_AND_M5_BRIEF.md#7-fresh-local-verification)

A follow-up on the same archive measured an uninstrumented worker child exit at 11.089 seconds after process creation. The profiled run attributed 7.918 seconds to importing FastAPI through the reconciliation module's audit import. After local bytecode preparation, the unchanged pytest node still timed out at ten seconds. These observations predate M5 application code and do not satisfy the final backend gate. [Worker import](../../../productpulse/worker.py#L10) · [Reconciliation audit import](../../../productpulse/linkage_reconciliation.py#L14) · [FastAPI import](../../../productpulse/api_common.py#L6)
