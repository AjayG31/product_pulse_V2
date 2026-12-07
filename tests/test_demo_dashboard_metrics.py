import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID
from productpulse.models import BackgroundJob, Classification, ClassificationLabel, Feedback
from productpulse.security.sessions import utc_text
from test_demo_ingestion import _login, demo_app
from demo_read_support import completed_demo


def _add_retry(db: Session, source_feedback_id: str, source_classification: Classification) -> None:
    job_id = "bgj_retry_" + uuid.uuid4().hex
    db.add(BackgroundJob(
        background_job_id=job_id,
        job_type="CLASSIFICATION",
        taxonomy_version_id=None,
        work_key="classification:" + job_id,
        ingestion_job_id=None,
        status="COMPLETED",
        attempt_count=1,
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
        started_at=utc_text(),
        completed_at=utc_text(),
    ))
    db.flush()
    retry_id = "cls_retry_" + uuid.uuid4().hex
    db.add(Classification(
        classification_id=retry_id,
        feedback_id=source_feedback_id,
        attempt_number=2,
        background_job_id=job_id,
        taxonomy_version_id=source_classification.taxonomy_version_id,
        api_path=source_classification.api_path,
        classifier_provider=source_classification.classifier_provider,
        local_ruleset_version=source_classification.local_ruleset_version,
        model_id=source_classification.model_id,
        prompt_version=source_classification.prompt_version,
        schema_version=source_classification.schema_version,
        status="COMPLETED",
        has_defect=source_classification.has_defect,
        needs_review=False,
        severity_hint=source_classification.severity_hint,
        evidence_excerpt=source_classification.evidence_excerpt,
        provider_request_id=None,
        input_tokens=None,
        output_tokens=None,
        estimated_cost_micro_usd=None,
        latency_ms=source_classification.latency_ms,
        error_code=None,
        created_at=utc_text(),
        started_at=utc_text(),
        completed_at=utc_text(),
    ))
    for label in db.scalars(select(ClassificationLabel).where(ClassificationLabel.classification_id == source_classification.classification_id)).all():
        db.add(ClassificationLabel(
            classification_id=retry_id,
            label_role=label.label_role,
            taxonomy_version_id=label.taxonomy_version_id,
            category_code=label.category_code,
            specific_issue_code=label.specific_issue_code,
            logical_defect_id=label.logical_defect_id,
            label_order=label.label_order,
        ))


def test_dashboard_values_are_database_derived_provider_scoped_and_pb05_pending(demo_app):
    app, engine = completed_demo(demo_app)
    with Session(engine) as db:
        expected_defects = db.scalar(select(func.count()).select_from(Classification).where(
            Classification.classifier_provider == "LOCAL_DEMO",
            Classification.taxonomy_version_id == TAXONOMY_VERSION_ID,
            Classification.status == "COMPLETED",
            Classification.has_defect.is_(True),
        ))
        first = db.scalar(select(Feedback).order_by(Feedback.source_record_id))
        first_class = db.scalar(select(Classification).where(Classification.feedback_id == first.feedback_id))
        _add_retry(db, first.feedback_id, first_class)
        db.commit()

    with TestClient(app, base_url="https://testserver") as client:
        _login(client, "demo-admin@example.test")
        local = client.get(f"/dashboard/summary?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO")
        assert local.status_code == 200, local.text
        kpis = local.json()["kpis"]
        assert kpis["feedback_records_analyzed"]["value"] == 20
        assert kpis["classification_coverage"] == {
            "value": 1.0, "unit": "fraction", "definition_status": "DEFINED_BY_PRD", "numerator": 20, "denominator": 20,
        }
        assert kpis["unique_defect_feedback_records"]["value"] == expected_defects
        assert kpis["unclassified_feedback_records"]["value"] == 0
        assert kpis["return_records"]["value"] == 0
        assert kpis["returned_units"]["value"] == 0
        for pending in ("active_warnings", "critical_warnings", "products_at_risk"):
            assert kpis[pending]["value"] is None
            assert kpis[pending]["definition_status"] == "PENDING_DEFINITION"

        openai = client.get(f"/dashboard/summary?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=OPENAI")
        assert openai.status_code == 200, openai.text
        assert openai.json()["kpis"]["feedback_records_analyzed"]["value"] == 0
        assert openai.json()["kpis"]["unclassified_feedback_records"]["value"] == 20

        products = client.get(f"/products?taxonomy_version_id={TAXONOMY_VERSION_ID}&classifier_provider=LOCAL_DEMO")
        assert products.status_code == 200, products.text
        assert products.json()["items"][0]["defect_feedback_count"] == 0
        assert products.json()["items"][0]["linkage_pending_defect_feedback_count"] == expected_defects

    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Classification)) == 21
