import csv
import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID, provision_demo_taxonomy
from productpulse.classification_worker import classification_registration
from productpulse.local_hybrid_classifier import SemanticCandidate, Thresholds, classify_hybrid, load_reference_library
from productpulse.models import (
    BackgroundJob,
    Batch,
    Classification,
    ClassificationLabel,
    Feedback,
    IngestionJob,
    Product,
    SourceCoverage,
    Supplier,
)
from productpulse.worker_runtime import WorkerRuntime
from test_ingestion_confirmation import PASSWORD, _app, _login


ROOT = Path(__file__).resolve().parents[1]
SAMPLE_DIRECTORY = ROOT / "data" / "local-hybrid-samples-v1"
TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1"


def _ready_runtime(_settings):
    version, examples = load_reference_library()
    return version, examples, Thresholds("test-only-e2e-threshold-v1", 0.7, 0.1)


class SampleRuntime:
    ruleset_version = "local-hybrid-rules-v1"
    reference_version = "apparel-reference-library-v2"
    thresholds = type("Threshold", (), {"version": "test-only-e2e-threshold-v1"})()
    examples = load_reference_library()[1]

    def classify_many(self, texts, issue_to_taxonomy):
        decisions = []
        for source in texts:
            if "dark mark" in source:
                candidate = SemanticCandidate("MATCH", "appearance_defect", "dark mark")
            elif "box was caved in" in source:
                candidate = SemanticCandidate("MATCH", "packaging_damage", "box was caved in")
            else:
                candidate = SemanticCandidate("BELOW_THRESHOLD")
            decisions.append(classify_hybrid(source, issue_to_taxonomy=issue_to_taxonomy, semantic_match=lambda _text, value=candidate: value))
        return tuple(decisions)


def _upload_preview(client: TestClient, csrf: str, kind: str, file_name: str) -> dict:
    content = (SAMPLE_DIRECTORY / file_name).read_bytes()
    headers = next(csv.reader([content.decode("utf-8").splitlines()[0]]))
    mappings = [
        {"source_column_index": index, "source_header": header, "target_field": header}
        for index, header in enumerate(headers)
    ]
    response = client.post(
        "/admin/ingestion/previews",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"pp070-preview-{kind.lower()}"},
        files={
            "upload_kind": (None, kind),
            "column_mappings": (None, json.dumps(mappings), "application/json"),
            "file": (file_name, content, "text/csv"),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _confirm_and_process(client: TestClient, csrf: str, preview: dict, kind: str, worker: WorkerRuntime) -> dict:
    response = client.post(
        f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"pp070-confirm-{kind.lower()}"},
        json={
            "verified_sha256": preview["verified_sha256"],
            "processing_mode": "LOCAL_HYBRID",
            "synthetic_data_acknowledged": True,
        },
    )
    assert response.status_code == 202, response.text
    assert response.json()["counts"]["persisted_feedback"] == 12
    assert worker.run_once() is True
    assert worker.run_once() is False
    return response.json()


