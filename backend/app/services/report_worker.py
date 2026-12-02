import csv
import logging
import os
import time

from sqlalchemy import case, func, select, text

from ..extensions import db
from ..models import Project, ProjectMembership, ReportJob, Task, UserStory

logger = logging.getLogger(__name__)

PENDING = "Pending"
PROCESSING = "Processing"
COMPLETED = "Completed"
FAILED = "Failed"
SUPPORTED_REPORT_TYPES = {"project_summary"}
COMPLETED_TASK_STATUSES = ("done", "completed")
PENDING_TASK_STATUSES = ("todo", "to do", "pending")
IN_PROGRESS_TASK_STATUSES = ("in_progress", "in progress", "in-progress")


def claim_next_job(app):
    """Atomically transition one queued job to Processing using SQLite's write lock."""
    with app.app_context():
        with db.engine.connect() as connection:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            try:
                row = connection.execute(
                    text(
                        """
                        SELECT id
                        FROM report_jobs
                        WHERE status = :pending
                        ORDER BY created_at, id
                        LIMIT 1
                        """
                    ),
                    {"pending": PENDING},
                ).first()
                if row is None:
                    connection.commit()
                    return None

                result = connection.execute(
                    text(
                        """
                        UPDATE report_jobs
                        SET status = :processing, updated_at = CURRENT_TIMESTAMP
                        WHERE id = :job_id AND status = :pending
                        """
                    ),
                    {
                        "processing": PROCESSING,
                        "job_id": row.id,
                        "pending": PENDING,
                    },
                )
                connection.commit()
                return row.id if result.rowcount == 1 else None
            except Exception:
                connection.rollback()
                raise


def recover_stale_jobs(app):
    """Requeue expired worker claims, or fail them when retries are exhausted."""
    with app.app_context():
        stale_seconds = int(app.config["REPORT_JOB_STALE_AFTER_SECONDS"])
        max_retries = int(app.config["REPORT_MAX_RETRIES"])
        modifier = f"-{max(0, stale_seconds)} seconds"
        result = db.session.execute(
            text(
                """
                UPDATE report_jobs
                SET status = CASE
                        WHEN retry_count < :max_retries THEN :pending
                        ELSE :failed
                    END,
                    retry_count = CASE
                        WHEN retry_count < :max_retries THEN retry_count + 1
                        ELSE retry_count
                    END,
                    error_message = :message,
                    updated_at = CURRENT_TIMESTAMP
                WHERE status = :processing
                    AND updated_at <= datetime('now', :modifier)
                """
            ),
            {
                "max_retries": max_retries,
                "pending": PENDING,
                "failed": FAILED,
                "message": "Worker stopped before completing this job; retrying.",
                "processing": PROCESSING,
                "modifier": modifier,
            },
        )
        db.session.commit()
        return result.rowcount


def _project_summary_rows(project_ids=None):
    normalized_status = func.lower(func.trim(Task.status))
    query = select(
        Project.id,
        Project.name,
        Project.status,
        func.count(func.distinct(UserStory.id)).label("total_stories"),
        func.count(Task.id).label("total_tasks"),
        func.coalesce(
            func.sum(
                case(
                    (normalized_status.in_(COMPLETED_TASK_STATUSES), 1),
                    else_=0,
                )
            ),
            0,
        ).label("completed_tasks"),
        func.coalesce(
            func.sum(
                case(
                    (normalized_status.in_(PENDING_TASK_STATUSES), 1),
                    else_=0,
                )
            ),
            0,
        ).label("pending_tasks"),
        func.coalesce(
            func.sum(
                case(
                    (normalized_status.in_(IN_PROGRESS_TASK_STATUSES), 1),
                    else_=0,
                )
            ),
            0,
        ).label("in_progress_tasks"),
    )
    query = (
        query
        .outerjoin(UserStory, UserStory.project_id == Project.id)
        .outerjoin(Task, Task.story_id == UserStory.id)
        .group_by(Project.id)
        .order_by(Project.id)
    )
    if project_ids is not None:
        query = query.where(Project.id.in_(project_ids))
    return db.session.execute(query).mappings().all()


