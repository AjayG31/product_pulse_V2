from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID
from productpulse.models import AuditEvent, BackgroundJob, Classification, Feedback, SourceCoverage
from test_demo_ingestion import _login, demo_app
from demo_read_support import completed_demo, counts, read_snapshot


def test_authenticated_feedback_and_product_routes_are_provider_scoped(demo_app):
    app, engine = completed_demo(demo_app)
    with TestClient(app, base_url="https://testserver") as admin, TestClient(app, base_url="https://testserver") as business:
        assert admin.get(f"/feedback?classifier_provider=LOCAL_DEMO").status_code == 401
        admin_csrf = _login(admin, "demo-admin@example.test")
        business_csrf = _login(business, "demo-business@example.test")
        del admin_csrf, business_csrf
        before_reads = counts(engine)
        rows_before_reads = read_snapshot(engine)

        local_summary = business.get(f"/products?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO&page_size=5")
        assert local_summary.status_code == 200, local_summary.text
        payload = local_summary.json()
        assert payload["classifier_provider"] == "LOCAL_DEMO"
        assert len(payload["items"]) == 1
        assert payload["items"][0]["taxonomy_version_id"] == TAXONOMY_VERSION_ID
        assert payload["items"][0]["defect_feedback_count"] == 0
        assert payload["items"][0]["linkage_pending_defect_feedback_count"] > 0

        openai_summary = business.get(f"/products?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=OPENAI")
        assert openai_summary.status_code == 200, openai_summary.text
        assert openai_summary.json()["items"][0]["defect_feedback_count"] == 0
        assert openai_summary.json()["items"][0]["unclassified_feedback_count"] == 0
        assert openai_summary.json()["items"][0]["linkage_pending_unclassified_feedback_count"] == 20

        product_detail = business.get(
            f"/products/P1001?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO"
        )
        assert product_detail.status_code == 200, product_detail.text
        assert product_detail.json()["product"]["classifier_provider"] == "LOCAL_DEMO"
        assert product_detail.json()["product"]["linkage_pending_defect_feedback_count"] > 0
        openai_detail = business.get(
            f"/products/P1001?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=OPENAI"
        )
        assert openai_detail.status_code == 200, openai_detail.text
        assert openai_detail.json()["product"]["linkage_pending_defect_feedback_count"] == 0
        assert openai_detail.json()["product"]["linkage_pending_unclassified_feedback_count"] == 20

        missing_provider = business.get(f"/products?taxonomy_version_id={TAXONOMY_VERSION_ID}")
        assert missing_provider.status_code == 422

        page = business.get("/feedback?classifier_provider=LOCAL_DEMO&page=1&page_size=3&sort_by=source_record_id")
        assert page.status_code == 200, page.text
        assert page.json()["page"] == {"page": 1, "page_size": 3, "total_items": 20, "total_pages": 7}
        assert len(page.json()["items"]) == 3
        first = page.json()["items"][0]
        assert first["classification"]["classifier_provider"] == "LOCAL_DEMO"
        assert first["classification"]["taxonomy_version_id"] == TAXONOMY_VERSION_ID
        assert "provider_request_id" not in first["classification"]

        detail = business.get(f"/feedback/{first['feedback_id']}?classifier_provider=LOCAL_DEMO")
        assert detail.status_code == 200, detail.text
        assert detail.headers["cache-control"] == "no-store"
        assert detail.json()["feedback_text"]
        assert detail.json()["lineage"]["record_origin"] == "CSV_UPLOAD"
        assert len(detail.json()["lineage"]["file_sha256"]) == 64
        classification = detail.json()["classification"]
        assert classification["classifier_provider"] == "LOCAL_DEMO"
        if classification["evidence_excerpt"]:
            assert classification["evidence_excerpt"] in detail.json()["feedback_text"]

        filtered = business.get(
            "/feedback?classifier_provider=LOCAL_DEMO&q=zipper%20jams&source_type=REVIEW&classification_status=COMPLETED&category_code=functional_failure&logical_defect_id=synthetic-ld-001"
        )
        assert filtered.status_code == 200, filtered.text
        assert filtered.json()["page"]["total_items"] == 1
        assert filtered.json()["items"][0]["source_record_id"] == "demo-review-012"

        hidden = business.get(f"/feedback/{'missing-record'}?classifier_provider=LOCAL_DEMO")
        assert hidden.status_code == 404
        assert "C:\\" not in hidden.text and "productpulse.sqlite3" not in hidden.text
        assert hidden.json()["code"] == "FEEDBACK_NOT_FOUND"

    assert counts(engine) == before_reads
    assert read_snapshot(engine) == rows_before_reads


def test_dashboard_and_feedback_read_permissions_and_side_effects(demo_app):
    app, engine = completed_demo(demo_app)
    with TestClient(app, base_url="https://testserver") as business:
        _login(business, "demo-business@example.test")
        before_reads = counts(engine)
        rows_before_reads = read_snapshot(engine)
        summary_url = f"/dashboard/summary?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO"
        response = business.get(summary_url)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["applied_filters"]["classifier_provider"] == "LOCAL_DEMO"
        assert body["kpis"]["active_warnings"]["value"] is None
        assert body["kpis"]["active_warnings"]["definition_status"] == "PENDING_DEFINITION"
        assert body["freshness"]["last_successful_import_at"]
        assert body["freshness"]["last_successful_classification_at"]

        missing_provider = business.get(f"/dashboard/summary?taxonomy_version_id={TAXONOMY_VERSION_ID}")
        assert missing_provider.status_code == 422
        trend = business.get(
            f"/dashboard/trends?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO&metric=defect_complaints&from_utc=2026-12-01T00:00:00Z&to_utc=2026-12-07T00:00:00Z"
        )
        assert trend.status_code == 200, trend.text
        assert trend.json()["metric"] == "defect_complaints"
        assert all(point["unit"] == "feedback_records" for point in trend.json()["points"])
        assert all(point["coverage_state"] == "UNKNOWN" for point in trend.json()["points"])
        severity_filtered = business.get(summary_url + "&severity=HIGH")
        assert severity_filtered.status_code == 200
        assert severity_filtered.json()["kpis"]["feedback_records_analyzed"]["value"] == 0

    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AuditEvent)) == before_reads.get("audit_events", 0)
        assert db.scalar(select(func.count()).select_from(Feedback)) == 20
        assert db.scalar(select(func.count()).select_from(Classification)) == 20
        assert db.scalar(select(func.count()).select_from(SourceCoverage)) == 1
        assert db.scalar(select(func.count()).select_from(BackgroundJob).where(BackgroundJob.job_type == "DETECTION")) == 0
    assert counts(engine) == before_reads
    assert read_snapshot(engine) == rows_before_reads
