"""Add an optional account creation timestamp.

Revision ID: 8d1b4e7a2c90
Revises: c36f16c9f85d
"""
from alembic import op
import sqlalchemy as sa


revision = "8d1b4e7a2c90"
down_revision = "c36f16c9f85d"
branch_labels = None
depends_on = None


def upgrade():
    columns = {
        column["name"]
        for column in sa.inspect(op.get_bind()).get_columns("users")
    }
    if "created_at" not in columns:
        op.add_column(
            "users",
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )


def downgrade():
    raise RuntimeError(
        "This migration is intentionally forward-only to preserve account metadata."
    )
