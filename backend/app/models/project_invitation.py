from sqlalchemy import CheckConstraint, Index, text
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import normalized_email


class ProjectInvitation(db.Model):
    __tablename__ = "project_invitations"
    __table_args__ = (
        CheckConstraint(
            "length(trim(email)) > 0",
            name="ck_project_invitations_email_not_blank",
        ),
        CheckConstraint(
            "length(trim(token_hash)) > 0",
            name="ck_project_invitations_token_not_blank",
        ),
        Index(
            "uq_project_invitations_pending_project_email",
            "project_id",
            "email",
            unique=True,
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(
        db.Integer,
        db.ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    email = db.Column(db.String(254), nullable=False, index=True)
    token_hash = db.Column(db.String(64), nullable=False, unique=True)
    invited_by_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    expires_at = db.Column(db.DateTime, nullable=False)
    status = db.Column(
        db.String(20),
        nullable=False,
        default="pending",
        server_default="pending",
    )
    accepted_at = db.Column(db.DateTime, nullable=True)
    rejected_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )

    project = db.relationship("Project", back_populates="invitations")
    invited_by = db.relationship(
        "User",
        back_populates="invitations_sent",
        foreign_keys=[invited_by_id],
    )

    @validates("email")
    def validate_email(self, _key, value):
        return normalized_email(value)
