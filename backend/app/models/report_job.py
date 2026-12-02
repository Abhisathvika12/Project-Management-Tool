from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates

from ..extensions import db
from ..validation import required_text


class ReportJob(db.Model):
    __tablename__ = "report_jobs"
    __table_args__ = (
        CheckConstraint(
            "length(trim(status)) > 0",
            name="ck_report_jobs_status_not_blank",
        ),
        CheckConstraint(
            "length(trim(report_type)) > 0",
            name="ck_report_jobs_type_not_blank",
        ),
        CheckConstraint("retry_count >= 0", name="ck_report_jobs_retry_nonnegative"),
    )

    id = db.Column(db.Integer, primary_key=True)
    status = db.Column(db.String(30), nullable=False, default="pending")
    report_type = db.Column(db.String(60), nullable=False)
    requested_by_id = db.Column(
        db.Integer,
        db.ForeignKey(
            "users.id",
            name="fk_report_jobs_requested_by_id_users",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )
    project_id = db.Column(
        db.Integer,
        db.ForeignKey(
            "projects.id",
            name="fk_report_jobs_project_id_projects",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )
    file_path = db.Column(db.String(500), nullable=True)
    retry_count = db.Column(db.Integer, nullable=False, default=0)
    error_message = db.Column(db.Text, nullable=True)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
    )
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        server_default=db.func.current_timestamp(),
        onupdate=db.func.current_timestamp(),
    )

    requested_by = db.relationship("User", back_populates="report_jobs")
    project = db.relationship("Project", back_populates="report_jobs")

    @validates("status", "report_type")
    def validate_required_fields(self, _key, value):
        return required_text(value, _key)
