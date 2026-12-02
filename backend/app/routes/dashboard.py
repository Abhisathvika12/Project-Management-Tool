from flask import Blueprint
from sqlalchemy import case, func, or_, select

from ..extensions import db
from ..models import (
    ActivityLog,
    Project,
    ProjectMembership,
    Task,
    User,
    UserStory,
)
from ..security import accessible_projects_query, current_user, is_team_leader
from .common import success_response

dashboard_blueprint = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")

COMPLETED_STATUSES = ("done", "completed")
PENDING_STATUSES = ("todo", "to do", "pending")
IN_PROGRESS_STATUSES = ("in_progress", "in progress", "in-progress")


@dashboard_blueprint.get("/stats")
def dashboard_stats():
    user = current_user()
    project_ids = accessible_projects_query(user).with_entities(Project.id).subquery()
    normalized_status = func.lower(func.trim(Task.status))
    task_query = select(
        func.count(Task.id).label("total_tasks"),
        func.coalesce(
            func.sum(case((normalized_status.in_(COMPLETED_STATUSES), 1), else_=0)),
            0,
        ).label("completed_tasks"),
        func.coalesce(
            func.sum(case((normalized_status.in_(PENDING_STATUSES), 1), else_=0)),
            0,
        ).label("pending_tasks"),
        func.coalesce(
            func.sum(case((normalized_status.in_(IN_PROGRESS_STATUSES), 1), else_=0)),
            0,
        ).label("in_progress_tasks"),
    ).select_from(Task).join(UserStory, Task.story_id == UserStory.id).where(
        UserStory.project_id.in_(select(project_ids.c.id))
    )
    if not is_team_leader(user):
        task_query = task_query.where(Task.assignee_id == user.id)
    task_totals = task_query.subquery()

    totals = db.session.execute(
        select(
            select(func.count(Project.id))
            .where(Project.id.in_(select(project_ids.c.id)))
            .scalar_subquery()
            .label("total_projects"),
            select(func.count(UserStory.id))
            .where(UserStory.project_id.in_(select(project_ids.c.id)))
            .scalar_subquery()
            .label("total_user_stories"),
            task_totals.c.total_tasks,
            task_totals.c.completed_tasks,
            task_totals.c.pending_tasks,
            task_totals.c.in_progress_tasks,
            select(func.count(func.distinct(ProjectMembership.user_id)))
            .where(ProjectMembership.project_id.in_(select(project_ids.c.id)))
            .scalar_subquery()
            .label("team_members"),
        )
    ).mappings().one()

    total_tasks = totals["total_tasks"]
    completion_percentage = (
        round((totals["completed_tasks"] / total_tasks) * 100, 1)
        if total_tasks
        else 0.0
    )
    return success_response(
        {
            "total_projects": totals["total_projects"],
            "total_user_stories": totals["total_user_stories"],
            "total_tasks": total_tasks,
            "completed_tasks": totals["completed_tasks"],
            "pending_tasks": totals["pending_tasks"],
            "in_progress_tasks": totals["in_progress_tasks"],
            "overall_completion_percentage": completion_percentage,
            "team_members": totals["team_members"],
            "role": user.role,
        }
    )


@dashboard_blueprint.get("/activities")
def dashboard_activities():
    project_ids = accessible_projects_query().with_entities(Project.id).subquery()
    story_ids = select(UserStory.id).where(
        UserStory.project_id.in_(select(project_ids.c.id))
    )
    task_ids = (
        select(Task.id)
        .join(UserStory, Task.story_id == UserStory.id)
        .where(UserStory.project_id.in_(select(project_ids.c.id)))
    )
    activities = (
        db.session.query(ActivityLog, User.name)
        .outerjoin(User, ActivityLog.user_id == User.id)
        .filter(
            or_(
                (ActivityLog.entity_type == "project")
                & ActivityLog.entity_id.in_(select(project_ids.c.id)),
                (ActivityLog.entity_type == "user_story")
                & ActivityLog.entity_id.in_(story_ids),
                (ActivityLog.entity_type == "task")
                & ActivityLog.entity_id.in_(task_ids),
                ActivityLog.user_id == current_user().id,
            )
        )
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .limit(10)
        .all()
    )
    return success_response(
        [
            {
                "action": activity.action,
                "entity_type": activity.entity_type,
                "entity_id": activity.entity_id,
                "user_name": user_name,
                "created_at": (
                    activity.created_at.isoformat()
                    if activity.created_at is not None
                    else None
                ),
            }
            for activity, user_name in activities
        ]
    )
