"""Durable, offline LOCAL_HYBRID classification handler."""

from __future__ import annotations

from datetime import UTC, datetime
import logging
import sqlite3
import time
import uuid

from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from productpulse.local_hybrid_classifier import (
    NO_DEFECT_REFERENCE_CODE,
    HybridConfigurationError,
    HybridRuntime,
    load_runtime,
)
from productpulse.local_hybrid_model import MODEL_ID, MODEL_REVISION
from productpulse.local_hybrid_taxonomy import HybridTaxonomy, HybridTaxonomyError, load_active_approved_taxonomy
from productpulse.models import (
    AuditEvent,
    BackgroundJob,
    Classification,
    ClassificationLabel,
    Feedback,
    IngestionJob,
)
from productpulse.security.sessions import utc_text
from productpulse.settings import Settings
from productpulse.worker_runtime import ClaimedJob, JobResult, RetrySafety


CHUNK_SIZE = 100
LOGGER = logging.getLogger(__name__)


class HybridWorkerStateError(RuntimeError):
    """Persisted job or source state fails a LOCAL_HYBRID invariant."""


def _owns_lease(db: Session, claimed: ClaimedJob, current: str) -> bool:
    job = db.get(BackgroundJob, claimed.background_job_id)
    return bool(
        job is not None
        and job.status == "RUNNING"
        and job.job_type == "CLASSIFICATION"
        and job.ingestion_job_id == claimed.ingestion_job_id
        and job.worker_id == claimed.worker_id
        and job.lease_token == claimed.lease_token
        and job.lease_expires_at is not None
        and job.lease_expires_at > current
    )


def _assert_acknowledgement(db: Session, ingestion: IngestionJob) -> None:
    if ingestion.processing_mode != "LOCAL_HYBRID" or not ingestion.synthetic_data_acknowledged:
        raise HybridWorkerStateError("The ingestion job lacks explicit LOCAL_HYBRID acknowledgement.")
    audit = db.scalar(
        select(AuditEvent)
        .where(
            AuditEvent.resource_type == "INGESTION_JOB",
            AuditEvent.resource_id == ingestion.job_id,
            AuditEvent.action == "LOCAL_HYBRID_SYNTHETIC_DATA_ACKNOWLEDGED",
            AuditEvent.actor_user_id.is_not(None),
            AuditEvent.outcome == "SUCCESS",
        )
        .limit(1)
    )
    if audit is None:
        raise HybridWorkerStateError("The acknowledgement actor record is missing.")
    if audit.after_state_text != '{"processing_mode":"LOCAL_HYBRID","synthetic_data_acknowledged":true}':
        raise HybridWorkerStateError("The acknowledgement audit value is invalid.")


def _mark_import_failed(engine: Engine, claimed: ClaimedJob, error_code: str) -> None:
    if claimed.ingestion_job_id is None:
        return
    current = utc_text()
    with Session(engine, expire_on_commit=False) as db:
        try:
            db.execute(text("BEGIN IMMEDIATE"))
            if not _owns_lease(db, claimed, current):
                db.rollback()
                return
            ingestion = db.get(IngestionJob, claimed.ingestion_job_id)
            if ingestion is not None and ingestion.status in {"QUEUED", "RUNNING"}:
                ingestion.status = "FAILED"
                ingestion.started_at = ingestion.started_at or current
                ingestion.completed_at = current
                ingestion.last_error_code = error_code
            db.commit()
        except Exception:
            db.rollback()
            raise


def _load_job_snapshot(engine: Engine, claimed: ClaimedJob) -> tuple[HybridTaxonomy, int]:
    if claimed.ingestion_job_id is None:
        raise HybridWorkerStateError("The classification job has no ingestion identifier.")
    with Session(engine) as db:
        current = utc_text()
        if not _owns_lease(db, claimed, current):
            raise HybridWorkerStateError("The classification job lease is no longer current.")
        ingestion = db.get(IngestionJob, claimed.ingestion_job_id)
        if ingestion is None or ingestion.status not in {"QUEUED", "RUNNING"}:
            raise HybridWorkerStateError("The ingestion job is not eligible for classification.")
        _assert_acknowledgement(db, ingestion)
        taxonomy = load_active_approved_taxonomy(db)
        feedback_count = db.scalar(
            select(func.count()).select_from(Feedback).where(Feedback.ingestion_job_id == ingestion.job_id)
        )
        if feedback_count != ingestion.persisted_feedback_count or feedback_count < 1:
            raise HybridWorkerStateError("The persisted feedback set is incomplete.")
        return taxonomy, int(feedback_count)


