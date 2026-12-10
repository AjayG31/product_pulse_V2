from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from hashlib import sha256
import json
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from productpulse.main import create_app
from productpulse.security.sessions import SESSION_COOKIE, new_session
from productpulse.settings import Settings


def test_schema_version_migration_creates_identity_tables(tmp_path, monkeypatch):
    config = Config("alembic.ini")
    script = ScriptDirectory.from_config(config)

    assert config.get_main_option("script_location") == "migrations"
    assert script.get_heads() == ["pp068_local_hybrid_001"]
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "731")
    from productpulse.database import create_database_engine

    settings = Settings(data_dir=tmp_path / "data", sqlite_busy_timeout_ms=731)
    command.upgrade(config, "pp014_confirmation_001")
    prior_engine = create_database_engine(settings)
    try:
        with prior_engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO background_jobs "
                    "(background_job_id, job_type, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                    "VALUES (:id, 'CLASSIFICATION', :work_key, 'QUEUED', 0, 3, :at, :at)"
                ),
                {"id": "existing-classification", "work_key": "classification:existing", "at": "2026-11-24T00:00:00.000Z"},
            )
    finally:
        prior_engine.dispose()

    command.upgrade(config, "head")
    engine = create_database_engine(settings)
    try:
        inspector = inspect(engine)
        assert {
            "users", "sessions", "audit_events", "csv_uploads", "upload_previews",
            "upload_preview_rows", "products", "suppliers", "batches", "feedback", "ingestion_jobs", "background_jobs",
            "background_job_attempts", "rejection_report_artifacts", "ingestion_conflicts",
            "feedback_linkage_events", "taxonomy_versions", "taxonomy_categories", "taxonomy_issue_codes",
            "logical_defects", "taxonomy_version_approvals", "taxonomy_command_results",
            "classifications", "classification_labels", "detection_rule_versions",
            "defect_clusters", "detection_results",
            "alembic_version",
        }.issubset(inspector.get_table_names())
        assert inspector.get_unique_constraints("users")[0]["column_names"] == ["email_normalized"]
        preview_checks = {item["name"] for item in inspector.get_check_constraints("upload_previews")}
        row_checks = {item["name"] for item in inspector.get_check_constraints("upload_preview_rows")}
        assert "ck_upload_previews_count_total" in preview_checks
        assert {"ck_upload_preview_rows_snapshot", "ck_upload_preview_rows_source_identity"}.issubset(row_checks)
        preview_row_columns = {item["name"]: item for item in inspector.get_columns("upload_preview_rows")}
        assert preview_row_columns["reference_outcomes_text"]["nullable"] is False
        ingestion_columns = {item["name"]: item for item in inspector.get_columns("ingestion_jobs")}
        assert ingestion_columns["synthetic_data_acknowledged"]["nullable"] is False
        ingestion_checks = {item["name"] for item in inspector.get_check_constraints("ingestion_jobs")}
        assert {"ck_ingestion_jobs_mode", "ck_ingestion_jobs_synthetic_ack"}.issubset(ingestion_checks)
        classification_columns = {item["name"] for item in inspector.get_columns("classifications")}
        assert {"model_revision", "local_reference_library_version", "local_threshold_version"}.issubset(classification_columns)
        classification_checks = {item["name"] for item in inspector.get_check_constraints("classifications")}
        assert {
            "ck_classifications_api_path", "ck_classifications_provider", "ck_classifications_provider_provenance",
        }.issubset(classification_checks)
        upload_indexes = {item["name"] for item in inspector.get_indexes("csv_uploads")}
        assert "ix_csv_uploads_uploaded_by_at" in upload_indexes
        report_checks = {item["name"] for item in inspector.get_check_constraints("rejection_report_artifacts")}
        assert {
            "ck_rejection_report_artifacts_size",
            "ck_rejection_report_artifacts_hash_length",
        }.issubset(report_checks)
        report_unique = {tuple(item["column_names"]) for item in inspector.get_unique_constraints("rejection_report_artifacts")}
        assert ("preview_id",) in report_unique
        background_checks = {item["name"] for item in inspector.get_check_constraints("background_jobs")}
        assert {
            "ck_background_jobs_max_attempts",
            "ck_background_jobs_approved_budget",
            "ck_background_jobs_status_timestamps",
        }.issubset(background_checks)
        background_columns = {item["name"]: item for item in inspector.get_columns("background_jobs")}
        assert background_columns["max_attempts"]["nullable"] is True
        assert background_columns["taxonomy_version_id"]["nullable"] is True
        attempt_checks = {item["name"] for item in inspector.get_check_constraints("background_job_attempts")}
        assert {
            "ck_background_job_attempts_outcome",
            "ck_background_job_attempts_finished_state",
            "ck_background_job_attempts_next_attempt",
        }.issubset(attempt_checks)
        with engine.connect() as connection:
            assert connection.execute(
                text(
                    "SELECT status || ':' || attempt_count || ':' || max_attempts "
                    "FROM background_jobs WHERE background_job_id = 'existing-classification'"
                )
            ).scalar_one() == "QUEUED:0:3"
            assert connection.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"
            assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "pp068_local_hybrid_001"
        background_indexes = {item["name"] for item in inspector.get_indexes("background_jobs")}
        assert {"ix_background_jobs_status_schedule", "ix_background_jobs_lease_expires", "uq_background_jobs_provider_input", "uq_background_jobs_id_taxonomy"}.issubset(background_indexes)
        with engine.connect() as connection:
            triggers = {row[0] for row in connection.execute(text("SELECT name FROM sqlite_master WHERE type='trigger'"))}
            assert {
                "trg_background_jobs_taxonomy_insert", "trg_background_jobs_taxonomy_update",
                "trg_feedback_linkage_events_no_update", "trg_feedback_linkage_events_no_delete",
                "trg_detection_rule_versions_immutable_config", "trg_detection_results_no_update",
                "trg_detection_results_no_delete",
            }.issubset(triggers)
    finally:
        engine.dispose()


