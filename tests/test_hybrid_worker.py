from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID, provision_demo_taxonomy
from productpulse.classification_worker import classification_registration
from productpulse.local_hybrid_classifier import SemanticCandidate, Thresholds, classify_hybrid, load_reference_library
from productpulse.models import (
    BackgroundJob,
    Classification,
    ClassificationLabel,
    Feedback,
    IngestionJob,
    SourceCoverage,
)
from productpulse.security.sessions import utc_text
from productpulse.worker_runtime import WorkerRuntime, claim_one, reconcile_expired_leases
from test_ingestion_confirmation import _app, _create_preview_with_csrf, _login, _row


def _ready_runtime(_settings):
    reference_version, examples = load_reference_library()
    return reference_version, examples, Thresholds("test-only-threshold-v1", 0.7, 0.1)


class StubHybridRuntime:
    ruleset_version = "local-hybrid-rules-v1"
    reference_version = "apparel-reference-library-v2"
    thresholds = SimpleNamespace(version="test-only-threshold-v1")
    examples = (SimpleNamespace(issue_code="zipper_failure"),)

    def classify(self, source, issue_to_taxonomy):
        return classify_hybrid(
            source,
            issue_to_taxonomy=issue_to_taxonomy,
            semantic_match=lambda _text: SemanticCandidate("BELOW_THRESHOLD"),
        )

    def classify_many(self, sources, issue_to_taxonomy):
        return tuple(self.classify(source, issue_to_taxonomy) for source in sources)


