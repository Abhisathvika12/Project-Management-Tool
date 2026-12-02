"""Track pending, accepted, and rejected project invitations.

Revision ID: 4f2c8a9d1e63
Revises: 8d1b4e7a2c90
"""
from alembic import op
import sqlalchemy as sa


revision = "4f2c8a9d1e63"
down_revision = "8d1b4e7a2c90"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {
        column["name"]
        for column in inspector.get_columns("project_invitations")
    }

    if "status" not in columns:
        op.add_column(
            "project_invitations",
            sa.Column(
                "status",
                sa.String(length=20),
                nullable=False,
                server_default="pending",
            ),
        )
    if "rejected_at" not in columns:
        op.add_column(
            "project_invitations",
            sa.Column("rejected_at", sa.DateTime(), nullable=True),
        )

    columns = {
        column["name"]
        for column in sa.inspect(bind).get_columns("project_invitations")
    }
    if "accepted_at" in columns:
        bind.execute(
            sa.text(
                "UPDATE project_invitations "
                "SET status = 'accepted' "
                "WHERE accepted_at IS NOT NULL AND status = 'pending'"
            )
        )
    bind.execute(
        sa.text(
            "UPDATE project_invitations "
            "SET status = 'rejected' "
            "WHERE rejected_at IS NOT NULL AND status = 'pending'"
        )
    )

    pending_rows = bind.execute(
        sa.text(
            "SELECT id, project_id, email FROM project_invitations "
            "WHERE status = 'pending' ORDER BY created_at DESC, id DESC"
        )
    ).fetchall()
    seen = set()
    for row in pending_rows:
        key = (row.project_id, row.email.strip().lower())
        if key in seen:
            bind.execute(
                sa.text(
                    "UPDATE project_invitations SET status = 'expired' "
                    "WHERE id = :invitation_id"
                ),
                {"invitation_id": row.id},
            )
        else:
            seen.add(key)

    index_names = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("project_invitations")
    }
    index_name = "uq_project_invitations_pending_project_email"
    if index_name not in index_names:
        op.create_index(
            index_name,
            "project_invitations",
            ["project_id", "email"],
            unique=True,
            sqlite_where=sa.text("status = 'pending'"),
        )


def downgrade():
    raise RuntimeError(
        "This migration is intentionally forward-only to preserve invitation history."
    )
