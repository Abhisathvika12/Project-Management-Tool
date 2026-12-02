from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import required_text


class ActivityLog(db.Model):
    __tablename__ = "activity_logs"
    __table_args__ = (
        CheckConstraint(
            "length(trim(action)) > 0",
            name="ck_activity_logs_action_not_blank",
        ),
        CheckConstraint(
            "length(trim(entity_type)) > 0",
            name="ck_activity_logs_entity_type_not_blank",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    action = db.Column(db.String(120), nullable=False)
    entity_type = db.Column(db.String(60), nullable=False)
    entity_id = db.Column(db.Integer, nullable=False)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )

    user = db.relationship("User", back_populates="activity_logs")

    @validates("action", "entity_type")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)