def write_project_summary(app, job_id):
    with app.app_context():
        job = db.session.get(ReportJob, job_id)
        if job is None:
            raise ValueError(f"Report job {job_id} was not found.")
        report_directory = os.path.realpath(app.config["REPORTS_DIRECTORY"])
        os.makedirs(report_directory, exist_ok=True)
        filename = f"project-summary-{job_id}.csv"
        output_path = os.path.join(report_directory, filename)
        temporary_path = f"{output_path}.tmp"
        if job.project_id is not None:
            project_ids = [job.project_id]
        elif job.requested_by_id is not None:
            owned_ids = db.session.query(Project.id).filter(
                Project.owner_id == job.requested_by_id
            )
            member_led_ids = db.session.query(ProjectMembership.project_id).filter_by(
                user_id=job.requested_by_id,
                role="leader",
            )
            project_ids = [row[0] for row in owned_ids.union(member_led_ids).all()]
        else:
            project_ids = []
        rows = _project_summary_rows(project_ids)

        try:
            with open(temporary_path, "w", newline="", encoding="utf-8") as report_file:
                writer = csv.writer(report_file)
                writer.writerow(
                    [
                        "project_id",
                        "project_name",
                        "project_status",
                        "total_stories",
                        "total_tasks",
                        "completed_tasks",
                        "pending_tasks",
                        "in_progress_tasks",
                    ]
                )
                for row in rows:
                    writer.writerow(
                        [
                            row["id"],
                            row["name"],
                            row["status"],
                            row["total_stories"],
                            row["total_tasks"],
                            row["completed_tasks"],
                            row["pending_tasks"],
                            row["in_progress_tasks"],
                        ]
                    )
            os.replace(temporary_path, output_path)
        except Exception:
            if os.path.exists(temporary_path):
                os.remove(temporary_path)
            raise

        return output_path


def _record_failure(app, job_id, error):
    with app.app_context():
        db.session.rollback()
        job = db.session.get(ReportJob, job_id)
        if job is None:
            logger.error("Report job %s disappeared after processing failed", job_id)
            return

        max_retries = int(app.config["REPORT_MAX_RETRIES"])
        job.error_message = f"{type(error).__name__}: {error}"[:1000]
        if job.retry_count < max_retries:
            job.retry_count += 1
            job.status = PENDING
        else:
            job.status = FAILED

        try:
            db.session.commit()
        except Exception:
            db.session.rollback()
            logger.exception("Could not save failure state for report job %s", job_id)


def process_claimed_job(app, job_id):
    with app.app_context():
        job = db.session.get(ReportJob, job_id)
        if job is None or job.status != PROCESSING:
            return False

        try:
            if job.report_type not in SUPPORTED_REPORT_TYPES:
                raise ValueError(f"Unsupported report type: {job.report_type}")

            output_path = write_project_summary(app, job_id)
            job.file_path = output_path
            job.error_message = None
            job.status = COMPLETED
            db.session.commit()
            return True
        except Exception as error:
            db.session.rollback()
            logger.exception("Report job %s failed", job_id)
            _record_failure(app, job_id, error)
            return False


def run_one_job(app):
    job_id = claim_next_job(app)
    if job_id is None:
        return False
    process_claimed_job(app, job_id)
    return True


def run_worker(app, poll_interval=2):
    recover_stale_jobs(app)
    last_recovery = time.monotonic()
    recovery_interval = min(
        max(1, int(app.config["REPORT_JOB_STALE_AFTER_SECONDS"] / 2)),
        60,
    )
    while True:
        if run_one_job(app):
            continue

        if time.monotonic() - last_recovery >= recovery_interval:
            recover_stale_jobs(app)
            last_recovery = time.monotonic()
        time.sleep(poll_interval)
