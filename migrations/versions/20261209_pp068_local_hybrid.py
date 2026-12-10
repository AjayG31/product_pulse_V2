"""Add the isolated LOCAL_HYBRID provider and synthetic acknowledgement."""

from alembic import op
import sqlalchemy as sa


revision = "pp068_local_hybrid_001"
down_revision = "pp067_embedded_refs_001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    if not connection.connection.dbapi_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")

    with op.batch_alter_table("ingestion_jobs", recreate="always") as batch:
        batch.drop_constraint("ck_ingestion_jobs_mode", type_="check")
        batch.add_column(sa.Column("synthetic_data_acknowledged", sa.Boolean(), nullable=False, server_default=sa.text("0")))
        batch.create_check_constraint(
            "ck_ingestion_jobs_mode",
            "processing_mode IS NULL OR processing_mode IN ('HISTORICAL_BATCH', 'INCREMENTAL_RESPONSES', 'LOCAL_DEMO', 'LOCAL_HYBRID')",
        )
        batch.create_check_constraint(
            "ck_ingestion_jobs_synthetic_ack",
            "(processing_mode = 'LOCAL_HYBRID' AND synthetic_data_acknowledged = 1) OR "
            "((processing_mode IS NULL OR processing_mode <> 'LOCAL_HYBRID') AND synthetic_data_acknowledged = 0)",
        )

    with op.batch_alter_table("classifications", recreate="always") as batch:
        batch.drop_constraint("ck_classifications_api_path", type_="check")
        batch.drop_constraint("ck_classifications_provider", type_="check")
        batch.drop_constraint("ck_classifications_provider_provenance", type_="check")
        batch.add_column(sa.Column("model_revision", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("local_reference_library_version", sa.String(length=128), nullable=True))
        batch.add_column(sa.Column("local_threshold_version", sa.String(length=128), nullable=True))
        batch.create_check_constraint(
            "ck_classifications_api_path",
            "api_path IN ('RESPONSES', 'BATCH', 'LOCAL_DEMO', 'LOCAL_HYBRID')",
        )
        batch.create_check_constraint(
            "ck_classifications_provider",
            "classifier_provider IN ('OPENAI', 'LOCAL_DEMO', 'LOCAL_HYBRID')",
        )
        batch.create_check_constraint(
            "ck_classifications_provider_provenance",
            "(classifier_provider = 'OPENAI' AND api_path IN ('RESPONSES', 'BATCH') AND local_ruleset_version IS NULL "
            "AND model_revision IS NULL AND local_reference_library_version IS NULL AND local_threshold_version IS NULL) OR "
            "(classifier_provider = 'LOCAL_DEMO' AND api_path = 'LOCAL_DEMO' AND local_ruleset_version IS NOT NULL "
            "AND model_id IS NULL AND prompt_version IS NULL AND provider_request_id IS NULL "
            "AND input_tokens IS NULL AND output_tokens IS NULL AND estimated_cost_micro_usd IS NULL "
            "AND model_revision IS NULL AND local_reference_library_version IS NULL AND local_threshold_version IS NULL) OR "
            "(classifier_provider = 'LOCAL_HYBRID' AND api_path = 'LOCAL_HYBRID' AND local_ruleset_version IS NOT NULL "
            "AND model_id = 'sentence-transformers/all-MiniLM-L6-v2' AND model_revision IS NOT NULL "
            "AND local_reference_library_version IS NOT NULL AND local_threshold_version IS NOT NULL "
            "AND prompt_version IS NULL AND provider_request_id IS NULL AND input_tokens IS NULL "
            "AND output_tokens IS NULL AND estimated_cost_micro_usd IS NULL)",
        )

    if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("LOCAL_HYBRID migration would leave invalid foreign keys")
    if connection.exec_driver_sql("PRAGMA integrity_check").scalar_one() != "ok":
        raise RuntimeError("LOCAL_HYBRID migration would leave an invalid SQLite database")
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=OFF")


def downgrade() -> None:
    raise RuntimeError("The approved PP-068 migration is forward-only; restore a verified backup to recover.")
