from datetime import datetime, timezone

from flask import Blueprint, abort, request

from ..extensions import db
from ..models import Notification, Task
from ..security import current_user
from .common import commit_changes, success_response

notifications_blueprint = Blueprint(
    "notifications",
    __name__,
    url_prefix="/api/notifications",
)


def serialize_notification(notification):
    task = (
        db.session.get(Task, notification.entity_id)
        if notification.entity_type == "task"
        else None
    )
    return {
        "id": notification.id,
        "event_type": notification.event_type,
        "entity_type": notification.entity_type,
        "entity_id": notification.entity_id,
        "entity_title": task.title if task is not None else None,
        "project_id": notification.project_id,
        "project_name": notification.project.name,
        "actor_name": notification.actor.name if notification.actor else None,
        "created_at": notification.created_at.isoformat(),
        "read_at": notification.read_at.isoformat() if notification.read_at else None,
    }


@notifications_blueprint.get("")
def list_notifications():
    notifications = (
        Notification.query.filter_by(recipient_id=current_user().id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(30)
        .all()
    )
    return success_response([serialize_notification(item) for item in notifications])


@notifications_blueprint.patch("/<int:notification_id>")
def mark_notification_read(notification_id):
    notification = db.session.get(Notification, notification_id)
    if notification is None or notification.recipient_id != current_user().id:
        abort(404, description=f"Notification {notification_id} was not found.")

    body = request.get_json(silent=True)
    if not isinstance(body, dict) or set(body) != {"read"} or body["read"] is not True:
        abort(400, description='Provide {"read": true} to mark the notification as read.')

    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc).replace(tzinfo=None)
        commit_changes()
    return success_response(serialize_notification(notification))
