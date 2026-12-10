# LOCAL_HYBRID local setup

LOCAL_HYBRID is an optional CPU-only path for explicitly acknowledged synthetic data. Its reference examples and calibration are versioned development artifacts; the development evaluation is not a production quality claim. Inference never downloads model files. Missing model or calibration configuration keeps the mode unavailable.

## Install and prepare the pinned model

Use Python 3.12.16 and the repository-pinned `uv` version. From the repository root:

```powershell
uv sync --locked --offline --group local-hybrid
uv run --locked --offline --group local-hybrid python -m productpulse.setup_local_hybrid_model --model-dir .tools/models/pp068-all-minilm-l6-v2
```

The setup command is the only model download step. It installs `sentence-transformers/all-MiniLM-L6-v2` at revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`, verifies the `model.safetensors` SHA-256 `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db`, and writes a local manifest. The optional dependency group pins Sentence Transformers 6.3.0, Transformers 5.1.0, NumPy 2.5.5, and CPU PyTorch 2.9.1. No GPU is required.

## Configure and run

Set server-side environment variables after PP-069 has produced its versioned development calibration. Keep application data outside the repository:

```powershell
$env:PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR = (Resolve-Path .tools/models/pp068-all-minilm-l6-v2).Path
$env:PRODUCTPULSE_LOCAL_HYBRID_THRESHOLDS = (Resolve-Path productpulse/data/local_hybrid_thresholds_dev_v1.json).Path
$env:PRODUCTPULSE_DATA_DIR = Join-Path $env:LOCALAPPDATA 'ProductPulse\local-hybrid-2026-12-10'
$env:PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS = '5000'
uv run --locked --offline --group local-hybrid alembic upgrade head
uv run --locked --offline --group local-hybrid python -m productpulse.bootstrap_admin
```

Apply migrations only to a new or separately approved data directory. The approved isolated directories for the apparel taxonomy bootstrap are `%LOCALAPPDATA%\ProductPulse\leadership-demo-2026-12-07` and `%LOCALAPPDATA%\ProductPulse\local-hybrid-2026-12-10`; bootstrap resolves paths before comparison and rejects every other directory. For the Local Hybrid setup, use the second path above. The calibration file is a development threshold configuration, not an approved production gate. The provider also requires the active taxonomy to match the approved taxonomy contract. Confirmation requires Admin authorization and explicit `synthetic_data_acknowledged=true`; acknowledgement is not proof that data is synthetic. Real customer data remains prohibited. OpenAI, detection, incidents, and notifications remain outside this path.

For a fresh local-hybrid database at the approved path, provision the first Admin with the command above and run `uv run --locked --offline --group local-hybrid python -m productpulse.bootstrap_demo_taxonomy` once to install the existing approved apparel taxonomy. The bootstrap accepts the original leadership-demo directory as well. Do not run migrations or bootstrap against any other data directory or the user's existing data directory.

After creating the first Admin and separately approving the taxonomy, start the backend, worker, and frontend in separate terminals. Set the same model, threshold, data-directory, and SQLite environment variables in the backend and worker terminals:

```powershell
# Backend
uv run --locked --offline --group local-hybrid uvicorn productpulse.main:app --host 127.0.0.1 --port 8000

# Worker
uv run --locked --offline --group local-hybrid python -m productpulse.worker

# Frontend (repository root; Node.js/npm requirements are in README.md)
npm run dev -- --host localhost --port 5173 --strictPort
```

To reproduce PP-069's development-only threshold calibration and comparison, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-069`. It requires the model to have been explicitly set up above, runs offline on the checked-in synthetic development fixture, and writes the versioned threshold file and `docs/LOCAL_HYBRID_EVALUATION.md`.

For the exact checks and browser steps, see `docs/evidence/local_hybrid/PP-068.txt`, `docs/evidence/local_hybrid/PP-069.txt`, `docs/evidence/local_hybrid/PP-070.txt`, and [the PP-070 manual acceptance checklist](LOCAL_HYBRID_MANUAL_ACCEPTANCE.md).
