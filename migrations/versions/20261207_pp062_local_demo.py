"""Add isolated LOCAL_DEMO provenance and explicit source coverage."""

from alembic import op
import sqlalchemy as sa


revision = "pp062_local_demo_001"
down_revision = "pp038_taxonomy_001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    if not connection.connection.dbapi_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")

    with op.batch_alter_table("ingestion_jobs", recreate="always") as batch:
        batch.drop_constraint("ck_ingestion_jobs_mode", type_="check")
        batch.create_check_constraint(
            "ck_ingestion_jobs_mode",
            "processing_mode IS NULL OR processing_mode IN ('HISTORICAL_BATCH', 'INCREMENTAL_RESPONSES', 'LOCAL_DEMO')",
        )

    with op.batch_alter_table("classifications", recreate="always") as batch:
        batch.drop_constraint("ck_classifications_api_path", type_="check")
        batch.alter_column("prompt_version", existing_type=sa.String(length=128), nullable=True)
        batch.add_column(sa.Column("classifier_provider", sa.String(length=16), nullable=False, server_default="OPENAI"))
        batch.add_column(sa.Column("local_ruleset_version", sa.String(length=128), nullable=True))
        batch.create_check_constraint(
            "ck_classifications_api_path",
            "api_path IN ('RESPONSES', 'BATCH', 'LOCAL_DEMO')",
        )
        batch.create_check_constraint(
            "ck_classifications_provider",
            "classifier_provider IN ('OPENAI', 'LOCAL_DEMO')",
        )
        batch.create_check_constraint(
            "ck_classifications_provider_provenance",
            "(classifier_provider = 'OPENAI' AND api_path IN ('RESPONSES', 'BATCH') AND local_ruleset_version IS NULL) OR "
            "(classifier_provider = 'LOCAL_DEMO' AND api_path = 'LOCAL_DEMO' AND local_ruleset_version IS NOT NULL "
            "AND model_id IS NULL AND prompt_version IS NULL AND provider_request_id IS NULL "
            "AND input_tokens IS NULL AND output_tokens IS NULL AND estimated_cost_micro_usd IS NULL)",
        )

    connection.exec_driver_sql("UPDATE classifications SET classifier_provider = 'OPENAI'")
    op.create_table(
        "source_coverage",
        sa.Column("coverage_id", sa.String(length=36), primary_key=True),
        sa.Column("source_type", sa.String(length=16), nullable=False),
        sa.Column("scope_type", sa.String(length=64), nullable=False),
        sa.Column("scope_key", sa.String(length=512), nullable=False),
        sa.Column("window_start_utc", sa.String(length=24), nullable=False),
        sa.Column("window_end_utc", sa.String(length=24), nullable=False),
        sa.Column("completeness_status", sa.String(length=16), nullable=False),
        sa.Column("ingestion_job_id", sa.String(length=36), nullable=True),
        sa.Column("declared_by", sa.String(length=36), nullable=True),
        sa.Column("declared_at", sa.String(length=24), nullable=False),
        sa.Column("evidence_note", sa.Text(), nullable=True),
        sa.CheckConstraint("source_type IN ('REVIEW', 'RETURN', 'AGGREGATE')", name="ck_source_coverage_source_type"),
        sa.CheckConstraint("completeness_status IN ('COMPLETE', 'INCOMPLETE', 'UNKNOWN')", name="ck_source_coverage_status"),
        sa.CheckConstraint("window_end_utc > window_start_utc", name="ck_source_coverage_window"),
        sa.ForeignKeyConstraint(["ingestion_job_id"], ["ingestion_jobs.job_id"], name="fk_source_coverage_ingestion_job", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["declared_by"], ["users.user_id"], name="fk_source_coverage_declared_by", ondelete="RESTRICT"),
    )
    op.create_index(
        "ix_source_coverage_scope_window",
        "source_coverage",
        ["source_type", "scope_type", "scope_key", "window_start_utc", "window_end_utc"],
    )
    if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("LOCAL_DEMO migration would leave invalid foreign keys")
    if connection.exec_driver_sql("PRAGMA integrity_check").scalar_one() != "ok":
        raise RuntimeError("LOCAL_DEMO migration would leave an invalid SQLite database")
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=OFF")


def downgrade() -> None:
    raise RuntimeError("The approved PP-062 migration is forward-only; restore a verified backup to recover.")
