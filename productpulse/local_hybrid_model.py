"""Pinned local model artifact verification for the opt-in LOCAL_HYBRID path."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
from typing import Literal


MODEL_ID = "sentence-transformers/all-MiniLM-L6-v2"
MODEL_REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
MODEL_FILE_SHA256 = "53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db"
MODEL_FILENAME = "model.safetensors"
MODEL_MANIFEST_FILENAME = "productpulse-model-manifest.json"
REQUIRED_MODEL_FILES = (
    "1_Pooling/config.json",
    "config.json",
    "config_sentence_transformers.json",
    "model.safetensors",
    "modules.json",
    "sentence_bert_config.json",
    "special_tokens_map.json",
    "tokenizer.json",
    "tokenizer_config.json",
    "vocab.txt",
)


@dataclass(frozen=True)
class ModelArtifactState:
    state: Literal["READY", "SETUP_REQUIRED", "INVALID", "UNKNOWN"]
    revision: str | None


class ModelArtifactError(RuntimeError):
    """A configured local artifact does not match its pinned manifest."""


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as artifact:
        for chunk in iter(lambda: artifact.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_model_directory(directory: Path | None) -> ModelArtifactState:
    if directory is None:
        return ModelArtifactState("SETUP_REQUIRED", None)
    try:
        if not directory.exists():
            return ModelArtifactState("SETUP_REQUIRED", None)
        if directory.is_symlink() or not directory.is_dir():
            return ModelArtifactState("INVALID", None)
        manifest_path = directory / MODEL_MANIFEST_FILENAME
        if manifest_path.is_symlink() or not manifest_path.is_file():
            return ModelArtifactState("INVALID", None)
        for relative in REQUIRED_MODEL_FILES:
            artifact = directory / relative
            if artifact.is_symlink() or not artifact.is_file():
                return ModelArtifactState("INVALID", None)
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        expected = {
            "model_id": MODEL_ID,
            "revision": MODEL_REVISION,
            "model_filename": MODEL_FILENAME,
            "model_sha256": MODEL_FILE_SHA256,
            "required_files": list(REQUIRED_MODEL_FILES),
        }
        if manifest != expected or _sha256_file(directory / MODEL_FILENAME) != MODEL_FILE_SHA256:
            return ModelArtifactState("INVALID", None)
        return ModelArtifactState("READY", MODEL_REVISION)
    except (OSError, UnicodeError, ValueError, TypeError):
        return ModelArtifactState("INVALID", None)


def write_model_manifest(directory: Path) -> None:
    manifest = {
        "model_id": MODEL_ID,
        "revision": MODEL_REVISION,
        "model_filename": MODEL_FILENAME,
        "model_sha256": MODEL_FILE_SHA256,
        "required_files": list(REQUIRED_MODEL_FILES),
    }
    target = directory / MODEL_MANIFEST_FILENAME
    target.write_text(json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
