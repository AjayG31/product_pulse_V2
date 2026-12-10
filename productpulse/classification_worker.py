"""Provider-isolated dispatcher for durable classification jobs."""

from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from productpulse.demo_worker import _classify_job as classify_demo_job
from productpulse.hybrid_worker import classify_local_hybrid_job
from productpulse.models import IngestionJob
from productpulse.settings import Settings
from productpulse.worker_runtime import ClaimedJob, HandlerRegistration, JobResult


def _dispatch_classification(engine: Engine, settings: Settings, claimed: ClaimedJob) -> JobResult:
    if claimed.ingestion_job_id is None:
        return JobResult.failed(error_code="CLASSIFICATION_JOB_INVALID")
    with Session(engine) as db:
        ingestion = db.get(IngestionJob, claimed.ingestion_job_id)
        processing_mode = ingestion.processing_mode if ingestion is not None else None
    if processing_mode == "LOCAL_DEMO":
        return classify_demo_job(engine, claimed)
    if processing_mode == "LOCAL_HYBRID":
        return classify_local_hybrid_job(engine, claimed, settings)
    return JobResult.failed(error_code="CLASSIFICATION_MODE_UNSUPPORTED")


def classification_registration(engine: Engine, settings: Settings) -> HandlerRegistration:
    return HandlerRegistration(
        handle=lambda claimed: _dispatch_classification(engine, settings, claimed),
        eligible_processing_modes=frozenset({"LOCAL_DEMO", "LOCAL_HYBRID"}),
        safe_retry_after_abandon_processing_modes=frozenset({"LOCAL_HYBRID"}),
    )