def test_pp018_downgrade_refuses_to_drop_an_unbudgeted_job(tmp_path, monkeypatch):
    config = Config("alembic.ini")
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(tmp_path / "downgrade-data"))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    command.upgrade(config, "pp018_worker_runtime_001")

    from productpulse.database import create_database_engine

    engine = create_database_engine(Settings(data_dir=tmp_path / "downgrade-data", sqlite_busy_timeout_ms=5000))
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO background_jobs "
                    "(background_job_id, job_type, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                    "VALUES ('unbudgeted-batch', 'BATCH_POLL', 'batch:unbudgeted', 'QUEUED', 0, NULL, "
                    "'2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')"
                )
            )
    finally:
        engine.dispose()

    with pytest.raises(RuntimeError, match="Cannot downgrade while unbudgeted background jobs exist"):
        command.downgrade(config, "pp014_confirmation_001")


def test_pp018_downgrade_restores_the_prior_budget_schema(tmp_path, monkeypatch):
    config = Config("alembic.ini")
    data_dir = tmp_path / "reversible-data"
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    command.upgrade(config, "pp018_worker_runtime_001")
    command.downgrade(config, "pp014_confirmation_001")

    from productpulse.database import create_database_engine

    engine = create_database_engine(Settings(data_dir=data_dir, sqlite_busy_timeout_ms=5000))
    try:
        inspector = inspect(engine)
        assert "background_job_attempts" not in inspector.get_table_names()
        assert "rejection_report_artifacts" not in inspector.get_table_names()
        background_columns = {item["name"]: item for item in inspector.get_columns("background_jobs")}
        assert background_columns["max_attempts"]["nullable"] is False
        background_checks = {item["name"] for item in inspector.get_check_constraints("background_jobs")}
        assert "ck_background_jobs_approved_budget" not in background_checks
        with engine.connect() as connection:
            assert connection.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"
            assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    finally:
        engine.dispose()


