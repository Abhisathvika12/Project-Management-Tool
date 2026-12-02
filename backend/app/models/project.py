from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import required_text


class Project(db.Model):
    __tablename__ = "projects"
    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_projects_name_not_blank"),
        CheckConstraint(
            "length(trim(status)) > 0",
            name="ck_projects_status_not_blank",
        ),
        CheckConstraint(
            "end_date IS NULL OR start_date IS NULL OR end_date >= start_date",
            name="ck_projects_date_order",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(40), nullable=False, default="planning")
    start_date = db.Column(db.Date, nullable=True)
    end_date = db.Column(db.Date, nullable=True)
    owner_id = db.Column(
        db.Integer,
        db.ForeignKey(
            "users.id",
            name="fk_projects_owner_id_users",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )

    user_stories = db.relationship(
        "UserStory",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    owner = db.relationship(
        "User",
        back_populates="owned_projects",
        foreign_keys=[owner_id],
    )
    memberships = db.relationship(
        "ProjectMembership",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    invitations = db.relationship(
        "ProjectInvitation",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    notifications = db.relationship(
        "Notification",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    report_jobs = db.relationship(
        "ReportJob",
        back_populates="project",
        foreign_keys="ReportJob.project_id",
    )

    @validates("name", "status")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)

