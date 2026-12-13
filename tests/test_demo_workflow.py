"""End-to-end acceptance for the isolated synthetic Demo Mode workflow."""

import csv
import io
import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID, provision_demo_taxonomy
from productpulse.demo_fixture import DEMO_FIXTURE_DIR
from productpulse.demo_worker import classification_registration
from productpulse.models import BackgroundJob, Classification, DetectionResult, Feedback
from productpulse.security.sessions import utc_text
from productpulse.worker_runtime import WorkerRuntime
from test_demo_ingestion import _confirm, _login, _preview, demo_app
from demo_read_support import counts, read_snapshot


DATA_DIR = DEMO_FIXTURE_DIR


def _import_reference(client: TestClient, csrf: str, kind: str, filename: str) -> str:
    content = (DATA_DIR / filename).read_bytes()
    headers = next(csv.reader(io.StringIO(content.decode("utf-8"))))
    rows = list(csv.reader(io.StringIO(content.decode("utf-8"))))[1:]
    mappings = [
        {"source_column_index": index, "source_header": header, "target_field": header}
        for index, header in enumerate(headers)
    ]
    preview_response = client.post(
        "/admin/ingestion/previews",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"reference-preview-{uuid.uuid4().hex}"},
        files={
            "upload_kind": (None, kind),
            "column_mappings": (None, json.dumps(mappings), "application/json"),
            "file": (filename, content, "text/csv"),
        },
    )
    assert preview_response.status_code == 201, preview_response.text
    preview = preview_response.json()
    assert preview["state"] == "READY"
    assert preview["counts"]["total_rows"] == len(rows)
    assert preview["counts"]["accepted_rows"] == len(rows)

    confirmed = client.post(
        f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
        headers={
            "X-CSRF-Token": csrf,
            "Origin": "https://testserver",
            "Idempotency-Key": f"reference-confirm-{uuid.uuid4().hex}",
        },
        json={"verified_sha256": preview["verified_sha256"]},
    )
    assert confirmed.status_code == 202, confirmed.text
    assert confirmed.json()["status"] == "COMPLETED"
    assert confirmed.json()["processing_mode"] is None
    return confirmed.json()["job_id"]