def test_pp015_refuses_to_guess_taxonomy_for_existing_detection_work(tmp_path, monkeypatch):
    config = Config("alembic.ini")
    data_dir = tmp_path / "unversioned-detection"
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    command.upgrade(config, "pp034_rejection_reports_001")

    from productpulse.database import create_database_engine

    engine = create_database_engine(Settings(data_dir=data_dir, sqlite_busy_timeout_ms=5000))
    try:
        with engine.begin() as connection:
            connection.execute(text(
                "INSERT INTO background_jobs "
                "(background_job_id, job_type, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                "VALUES ('legacy-detection', 'DETECTION', 'legacy-detection-work', 'QUEUED', 0, 3, "
                "'2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')"
            ))
        with pytest.raises(RuntimeError, match="unversioned DETECTION jobs"):
            command.upgrade(config, "head")
        with engine.connect() as connection:
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "pp034_rejection_reports_001"
            assert connection.execute(text("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='taxonomy_versions'")).scalar_one() == 0
    finally:
        engine.dispose()


def test_pp015_enforces_explicit_immutable_detection_context(tmp_path, monkeypatch):
    config = Config("alembic.ini")
    data_dir = tmp_path / "taxonomy-context"
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", "5000")
    command.upgrade(config, "pp015_reconciliation_001")

    from productpulse.database import create_database_engine

    engine = create_database_engine(Settings(data_dir=data_dir, sqlite_busy_timeout_ms=5000))
    try:
        with engine.begin() as connection:
            connection.execute(text(
                "INSERT INTO users (user_id, email, email_normalized, password_hash, role, status, must_change_password, created_at, updated_at) "
                "VALUES ('usr-taxonomy-test', 'taxonomy@example.test', 'taxonomy@example.test', 'test-hash', 'ADMIN', 'ACTIVE', 0, "
                "'2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')"
            ))
            for taxonomy_id, label in (("tax-a", "taxonomy-a"), ("tax-b", "taxonomy-b")):
                connection.execute(text(
                    "INSERT INTO taxonomy_versions (taxonomy_version_id, version_label, state, created_by, created_at) "
                    "VALUES (:id, :label, 'DRAFT', 'usr-taxonomy-test', '2026-11-24T00:00:00.000Z')"
                ), {"id": taxonomy_id, "label": label})
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text(
                    "INSERT INTO background_jobs "
                    "(background_job_id, job_type, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                    "VALUES ('missing-taxonomy', 'DETECTION', 'missing-taxonomy-work', 'QUEUED', 0, 3, "
                    "'2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')"
                ))
        with engine.begin() as connection:
            connection.execute(text(
                "INSERT INTO background_jobs "
                "(background_job_id, job_type, taxonomy_version_id, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
                "VALUES ('versioned-detection', 'DETECTION', 'tax-a', 'versioned-detection-work', 'QUEUED', 0, 3, "
                "'2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')"
            ))
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("UPDATE background_jobs SET taxonomy_version_id = 'tax-b' WHERE background_job_id = 'versioned-detection'"))
        with engine.connect() as connection:
            assert connection.execute(text("SELECT taxonomy_version_id FROM background_jobs WHERE background_job_id = 'versioned-detection'")).scalar_one() == "tax-a"
    finally:
        engine.dispose()


