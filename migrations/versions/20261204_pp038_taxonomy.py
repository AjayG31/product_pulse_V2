"""Preserve taxonomy history while adding immutable draft and review storage."""

from alembic import op
import sqlalchemy as sa

from productpulse.taxonomy_content import canonical_taxonomy_content, taxonomy_content_digest


revision = "pp038_taxonomy_001"
down_revision = "pp015_reconciliation_001"
branch_labels = None
depends_on = None


_DIGEST_CHECK = "length(content_sha256) = 64 AND content_sha256 NOT GLOB '*[^0-9a-f]*'"
_IMMUTABLE_TABLES = ("taxonomy_categories", "taxonomy_issue_codes", "logical_defects", "taxonomy_version_approvals")
_VERSION_CONTENT_TABLES = ("taxonomy_categories", "taxonomy_issue_codes")


def _begin_sqlite_ddl(connection: sa.Connection) -> None:
    # Python's legacy SQLite transaction mode does not start a transaction for DDL.
    if not connection.connection.dbapi_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")


def _replace_version_table(connection: sa.Connection, *, add_digest_constraint: bool) -> None:
    # Rebuilding this parent temporarily invalidates inbound FK references. Check them
    # explicitly after the replacement before clearing SQLite's deferred DROP counter.
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")
    with op.batch_alter_table("taxonomy_versions", recreate="always") as batch:
        if add_digest_constraint:
            batch.alter_column("content_sha256", existing_type=sa.String(64), nullable=False)
            batch.create_unique_constraint("uq_taxonomy_versions_content_sha256", ["content_sha256"])
            batch.create_check_constraint("ck_taxonomy_versions_content_sha256", _DIGEST_CHECK)
        else:
            batch.drop_constraint("ck_taxonomy_versions_content_sha256", type_="check")
            batch.drop_constraint("uq_taxonomy_versions_content_sha256", type_="unique")
            batch.drop_column("content_sha256")
    if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("Taxonomy migration would leave invalid foreign keys")
    connection.exec_driver_sql("PRAGMA defer_foreign_keys=OFF")


def _legacy_digest(connection: sa.Connection, version_id: str, label: str) -> str:
    categories = connection.execute(sa.text(
        "SELECT category_code, category_kind, display_name FROM taxonomy_categories WHERE taxonomy_version_id = :id"
    ), {"id": version_id}).mappings()
    issues = connection.execute(sa.text(
        "SELECT i.active, i.category_code, i.specific_issue_code, i.logical_defect_id, i.display_name, d.meaning_description "
        "FROM taxonomy_issue_codes AS i JOIN logical_defects AS d ON d.logical_defect_id = i.logical_defect_id "
        "WHERE i.taxonomy_version_id = :id"
    ), {"id": version_id}).mappings()
    content = canonical_taxonomy_content(label, categories, (dict(row, active=bool(row["active"])) for row in issues))
    return taxonomy_content_digest(content)


