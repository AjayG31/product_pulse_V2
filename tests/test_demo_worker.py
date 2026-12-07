from datetime import UTC, datetime
from hashlib import sha256
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from productpulse.demo_fixture import DEMO_FIXTURE_DIR
from productpulse.bootstrap_demo_taxonomy import provision_demo_taxonomy
from productpulse.demo_worker import classification_registration
from productpulse.models import (
    BackgroundJob,
    Classification,
    ClassificationLabel,
    Feedback,
    IngestionJob,
    TaxonomyVersion,
)
from productpulse.security.sessions import utc_text
from productpulse.worker_runtime import WorkerRuntime
from test_demo_ingestion import _confirm, _login, _preview, demo_app


def test_local_demo_worker_persists_grounded_attempts_and_leaves_openai_queue_untouched(demo_app):
    app, engine = demo_app
    fixture = (DEMO_FIXTURE_DIR / "reviews.csv").read_bytes()
    with TestClient(app, base_url="https://testserver") as admin:
        csrf = _login(admin, "demo-admin@example.test")
        preview = _preview(admin, csrf, fixture)
        confirmed = _confirm(admin, csrf, preview, "worker-demo-confirm")
        assert confirmed.status_code == 202, confirmed.text
        local_job_id = confirmed.json()["job_id"]
        changed_preview = _preview(admin, csrf, fixture + b"\n")

    with Session(engine) as db:
        openai_job = IngestionJob(
            job_id="ing_openai_queued",
            preview_id=changed_preview["preview_id"],
            idempotency_key="openai-mode-queued",
            processing_mode="HISTORICAL_BATCH",
            status="QUEUED",
            total_row_count=20,
            accepted_row_count=20,
            rejected_row_count=0,
            duplicate_row_count=0,
            conflict_row_count=0,
            persisted_feedback_count=0,
            created_at=utc_text(),
            started_at=None,
            completed_at=None,
            last_error_code=None,
        )
        db.add(openai_job)
        db.flush()
        db.add(BackgroundJob(
            background_job_id="bgj_openai_queued",
            job_type="CLASSIFICATION",
            taxonomy_version_id=None,
            work_key="classification:openai-mode-queued",
            ingestion_job_id=openai_job.job_id,
            status="QUEUED",
            attempt_count=0,
            max_attempts=3,
            scheduled_at=utc_text(),
            next_attempt_at=None,
            worker_id=None,
            lease_token=None,
            lease_expires_at=None,
            provider_input_file_id=None,
            provider_batch_id=None,
            last_error_code=None,
            last_error_summary=None,
            created_at=utc_text(),
            started_at=None,
            completed_at=None,
        ))
        db.commit()

    assert provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z") is True
    runtime = WorkerRuntime(
        engine,
        handlers={"CLASSIFICATION": classification_registration(engine)},
        worker_id="worker_local_demo_test",
        clock=lambda: datetime.now(UTC),
    )
    assert runtime.run_once() is True
    assert runtime.run_once() is False

    with Session(engine) as db:
        assert db.get(IngestionJob, local_job_id).status == "COMPLETED"
        assert db.get(IngestionJob, "ing_openai_queued").status == "QUEUED"
        assert db.get(BackgroundJob, "bgj_openai_queued").status == "QUEUED"
        assert db.get(BackgroundJob, "bgj_openai_queued").attempt_count == 0
        attempts = db.scalars(select(Classification).order_by(Classification.feedback_id)).all()
        assert len(attempts) == 20
        assert {row.classifier_provider for row in attempts} == {"LOCAL_DEMO"}
        assert {row.api_path for row in attempts} == {"LOCAL_DEMO"}
        assert {row.local_ruleset_version for row in attempts} == {"local-apparel-keywords-v1"}
        assert all(row.taxonomy_version_id == "tax_local_demo_apparel_v1" for row in attempts)
        assert all(row.model_id is None and row.prompt_version is None and row.provider_request_id is None for row in attempts)
        assert all(row.input_tokens is None and row.output_tokens is None and row.estimated_cost_micro_usd is None for row in attempts)
        assert all(row.status == "COMPLETED" for row in attempts)
        assert db.scalar(select(func.count()).select_from(TaxonomyVersion).where(TaxonomyVersion.state == "ACTIVE")) == 1

        zipper = db.execute(
            select(Feedback.source_record_id, Classification.evidence_excerpt)
            .join(Classification, Classification.feedback_id == Feedback.feedback_id)
            .join(ClassificationLabel, ClassificationLabel.classification_id == Classification.classification_id)
            .where(Classification.classifier_provider == "LOCAL_DEMO", ClassificationLabel.specific_issue_code == "zipper_failure")
        ).all()
        assert len(zipper) == 6
        source_by_id = {
            row.source_record_id: row.feedback_text
            for row in db.scalars(select(Feedback).where(Feedback.source_record_id.in_([item[0] for item in zipper])))
        }
        assert all(evidence and evidence in source_by_id[source_id] for source_id, evidence in zipper)
        table_names = set(db.execute(text("SELECT name FROM sqlite_master WHERE type='table'")).scalars())
        for side_effect_table in {"detection_results", "incidents", "notification_outbox", "alert_outbox"}.intersection(table_names):
            assert db.execute(text(f'SELECT COUNT(*) FROM "{side_effect_table}"')).scalar_one() == 0

    with TestClient(app, base_url="https://testserver") as admin:
        csrf = _login(admin, "demo-admin@example.test")
        repeated = _confirm(admin, csrf, preview, "worker-demo-confirm")
        assert repeated.status_code == 202
        assert repeated.json()["job_id"] == local_job_id
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Classification)) == 20