def _pp038_legacy_database(tmp_path, monkeypatch, *, duplicate_issue=False):
    from productpulse.database import create_database_engine

    settings = Settings(data_dir=tmp_path / "legacy-taxonomy", sqlite_busy_timeout_ms=5000)
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(settings.data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", str(settings.sqlite_busy_timeout_ms))
    config = Config("alembic.ini")
    command.upgrade(config, "pp015_reconciliation_001")
    engine = create_database_engine(settings)
    at = "2026-11-24T00:00:00.000Z"
    with engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO users (user_id, email, email_normalized, password_hash, role, status, must_change_password, created_at, updated_at) "
            "VALUES ('legacy-admin', 'legacy@example.test', 'legacy@example.test', 'test-hash', 'ADMIN', 'ACTIVE', 0, :at, :at)"
        ), {"at": at})
        connection.execute(text(
            "INSERT INTO taxonomy_versions (taxonomy_version_id, version_label, state, created_by, created_at, activated_at, retired_at) "
            "VALUES ('old-active', 'Ancien café', 'ACTIVE', 'legacy-admin', :at, :at, NULL), "
            "('old-retired', 'Prior exact context', 'RETIRED', 'legacy-admin', :at, :at, :at)"
        ), {"at": at})
        connection.exec_driver_sql(
            "INSERT INTO taxonomy_categories VALUES "
            "('old-active', 'z_outer', 'Visible finish', 'DEFECT'), ('old-active', 'a_inner', 'Café label', 'DEFECT'), "
            "('old-retired', 'a_inner', 'Prior label', 'DEFECT')"
        )
        connection.execute(text(
            "INSERT INTO logical_defects VALUES ('historic-defect', 'Déchirure', 'legacy-admin', :at)"
        ), {"at": at})
        connection.exec_driver_sql(
            "INSERT INTO taxonomy_issue_codes VALUES "
            "('old-active', 'a_inner', 'old_issue', 'historic-defect', 'Active display', 0), "
            "('old-retired', 'a_inner', 'old_issue', 'historic-defect', 'Retired display', 1)"
        )
        connection.execute(text(
            "INSERT INTO background_jobs "
            "(background_job_id, job_type, taxonomy_version_id, work_key, status, attempt_count, max_attempts, scheduled_at, created_at) "
            "VALUES ('prior-work', 'DETECTION', 'old-retired', 'historical-work', 'QUEUED', 0, 3, :at, :at)"
        ), {"at": at})
        if duplicate_issue:
            connection.exec_driver_sql(
                "INSERT INTO taxonomy_issue_codes VALUES "
                "('old-active', 'z_outer', 'old_issue', 'historic-defect', 'Pre-upgrade duplicate', 1)"
            )
    return config, engine, settings, at


