from hashlib import sha256
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID
from productpulse.models import AuditEvent, BackgroundJob, Classification, Feedback, SourceCoverage, TaxonomyVersion
from test_demo_ingestion import _login, demo_app
from demo_read_support import completed_demo, counts, read_snapshot


def test_authenticated_feedback_and_product_routes_are_provider_scoped(demo_app):
    app, engine = completed_demo(demo_app)
    with TestClient(app, base_url="https://testserver") as admin, TestClient(app, base_url="https://testserver") as business:
        assert admin.get(f"/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}").status_code == 401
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

        page = business.get(f"/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}&page=1&page_size=3&sort_by=source_record_id")
        assert page.status_code == 200, page.text
        assert page.json()["page"] == {"page": 1, "page_size": 3, "total_items": 20, "total_pages": 7}
        assert len(page.json()["items"]) == 3
        first = page.json()["items"][0]
        assert first["classification"]["classifier_provider"] == "LOCAL_DEMO"
        assert first["classification"]["taxonomy_version_id"] == TAXONOMY_VERSION_ID
        assert "provider_request_id" not in first["classification"]

        detail = business.get(f"/feedback/{first['feedback_id']}?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}")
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
            f"/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}&q=zipper%20jams&source_type=REVIEW&classification_status=COMPLETED&category_code=functional_failure&logical_defect_id=synthetic-ld-001"
        )
        assert filtered.status_code == 200, filtered.text
        assert filtered.json()["page"]["total_items"] == 1
        assert filtered.json()["items"][0]["source_record_id"] == "demo-review-012"

        hidden = business.get(f"/feedback/{'missing-record'}?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}")
        assert hidden.status_code == 404
        assert "C:\\" not in hidden.text and "productpulse.sqlite3" not in hidden.text
        assert hidden.json()["code"] == "FEEDBACK_NOT_FOUND"

    assert counts(engine) == before_reads
    assert read_snapshot(engine) == rows_before_reads


def test_feedback_reads_scope_latest_attempt_to_exact_provider_and_taxonomy(demo_app):
    app, engine = completed_demo(demo_app)
    alternate_taxonomy_id = "tax_local_demo_apparel_test_v2"
    with Session(engine) as db:
        original_version = db.get(TaxonomyVersion, TAXONOMY_VERSION_ID)
        first_record = db.scalar(select(Feedback).order_by(Feedback.source_record_id))
        feedback_id = first_record.feedback_id
        original_attempt = db.scalar(
            select(Classification).where(
                Classification.feedback_id == feedback_id,
                Classification.classifier_provider == "LOCAL_DEMO",
                Classification.taxonomy_version_id == TAXONOMY_VERSION_ID,
            )
        )
        db.add(TaxonomyVersion(
            taxonomy_version_id=alternate_taxonomy_id,
            version_label="Test taxonomy v2",
            content_sha256=sha256(b"test-taxonomy-v2").hexdigest(),
            state="DRAFT",
            created_by=original_version.created_by,
            created_at="2026-12-12T00:00:00.000Z",
        ))
        db.flush()
        db.add(Classification(
            classification_id=str(uuid4()),
            feedback_id=feedback_id,
            attempt_number=original_attempt.attempt_number + 1,
            background_job_id=original_attempt.background_job_id,
            taxonomy_version_id=alternate_taxonomy_id,
            api_path=original_attempt.api_path,
            classifier_provider=original_attempt.classifier_provider,
            local_ruleset_version=original_attempt.local_ruleset_version,
            schema_version=original_attempt.schema_version,
            status=original_attempt.status,
            has_defect=original_attempt.has_defect,
            needs_review=original_attempt.needs_review,
            severity_hint=original_attempt.severity_hint,
            evidence_excerpt=original_attempt.evidence_excerpt,
            error_code=original_attempt.error_code,
            created_at=original_attempt.created_at,
            started_at=original_attempt.started_at,
            completed_at=original_attempt.completed_at,
        ))
        db.commit()

    with TestClient(app, base_url="https://testserver") as client:
        _login(client, "demo-business@example.test")
        missing_taxonomy = client.get("/feedback?classifier_provider=LOCAL_DEMO")
        assert missing_taxonomy.status_code == 422
        unknown_taxonomy = client.get("/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id=missing")
        assert unknown_taxonomy.status_code == 422
        missing_detail_taxonomy = client.get(f"/feedback/fdb_missing?classifier_provider=LOCAL_DEMO")
        assert missing_detail_taxonomy.status_code == 422

        original_scope = client.get(f"/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id={TAXONOMY_VERSION_ID}&page_size=50")
        alternate_scope = client.get(f"/feedback?classifier_provider=LOCAL_DEMO&taxonomy_version_id={alternate_taxonomy_id}&page_size=50")
        assert original_scope.status_code == alternate_scope.status_code == 200
        original_first = next(item for item in original_scope.json()["items"] if item["feedback_id"] == feedback_id)
        alternate_first = next(item for item in alternate_scope.json()["items"] if item["feedback_id"] == feedback_id)
        alternate_unmatched = next(item for item in alternate_scope.json()["items"] if item["feedback_id"] != feedback_id)
        assert original_first["classification"]["taxonomy_version_id"] == TAXONOMY_VERSION_ID
        assert alternate_first["classification"]["taxonomy_version_id"] == alternate_taxonomy_id
        assert alternate_unmatched["classification"] is None
        assert alternate_scope.json()["page"]["total_items"] == 20

        detail = client.get(f"/feedback/{feedback_id}?classifier_provider=LOCAL_DEMO&taxonomy_version_id={alternate_taxonomy_id}")
        unclassified_detail = client.get(f"/feedback/{alternate_unmatched['feedback_id']}?classifier_provider=LOCAL_DEMO&taxonomy_version_id={alternate_taxonomy_id}")
        assert detail.status_code == unclassified_detail.status_code == 200
        assert detail.json()["classification"]["taxonomy_version_id"] == alternate_taxonomy_id
        assert unclassified_detail.json()["classification"] is None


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
