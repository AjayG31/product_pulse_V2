from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import provision_demo_taxonomy
from productpulse.local_hybrid_classifier import Thresholds, load_reference_library
from productpulse.models import AuditEvent, BackgroundJob, Feedback, IngestionJob, SourceCoverage
from test_ingestion_confirmation import _app, _create_preview_with_csrf, _login, _row


def _ready_runtime(_settings):
    reference_version, examples = load_reference_library()
    return reference_version, examples, Thresholds("test-only-threshold-v1", 0.7, 0.1)


def _hybrid_confirm(client, csrf, preview, key, *, acknowledge=True):
    body = {"verified_sha256": preview["verified_sha256"], "processing_mode": "LOCAL_HYBRID"}
    if acknowledge is not None:
        body["synthetic_data_acknowledged"] = acknowledge
    return client.post(
        f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": key},
        json=body,
    )


def test_hybrid_confirmation_requires_ack_and_records_admin_job_provenance(tmp_path, monkeypatch):
    app, engine, _settings = _app(tmp_path)
    provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z")
    monkeypatch.setattr("productpulse.ingestion_confirmation.assert_runtime_configuration", _ready_runtime)
    try:
        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            preview = _create_preview_with_csrf(client, csrf, [_row("hybrid-r1", "hybrid-p1", text_value="The zipper jammed and will not close.")])

            missing = _hybrid_confirm(client, csrf, preview, "hybrid-missing-ack", acknowledge=None)
            assert missing.status_code == 422
            assert missing.json()["code"] == "SYNTHETIC_DATA_ACKNOWLEDGEMENT_REQUIRED"
            false_ack = _hybrid_confirm(client, csrf, preview, "hybrid-false-ack", acknowledge=False)
            assert false_ack.status_code == 422
            assert false_ack.json()["code"] == "SYNTHETIC_DATA_ACKNOWLEDGEMENT_REQUIRED"

            confirmed = _hybrid_confirm(client, csrf, preview, "hybrid-confirm-001")
            assert confirmed.status_code == 202, confirmed.text
            response = confirmed.json()
            assert response["processing_mode"] == "LOCAL_HYBRID"
            assert response["synthetic_data_acknowledged"] is True
            listed = client.get("/admin/ingestion/jobs?page=1&page_size=50")
            assert listed.status_code == 200
            assert listed.json()["items"][0]["synthetic_data_acknowledged"] is True
            replay = _hybrid_confirm(client, csrf, preview, "hybrid-confirm-001")
            assert replay.status_code == 202 and replay.json() == response

            other_preview = _create_preview_with_csrf(client, csrf, [_row("hybrid-r2", "hybrid-p2")])
            disallowed = client.post(
                f"/admin/ingestion/previews/{other_preview['preview_id']}/confirm",
                headers={"X-CSRF-Token": csrf, "Idempotency-Key": "ack-other-mode"},
                json={
                    "verified_sha256": other_preview["verified_sha256"],
                    "processing_mode": "HISTORICAL_BATCH",
                    "synthetic_data_acknowledged": True,
                },
            )
            assert disallowed.status_code == 422
            assert disallowed.json()["code"] == "SYNTHETIC_DATA_ACKNOWLEDGEMENT_NOT_ALLOWED"

        with Session(engine) as db:
            jobs = db.scalars(select(IngestionJob)).all()
            assert len(jobs) == 1
            assert jobs[0].processing_mode == "LOCAL_HYBRID"
            assert jobs[0].synthetic_data_acknowledged is True
            assert db.scalar(select(func.count()).select_from(Feedback)) == 1
            assert db.scalar(select(func.count()).select_from(BackgroundJob)) == 1
            assert db.scalar(select(func.count()).select_from(SourceCoverage)) == 0
            audit = db.scalar(select(AuditEvent).where(
                AuditEvent.action == "LOCAL_HYBRID_SYNTHETIC_DATA_ACKNOWLEDGED",
                AuditEvent.resource_id == jobs[0].job_id,
            ))
            assert audit is not None
            assert audit.actor_user_id == "usr_admin_confirm"
            assert audit.after_state_text == '{"processing_mode":"LOCAL_HYBRID","synthetic_data_acknowledged":true}'
    finally:
        engine.dispose()


def test_hybrid_confirmation_fails_closed_without_runtime_or_taxonomy_and_business_cannot_confirm(tmp_path, monkeypatch):
    app, engine, _settings = _app(tmp_path)
    try:
        with TestClient(app, base_url="https://testserver") as admin, TestClient(app, base_url="https://testserver") as business:
            admin_csrf = _login(admin)
            preview = _create_preview_with_csrf(admin, admin_csrf, [_row("hybrid-r1", "hybrid-p1")])
            unavailable = _hybrid_confirm(admin, admin_csrf, preview, "hybrid-no-runtime")
            assert unavailable.status_code == 503
            assert unavailable.json()["code"] == "LOCAL_HYBRID_NOT_READY"

            business_csrf = _login(business, "business@example.test")
            denied = _hybrid_confirm(business, business_csrf, preview, "hybrid-business-confirm")
            assert denied.status_code == 403
            assert denied.json()["code"] == "FORBIDDEN"

        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(IngestionJob)) == 0
            assert db.scalar(select(func.count()).select_from(Feedback)) == 0
            assert db.scalar(select(func.count()).select_from(BackgroundJob)) == 0
    finally:
        engine.dispose()


def test_readiness_is_authenticated_coarse_and_safe_for_business_users(tmp_path):
    app, engine, _settings = _app(tmp_path)
    try:
        with TestClient(app, base_url="https://testserver") as anonymous:
            assert anonymous.get("/readiness").status_code == 401
        with TestClient(app, base_url="https://testserver") as business:
            _login(business, "business@example.test")
            response = business.get("/readiness")
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-store"
            body = response.json()
            assert body["local_hybrid_model_state"] == "SETUP_REQUIRED"
            assert body["local_hybrid_model_revision"] is None
            assert body["detection"] == {"activation_state": "INACTIVE", "coverage_state": "UNKNOWN"}
            assert body["notifications"]["automatic_activation_state"] == "INACTIVE"
            assert "model_directory" not in response.text
            assert str(_settings.data_dir) not in response.text
    finally:
        engine.dispose()
