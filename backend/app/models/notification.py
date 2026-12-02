from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import required_text


class Notification(db.Model):
    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(
            "length(trim(event_type)) > 0",
            name="ck_notifications_event_type_not_blank",
        ),
        CheckConstraint(
            "length(trim(entity_type)) > 0",
            name="ck_notifications_entity_type_not_blank",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    recipient_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    project_id = db.Column(
        db.Integer,
        db.ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type = db.Column(db.String(40), nullable=False)
    entity_type = db.Column(db.String(40), nullable=False)
    entity_id = db.Column(db.Integer, nullable=False)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )
    read_at = db.Column(db.DateTime, nullable=True)

    recipient = db.relationship(
        "User",
        back_populates="notifications_received",
        foreign_keys=[recipient_id],
    )
    actor = db.relationship(
        "User",
        back_populates="notifications_sent",
        foreign_keys=[actor_id],
    )
    project = db.relationship("Project", back_populates="notifications")

    @validates("event_type", "entity_type")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)