def test_pp038_backfill_preserves_legacy_versions_and_exact_history(tmp_path, monkeypatch):
    config, engine, settings, at = _pp038_legacy_database(tmp_path, monkeypatch)
    try:
        command.upgrade(config, "head")
        inspector = inspect(engine)
        column = {item["name"]: item for item in inspector.get_columns("taxonomy_versions")}["content_sha256"]
        assert column["nullable"] is False and column["default"] is None
        assert {item["name"] for item in inspector.get_check_constraints("taxonomy_versions")} == {
            "ck_taxonomy_versions_state", "ck_taxonomy_versions_lifecycle", "ck_taxonomy_versions_content_sha256",
        }
        active = next(item for item in inspector.get_indexes("taxonomy_versions") if item["name"] == "uq_taxonomy_versions_one_active")
        assert active["unique"] and str(active["dialect_options"]["sqlite_where"]) == "state = 'ACTIVE'"
        version_code = next(item for item in inspector.get_indexes("taxonomy_issue_codes") if item["name"] == "uq_taxonomy_issue_version_code")
        assert version_code["unique"] and version_code["column_names"] == ["taxonomy_version_id", "specific_issue_code"]
        assert {item["name"] for item in inspector.get_unique_constraints("taxonomy_versions")} == {
            "uq_taxonomy_versions_label", "uq_taxonomy_versions_content_sha256",
        }
        with engine.connect() as connection:
            rows = connection.exec_driver_sql(
                "SELECT taxonomy_version_id, state, created_by, created_at, activated_at, retired_at, content_sha256 "
                "FROM taxonomy_versions ORDER BY taxonomy_version_id"
            ).all()
            assert [tuple(row)[:6] for row in rows] == [
                ("old-active", "ACTIVE", "legacy-admin", at, at, None), ("old-retired", "RETIRED", "legacy-admin", at, at, at),
            ]
            active_content = {
                "version_label": "Ancien café",
                "categories": [
                    {"category_code": "a_inner", "category_kind": "DEFECT", "display_name": "Café label"},
                    {"category_code": "z_outer", "category_kind": "DEFECT", "display_name": "Visible finish"},
                ],
                "issue_codes": [{
                    "category_code": "a_inner", "specific_issue_code": "old_issue", "logical_defect_id": "historic-defect",
                    "display_name": "Active display", "meaning_description": "Déchirure", "active": False,
                }],
            }
            assert rows[0].content_sha256 == sha256(json.dumps(active_content, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
            assert rows[0].content_sha256 != rows[1].content_sha256
            assert connection.exec_driver_sql("SELECT COUNT(*) FROM taxonomy_version_approvals").scalar_one() == 0
            assert connection.exec_driver_sql("SELECT COUNT(*) FROM taxonomy_command_results").scalar_one() == 0
            assert connection.exec_driver_sql("SELECT COUNT(*) FROM audit_events").scalar_one() == 0
            assert connection.exec_driver_sql("SELECT taxonomy_version_id FROM background_jobs WHERE background_job_id = 'prior-work'").scalar_one() == "old-retired"
            assert connection.exec_driver_sql(
                "SELECT taxonomy_version_id, logical_defect_id, display_name, active FROM taxonomy_issue_codes ORDER BY taxonomy_version_id"
            ).all() == [("old-active", "historic-defect", "Active display", 0), ("old-retired", "historic-defect", "Retired display", 1)]
            assert connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
            assert connection.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"

        for statement in (
            "INSERT INTO taxonomy_categories VALUES ('old-active', 'new_category', 'New category', 'DEFECT')",
            "INSERT INTO taxonomy_issue_codes VALUES ('old-active', 'z_outer', 'new_issue', 'historic-defect', 'New issue', 1)",
        ):
            with pytest.raises(IntegrityError, match="taxonomy version content is immutable"), engine.begin() as connection:
                connection.exec_driver_sql(statement)
        with pytest.raises(IntegrityError), engine.begin() as connection:
            connection.exec_driver_sql("INSERT INTO taxonomy_version_approvals VALUES (?, 'invalid digest reference', ?)", ("a" * 64, at))

        with Session(engine) as db:
            session, bearer, _ = new_session("legacy-admin")
            db.add(session)
            db.commit()
        app = create_app(settings)
        app.state.database_engine = engine
        with TestClient(app, base_url="https://testserver", headers={"Cookie": f"{SESSION_COOKIE}={bearer}"}) as client:
            active_version = client.get("/admin/taxonomies/old-active").json()
            retired_version = client.get("/admin/taxonomies/old-retired").json()
            assert active_version["state"] == "ACTIVE"
            assert retired_version["state"] == "RETIRED"
            assert active_version["owner_approval"] is retired_version["owner_approval"] is None
            assert active_version["issue_codes"] == active_content["issue_codes"]
            assert retired_version["issue_codes"][0]["specific_issue_code"] == "old_issue"
            assert retired_version["issue_codes"][0]["display_name"] == "Retired display"
            assert retired_version["issue_codes"][0]["active"] is True
    finally:
        engine.dispose()


def test_pp038_duplicate_legacy_codes_stop_upgrade_without_mutation(tmp_path, monkeypatch):
    config, engine, _, _ = _pp038_legacy_database(tmp_path, monkeypatch, duplicate_issue=True)
    try:
        with pytest.raises(RuntimeError, match="duplicate legacy issue codes"):
            command.upgrade(config, "head")
        assert "content_sha256" not in {item["name"] for item in inspect(engine).get_columns("taxonomy_versions")}
        assert "taxonomy_version_approvals" not in inspect(engine).get_table_names()
        with engine.connect() as connection:
            assert connection.exec_driver_sql("SELECT version_num FROM alembic_version").scalar_one() == "pp015_reconciliation_001"
            assert connection.exec_driver_sql(
                "SELECT category_code, display_name FROM taxonomy_issue_codes WHERE taxonomy_version_id = 'old-active' ORDER BY category_code"
            ).all() == [("a_inner", "Active display"), ("z_outer", "Pre-upgrade duplicate")]
            assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    finally:
        engine.dispose()