def test_durable_hybrid_worker_persists_isolated_grounded_attempts(tmp_path, monkeypatch):
    app, engine, settings = _app(tmp_path)
    provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z")
    monkeypatch.setattr("productpulse.ingestion_confirmation.assert_runtime_configuration", _ready_runtime)
    monkeypatch.setattr("productpulse.hybrid_worker.load_runtime", lambda _settings: StubHybridRuntime())
    try:
        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            preview = _create_preview_with_csrf(client, csrf, [
                _row("hybrid-zipper", "hybrid-product-1", text_value="The zipper jammed and will not close."),
                _row("hybrid-negated", "hybrid-product-2", text_value="The zipper is not broken."),
                _row("hybrid-contrast", "hybrid-product-3", text_value="It fits well, but the zipper will not close."),
                _row("hybrid-unsupported", "hybrid-product-4", text_value="I wore this twice during a trip."),
            ])
            confirmed = client.post(
                f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
                headers={"X-CSRF-Token": csrf, "Idempotency-Key": "hybrid-worker-confirm"},
                json={
                    "verified_sha256": preview["verified_sha256"],
                    "processing_mode": "LOCAL_HYBRID",
                    "synthetic_data_acknowledged": True,
                },
            )
            assert confirmed.status_code == 202, confirmed.text
            ingestion_id = confirmed.json()["job_id"]

        with Session(engine) as db:
            source = db.scalar(select(Feedback).where(Feedback.source_record_id == "hybrid-zipper"))
            assert source is not None
            zipper_feedback_id = source.feedback_id
            original_now = utc_text()
            prior_job = BackgroundJob(
                background_job_id="bgj_prior_openai",
                job_type="CLASSIFICATION",
                taxonomy_version_id=None,
                work_key="classification:prior-openai",
                ingestion_job_id=ingestion_id,
                status="COMPLETED",
                attempt_count=1,
                max_attempts=3,
                scheduled_at=original_now,
                next_attempt_at=None,
                worker_id=None,
                lease_token=None,
                lease_expires_at=None,
                provider_input_file_id=None,
                provider_batch_id=None,
                last_error_code=None,
                last_error_summary=None,
                created_at=original_now,
                started_at=original_now,
                completed_at=original_now,
            )
            db.add(prior_job)
            db.flush()
            db.add(Classification(
                classification_id="cls_openai_original",
                feedback_id=source.feedback_id,
                attempt_number=1,
                background_job_id=prior_job.background_job_id,
                taxonomy_version_id="tax_local_demo_apparel_v1",
                api_path="RESPONSES",
                classifier_provider="OPENAI",
                local_ruleset_version=None,
                model_id="gpt-test-model",
                model_revision=None,
                local_reference_library_version=None,
                local_threshold_version=None,
                prompt_version="prompt-v1",
                schema_version="pp-feedback-classification-v1",
                status="COMPLETED",
                has_defect=True,
                needs_review=False,
                severity_hint=None,
                evidence_excerpt="zipper jammed",
                provider_request_id="req-synthetic-test",
                input_tokens=12,
                output_tokens=8,
                estimated_cost_micro_usd=1,
                latency_ms=10,
                error_code=None,
                created_at=original_now,
                started_at=original_now,
                completed_at=original_now,
            ))
            db.add(ClassificationLabel(
                classification_id="cls_openai_original",
                label_role="PRIMARY",
                taxonomy_version_id="tax_local_demo_apparel_v1",
                category_code="functional_failure",
                specific_issue_code="zipper_failure",
                logical_defect_id="synthetic-ld-001",
                label_order=0,
            ))
            db.commit()

        handler = classification_registration(engine, settings)
        assert handler.eligible_processing_modes == frozenset({"LOCAL_DEMO", "LOCAL_HYBRID"})
        assert handler.safe_retry_after_abandon_processing_modes == frozenset({"LOCAL_HYBRID"})
        first_claim_time = datetime.now(UTC)
        abandoned = claim_one(
            engine,
            worker_id="hybrid-worker-abandoned",
            eligible_job_types={"CLASSIFICATION"},
            processing_modes_by_type={"CLASSIFICATION": frozenset({"LOCAL_DEMO", "LOCAL_HYBRID"})},
            now=first_claim_time,
        )
        assert abandoned is not None
        expired_at = first_claim_time + timedelta(minutes=5)
        assert reconcile_expired_leases(
            engine,
            now=expired_at,
            safe_retry_processing_modes_by_type={"CLASSIFICATION": frozenset({"LOCAL_HYBRID"})},
        ) == 1
        retry_at = expired_at + timedelta(seconds=5)
        runtime = WorkerRuntime(
            engine,
            handlers={"CLASSIFICATION": handler},
            worker_id="hybrid-worker-test",
            clock=lambda: retry_at,
        )
        assert runtime.run_once() is True
        assert runtime.run_once() is False

        with Session(engine) as db:
            ingestion = db.get(IngestionJob, ingestion_id)
            assert ingestion is not None and ingestion.status == "COMPLETED"
            assert ingestion.synthetic_data_acknowledged is True
            attempts = db.scalars(select(Classification).order_by(Classification.feedback_id, Classification.attempt_number)).all()
            original = next(row for row in attempts if row.classification_id == "cls_openai_original")
            assert original.classifier_provider == "OPENAI"
            assert original.attempt_number == 1
            hybrid_attempts = [row for row in attempts if row.classifier_provider == "LOCAL_HYBRID"]
            assert len(hybrid_attempts) == 4
            assert all(row.api_path == "LOCAL_HYBRID" for row in hybrid_attempts)
            assert all(row.model_id == "sentence-transformers/all-MiniLM-L6-v2" for row in hybrid_attempts)
            assert all(row.model_revision == "1110a243fdf4706b3f48f1d95db1a4f5529b4d41" for row in hybrid_attempts)
            assert all(row.local_ruleset_version == "local-hybrid-rules-v1" for row in hybrid_attempts)
            assert all(row.local_reference_library_version == "apparel-reference-library-v2" for row in hybrid_attempts)
            assert all(row.local_threshold_version == "test-only-threshold-v1" for row in hybrid_attempts)
            assert all(row.provider_request_id is None and row.input_tokens is None for row in hybrid_attempts)
            assert all(row.output_tokens is None and row.estimated_cost_micro_usd is None for row in hybrid_attempts)
            assert all(row.latency_ms is not None for row in hybrid_attempts)

            feedback_by_source = {row.source_record_id: row for row in db.scalars(select(Feedback))}
            hybrid_by_feedback = {row.feedback_id: row for row in hybrid_attempts}
            assert hybrid_by_feedback[feedback_by_source["hybrid-zipper"].feedback_id].status == "COMPLETED"
            assert hybrid_by_feedback[feedback_by_source["hybrid-negated"].feedback_id].status == "NEEDS_REVIEW"
            assert hybrid_by_feedback[feedback_by_source["hybrid-contrast"].feedback_id].status == "COMPLETED"
            assert hybrid_by_feedback[feedback_by_source["hybrid-unsupported"].feedback_id].status == "NEEDS_REVIEW"
            labels = db.scalars(select(ClassificationLabel).where(
                ClassificationLabel.classification_id.in_([row.classification_id for row in hybrid_attempts])
            )).all()
            assert len(labels) == 2
            assert all(label.label_role == "PRIMARY" and label.label_order == 0 for label in labels)
            source_text = {row.feedback_id: row.feedback_text for row in feedback_by_source.values()}
            assert all(row.evidence_excerpt and row.evidence_excerpt in source_text[row.feedback_id]
                       for row in hybrid_attempts if row.status == "COMPLETED")
            assert all(row.evidence_excerpt is None for row in hybrid_attempts if row.status == "NEEDS_REVIEW")
            assert db.scalar(select(func.count()).select_from(SourceCoverage)) == 0

        with TestClient(app, base_url="https://testserver") as client:
            _login(client)
            hybrid_read = client.get(f"/feedback/{zipper_feedback_id}?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}")
            openai_read = client.get(f"/feedback/{zipper_feedback_id}?classifier_provider=OPENAI&taxonomy_version_id={TAXONOMY_VERSION_ID}")
            hybrid_list = client.get(f"/feedback?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}&q=hybrid-zipper")
            openai_list = client.get(f"/feedback?classifier_provider=OPENAI&taxonomy_version_id={TAXONOMY_VERSION_ID}&q=hybrid-zipper")
            assert hybrid_read.status_code == 200, hybrid_read.text
            assert openai_read.status_code == 200, openai_read.text
            assert hybrid_read.json()["classification"]["classifier_provider"] == "LOCAL_HYBRID"
            assert hybrid_read.json()["classification"]["model_revision"] == "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
            assert hybrid_read.json()["classification"]["local_reference_library_version"] == "apparel-reference-library-v2"
            assert hybrid_read.json()["classification"]["local_threshold_version"] == "test-only-threshold-v1"
            assert openai_read.json()["classification"]["classifier_provider"] == "OPENAI"
            assert openai_read.json()["classification"]["model_revision"] is None
            assert [item["classification"]["classifier_provider"] for item in hybrid_list.json()["items"]] == ["LOCAL_HYBRID"]
            assert [item["classification"]["classifier_provider"] for item in openai_list.json()["items"]] == ["OPENAI"]

    finally:
        engine.dispose()


def test_hybrid_dispatcher_does_not_claim_openai_import_modes(tmp_path):
    _app_value, engine, settings = _app(tmp_path)
    try:
        # The provider-mode filter is shared with WorkerRuntime; this registration cannot select OpenAI import modes.
        handler = classification_registration(engine, settings)
        assert handler.eligible_processing_modes == frozenset({"LOCAL_DEMO", "LOCAL_HYBRID"})
    finally:
        engine.dispose()
