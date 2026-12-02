import os

from flask import Blueprint, abort, current_app, request, send_file
from sqlalchemy import desc

from ..extensions import db
from ..models import ReportJob
from ..security import current_user, require_platform_leader, require_project_leader
from ..models import Project
from ..services.report_worker import PENDING, SUPPORTED_REPORT_TYPES
from .common import commit_changes, flush_changes, success_response

reports_blueprint = Blueprint("reports", __name__, url_prefix="/api/reports")


def serialize_job(job):
    return {
        "id": job.id,
        "status": job.status,
        "report_type": job.report_type,
        "project_id": job.project_id,
        "retry_count": job.retry_count,
        "error_message": job.error_message,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "updated_at": job.updated_at.isoformat() if job.updated_at else None,
        "download_url": (
            f"/api/reports/download/{job.id}" if job.status == "Completed" else None
        ),
    }


@reports_blueprint.post("/generate")
def generate_report():
    require_platform_leader()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, description="Request body must be a JSON object.")
    if set(data) not in ({"report_type"}, {"report_type", "project_id"}):
        abort(400, description="Provide report_type and an optional project_id.")

    report_type = data["report_type"]
    if not isinstance(report_type, str) or report_type not in SUPPORTED_REPORT_TYPES:
        abort(
            400,
            description="report_type must be 'project_summary'.",
        )

    project_id = data.get("project_id")
    if project_id is not None:
        if isinstance(project_id, bool) or not isinstance(project_id, int) or project_id < 1:
            abort(400, description="project_id must be a positive integer.")
        project = db.session.get(Project, project_id)
        if project is None:
            abort(404, description=f"Project {project_id} was not found.")
        require_project_leader(project)

    job = ReportJob(
        status=PENDING,
        report_type=report_type,
        requested_by_id=current_user().id,
        project_id=project_id,
    )
    db.session.add(job)
    flush_changes()
    commit_changes()
    db.session.refresh(job)
    return success_response(
        {"job_id": job.id, "status": job.status},
        202,
    )


@reports_blueprint.get("/jobs")
def list_report_jobs():
    jobs = ReportJob.query.order_by(
        desc(ReportJob.created_at),
        desc(ReportJob.id),
    ).filter_by(requested_by_id=current_user().id).all()
    return success_response([serialize_job(job) for job in jobs])


@reports_blueprint.get("/jobs/<int:job_id>")
def get_report_job(job_id):
    job = db.session.get(ReportJob, job_id)
    if job is None or job.requested_by_id != current_user().id:
        abort(404, description=f"Report job {job_id} was not found.")
    return success_response(serialize_job(job))


@reports_blueprint.get("/download/<int:job_id>")
def download_report(job_id):
    job = db.session.get(ReportJob, job_id)
    if job is None or job.requested_by_id != current_user().id:
        abort(404, description=f"Report job {job_id} was not found.")
    if job.status != "Completed":
        abort(409, description="The report is not complete yet.")

    report_directory = os.path.realpath(current_app.config["REPORTS_DIRECTORY"])
    expected_path = os.path.realpath(
        os.path.join(report_directory, f"project-summary-{job.id}.csv")
    )
    stored_path = os.path.realpath(job.file_path or "")
    if stored_path != expected_path or not os.path.isfile(expected_path):
        abort(404, description="The completed report file is unavailable.")

    return send_file(
        expected_path,
        mimetype="text/csv",
        as_attachment=True,
        download_name=f"project-summary-{job.id}.csv",
    )
