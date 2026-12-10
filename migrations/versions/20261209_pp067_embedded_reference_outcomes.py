"""Persist immutable embedded-reference preview outcomes."""

from alembic import op
import sqlalchemy as sa


revision = "pp067_embedded_refs_001"
down_revision = "pp062_local_demo_001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "upload_preview_rows",
        sa.Column("reference_outcomes_text", sa.Text(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    raise RuntimeError("The approved PP-067 migration is forward-only; restore a verified backup to recover.")
