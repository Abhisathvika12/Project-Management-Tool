from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import required_text


class UserStory(db.Model):
    __tablename__ = "user_stories"
    __table_args__ = (
        CheckConstraint(
            "length(trim(title)) > 0",
            name="ck_user_stories_title_not_blank",
        ),
        CheckConstraint(
            "length(trim(priority)) > 0",
            name="ck_user_stories_priority_not_blank",
        ),
        CheckConstraint(
            "length(trim(status)) > 0",
            name="ck_user_stories_status_not_blank",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(
        db.Integer,
        db.ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=True)
    priority = db.Column(db.String(20), nullable=False, default="medium")
    status = db.Column(db.String(40), nullable=False, default="backlog")
    assignee_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )

    project = db.relationship("Project", back_populates="user_stories")
    assignee = db.relationship(
        "User",
        back_populates="user_stories",
        foreign_keys=[assignee_id],
    )
    tasks = db.relationship(
        "Task",
        back_populates="story",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @validates("title", "priority", "status")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)
