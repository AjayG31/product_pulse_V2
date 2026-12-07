import math

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID
from productpulse.models import Classification, ClassificationLabel, Feedback, SourceCoverage
from test_demo_ingestion import _login, demo_app
from demo_read_support import completed_demo


def _request(client: TestClient, *, as_of="2026-12-07T00:00:00Z", **filters):
    query = {
        "classifier_provider": "LOCAL_DEMO",
        "taxonomy_version_id": TAXONOMY_VERSION_ID,
        "as_of_utc": as_of,
        **filters,
    }
    return client.get("/dashboard/provisional-demo-trends", params=query)


def test_demo_trend_is_manifest_covered_and_zero_baseline_never_divides_by_zero(demo_app):
    app, _engine = completed_demo(demo_app)
    with TestClient(app, base_url="https://testserver") as client:
        _login(client, "demo-business@example.test")
        openai = client.get(
            "/dashboard/provisional-demo-trends",
            params={"classifier_provider": "OPENAI", "taxonomy_version_id": TAXONOMY_VERSION_ID, "as_of_utc": "2026-12-07T00:00:00Z"},
        )
        assert openai.status_code == 422
        response = _request(client)
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["label"] == "PROVISIONAL_DEMO_TREND"
        assert payload["source_coverage_state"] == "COMPLETE"
        assert payload["classification_coverage_state"] == "COMPLETE"
        assert payload["observed_defect_feedback_count"] > 0
        assert payload["baseline_defect_feedback_count"] == 0
        assert payload["normalized_baseline_7d_count"] == 0
        assert payload["ratio"] is None
        assert payload["trend_state"] == "ZERO_BASELINE"
        assert len(payload["feedback_ids"]) == payload["observed_defect_feedback_count"]


def test_demo_trend_normalizes_nonzero_baseline_and_excludes_half_open_end(demo_app):
    app, engine = completed_demo(demo_app)
    with Session(engine) as db:
        defect = db.scalar(select(Feedback).where(Feedback.source_record_id == "demo-review-012"))
        outside = db.scalar(select(Feedback).where(Feedback.source_record_id == "demo-review-013"))
        outside_id = outside.feedback_id
        defect.event_time_utc = "2026-11-29T12:00:00.000Z"
        outside.event_time_utc = "2026-12-07T00:00:00.000Z"
        db.commit()
    with TestClient(app, base_url="https://testserver") as client:
        _login(client, "demo-admin@example.test")
        response = _request(client)
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["source_coverage_state"] == "COMPLETE"
        assert payload["baseline_defect_feedback_count"] == 1
        assert payload["normalized_baseline_7d_count"] == 0.25
        assert math.isfinite(payload["ratio"]) and payload["ratio"] > 0
        assert payload["trend_state"] == "PROVISIONAL_INCREASE"
        assert outside_id not in payload["feedback_ids"]
        late = _request(client, as_of="2026-12-08T00:00:00Z")
        assert late.status_code == 200
        assert late.json()["source_coverage_state"] == "UNKNOWN"
        assert late.json()["ratio"] is None


def test_demo_trend_fails_closed_for_unknown_scope_incomplete_coverage_and_needs_review(demo_app):
    app, engine = completed_demo(demo_app)
    with TestClient(app, base_url="https://testserver") as client:
        _login(client, "demo-business@example.test")
        wrong_scope = _request(client, product_id="P999")
        assert wrong_scope.status_code == 200
        assert wrong_scope.json()["source_coverage_state"] == "UNKNOWN"
        assert wrong_scope.json()["trend_state"] == "INSUFFICIENT_COVERAGE"
        assert wrong_scope.json()["ratio"] is None

        with Session(engine) as db:
            coverage = db.scalar(select(SourceCoverage))
            coverage.completeness_status = "INCOMPLETE"
            db.commit()
        incomplete_source = _request(client)
        assert incomplete_source.status_code == 200
        assert incomplete_source.json()["source_coverage_state"] == "INCOMPLETE"
        assert incomplete_source.json()["observed_defect_feedback_count"] > 0
        assert incomplete_source.json()["ratio"] is None

        with Session(engine) as db:
            coverage = db.scalar(select(SourceCoverage))
            coverage.completeness_status = "COMPLETE"
            target = db.scalar(select(Feedback).where(Feedback.source_record_id == "demo-review-013"))
            classification = db.scalar(select(Classification).where(Classification.feedback_id == target.feedback_id))
            db.query(ClassificationLabel).filter(ClassificationLabel.classification_id == classification.classification_id).delete()
            classification.status = "NEEDS_REVIEW"
            classification.has_defect = None
            classification.needs_review = True
            classification.evidence_excerpt = None
            db.commit()
        incomplete_classification = _request(client)
        assert incomplete_classification.status_code == 200
        assert incomplete_classification.json()["source_coverage_state"] == "COMPLETE"
        assert incomplete_classification.json()["classification_coverage_state"] == "INCOMPLETE"
        assert incomplete_classification.json()["ratio"] is None
        assert incomplete_classification.json()["trend_state"] == "INCOMPLETE_CLASSIFICATION"
