from flask import Blueprint, abort
from sqlalchemy import or_, select

from ..extensions import db
from ..models import User
from ..security import require_platform_leader
from .common import success_response

users_blueprint = Blueprint("users", __name__, url_prefix="/api/users")


@users_blueprint.get("")
def list_users():
    require_platform_leader()
    users = User.query.order_by(User.name, User.id).all()
    return success_response([serialize_account(user) for user in users])


@users_blueprint.get("/<int:user_id>")
def get_user(user_id):
    require_platform_leader()
    user = db.session.get(User, user_id)
    if user is None:
        abort(404, description=f"User {user_id} was not found.")
    return success_response(serialize_account(user))


def serialize_account(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "is_active": user.is_active,
    }


@users_blueprint.post("")
@users_blueprint.put("/<int:user_id>")
@users_blueprint.delete("/<int:user_id>")
def reject_legacy_user_management(user_id=None):
    abort(
        403,
        description="Accounts are created through secure signup and project invitations.",
    )
