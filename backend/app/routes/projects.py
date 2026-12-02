from flask import Blueprint, abort

from ..extensions import db
from ..models import Project
from ..security import (
    accessible_projects_query,
    current_user,
    is_team_leader,
    project_role,
    require_project_leader,
    require_project_member,
    require_platform_leader,
)
from .common import (
    apply_fields,
    commit_changes,
    flush_changes,
    log_activity,
    optional_date,
    optional_text,
    request_data,
    required_text,
    serialize_project,
    success_response,
)

projects_blueprint = Blueprint("projects", __name__, url_prefix="/api/projects")

PROJECT_FIELDS = {
    "name",
    "description",
    "status",
    "start_date",
    "end_date",
}
PROJECT_HANDLERS = {
    "name": lambda value: required_text(value, "name", 160),
    "description": lambda value: optional_text(value, "description"),
    "status": lambda value: required_text(value, "status", 40),
    "start_date": lambda value: optional_date(value, "start_date"),
    "end_date": lambda value: optional_date(value, "end_date"),
}


@projects_blueprint.get("")
def list_projects():
    return success_response(
        [
            serialize_project(
                project,
                current_user_role=project_role(project),
                can_claim=(
                    is_team_leader()
                    and project.owner_id is None
                    and project_role(project) is None
                ),
            )
            for project in accessible_projects_query().order_by(Project.id).all()
        ]
    )


@projects_blueprint.post("")
def create_project():
    require_platform_leader()
    data = request_data(PROJECT_FIELDS, {"name"})
    project = Project(owner_id=current_user().id)
    apply_fields(project, data, PROJECT_HANDLERS)
    validate_date_order(project.start_date, project.end_date)
    db.session.add(project)
    flush_changes()
    from ..models import ProjectMembership

    db.session.add(
        ProjectMembership(
            project_id=project.id,
            user_id=current_user().id,
            role="leader",
        )
    )
    log_activity("created", "project", project.id)
    commit_changes()
    db.session.refresh(project)
    return success_response(
        serialize_project(project, current_user_role="leader"),
        201,
    )


@projects_blueprint.get("/<int:project_id>")
def get_project(project_id):
    project = require_project_member(project_id)
    return success_response(
        serialize_project(
            project,
            current_user_role=project_role(project),
            can_claim=is_team_leader() and project.owner_id is None,
        )
    )


@projects_blueprint.put("/<int:project_id>")
def update_project(project_id):
    project = require_project_member(project_id)
    require_project_leader(project)
    data = request_data(PROJECT_FIELDS)
    if not data:
        abort(400, description="At least one project field must be provided.")
    apply_fields(project, data, PROJECT_HANDLERS)
    validate_date_order(project.start_date, project.end_date)
    log_activity("updated", "project", project.id)
    commit_changes()
    return success_response(serialize_project(project, current_user_role="leader"))


@projects_blueprint.delete("/<int:project_id>")
def delete_project(project_id):
    project = require_project_member(project_id)
    require_project_leader(project)
    project_id = project.id
    log_activity("deleted", "project", project_id)
    db.session.delete(project)
    commit_changes()
    return success_response({"id": project_id, "deleted": True})


def validate_date_order(start_date, end_date):
    if start_date is not None and end_date is not None and end_date < start_date:
        abort(400, description="end_date must be on or after start_date.")
