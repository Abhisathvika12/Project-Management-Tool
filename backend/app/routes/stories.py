from flask import Blueprint, abort

from ..extensions import db
from ..models import UserStory
from ..security import (
    current_user,
    require_project_assignee,
    require_project_leader,
    require_project_member,
)
from .common import (
    apply_fields,
    commit_changes,
    flush_changes,
    log_activity,
    optional_text,
    request_data,
    require_project,
    require_user,
    required_text,
    serialize_story,
    success_response,
)

stories_blueprint = Blueprint("stories", __name__, url_prefix="/api")
STORY_FIELDS = {"title", "description", "priority", "status", "assignee_id"}
STORY_HANDLERS = {
    "title": lambda value: required_text(value, "title", 200),
    "description": lambda value: optional_text(value, "description"),
    "priority": lambda value: required_text(value, "priority", 20),
    "status": lambda value: required_text(value, "status", 40),
    "assignee_id": lambda value: require_user(value, "assignee_id"),
}


@stories_blueprint.get("/projects/<int:project_id>/stories")
def list_stories(project_id):
    require_project_member(project_id)
    stories = (
        UserStory.query.filter_by(project_id=project_id)
        .order_by(UserStory.id)
        .all()
    )
    return success_response([serialize_story(story) for story in stories])


@stories_blueprint.post("/projects/<int:project_id>/stories")
def create_story(project_id):
    project = require_project_member(project_id)
    require_project_leader(project)
    data = request_data(STORY_FIELDS, {"title"})
    story = UserStory(project_id=project_id)
    apply_fields(story, data, STORY_HANDLERS)
    require_project_assignee(project.id, story.assignee_id)
    db.session.add(story)
    flush_changes()
    log_activity("created", "user_story", story.id)
    commit_changes()
    db.session.refresh(story)
    return success_response(serialize_story(story), 201)


@stories_blueprint.get("/stories/<int:story_id>")
def get_story(story_id):
    story = db.session.get(UserStory, story_id)
    if story is None:
        abort(404, description=f"User story {story_id} was not found.")
    require_project_member(story.project_id)
    return success_response(serialize_story(story))


@stories_blueprint.put("/stories/<int:story_id>")
def update_story(story_id):
    story = db.session.get(UserStory, story_id)
    if story is None:
        abort(404, description=f"User story {story_id} was not found.")
    project = require_project_member(story.project_id)
    require_project_leader(project)
    data = request_data(STORY_FIELDS)
    if not data:
        abort(400, description="At least one user story field must be provided.")
    apply_fields(story, data, STORY_HANDLERS)
    require_project_assignee(project.id, story.assignee_id)
    log_activity("updated", "user_story", story.id)
    commit_changes()
    return success_response(serialize_story(story))


@stories_blueprint.delete("/stories/<int:story_id>")
def delete_story(story_id):
    story = db.session.get(UserStory, story_id)
    if story is None:
        abort(404, description=f"User story {story_id} was not found.")
    project = require_project_member(story.project_id)
    require_project_leader(project)
    story_id = story.id
    log_activity("deleted", "user_story", story_id)
    db.session.delete(story)
    commit_changes()
    return success_response({"id": story_id, "deleted": True})