def _read_chunk(engine: Engine, ingestion_job_id: str, offset: int) -> list[Feedback]:
    with Session(engine) as db:
        return list(db.scalars(
            select(Feedback)
            .where(Feedback.ingestion_job_id == ingestion_job_id)
            .order_by(Feedback.source_record_id, Feedback.feedback_id)
            .offset(offset)
            .limit(CHUNK_SIZE)
        ))


def _classify_chunk(runtime: HybridRuntime, rows: list[Feedback], taxonomy: HybridTaxonomy):
    started = time.perf_counter()
    texts = [row.feedback_text for row in rows]
    classify_many = getattr(runtime, "classify_many", None)
    if callable(classify_many):
        decisions = list(classify_many(texts, taxonomy.issue_to_taxonomy))
    else:
        decisions = [runtime.classify(source, taxonomy.issue_to_taxonomy) for source in texts]
    elapsed_ms = max(0, int((time.perf_counter() - started) * 1000))
    per_row = max(0, elapsed_ms // max(len(rows), 1))
    return decisions, per_row


def _persist_chunk(
    engine: Engine,
    claimed: ClaimedJob,
    taxonomy: HybridTaxonomy,
    rows: list[Feedback],
    decisions,
    latency_ms: int,
    runtime: HybridRuntime,
) -> None:
    current = utc_text()
    with Session(engine, expire_on_commit=False) as db:
        try:
            db.execute(text("BEGIN IMMEDIATE"))
            if not _owns_lease(db, claimed, current):
                raise HybridWorkerStateError("The classification job lease expired before results could be saved.")
            ingestion = db.get(IngestionJob, claimed.ingestion_job_id) if claimed.ingestion_job_id else None
            if ingestion is None:
                raise HybridWorkerStateError("The ingestion job is unavailable.")
            _assert_acknowledgement(db, ingestion)
            current_taxonomy = load_active_approved_taxonomy(db)
            if current_taxonomy.taxonomy_version_id != taxonomy.taxonomy_version_id:
                raise HybridWorkerStateError("The active taxonomy changed while the job was running.")

            prior_by_feedback = {
                row.feedback_id: row
                for row in db.scalars(select(Classification).where(
                    Classification.background_job_id == claimed.background_job_id,
                    Classification.feedback_id.in_([item.feedback_id for item in rows]),
                ))
            }
            for feedback, decision in zip(rows, decisions, strict=True):
                if feedback.source_type not in {"REVIEW", "RETURN"} or not feedback.source_record_id:
                    raise HybridWorkerStateError("A feedback row has no valid source identity.")
                prior = prior_by_feedback.get(feedback.feedback_id)
                if prior is not None:
                    if (
                        prior.classifier_provider != "LOCAL_HYBRID"
                        or prior.api_path != "LOCAL_HYBRID"
                        or prior.taxonomy_version_id != taxonomy.taxonomy_version_id
                        or prior.status not in {"COMPLETED", "NEEDS_REVIEW"}
                        or prior.model_id != MODEL_ID
                        or prior.model_revision != MODEL_REVISION
                        or prior.local_ruleset_version != runtime.ruleset_version
                        or prior.local_reference_library_version != runtime.reference_version
                        or prior.local_threshold_version != runtime.thresholds.version
                    ):
                        raise HybridWorkerStateError("A prior classification has conflicting provenance.")
                    continue
                if decision.status == "COMPLETED" and (
                    decision.evidence_excerpt is None
                    or decision.evidence_excerpt not in feedback.feedback_text
                    or decision.category_code is None
                ):
                    decision = type(decision)("NEEDS_REVIEW", None, None, None, None, None)
                last_attempt = db.scalar(
                    select(func.max(Classification.attempt_number)).where(Classification.feedback_id == feedback.feedback_id)
                ) or 0
                classification_id = f"cls_{uuid.uuid4().hex}"
                status = decision.status
                db.add(Classification(
                    classification_id=classification_id,
                    feedback_id=feedback.feedback_id,
                    attempt_number=last_attempt + 1,
                    background_job_id=claimed.background_job_id,
                    taxonomy_version_id=taxonomy.taxonomy_version_id,
                    api_path="LOCAL_HYBRID",
                    classifier_provider="LOCAL_HYBRID",
                    local_ruleset_version=runtime.ruleset_version,
                    model_id=MODEL_ID,
                    model_revision=MODEL_REVISION,
                    local_reference_library_version=runtime.reference_version,
                    local_threshold_version=runtime.thresholds.version,
                    prompt_version=None,
                    schema_version="local-hybrid-classification-v1",
                    status=status,
                    has_defect=decision.has_defect,
                    needs_review=status == "NEEDS_REVIEW",
                    severity_hint=None,
                    evidence_excerpt=decision.evidence_excerpt if status == "COMPLETED" else None,
                    provider_request_id=None,
                    input_tokens=None,
                    output_tokens=None,
                    estimated_cost_micro_usd=None,
                    latency_ms=latency_ms,
                    error_code=None,
                    created_at=current,
                    started_at=current,
                    completed_at=current,
                ))
                db.flush()
                if status == "COMPLETED":
                    db.add(ClassificationLabel(
                        classification_id=classification_id,
                        label_role="PRIMARY",
                        taxonomy_version_id=taxonomy.taxonomy_version_id,
                        category_code=decision.category_code,
                        specific_issue_code=decision.issue_code,
                        logical_defect_id=decision.logical_defect_id,
                        label_order=0,
                    ))
            ingestion.status = "RUNNING"
            ingestion.started_at = ingestion.started_at or current
            db.commit()
        except OperationalError:
            db.rollback()
            raise
        except Exception:
            db.rollback()
            raise


def classify_local_hybrid_job(engine: Engine, claimed: ClaimedJob, settings: Settings) -> JobResult:
    if claimed.ingestion_job_id is None:
        return JobResult.failed(error_code="LOCAL_HYBRID_JOB_INVALID")
    try:
        runtime = load_runtime(settings)
        taxonomy, feedback_count = _load_job_snapshot(engine, claimed)
        unknown_codes = {
            example.issue_code
            for example in runtime.examples
            if example.issue_code != NO_DEFECT_REFERENCE_CODE
        } - set(taxonomy.issue_to_taxonomy)
        if unknown_codes:
            raise HybridConfigurationError("The local reference library does not match the active taxonomy.")
        for offset in range(0, feedback_count, CHUNK_SIZE):
            rows = _read_chunk(engine, claimed.ingestion_job_id, offset)
            if not rows:
                raise HybridWorkerStateError("The feedback set changed while the job was running.")
            decisions, latency_ms = _classify_chunk(runtime, rows, taxonomy)
            _persist_chunk(engine, claimed, taxonomy, rows, decisions, latency_ms, runtime)
        current = utc_text()
        with Session(engine, expire_on_commit=False) as db:
            db.execute(text("BEGIN IMMEDIATE"))
            if not _owns_lease(db, claimed, current):
                raise HybridWorkerStateError("The classification job lease expired before completion.")
            ingestion = db.get(IngestionJob, claimed.ingestion_job_id)
            if ingestion is None:
                raise HybridWorkerStateError("The ingestion job is unavailable.")
            _assert_acknowledgement(db, ingestion)
            total = db.scalar(select(func.count()).select_from(Classification).where(
                Classification.background_job_id == claimed.background_job_id,
                Classification.classifier_provider == "LOCAL_HYBRID",
            ))
            if total != feedback_count:
                raise HybridWorkerStateError("The classification output set is incomplete.")
            ingestion.status = "COMPLETED"
            ingestion.completed_at = current
            ingestion.last_error_code = None
            db.commit()
        return JobResult.succeeded()
    except OperationalError as error:
        code = getattr(error.orig, "sqlite_errorcode", 0)
        if code and (code & 0xFF) == sqlite3.SQLITE_BUSY:
            return JobResult.retryable(RetrySafety.KNOWN_SAFE_TRANSIENT, "SQLITE_BUSY")
        try:
            _mark_import_failed(engine, claimed, "LOCAL_HYBRID_STORAGE_ERROR")
        except Exception:
            LOGGER.error("local_hybrid_import_failure_update_failed; code=storage_error")
        return JobResult.failed(error_code="LOCAL_HYBRID_STORAGE_ERROR")
    except HybridConfigurationError:
        try:
            _mark_import_failed(engine, claimed, "LOCAL_HYBRID_CONFIGURATION_ERROR")
        except Exception:
            LOGGER.error("local_hybrid_import_failure_update_failed; code=configuration_error")
        return JobResult.failed(error_code="LOCAL_HYBRID_CONFIGURATION_ERROR")
    except (HybridTaxonomyError, HybridWorkerStateError):
        try:
            _mark_import_failed(engine, claimed, "LOCAL_HYBRID_INVALID_STATE")
        except Exception:
            LOGGER.error("local_hybrid_import_failure_update_failed; code=invalid_state")
        return JobResult.failed(error_code="LOCAL_HYBRID_INVALID_STATE")
    except Exception:
        try:
            _mark_import_failed(engine, claimed, "LOCAL_HYBRID_PROCESSING_FAILED")
        except Exception:
            LOGGER.error("local_hybrid_import_failure_update_failed; code=processing_failed")
        return JobResult.failed(error_code="LOCAL_HYBRID_PROCESSING_FAILED")
