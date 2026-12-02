"""Add account, project membership, invitation, and notification fields.

Revision ID: c36f16c9f85d
Revises:
"""
from alembic import op
import sqlalchemy as sa


revision = "c36f16c9f85d"
down_revision = None
branch_labels = None
depends_on = None


def _tables():
    return set(sa.inspect(op.get_bind()).get_table_names())


def _columns(table_name):
    return {
        column["name"]
        for column in sa.inspect(op.get_bind()).get_columns(table_name)
    }


def _indexes(table_name):
    return {
        index["name"]
        for index in sa.inspect(op.get_bind()).get_indexes(table_name)
    }


def _create_index_if_missing(table_name, index_name, column_name):
    if index_name not in _indexes(table_name):
        op.create_index(index_name, table_name, [column_name], unique=False)


def upgrade():
    if "project_memberships" not in _tables():
        op.create_table(
            "project_memberships",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("role", sa.String(length=20), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(),
                server_default=sa.text("(CURRENT_TIMESTAMP)"),
                nullable=False,
            ),
            sa.CheckConstraint(
                "role IN ('leader', 'member')",
                name="ck_project_memberships_role",
            ),
            sa.ForeignKeyConstraint(
                ["project_id"],
                ["projects.id"],
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["users.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "project_id",
                "user_id",
                name="uq_project_memberships_project_user",
            ),
        )
    if "project_invitations" not in _tables():
        op.create_table(
            "project_invitations",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("email", sa.String(length=254), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("invited_by_id", sa.Integer(), nullable=True),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("accepted_at", sa.DateTime(), nullable=True),
            sa.Column(
                "created_at",
                sa.DateTime(),
                server_default=sa.text("(CURRENT_TIMESTAMP)"),
                nullable=False,
            ),
            sa.CheckConstraint(
                "length(trim(email)) > 0",
                name="ck_project_invitations_email_not_blank",
            ),
            sa.CheckConstraint(
                "length(trim(token_hash)) > 0",
                name="ck_project_invitations_token_not_blank",
            ),
            sa.ForeignKeyConstraint(
                ["invited_by_id"],
                ["users.id"],
                ondelete="SET NULL",
            ),
            sa.ForeignKeyConstraint(
                ["project_id"],
                ["projects.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("token_hash"),
        )
    if "notifications" not in _tables():
        op.create_table(
            "notifications",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("recipient_id", sa.Integer(), nullable=False),
            sa.Column("actor_id", sa.Integer(), nullable=True),
            sa.Column("project_id", sa.Integer(), nullable=False),
            sa.Column("event_type", sa.String(length=40), nullable=False),
            sa.Column("entity_type", sa.String(length=40), nullable=False),
            sa.Column("entity_id", sa.Integer(), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(),
                server_default=sa.text("(CURRENT_TIMESTAMP)"),
                nullable=False,
            ),
            sa.Column("read_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint(
                "length(trim(event_type)) > 0",
                name="ck_notifications_event_type_not_blank",
            ),
            sa.CheckConstraint(
                "length(trim(entity_type)) > 0",
                name="ck_notifications_entity_type_not_blank",
            ),
            sa.ForeignKeyConstraint(
                ["actor_id"],
                ["users.id"],
                ondelete="SET NULL",
            ),
            sa.ForeignKeyConstraint(
                ["project_id"],
                ["projects.id"],
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["recipient_id"],
                ["users.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
        )

    if "owner_id" not in _columns("projects"):
        op.get_bind().exec_driver_sql(
            "ALTER TABLE projects ADD COLUMN owner_id "
            "INTEGER REFERENCES users (id) ON DELETE SET NULL"
        )
    if "requested_by_id" not in _columns("report_jobs"):
        op.get_bind().exec_driver_sql(
            "ALTER TABLE report_jobs ADD COLUMN requested_by_id "
            "INTEGER REFERENCES users (id) ON DELETE SET NULL"
        )
    if "project_id" not in _columns("report_jobs"):
        op.get_bind().exec_driver_sql(
            "ALTER TABLE report_jobs ADD COLUMN project_id "
            "INTEGER REFERENCES projects (id) ON DELETE SET NULL"
        )
    if "password_hash" not in _columns("users"):
        op.add_column(
            "users",
            sa.Column("password_hash", sa.String(length=255), nullable=True),
        )
    if "is_active" not in _columns("users"):
        op.add_column(
            "users",
            sa.Column(
                "is_active",
                sa.Boolean(),
                server_default=sa.true(),
                nullable=False,
            ),
        )

    for table_name, index_name, column_name in (
        ("project_memberships", "ix_project_memberships_project_id", "project_id"),
        ("project_memberships", "ix_project_memberships_user_id", "user_id"),
        ("project_invitations", "ix_project_invitations_project_id", "project_id"),
        ("project_invitations", "ix_project_invitations_email", "email"),
        ("project_invitations", "ix_project_invitations_invited_by_id", "invited_by_id"),
        ("notifications", "ix_notifications_recipient_id", "recipient_id"),
        ("notifications", "ix_notifications_actor_id", "actor_id"),
        ("notifications", "ix_notifications_project_id", "project_id"),
        ("projects", "ix_projects_owner_id", "owner_id"),
        ("report_jobs", "ix_report_jobs_requested_by_id", "requested_by_id"),
        ("report_jobs", "ix_report_jobs_project_id", "project_id"),
    ):
        if column_name in _columns(table_name):
            _create_index_if_missing(table_name, index_name, column_name)


def downgrade():
    raise RuntimeError(
        "This migration is intentionally forward-only to avoid deleting account, "
        "membership, invitation, notification, or report data. Restore a database "
        "backup to roll back."
    )
