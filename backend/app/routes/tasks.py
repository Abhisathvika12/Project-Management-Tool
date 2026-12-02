from flask import Blueprint, abort, request
from sqlalchemy import select

from ..extensions import db
from ..models import Notification, Project, Task, User, UserStory
from ..security import (
    accessible_projects_query,
    current_user,
    project_role,
    require_project_assignee,
    require_project_leader,
    require_project_member,
)
from .common import (
    apply_fields,
    commit_changes,
    flush_changes,
    log_activity,
    optional_date,
    optional_id,
    optional_text,
    query_id,
    request_data,
    require_story,
    require_user,
    required_text,
    serialize_task,
    success_response,
)

tasks_blueprint = Blueprint("tasks", __name__, url_prefix="/api")
TASK_FIELDS = {
    "title",
    "description",
    "priority",
    "status",
    "assignee_id",
    "due_date",
}
TASK_HANDLERS = {
    "title": lambda value: required_text(value, "title", 200),
    "description": lambda value: optional_text(value, "description"),
    "priority": lambda value: required_text(value, "priority", 20),
    "status": lambda value: required_text(value, "status", 40),
    "assignee_id": lambda value: require_user(value, "assignee_id"),
    "due_date": lambda value: optional_date(value, "due_date"),
}


def task_filters(query):
    filters = {}
    if "status" in query:
        filters["status"] = required_text(query["status"], "status", 40)
    if "assignee_id" in query:
        assignee_id = query_id(query["assignee_id"], "assignee_id")
        if db.session.get(User, assignee_id) is None:
            abort(404, description=f"User {assignee_id} was not found.")
        filters["assignee_id"] = assignee_id
    return filters


@tasks_blueprint.get("/stories/<int:story_id>/tasks")
def list_tasks(story_id):
    story = require_story(story_id)
    require_project_member(story.project_id)
    filters = task_filters(request.args)
    tasks = (
        Task.query.filter_by(story_id=story_id, **filters)
        .order_by(Task.id)
        .all()
    )
    return success_response(
        [serialize_task(task, current_user()) for task in tasks]
    )


@tasks_blueprint.get("/tasks")
def list_accessible_tasks():
    filters = task_filters(request.args)
    project_ids = accessible_projects_query().with_entities(Project.id).subquery()
    tasks_query = (
        Task.query.join(UserStory, Task.story_id == UserStory.id)
        .filter(UserStory.project_id.in_(select(project_ids.c.id)))
    )
    if "mine" in request.args:
        if request.args["mine"].lower() not in {"true", "false", "1", "0"}:
            abort(400, description="mine must be true or false.")
        if request.args["mine"].lower() in {"true", "1"}:
            filters["assignee_id"] = current_user().id
    if "project_id" in request.args:
        project_id = query_id(request.args["project_id"], "project_id")
        require_project_member(project_id)
        tasks_query = tasks_query.filter(UserStory.project_id == project_id)
    if "status" in filters:
        tasks_query = tasks_query.filter(Task.status == filters["status"])
    if "assignee_id" in filters:
        tasks_query = tasks_query.filter(Task.assignee_id == filters["assignee_id"])
    tasks = tasks_query.order_by(Task.id).all()
    return success_response(
        [serialize_task(task, current_user()) for task in tasks]
    )


@tasks_blueprint.post("/stories/<int:story_id>/tasks")
def create_task(story_id):
    story = require_story(story_id)
    project = require_project_member(story.project_id)
    require_project_leader(project)
    data = request_data(TASK_FIELDS, {"title"})
    task = Task(story_id=story_id)
    apply_fields(task, data, TASK_HANDLERS)
    require_project_assignee(project.id, task.assignee_id)
    db.session.add(task)
    flush_changes()
    if task.assignee_id is not None and task.assignee_id != current_user().id:
        db.session.add(
            Notification(
                recipient_id=task.assignee_id,
                actor_id=current_user().id,
                project_id=project.id,
                event_type="task_assigned",
                entity_type="task",
                entity_id=task.id,
            )
        )
    log_activity("created", "task", task.id)
    commit_changes()
    db.session.refresh(task)
    return success_response(serialize_task(task, current_user()), 201)


@tasks_blueprint.get("/tasks/<int:task_id>")
def get_task(task_id):
    task = db.session.get(Task, task_id)
    if task is None:
        abort(404, description=f"Task {task_id} was not found.")
    require_project_member(task.story.project_id)
    return success_response(serialize_task(task, current_user()))


@tasks_blueprint.put("/tasks/<int:task_id>")
def update_task(task_id):
    task = db.session.get(Task, task_id)
    if task is None:
        abort(404, description=f"Task {task_id} was not found.")
    project = require_project_member(task.story.project_id)
    data = request_data(TASK_FIELDS)
    if not data:
        abort(400, description="At least one task field must be provided.")
    previous_assignee_id = task.assignee_id
    if project_role(project) == "leader":
        require_project_leader(project)
    elif task.assignee_id != current_user().id or set(data) != {"status"}:
        abort(
            403,
            description="Team members may update only the status of their own assigned tasks.",
        )
    elif data.get("status") not in {"todo", "in_progress", "done"}:
        abort(400, description="Task status must be todo, in_progress, or done.")
    apply_fields(task, data, TASK_HANDLERS)
    require_project_assignee(project.id, task.assignee_id)
    if (
        task.assignee_id is not None
        and task.assignee_id != previous_assignee_id
        and task.assignee_id != current_user().id
    ):
        db.session.add(
            Notification(
                recipient_id=task.assignee_id,
                actor_id=current_user().id,
                project_id=project.id,
                event_type="task_assigned",
                entity_type="task",
                entity_id=task.id,
            )
        )
    log_activity("updated", "task", task.id)
    commit_changes()
    return success_response(serialize_task(task, current_user()))


@tasks_blueprint.delete("/tasks/<int:task_id>")
def delete_task(task_id):
    task = db.session.get(Task, task_id)
    if task is None:
        abort(404, description=f"Task {task_id} was not found.")
    project = require_project_member(task.story.project_id)
    require_project_leader(project)
    task_id = task.id
    log_activity("deleted", "task", task_id)
    db.session.delete(task)
    commit_changes()
    return success_response({"id": task_id, "deleted": True})
