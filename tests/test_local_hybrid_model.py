import hashlib
import json
import os
from pathlib import Path

import pytest

from productpulse import local_hybrid_model, setup_local_hybrid_model
from productpulse.local_hybrid_classifier import load_runtime
from productpulse.settings import Settings


def test_explicit_setup_pins_revision_verifies_hash_and_writes_manifest(tmp_path, monkeypatch):
    import huggingface_hub

    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    monkeypatch.setenv("TRANSFORMERS_OFFLINE", "1")

    target = tmp_path / "models" / "minilm"
    target.parent.mkdir()
    model_content = b"synthetic model artifact used only by this setup test"
    digest = hashlib.sha256(model_content).hexdigest()
    monkeypatch.setattr(local_hybrid_model, "MODEL_FILE_SHA256", digest)
    monkeypatch.setattr(setup_local_hybrid_model, "MODEL_FILE_SHA256", digest)
    calls = []

    def fake_snapshot_download(**kwargs):
        calls.append(kwargs)
        directory = target.parent / Path(kwargs["local_dir"]).name
        for relative in local_hybrid_model.REQUIRED_MODEL_FILES:
            artifact = directory / relative
            artifact.parent.mkdir(parents=True, exist_ok=True)
            artifact.write_bytes(model_content if relative == "model.safetensors" else b"synthetic config")

    from pathlib import Path

    monkeypatch.setattr(huggingface_hub, "snapshot_download", fake_snapshot_download)
    setup_local_hybrid_model.setup_model(target)

    assert len(calls) == 1
    assert calls[0]["repo_id"] == local_hybrid_model.MODEL_ID
    assert calls[0]["revision"] == local_hybrid_model.MODEL_REVISION
    assert calls[0]["local_files_only"] is False
    assert calls[0]["allow_patterns"] == list(local_hybrid_model.REQUIRED_MODEL_FILES)
    assert local_hybrid_model.verify_model_directory(target).state == "READY"
    assert local_hybrid_model.verify_model_directory(target).revision == local_hybrid_model.MODEL_REVISION

    (target / "model.safetensors").write_bytes(b"changed artifact")
    assert local_hybrid_model.verify_model_directory(target).state == "INVALID"


def test_model_setup_requires_a_new_directory_and_never_downloads_implicitly(tmp_path, monkeypatch):
    import huggingface_hub

    existing = tmp_path / "existing"
    existing.mkdir()
    calls = []
    monkeypatch.setattr(huggingface_hub, "snapshot_download", lambda **kwargs: calls.append(kwargs))

    with pytest.raises(RuntimeError, match="already exists"):
        setup_local_hybrid_model.setup_model(existing)
    assert local_hybrid_model.verify_model_directory(None).state == "SETUP_REQUIRED"
    assert calls == []


def test_setup_hash_failure_removes_only_its_temporary_artifact(tmp_path, monkeypatch):
    import huggingface_hub

    target = tmp_path / "pinned-model"
    monkeypatch.setattr(setup_local_hybrid_model, "MODEL_FILE_SHA256", "0" * 64)

    def fake_snapshot_download(**kwargs):
        directory = Path(kwargs["local_dir"])
        for relative in local_hybrid_model.REQUIRED_MODEL_FILES:
            artifact = directory / relative
            artifact.parent.mkdir(parents=True, exist_ok=True)
            artifact.write_bytes(b"not-the-pinned-hash")

    from pathlib import Path

    monkeypatch.setattr(huggingface_hub, "snapshot_download", fake_snapshot_download)
    with pytest.raises(RuntimeError, match="hash does not match"):
        setup_local_hybrid_model.setup_model(target)
    assert not target.exists()
    assert list(tmp_path.iterdir()) == []


def test_explicitly_configured_pinned_model_loads_and_embeds_offline(tmp_path, monkeypatch):
    configured_model = os.environ.get("PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR")
    if not configured_model:
        pytest.skip("The real-model smoke runs only after explicit local model setup.")
    import huggingface_hub

    def fail_network(**_kwargs):
        raise AssertionError("Runtime model inference attempted a Hub download.")

    monkeypatch.setattr(huggingface_hub, "snapshot_download", fail_network)
    thresholds = tmp_path / "test-only-thresholds.json"
    thresholds.write_text(json.dumps({
        "version": "test-only-threshold-v1",
        "minimum_similarity": 0.7,
        "minimum_margin": 0.1,
    }), encoding="utf-8")
    settings = Settings(
        data_dir=tmp_path / "isolated-data",
        sqlite_busy_timeout_ms=1000,
        local_hybrid_model_dir=Path(configured_model),
        local_hybrid_thresholds=thresholds,
    )

    runtime = load_runtime(settings)
    vectors = runtime.model.encode(
        ["The zipper jammed and will not close.", "The synthetic jacket fits well."],
        convert_to_numpy=True,
        normalize_embeddings=True,
        show_progress_bar=False,
    )
    assert vectors.shape == (2, 384)
    assert runtime.np.isfinite(vectors).all()
    assert runtime.np.allclose(runtime.np.linalg.norm(vectors, axis=1), 1.0, atol=1e-5)
    assert runtime.reference_version == "apparel-reference-library-v2"
    assert runtime.thresholds.version == "test-only-threshold-v1"
