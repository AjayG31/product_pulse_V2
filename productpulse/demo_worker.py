"""Durable worker handler for the isolated LOCAL_DEMO classification stream."""

from __future__ import annotations

import sqlite3
import uuid

from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import APPROVAL_REFERENCE, APPROVED_AT, TAXONOMY_VERSION_ID, approved_taxonomy_content
from productpulse.demo_fixture import DemoFixtureError, DEMO_RULESET_VERSION, assert_demo_review_hash
from productpulse.local_demo_classifier import LocalClassification, classify_apparel_feedback
from productpulse.models import (
    BackgroundJob,
    Classification,
    ClassificationLabel,
    CsvUpload,
    Feedback,
    IngestionJob,
    TaxonomyCategory,
    TaxonomyIssueCode,
    TaxonomyVersion,
    TaxonomyVersionApproval,
    UploadPreview,
)
from productpulse.security.sessions import utc_text
from productpulse.taxonomy_content import read_taxonomy_contents, taxonomy_content_digest
from productpulse.worker_runtime import (
    ClaimedJob,
    HandlerRegistration,
    JobResult,
    RetrySafety,
)


class DemoClassificationError(RuntimeError):
    """Stored Demo Mode state fails a fail-closed invariant."""


def _taxonomy_maps(db: Session) -> tuple[dict[str, str], dict[str, tuple[str, str, bool]]]:
    version = db.get(TaxonomyVersion, TAXONOMY_VERSION_ID)
    if version is None or version.state != "ACTIVE":
        raise DemoClassificationError("The approved Demo Mode taxonomy is not active")
    expected_content, expected_digest = approved_taxonomy_content()
    if version.version_label != expected_content["version_label"] or version.content_sha256 != expected_digest:
        raise DemoClassificationError("The active Demo Mode taxonomy does not match the approved digest")
    saved_content = read_taxonomy_contents(db.connection(), {version.taxonomy_version_id: version.version_label})[version.taxonomy_version_id]
    if taxonomy_content_digest(saved_content) != expected_digest:
        raise DemoClassificationError("The active Demo Mode taxonomy content failed its digest check")
    approval = db.get(TaxonomyVersionApproval, expected_digest)
    if approval is None or approval.approval_reference != APPROVAL_REFERENCE or approval.approved_at != APPROVED_AT:
        raise DemoClassificationError("The active Demo Mode taxonomy approval evidence is missing")
    categories = {
        row.category_code: row.category_kind
        for row in db.scalars(select(TaxonomyCategory).where(TaxonomyCategory.taxonomy_version_id == version.taxonomy_version_id))
    }
    issues = {
        row.specific_issue_code: (row.category_code, row.logical_defect_id, bool(row.active))
        for row in db.scalars(select(TaxonomyIssueCode).where(TaxonomyIssueCode.taxonomy_version_id == version.taxonomy_version_id))
    }
    return categories, issues


def _validated_result(
    result: LocalClassification,
    categories: dict[str, str],
    issues: dict[str, tuple[str, str, bool]],
) -> tuple[str, bool | None, bool, str | None, str | None, str | None]:
    if result.state != "COMPLETED":
        return "NEEDS_REVIEW", None, True, None, None, None
    if result.has_defect:
        issue = issues.get(result.issue_code or "")
        if issue is None or not issue[2] or categories.get(issue[0]) != "DEFECT":
            return "NEEDS_REVIEW", None, True, None, None, None
        return "COMPLETED", True, False, issue[0], result.issue_code, issue[1]
    if categories.get("no_defect_non_actionable") != "NO_DEFECT" or not result.evidence_excerpt:
        return "NEEDS_REVIEW", None, True, None, None, None
    return "COMPLETED", False, False, "no_defect_non_actionable", None, None


