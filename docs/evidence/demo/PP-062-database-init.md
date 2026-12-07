# PP-062 approved database initialization

- **Target:** `%LOCALAPPDATA%\ProductPulse\leadership-demo-2026-12-07`
- **Freshness guard:** The path was absent immediately before initialization. A later guard would throw and stop if it existed; no reset, overwrite, downgrade, or delete was used.
- **Migration command:** `& .\.tools\bin\uv.exe run --locked --offline alembic upgrade head`
- **Result:** `pp062_local_demo_001 (head)`
- **Admin bootstrap:** Existing protected command provisioned `demo-admin@example.test`; the password was entered with hidden input and is not stored in this evidence.
- **Taxonomy bootstrap:** `& .\.tools\bin\uv.exe run --locked --offline python -m productpulse.bootstrap_demo_taxonomy` → approved taxonomy provisioned.
- **Read-only database verification:** `PRAGMA integrity_check` → `ok`; `PRAGMA foreign_key_check` → 0 rows; one active taxonomy; one digest approval; zero source-coverage, classification, and detection rows before demo import.
- **Detailed transcript:** [PP-062-database-init.txt](PP-062-database-init.txt)

The first migration invocation was blocked by the workspace filesystem boundary before the target directory was created. After the managed sandbox approved the already-authorized exact path, the fresh-path guard passed and the migration completed. No migration was attempted at another path.
