from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import normalized_email, required_text


class User(db.Model):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_users_name_not_blank"),
        CheckConstraint("length(trim(email)) > 0", name="ck_users_email_not_blank"),
        CheckConstraint("length(trim(role)) > 0", name="ck_users_role_not_blank"),
    )

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(254), nullable=False, unique=True, index=True)
    role = db.Column(db.String(40), nullable=False, default="team_member")
    password_hash = db.Column(db.String(255), nullable=True)
    is_active = db.Column(
        db.Boolean,
        nullable=False,
        default=True,
        server_default=db.true(),
    )
    created_at = db.Column(
        db.DateTime,
        nullable=True,
        default=db.func.current_timestamp(),
    )

    user_stories = db.relationship(
        "UserStory",
        back_populates="assignee",
        foreign_keys="UserStory.assignee_id",
    )
    assigned_tasks = db.relationship(
        "Task",
        back_populates="assignee",
        foreign_keys="Task.assignee_id",
    )
    activity_logs = db.relationship("ActivityLog", back_populates="user")
    owned_projects = db.relationship(
        "Project",
        back_populates="owner",
        foreign_keys="Project.owner_id",
    )
    project_memberships = db.relationship(
        "ProjectMembership",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    invitations_sent = db.relationship(
        "ProjectInvitation",
        back_populates="invited_by",
        foreign_keys="ProjectInvitation.invited_by_id",
    )
    notifications_received = db.relationship(
        "Notification",
        back_populates="recipient",
        foreign_keys="Notification.recipient_id",
        cascade="all, delete-orphan",
    )
    notifications_sent = db.relationship(
        "Notification",
        back_populates="actor",
        foreign_keys="Notification.actor_id",
    )
    report_jobs = db.relationship(
        "ReportJob",
        back_populates="requested_by",
        foreign_keys="ReportJob.requested_by_id",
    )

    @validates("name", "role")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)

    @validates("email")
    def validate_email(self, _key, value):
        return normalized_email(value)
