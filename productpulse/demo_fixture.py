"""Hash allow-list for the packaged, synthetic-only leadership demo fixture."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
DEMO_FIXTURE_DIR = REPOSITORY_ROOT / "data" / "leadership-demo-2026-12-07"
MANIFEST_PATH = DEMO_FIXTURE_DIR / "manifest.json"
TAXONOMY_PATH = REPOSITORY_ROOT / "tests" / "fixtures" / "apparel_taxonomy.json"
APPROVED_TAXONOMY_SHA256 = "d09d0491f036f99020940ab61f64dbaa59d443c9809ba8ae45daa5b9a4524280"
APPROVED_DEMO_MANIFEST_SHA256 = "50a402deeb444f200f1613f04248cb08b9c4ee7ca6c64d06ad6f47408d7818bd"
DEMO_RULESET_VERSION = "local-apparel-keywords-v1"
DEMO_TAXONOMY_VERSION_LABEL = "Synthetic apparel taxonomy review v1"


class DemoFixtureError(ValueError):
    """The packaged Demo Mode fixture is missing or no longer approved."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as content:
        for block in iter(lambda: content.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def load_demo_manifest() -> tuple[dict[str, Any], str]:
    try:
        raw = MANIFEST_PATH.read_bytes()
        manifest = json.loads(raw)
    except (OSError, json.JSONDecodeError) as error:
        raise DemoFixtureError("The approved Demo Mode manifest is unavailable.") from error
    if not isinstance(manifest, dict) or manifest.get("synthetic_only") is not True:
        raise DemoFixtureError("The approved Demo Mode manifest is invalid.")
    if manifest.get("manifest_version") != "productpulse-leadership-demo-v1":
        raise DemoFixtureError("The approved Demo Mode manifest version changed.")
    manifest_sha256 = hashlib.sha256(raw).hexdigest()
    if manifest_sha256 != APPROVED_DEMO_MANIFEST_SHA256:
        raise DemoFixtureError("The approved Demo Mode manifest file changed.")
    taxonomy = manifest.get("taxonomy_manifest")
    if not isinstance(taxonomy, dict) or taxonomy.get("path") != "tests/fixtures/apparel_taxonomy.json":
        raise DemoFixtureError("The approved Demo Mode taxonomy reference is invalid.")
    if taxonomy.get("sha256") != APPROVED_TAXONOMY_SHA256:
        raise DemoFixtureError("The approved Demo Mode taxonomy digest changed.")
    if sha256_file(TAXONOMY_PATH) != APPROVED_TAXONOMY_SHA256:
        raise DemoFixtureError("The approved Demo Mode taxonomy file changed.")
    files = manifest.get("files")
    required = {"product-reference.csv", "supplier-reference.csv", "batch-reference.csv", "reviews.csv"}
    if not isinstance(files, dict) or not required.issubset(files):
        raise DemoFixtureError("The approved Demo Mode file list is invalid.")
    if any(not isinstance(files[name], str) or len(files[name]) != 64 for name in required):
        raise DemoFixtureError("The approved Demo Mode file digests are invalid.")
    coverage = manifest.get("complete_event_coverage")
    approved_scope = {"product_id": "P1001", "supplier_id": "SUP01", "batch_id": "B101"}
    if (
        manifest.get("evaluation_instant_utc") != "2026-12-07T00:00:00Z"
        or not isinstance(coverage, list)
        or len(coverage) != 1
        or coverage[0] != {
            "source_type": "REVIEW",
            "scope": approved_scope,
            "start_utc_inclusive": "2026-11-02T00:00:00Z",
            "end_utc_exclusive": "2026-12-07T00:00:00Z",
            "completeness": "COMPLETE",
            "evidence": "This exact packaged synthetic fixture is the complete source for this isolated demo scope and interval; completeness is not inferred from row density.",
        }
    ):
        raise DemoFixtureError("The approved Demo Mode coverage declaration changed.")
    return manifest, manifest_sha256


def expected_fixture_hash(upload_kind: str) -> str:
    manifest, _ = load_demo_manifest()
    names = {
        "PRODUCT_REFERENCE": "product-reference.csv",
        "SUPPLIER_REFERENCE": "supplier-reference.csv",
        "BATCH_REFERENCE": "batch-reference.csv",
        "REVIEWS": "reviews.csv",
    }
    name = names.get(upload_kind)
    if name is None:
        raise DemoFixtureError("This upload type is not part of the approved Demo Mode fixture.")
    return manifest["files"][name]


def local_demo_eligible(upload_kind: str, verified_sha256: str) -> bool:
    if upload_kind != "REVIEWS":
        return False
    try:
        return verified_sha256 == expected_fixture_hash(upload_kind)
    except DemoFixtureError:
        return False


def assert_demo_review_hash(upload_kind: str, verified_sha256: str) -> tuple[dict[str, Any], str]:
    manifest, manifest_sha256 = load_demo_manifest()
    if upload_kind != "REVIEWS" or verified_sha256 != manifest["files"]["reviews.csv"]:
        raise DemoFixtureError("LOCAL_DEMO is available only for the approved synthetic reviews fixture.")
    return manifest, manifest_sha256
