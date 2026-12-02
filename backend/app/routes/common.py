from datetime import date

from flask import abort, jsonify, request
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..extensions import db
from ..models import ActivityLog, Project, User, UserStory


def success_response(data, status_code=200):
    return jsonify({"success": True, "data": data, "error": None}), status_code


def request_data(allowed_fields, required_fields=()):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, description="Request body must be a JSON object.")

    unknown_fields = set(data) - set(allowed_fields)
    if unknown_fields:
        abort(
            400,
            description=f"Unknown field(s): {', '.join(sorted(unknown_fields))}.",
        )

    missing_fields = set(required_fields) - data.keys()
    if missing_fields:
        abort(
            400,
            description=f"Missing required field(s): {', '.join(sorted(missing_fields))}.",
        )
    return data


def required_text(value, field_name, max_length=None):
    if not isinstance(value, str):
        abort(400, description=f"{field_name} must be a string.")

    normalized = value.strip()
    if not normalized:
        abort(400, description=f"{field_name} cannot be blank.")
    if max_length is not None and len(normalized) > max_length:
        abort(400, description=f"{field_name} must be at most {max_length} characters.")
    return normalized


def optional_text(value, field_name):
    if value is None:
        return None
    if not isinstance(value, str):
        abort(400, description=f"{field_name} must be a string or null.")
    return value.strip()


def optional_id(value, field_name):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        abort(400, description=f"{field_name} must be a positive integer or null.")
    return value


def query_id(value, field_name):
    if not isinstance(value, str) or not value.isdecimal():
        abort(400, description=f"{field_name} must be a positive integer.")
    parsed = int(value)
    if parsed <= 0:
        abort(400, description=f"{field_name} must be a positive integer.")
    return parsed


def optional_date(value, field_name):
    if value is None:
        return None
    if not isinstance(value, str):
        abort(400, description=f"{field_name} must be an ISO date string or null.")
    try:
        return date.fromisoformat(value)
    except ValueError:
        abort(400, description=f"{field_name} must use YYYY-MM-DD format.")


def require_user(user_id, field_name="user_id"):
    user_id = optional_id(user_id, field_name)
    if user_id is not None and db.session.get(User, user_id) is None:
        abort(404, description=f"User {user_id} was not found.")
    return user_id


def require_project(project_id):
    project = db.session.get(Project, project_id)
    if project is None:
        abort(404, description=f"Project {project_id} was not found.")
    return project


def require_story(story_id):
    story = db.session.get(UserStory, story_id)
    if story is None:
        abort(404, description=f"User story {story_id} was not found.")
    return story


def serialize_user(user, include_email=True):
    serialized = {
        "id": user.id,
        "name": user.name,
        "role": user.role,
    }
    if include_email:
        serialized["email"] = user.email
    return serialized


def serialize_project(
    project,
    current_user_role=None,
    can_claim=False,
):
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "status": project.status,
        "start_date": project.start_date.isoformat() if project.start_date else None,
        "end_date": project.end_date.isoformat() if project.end_date else None,
        "owner_id": project.owner_id,
        "current_user_role": current_user_role,
        "can_claim": can_claim,
        "created_at": project.created_at.isoformat() if project.created_at else None,
    }


def serialize_story(story):
    return {
        "id": story.id,
        "project_id": story.project_id,
        "title": story.title,
        "description": story.description,
        "priority": story.priority,
        "status": story.status,
        "assignee_id": story.assignee_id,
        "created_at": story.created_at.isoformat() if story.created_at else None,
    }


def serialize_task(task, current_user):
    from ..security import project_role

    project = task.story.project
    role = project_role(project, current_user)
    return {
        "id": task.id,
        "story_id": task.story_id,
        "story_title": task.story.title,
        "project_id": project.id,
        "project_name": project.name,
        "title": task.title,
        "description": task.description,
        "priority": task.priority,
        "status": task.status,
        "assignee_id": task.assignee_id,
        "assignee_name": task.assignee.name if task.assignee else None,
        "due_date": task.due_date.isoformat() if task.due_date else None,
        "can_update": role == "leader" or task.assignee_id == current_user.id,
        "can_manage": role == "leader",
        "created_at": task.created_at.isoformat() if task.created_at else None,
    }


def log_activity(action, entity_type, entity_id):
    from flask import g, has_request_context

    db.session.add(
        ActivityLog(
            user_id=(
                g.current_user.id
                if has_request_context() and hasattr(g, "current_user")
                else None
            ),
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
        )
    )


def commit_changes():
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        abort(409, description="The change conflicts with existing data.")
    except SQLAlchemyError:
        db.session.rollback()
        from flask import current_app

        current_app.logger.exception("Database operation failed")
        abort(500, description="The database operation could not be completed.")


def flush_changes():
    try:
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        abort(409, description="The change conflicts with existing data.")
    except SQLAlchemyError:
        db.session.rollback()
        from flask import current_app

        current_app.logger.exception("Database operation failed")
        abort(500, description="The database operation could not be completed.")


def handle_model_validation(error):
    db.session.rollback()
    abort(400, description=str(error))


def apply_fields(model, data, field_handlers):
    for field, value in data.items():
        try:
            setattr(model, field, field_handlers[field](value))
        except ValueError as error:
            handle_model_validation(error)
