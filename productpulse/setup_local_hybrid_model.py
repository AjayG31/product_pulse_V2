"""Explicit, one-time setup for the pinned LOCAL_HYBRID CPU model."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile

from productpulse.local_hybrid_model import (
    MODEL_FILE_SHA256,
    MODEL_FILENAME,
    MODEL_ID,
    MODEL_REVISION,
    REQUIRED_MODEL_FILES,
    verify_model_directory,
    write_model_manifest,
)


def setup_model(model_directory: Path) -> None:
    target = model_directory.expanduser().resolve()
    if target.exists():
        raise RuntimeError("The target model directory already exists; choose a new empty path.")
    parent = target.parent
    parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{target.name}.setup-", dir=parent))
    target_created = False
    try:
        from huggingface_hub import snapshot_download

        snapshot_download(
            repo_id=MODEL_ID,
            revision=MODEL_REVISION,
            local_dir=str(staging),
            allow_patterns=list(REQUIRED_MODEL_FILES),
            local_files_only=False,
        )
        for relative in REQUIRED_MODEL_FILES:
            artifact = staging / relative
            if artifact.is_symlink() or not artifact.is_file():
                raise RuntimeError("The pinned model snapshot is incomplete.")
        digest_builder = hashlib.sha256()
        with (staging / MODEL_FILENAME).open("rb") as model_file:
            for chunk in iter(lambda: model_file.read(1024 * 1024), b""):
                digest_builder.update(chunk)
        digest = digest_builder.hexdigest()
        if digest != MODEL_FILE_SHA256:
            raise RuntimeError("The pinned model file hash does not match the approved digest.")
        write_model_manifest(staging)
        if verify_model_directory(staging).state != "READY":
            raise RuntimeError("The downloaded model failed local verification.")
        target.mkdir(parents=False, exist_ok=False)
        target_created = True
        for relative in REQUIRED_MODEL_FILES:
            source = staging / relative
            destination = target / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
        write_model_manifest(target)
        if verify_model_directory(target).state != "READY":
            raise RuntimeError("The installed model failed local verification.")
    except Exception:
        if target_created and target.exists() and target.parent == parent:
            shutil.rmtree(target)
        if staging.exists() and staging.parent == parent and staging.name.startswith(f".{target.name}.setup-"):
            shutil.rmtree(staging)
        raise
    else:
        shutil.rmtree(staging)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Download and verify the pinned local-hybrid CPU model.")
    parser.add_argument("--model-dir", required=True, type=Path, help="new directory for the verified local snapshot")
    arguments = parser.parse_args(argv)
    setup_model(arguments.model_dir)
    print(json.dumps({
        "model_id": MODEL_ID,
        "revision": MODEL_REVISION,
        "model_filename": MODEL_FILENAME,
        "model_sha256": MODEL_FILE_SHA256,
        "required_files": list(REQUIRED_MODEL_FILES),
        "state": "READY",
        "model_directory": str(arguments.model_dir.expanduser().resolve()),
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
