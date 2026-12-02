from flask import abort, g

from .extensions import db
from .models import Project, ProjectMembership

TEAM_LEADER = "team_leader"
TEAM_MEMBER = "team_member"


def current_user():
    return g.current_user


def is_team_leader(user=None):
    user = user or current_user()
    return user.role == TEAM_LEADER


def accessible_projects_query(user=None):
    from sqlalchemy import or_

    user = user or current_user()
    membership = Project.memberships.any(ProjectMembership.user_id == user.id)
    access_conditions = [Project.owner_id == user.id, membership]
    if is_team_leader(user):
        access_conditions.append(Project.owner_id.is_(None))
    return Project.query.filter(or_(*access_conditions))


def project_role(project, user=None):
    user = user or current_user()
    if project.owner_id == user.id:
        return "leader"
    membership = ProjectMembership.query.filter_by(
        project_id=project.id,
        user_id=user.id,
    ).first()
    return membership.role if membership else None


def require_project_member(project_id):
    project = db.session.get(Project, project_id)
    if project is None:
        abort(404, description=f"Project {project_id} was not found.")
    if project_role(project) is None and not (
        is_team_leader() and project.owner_id is None
    ):
        abort(403, description="You are not a member of this project.")
    return project


def require_project_leader(project):
    if not is_team_leader() or project_role(project) != "leader":
        abort(403, description="Only this project's leader can manage it.")
    return project


def require_platform_leader():
    if not is_team_leader():
        abort(403, description="This action requires a Team Leader account.")


def require_project_assignee(project_id, user_id):
    if user_id is None:
        return None
    membership = ProjectMembership.query.filter_by(
        project_id=project_id,
        user_id=user_id,
    ).first()
    if membership is None:
        project = db.session.get(Project, project_id)
        if project is None or project.owner_id != user_id:
            abort(400, description="The assignee must be a member of this project.")
    return user_id