def _classify_job(engine: Engine, claimed: ClaimedJob) -> JobResult:
    if claimed.ingestion_job_id is None:
        return JobResult.failed(error_code="LOCAL_DEMO_JOB_INVALID")
    current = utc_text()
    with Session(engine, expire_on_commit=False) as db:
        try:
            db.execute(text("BEGIN IMMEDIATE"))
            background_job = db.get(BackgroundJob, claimed.background_job_id)
            if (
                background_job is None
                or background_job.status != "RUNNING"
                or background_job.worker_id != claimed.worker_id
                or background_job.lease_token != claimed.lease_token
                or background_job.lease_expires_at is None
                or background_job.lease_expires_at <= current
                or background_job.job_type != "CLASSIFICATION"
                or background_job.ingestion_job_id != claimed.ingestion_job_id
            ):
                raise DemoClassificationError("The worker no longer owns the Demo Mode job")
            ingestion = db.get(IngestionJob, claimed.ingestion_job_id)
            if ingestion is None or ingestion.processing_mode != "LOCAL_DEMO":
                raise DemoClassificationError("The job is outside the LOCAL_DEMO processing mode")
            if ingestion.status not in {"QUEUED", "RUNNING"}:
                raise DemoClassificationError("The import is not eligible for classification")
            ingestion.status = "RUNNING"
            ingestion.started_at = ingestion.started_at or current
            preview = db.get(UploadPreview, ingestion.preview_id)
            upload = db.get(CsvUpload, preview.upload_id) if preview is not None else None
            if preview is None or upload is None or preview.verified_sha256 != upload.file_sha256:
                raise DemoClassificationError("The Demo Mode source preview is unavailable")
            try:
                assert_demo_review_hash(upload.upload_kind, upload.file_sha256)
            except DemoFixtureError as error:
                raise DemoClassificationError("The Demo Mode source file is not the approved fixture") from error

            categories, issues = _taxonomy_maps(db)
            feedback_rows = list(db.scalars(
                select(Feedback)
                .where(Feedback.ingestion_job_id == ingestion.job_id)
                .order_by(Feedback.source_record_id, Feedback.feedback_id)
            ))
            expected_ids = {f"demo-review-{index:03d}" for index in range(1, 21)}
            if (
                len(feedback_rows) != 20
                or {row.source_record_id for row in feedback_rows} != expected_ids
                or any(row.source_type != "REVIEW" or row.record_origin != "CSV_UPLOAD" for row in feedback_rows)
            ):
                raise DemoClassificationError("The LOCAL_DEMO import does not contain the complete approved source set")

            for feedback in feedback_rows:
                prior = db.scalar(
                    select(Classification)
                    .where(
                        Classification.background_job_id == claimed.background_job_id,
                        Classification.feedback_id == feedback.feedback_id,
                    )
                )
                if prior is not None:
                    if prior.classifier_provider != "LOCAL_DEMO" or prior.status not in {"COMPLETED", "NEEDS_REVIEW"}:
                        raise DemoClassificationError("A prior classification attempt has conflicting provenance")
                    continue
                last_attempt = db.scalar(
                    select(func.max(Classification.attempt_number)).where(Classification.feedback_id == feedback.feedback_id)
                ) or 0
                result = classify_apparel_feedback(feedback.feedback_text)
                status, has_defect, needs_review, category_code, issue_code, logical_defect_id = _validated_result(
                    result, categories, issues,
                )
                classification_id = f"cls_{uuid.uuid4().hex}"
                evidence = result.evidence_excerpt if status == "COMPLETED" else None
                db.add(Classification(
                    classification_id=classification_id,
                    feedback_id=feedback.feedback_id,
                    attempt_number=last_attempt + 1,
                    background_job_id=claimed.background_job_id,
                    taxonomy_version_id=TAXONOMY_VERSION_ID,
                    api_path="LOCAL_DEMO",
                    classifier_provider="LOCAL_DEMO",
                    local_ruleset_version=DEMO_RULESET_VERSION,
                    model_id=None,
                    prompt_version=None,
                    schema_version="local-apparel-classification-v1",
                    status=status,
                    has_defect=has_defect,
                    needs_review=needs_review,
                    severity_hint=None,
                    evidence_excerpt=evidence,
                    provider_request_id=None,
                    input_tokens=None,
                    output_tokens=None,
                    estimated_cost_micro_usd=None,
                    latency_ms=None,
                    error_code=None,
                    created_at=current,
                    started_at=current,
                    completed_at=current,
                ))
                db.flush()
                if status == "COMPLETED" and category_code is not None:
                    db.add(ClassificationLabel(
                        classification_id=classification_id,
                        label_role="PRIMARY",
                        taxonomy_version_id=TAXONOMY_VERSION_ID,
                        category_code=category_code,
                        specific_issue_code=issue_code,
                        logical_defect_id=logical_defect_id,
                        label_order=0,
                    ))
            ingestion.status = "COMPLETED"
            ingestion.completed_at = current
            ingestion.last_error_code = None
            db.commit()
            return JobResult.succeeded()
        except OperationalError as error:
            db.rollback()
            code = getattr(error.orig, "sqlite_errorcode", 0)
            if code and (code & 0xFF) == sqlite3.SQLITE_BUSY:
                return JobResult.retryable(RetrySafety.KNOWN_SAFE_TRANSIENT, "SQLITE_BUSY")
            return JobResult.failed(error_code="LOCAL_DEMO_STORAGE_ERROR")
        except DemoClassificationError:
            db.rollback()
            failed_job = db.get(IngestionJob, claimed.ingestion_job_id)
            if failed_job is not None and failed_job.status in {"QUEUED", "RUNNING"}:
                failed_job.status = "FAILED"
                failed_job.started_at = failed_job.started_at or current
                failed_job.completed_at = current
                failed_job.last_error_code = "LOCAL_DEMO_INVALID_STATE"
                db.commit()
            return JobResult.failed(error_code="LOCAL_DEMO_INVALID_STATE")
        except Exception:
            db.rollback()
            failed_job = db.get(IngestionJob, claimed.ingestion_job_id)
            if failed_job is not None and failed_job.status in {"QUEUED", "RUNNING"}:
                failed_job.status = "FAILED"
                failed_job.started_at = failed_job.started_at or current
                failed_job.completed_at = current
                failed_job.last_error_code = "LOCAL_DEMO_PROCESSING_FAILED"
                db.commit()
            return JobResult.failed(error_code="LOCAL_DEMO_PROCESSING_FAILED")


def classification_registration(engine: Engine) -> HandlerRegistration:
    return HandlerRegistration(
        handle=lambda claimed: _classify_job(engine, claimed),
        eligible_processing_modes=frozenset({"LOCAL_DEMO"}),
    )