def test_admin_to_local_demo_results_and_read_apis_are_database_derived(demo_app):
    app, engine = demo_app
    with TestClient(app, base_url="https://testserver") as admin:
        admin_csrf = _login(admin, "demo-admin@example.test")
        reference_jobs = [
            _import_reference(admin, admin_csrf, "PRODUCT_REFERENCE", "product-reference.csv"),
            _import_reference(admin, admin_csrf, "SUPPLIER_REFERENCE", "supplier-reference.csv"),
            _import_reference(admin, admin_csrf, "BATCH_REFERENCE", "batch-reference.csv"),
        ]

        fixture = (DEMO_FIXTURE_DIR / "reviews.csv").read_bytes()
        preview = _preview(admin, admin_csrf, fixture)
        assert preview["local_demo_eligible"] is True
        assert preview["counts"]["accepted_rows"] == preview["counts"]["total_rows"]
        confirmed = _confirm(admin, admin_csrf, preview, f"demo-confirm-{uuid.uuid4().hex}")
        assert confirmed.status_code == 202, confirmed.text
        ingestion_job_id = confirmed.json()["job_id"]

    assert provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z") is True
    runtime = WorkerRuntime(
        engine,
        handlers={"CLASSIFICATION": classification_registration(engine)},
        worker_id="worker_demo_workflow_test",
    )
    assert runtime.run_once() is True

    with TestClient(app, base_url="https://testserver") as admin:
        _login(admin, "demo-admin@example.test")
        jobs = admin.get("/admin/ingestion/jobs?page=1&page_size=50")
        assert jobs.status_code == 200, jobs.text
        by_id = {job["job_id"]: job for job in jobs.json()["items"]}
        assert all(by_id[job_id]["status"] == "COMPLETED" for job_id in reference_jobs)
        assert by_id[ingestion_job_id]["status"] == "COMPLETED"

    with Session(engine) as db:
        feedback_count = db.scalar(select(func.count()).select_from(Feedback))
        classification_count = db.scalar(select(func.count()).select_from(Classification).where(
            Classification.classifier_provider == "LOCAL_DEMO",
            Classification.taxonomy_version_id == TAXONOMY_VERSION_ID,
            Classification.status == "COMPLETED",
            Classification.needs_review.is_(False),
        ))
        linked_count = db.scalar(select(func.count()).select_from(Feedback).where(Feedback.linkage_status == "LINKED"))
        defect_count = db.scalar(select(func.count()).select_from(Classification).where(
            Classification.classifier_provider == "LOCAL_DEMO",
            Classification.taxonomy_version_id == TAXONOMY_VERSION_ID,
            Classification.status == "COMPLETED",
            Classification.needs_review.is_(False),
            Classification.has_defect.is_(True),
        ))
        linked_defect_count = db.scalar(select(func.count(func.distinct(Classification.feedback_id)))
            .select_from(Classification)
            .join(Feedback, Feedback.feedback_id == Classification.feedback_id)
            .where(
                Classification.classifier_provider == "LOCAL_DEMO",
                Classification.taxonomy_version_id == TAXONOMY_VERSION_ID,
                Classification.status == "COMPLETED",
                Classification.needs_review.is_(False),
                Classification.has_defect.is_(True),
                Feedback.linkage_status == "LINKED",
            ))
        assert feedback_count and classification_count
        assert linked_count == feedback_count
        assert db.scalar(select(func.count()).select_from(DetectionResult)) == 0
        assert db.scalar(select(func.count()).select_from(BackgroundJob).where(BackgroundJob.job_type == "DETECTION")) == 0

    with TestClient(app, base_url="https://testserver") as business:
        _login(business, "demo-business@example.test")
        baseline_counts = counts(engine)
        baseline_rows = read_snapshot(engine)

        params = {"taxonomy_version_id": TAXONOMY_VERSION_ID, "classifier_provider": "LOCAL_DEMO"}
        dashboard = business.get("/dashboard/summary", params=params)
        assert dashboard.status_code == 200, dashboard.text
        kpis = dashboard.json()["kpis"]
        assert kpis["feedback_records_analyzed"]["value"] == classification_count
        assert kpis["classification_coverage"]["numerator"] == classification_count
        assert kpis["classification_coverage"]["denominator"] == feedback_count
        assert kpis["unique_defect_feedback_records"]["value"] == defect_count
        assert kpis["unclassified_feedback_records"]["value"] == feedback_count - classification_count
        assert kpis["active_warnings"]["definition_status"] == "PENDING_DEFINITION"

        products = business.get("/products", params=params)
        assert products.status_code == 200, products.text
        assert len(products.json()["items"]) == 1
        assert products.json()["items"][0]["defect_feedback_count"] == linked_defect_count
        assert products.json()["items"][0]["linkage_pending_feedback_count"] == 0

        product_detail = business.get("/products/P1001", params=params)
        assert product_detail.status_code == 200, product_detail.text
        assert product_detail.json()["product"]["name"] == "Trail Jacket"
        assert product_detail.json()["product"]["category"] == "Outerwear"
        assert product_detail.json()["associations"][0]["supplier_id"] == "SUP01"
        assert product_detail.json()["associations"][0]["batch_id"] == "B101"
        assert product_detail.json()["associations"][0]["linked_feedback_count"] == linked_count

        feedback_page = business.get(
            "/feedback",
            params={"classifier_provider": "LOCAL_DEMO", "taxonomy_version_id": TAXONOMY_VERSION_ID, "linkage_status": "LINKED", "page_size": 100},
        )
        assert feedback_page.status_code == 200, feedback_page.text
        assert feedback_page.json()["page"]["total_items"] == linked_count
        assert all(item["classification"]["classifier_provider"] == "LOCAL_DEMO" for item in feedback_page.json()["items"])
        detail = business.get(
            f"/feedback/{feedback_page.json()['items'][0]['feedback_id']}",
            params={"classifier_provider": "LOCAL_DEMO", "taxonomy_version_id": TAXONOMY_VERSION_ID},
        )
        assert detail.status_code == 200, detail.text
        assert detail.json()["feedback_text"]
        assert detail.json()["linkage_status"] == "LINKED"
        assert detail.json()["lineage"]["record_origin"] == "CSV_UPLOAD"
        assert detail.json()["classification"]["classifier_provider"] == "LOCAL_DEMO"
        assert detail.json()["classification"]["evidence_excerpt"]

        trend = business.get(
            "/dashboard/provisional-demo-trends",
            params={
                **params,
                "as_of_utc": "2026-12-07T00:00:00Z",
                "product_id": "P1001",
                "supplier_id": "SUP01",
                "batch_id": "B101",
            },
        )
        assert trend.status_code == 200, trend.text
        trend_payload = trend.json()
        assert trend_payload["label"] == "PROVISIONAL_DEMO_TREND"
        assert trend_payload["source_coverage_state"] == "COMPLETE"
        assert trend_payload["classification_coverage_state"] == "COMPLETE"
        assert len(trend_payload["feedback_ids"]) == trend_payload["observed_defect_feedback_count"]

        openai_summary = business.get(
            "/dashboard/summary",
            params={"taxonomy_version_id": TAXONOMY_VERSION_ID, "classifier_provider": "OPENAI"},
        )
        assert openai_summary.status_code == 200, openai_summary.text
        assert openai_summary.json()["kpis"]["feedback_records_analyzed"]["value"] == 0

    assert counts(engine) == baseline_counts
    assert read_snapshot(engine) == baseline_rows
    assert baseline_counts.get("detection_results", 0) == 0
    assert baseline_counts.get("incidents", 0) == 0
    assert baseline_counts.get("notification_outbox", 0) == 0
