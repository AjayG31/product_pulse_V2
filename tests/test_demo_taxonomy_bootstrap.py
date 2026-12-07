from hashlib import sha256
import json

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import productpulse.bootstrap_demo_taxonomy as bootstrap
import productpulse.demo_fixture as demo_fixture
from productpulse.models import TaxonomyVersion, TaxonomyVersionApproval
from test_demo_ingestion import demo_app


def test_approved_demo_taxonomy_bootstrap_is_digest_bound_and_idempotent(demo_app):
    _app, engine = demo_app

    assert bootstrap.provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z") is True
    assert bootstrap.provision_demo_taxonomy(engine, now="2026-12-07T00:00:01.000Z") is False

    expected_content, expected_digest = bootstrap.approved_taxonomy_content()
    with Session(engine) as db:
        version = db.get(TaxonomyVersion, bootstrap.TAXONOMY_VERSION_ID)
        approval = db.get(TaxonomyVersionApproval, expected_digest)
        assert version is not None and version.state == "ACTIVE"
        assert version.content_sha256 == expected_digest
        assert approval is not None
        assert approval.approval_reference == bootstrap.APPROVAL_REFERENCE
        assert approval.approved_at == bootstrap.APPROVED_AT
        assert db.scalar(select(func.count()).select_from(TaxonomyVersion)) == 1
        assert len(expected_content["categories"]) == 9


def test_demo_taxonomy_bootstrap_refuses_changed_manifest_file_and_conflicting_active_version(demo_app, tmp_path, monkeypatch):
    _app, engine = demo_app
    modified_seed = tmp_path / "modified-taxonomy.json"
    modified_seed.write_text('{"categories": []}', encoding="utf-8")
    monkeypatch.setattr(bootstrap, "TAXONOMY_PATH", modified_seed)
    with pytest.raises(RuntimeError, match="failed its digest check"):
        bootstrap.provision_demo_taxonomy(engine)
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(TaxonomyVersion)) == 0

    monkeypatch.undo()
    with Session(engine) as db:
        db.add(TaxonomyVersion(
            taxonomy_version_id="tax_conflicting_active",
            version_label="conflicting active taxonomy",
            content_sha256=sha256(b"conflicting active taxonomy").hexdigest(),
            state="ACTIVE",
            created_by="usr_demo_admin",
            created_at="2026-12-07T00:00:00.000Z",
            activated_at="2026-12-07T00:00:00.000Z",
            retired_at=None,
        ))
        db.commit()
    with pytest.raises(RuntimeError, match="conflicting active taxonomy"):
        bootstrap.provision_demo_taxonomy(engine)
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(TaxonomyVersion)) == 1
        assert db.get(TaxonomyVersion, bootstrap.TAXONOMY_VERSION_ID) is None


def test_demo_fixture_manifest_digest_and_scope_are_pinned(tmp_path, monkeypatch):
    modified_manifest = tmp_path / "modified-manifest.json"
    manifest = json.loads((demo_fixture.DEMO_FIXTURE_DIR / "manifest.json").read_text(encoding="utf-8"))
    manifest["files"]["reviews.csv"] = "0" * 64
    modified_manifest.write_text(json.dumps(manifest), encoding="utf-8")
    monkeypatch.setattr(demo_fixture, "MANIFEST_PATH", modified_manifest)

    with pytest.raises(demo_fixture.DemoFixtureError, match="manifest file changed"):
        demo_fixture.load_demo_manifest()