def test_reviews_only_and_returns_only_complete_end_to_end_with_isolated_provider(tmp_path, monkeypatch):
    app, engine, settings = _app(tmp_path)
    provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z")
    monkeypatch.setattr("productpulse.ingestion_confirmation.assert_runtime_configuration", _ready_runtime)
    monkeypatch.setattr("productpulse.hybrid_worker.load_runtime", lambda _settings: SampleRuntime())
    worker = WorkerRuntime(
        engine,
        handlers={"CLASSIFICATION": classification_registration(engine, settings)},
        worker_id="pp070-local-hybrid-e2e",
    )
    try:
        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            review_preview = _upload_preview(client, csrf, "REVIEWS", "reviews-v2.csv")
            assert review_preview["counts"]["accepted_rows"] == 12
            with Session(engine) as db:
                assert db.scalar(select(func.count()).select_from(Product)) == 0
                assert db.scalar(select(func.count()).select_from(Supplier)) == 0
                assert db.scalar(select(func.count()).select_from(Batch)) == 0
                assert db.scalar(select(func.count()).select_from(Feedback)) == 0
            review_job = _confirm_and_process(client, csrf, review_preview, "REVIEWS", worker)

            returns_preview = _upload_preview(client, csrf, "RETURNS", "returns-v2.csv")
            assert returns_preview["counts"]["accepted_rows"] == 12
            return_job = _confirm_and_process(client, csrf, returns_preview, "RETURNS", worker)

            listed = client.get(f"/feedback?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}&page_size=100&sort_by=source_record_id")
            assert listed.status_code == 200, listed.text
            items = listed.json()["items"]
            assert len(items) == 24
            assert {item["classification"]["classifier_provider"] for item in items} == {"LOCAL_HYBRID"}
            detail = next(item for item in items if item["source_record_id"] == "PPH-R-010")
            source_detail = client.get(f"/feedback/{detail['feedback_id']}?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}")
            assert source_detail.status_code == 200
            assert source_detail.json()["source_record_id"] == "PPH-R-010"
            assert source_detail.json()["classification"]["local_reference_library_version"] == "apparel-reference-library-v2"
            assert source_detail.json()["classification"]["evidence_excerpt"] == "dark mark"
            assert source_detail.json()["classification"]["evidence_excerpt"] in source_detail.json()["feedback_text"]

            summary = client.get(f"/dashboard/summary?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}")
            assert summary.status_code == 200, summary.text
            assert summary.json()["applied_filters"]["classifier_provider"] == "LOCAL_HYBRID"
            assert summary.json()["freshness"]["last_successful_import_at"] is not None
            assert summary.json()["kpis"]["return_records"]["value"] == 12

            products = client.get(f"/products?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}&page_size=100")
            assert products.status_code == 200, products.text
            assert all(item["classifier_provider"] == "LOCAL_HYBRID" for item in products.json()["items"])
            product = client.get(f"/products/PULSE-OUTER-01?classifier_provider=LOCAL_HYBRID&taxonomy_version_id={TAXONOMY_VERSION_ID}")
            assert product.status_code == 200, product.text
            assert product.json()["product"]["product_id"] == "PULSE-OUTER-01"

            business_csrf = _login(client, "business@example.test")
            denied = client.post(
                "/admin/ingestion/previews",
                headers={"X-CSRF-Token": business_csrf, "Idempotency-Key": "pp070-business-denied"},
                files={"upload_kind": (None, "REVIEWS"), "column_mappings": (None, "[]"), "file": ("empty.csv", b"review_id\r\n", "text/csv")},
            )
            assert denied.status_code == 403

        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(Feedback)) == 24
            assert db.scalar(select(func.count()).select_from(Product)) == 2
            assert db.scalar(select(func.count()).select_from(Supplier)) == 1
            assert db.scalar(select(func.count()).select_from(Batch)) == 3
            jobs = db.scalars(select(IngestionJob).order_by(IngestionJob.job_id)).all()
            assert {job.processing_mode for job in jobs} == {"LOCAL_HYBRID"}
            assert all(job.synthetic_data_acknowledged is True for job in jobs)
            assert {job.job_id for job in jobs} == {review_job["job_id"], return_job["job_id"]}
            attempts = db.scalars(select(Classification)).all()
            assert len(attempts) == 24
            assert {attempt.classifier_provider for attempt in attempts} == {"LOCAL_HYBRID"}
            assert all(attempt.input_tokens is None and attempt.output_tokens is None and attempt.estimated_cost_micro_usd is None for attempt in attempts)
            assert all(attempt.evidence_excerpt in db.get(Feedback, attempt.feedback_id).feedback_text for attempt in attempts if attempt.evidence_excerpt)
            labels = db.scalars(select(ClassificationLabel)).all()
            assert all(label.label_role == "PRIMARY" for label in labels)
            assert db.scalar(select(func.count()).select_from(SourceCoverage)) == 0
            assert db.scalar(select(func.count()).select_from(BackgroundJob).where(BackgroundJob.job_type == "DETECTION")) == 0
    finally:
        engine.dispose()
