from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from productpulse.database import create_database_engine
from productpulse.bootstrap_admin import provision_first_admin
from productpulse.settings import Settings
from test_demo_ingestion import demo_app


NOW = "2026-12-07T00:00:00.000Z"


def test_pp062_migration_preserves_openai_attempts_and_enforces_provenance(tmp_path, monkeypatch):
    data_dir = tmp_path / "pp062-migration-test"
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    config = Config("alembic.ini")
    command.upgrade(config, "pp038_taxonomy_001")
    engine = create_database_engine(Settings(data_dir=data_dir, sqlite_busy_timeout_ms=5000))
    try:
        with engine.begin() as connection:
            connection.execute(text(
                "INSERT INTO users (user_id, email, email_normalized, password_hash, role, status, must_change_password, created_at, updated_at) "
                "VALUES ('usr_pp062', 'pp062@example.test', 'pp062@example.test', 'test-hash', 'ADMIN', 'ACTIVE', 0, :now, :now)"
            ), {"now": NOW})
            connection.execute(text(
                "INSERT INTO products (product_id, name, category, created_at, updated_at) VALUES ('P1001', 'Synthetic coat', 'apparel', :now, :now)"
            ), {"now": NOW})
            connection.execute(text(
                "INSERT INTO feedback (feedback_id, source_type, source_record_id, product_id, linkage_status, event_time_utc, feedback_text, "
                "rating, payload_sha256, record_origin, origin_manifest_ref, ingested_at) "
                "VALUES ('fdb_prior', 'REVIEW', 'synthetic-prior-001', 'P1001', 'LINKAGE_PENDING', :now, 'Synthetic prior evidence', "
                "5, :hash, 'SYNTHETIC_SEED', 'fixture:prior', :now)"
            ), {"now": NOW, "hash": "1" * 64})
            connection.execute(text(
                "INSERT INTO taxonomy_versions (taxonomy_version_id, version_label, content_sha256, state, created_by, created_at) "
                "VALUES ('tax_prior', 'prior synthetic taxonomy', :digest, 'DRAFT', 'usr_pp062', :now)"
            ), {"now": NOW, "digest": "2" * 64})
            connection.execute(text(
                "INSERT INTO background_jobs (background_job_id, job_type, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                "VALUES ('bgj_prior', 'CLASSIFICATION', 'classification:prior', 'QUEUED', 0, 3, :now, :now)"
            ), {"now": NOW})
            connection.execute(text(
                "INSERT INTO classifications (classification_id, feedback_id, attempt_number, background_job_id, taxonomy_version_id, api_path, model_id, "
                "prompt_version, schema_version, status, has_defect, needs_review, evidence_excerpt, provider_request_id, input_tokens, output_tokens, "
                "estimated_cost_micro_usd, latency_ms, created_at, started_at, completed_at) "
                "VALUES ('cls_prior', 'fdb_prior', 1, 'bgj_prior', 'tax_prior', 'RESPONSES', 'gpt-synthetic', 'prompt-v1', 'schema-v1', "
                "'COMPLETED', 1, 0, 'prior evidence', 'req-synthetic', 4, 5, 6, 7, :now, :now, :now)"
            ), {"now": NOW})

        command.upgrade(config, "head")
        with engine.connect() as connection:
            prior = connection.execute(text(
                "SELECT feedback_id, attempt_number, api_path, classifier_provider, local_ruleset_version, model_id, prompt_version, "
                "provider_request_id, input_tokens, output_tokens, estimated_cost_micro_usd FROM classifications WHERE classification_id='cls_prior'"
            )).one()
            assert tuple(prior) == (
                "fdb_prior", 1, "RESPONSES", "OPENAI", None, "gpt-synthetic", "prompt-v1", "req-synthetic", 4, 5, 6,
            )
            assert connection.execute(text("SELECT processing_mode FROM ingestion_jobs LIMIT 1")).first() is None
            assert connection.execute(text("SELECT COUNT(*) FROM source_coverage")).scalar_one() == 0
            assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
            assert connection.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"

        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text(
                    "UPDATE classifications SET classifier_provider='LOCAL_DEMO', local_ruleset_version='local-apparel-keywords-v1' "
                    "WHERE classification_id='cls_prior'"
                ))
        with engine.connect() as connection:
            assert connection.execute(text("SELECT classifier_provider FROM classifications WHERE classification_id='cls_prior'")).scalar_one() == "OPENAI"
    finally:
        engine.dispose()


def test_pp062_downgrade_is_refused_without_removing_demo_schema(tmp_path, monkeypatch):
    data_dir = tmp_path / "pp062-forward-only-test"
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    config = Config("alembic.ini")
    command.upgrade(config, "pp062_local_demo_001")
    engine = create_database_engine(Settings(data_dir=data_dir, sqlite_busy_timeout_ms=5000))
    try:
        with pytest.raises(RuntimeError, match="PP-062 migration is forward-only"):
            command.downgrade(config, "pp038_taxonomy_001")
        with engine.connect() as connection:
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "pp062_local_demo_001"
            assert connection.execute(text("SELECT name FROM sqlite_master WHERE type='table' AND name='source_coverage'")).scalar_one() == "source_coverage"
            assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
            assert connection.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"
    finally:
        engine.dispose()


def test_admin_bootstrap_refuses_to_add_a_second_admin_to_existing_demo_target(demo_app, monkeypatch):
    app, engine = demo_app
    monkeypatch.setattr("productpulse.bootstrap_admin.get_settings", lambda: app.state.settings)
    with Session(engine) as db:
        before_users = db.execute(text("SELECT user_id, email_normalized FROM users ORDER BY user_id")).all()
        before_audits = db.execute(text("SELECT COUNT(*) FROM audit_events")).scalar_one()

    with pytest.raises(RuntimeError, match="An Admin already exists; first-Admin setup is closed"):
        provision_first_admin(
            "second-admin@example.test",
            "Second Admin phrase 2026!",
            "Second Admin phrase 2026!",
        )

    with Session(engine) as db:
        assert db.execute(text("SELECT user_id, email_normalized FROM users ORDER BY user_id")).all() == before_users
        assert db.execute(text("SELECT COUNT(*) FROM audit_events")).scalar_one() == before_audits