def upgrade() -> None:
    connection = op.get_bind()
    _begin_sqlite_ddl(connection)
    duplicate = connection.execute(sa.text(
        "SELECT 1 FROM taxonomy_issue_codes "
        "GROUP BY taxonomy_version_id, specific_issue_code HAVING COUNT(*) > 1 LIMIT 1"
    )).first()
    if duplicate is not None:
        raise RuntimeError("Cannot migrate taxonomy data with duplicate legacy issue codes within a version")

    op.add_column("taxonomy_versions", sa.Column("content_sha256", sa.String(64), nullable=True))
    versions = connection.execute(sa.text("SELECT taxonomy_version_id, version_label FROM taxonomy_versions")).all()
    if versions:
        connection.execute(
            sa.text("UPDATE taxonomy_versions SET content_sha256 = :digest WHERE taxonomy_version_id = :version_id"),
            [{"digest": _legacy_digest(connection, version_id, label), "version_id": version_id} for version_id, label in versions],
        )
    _replace_version_table(connection, add_digest_constraint=True)

    op.create_index("uq_taxonomy_issue_version_code", "taxonomy_issue_codes", ["taxonomy_version_id", "specific_issue_code"], unique=True)
    op.create_index("ix_taxonomy_issue_code_identity", "taxonomy_issue_codes", ["specific_issue_code", "logical_defect_id"])
    op.create_table(
        "taxonomy_version_approvals",
        sa.Column("content_sha256", sa.String(64), sa.ForeignKey("taxonomy_versions.content_sha256", ondelete="RESTRICT"), primary_key=True),
        sa.Column("approval_reference", sa.Text(), nullable=False),
        sa.Column("approved_at", sa.String(24), nullable=False),
        sa.CheckConstraint("length(approval_reference) > 0", name="ck_taxonomy_approval_reference"),
    )
    op.create_table(
        "taxonomy_command_results",
        sa.Column("actor_user_id", sa.String(36), sa.ForeignKey("users.user_id", ondelete="RESTRICT"), primary_key=True),
        sa.Column("operation", sa.String(32), primary_key=True),
        sa.Column("key_sha256", sa.String(64), primary_key=True),
        sa.Column("request_sha256", sa.String(64), nullable=False),
        sa.Column("taxonomy_version_id", sa.String(128), sa.ForeignKey("taxonomy_versions.taxonomy_version_id", ondelete="RESTRICT"), nullable=False),
        sa.Column("response_text", sa.Text(), nullable=False),
    )
    connection.exec_driver_sql(
        "CREATE TRIGGER trg_taxonomy_version_content_immutable BEFORE UPDATE OF "
        "taxonomy_version_id, version_label, content_sha256, created_by, created_at ON taxonomy_versions "
        "BEGIN SELECT RAISE(ABORT, 'taxonomy version content is immutable'); END"
    )
    connection.exec_driver_sql(
        "CREATE TRIGGER trg_taxonomy_version_delete_immutable BEFORE DELETE ON taxonomy_versions "
        "BEGIN SELECT RAISE(ABORT, 'taxonomy version history is immutable'); END"
    )
    for table in _IMMUTABLE_TABLES:
        for event in ("UPDATE", "DELETE"):
            connection.exec_driver_sql(
                f"CREATE TRIGGER trg_{table}_{event.lower()}_immutable BEFORE {event} ON {table} "
                "BEGIN SELECT RAISE(ABORT, 'taxonomy content or approval is immutable'); END"
            )
    for table in _VERSION_CONTENT_TABLES:
        connection.exec_driver_sql(
            f"CREATE TRIGGER trg_{table}_insert_immutable BEFORE INSERT ON {table} "
            "WHEN EXISTS (SELECT 1 FROM taxonomy_versions WHERE taxonomy_version_id = NEW.taxonomy_version_id) "
            "BEGIN SELECT RAISE(ABORT, 'taxonomy version content is immutable'); END"
        )


def downgrade() -> None:
    connection = op.get_bind()
    _begin_sqlite_ddl(connection)
    has_evidence = connection.execute(sa.text(
        "SELECT EXISTS (SELECT 1 FROM taxonomy_version_approvals) "
        "OR EXISTS (SELECT 1 FROM taxonomy_command_results)"
    )).scalar_one()
    if has_evidence:
        raise RuntimeError("Cannot downgrade while taxonomy approval or command evidence exists")
    connection.exec_driver_sql("DROP TRIGGER trg_taxonomy_version_content_immutable")
    connection.exec_driver_sql("DROP TRIGGER trg_taxonomy_version_delete_immutable")
    for table in _IMMUTABLE_TABLES:
        for event in ("update", "delete"):
            connection.exec_driver_sql(f"DROP TRIGGER trg_{table}_{event}_immutable")
    for table in _VERSION_CONTENT_TABLES:
        connection.exec_driver_sql(f"DROP TRIGGER trg_{table}_insert_immutable")
    op.drop_table("taxonomy_command_results")
    op.drop_table("taxonomy_version_approvals")
    op.drop_index("ix_taxonomy_issue_code_identity", table_name="taxonomy_issue_codes")
    op.drop_index("uq_taxonomy_issue_version_code", table_name="taxonomy_issue_codes")
    _replace_version_table(connection, add_digest_constraint=False)
