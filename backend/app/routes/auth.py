import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from ..extensions import db
from ..models import ProjectInvitation, User
from ..security import TEAM_LEADER, TEAM_MEMBER
from ..validation import normalized_email
from .common import commit_changes, flush_changes, success_response

auth_blueprint = Blueprint("auth", __name__, url_prefix="/api/auth")
INVITATION_LIFETIME = timedelta(days=7)
MINIMUM_PASSWORD_LENGTH = 12


def serialize_account(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
    }


def _request_body(fields, optional_fields=()):
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        abort(400, description="A JSON object is required.")
    keys = set(body)
    if not fields.issubset(keys) or not keys.issubset(fields | set(optional_fields)):
        abort(
            400,
            description=f"Provide required fields: {', '.join(sorted(fields))}.",
        )
    return body


def _clean_name(value):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 120:
        abort(400, description="name is required and must be at most 120 characters.")
    return value.strip()


def _clean_email(value):
    try:
        return normalized_email(value)
    except (TypeError, ValueError):
        abort(400, description="email must be a valid email address.")


def _clean_password(value):
    if not isinstance(value, str) or len(value) < MINIMUM_PASSWORD_LENGTH:
        abort(
            400,
            description=f"Password must be at least {MINIMUM_PASSWORD_LENGTH} characters.",
        )
    if len(value) > 1024:
        abort(400, description="Password must be 1024 characters or fewer.")
    return value


def _hashed_invitation_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _active_invitation(token):
    if not isinstance(token, str) or not token:
        abort(404, description="This invitation is invalid or has expired.")
    invitation = ProjectInvitation.query.filter_by(
        token_hash=_hashed_invitation_token(token)
    ).first()
    if (
        invitation is None
        or invitation.status != "pending"
        or invitation.expires_at <= datetime.now(timezone.utc).replace(tzinfo=None)
    ):
        abort(404, description="This invitation is invalid or has expired.")
    return invitation


def _establish_session(user):
    session.clear()
    session.permanent = True
    session["user_id"] = user.id
    session["csrf_token"] = secrets.token_urlsafe(32)
    return {"user": serialize_account(user), "csrf_token": session["csrf_token"]}


@auth_blueprint.get("/invitations/<token>")
def invitation_preview(token):
    invitation = _active_invitation(token)
    return success_response(
        {
            "email": invitation.email,
            "project_name": invitation.project.name,
            "expires_at": invitation.expires_at.isoformat(),
        }
    )


@auth_blueprint.post("/register")
def register_account():
    body = _request_body(
        {"name", "email", "password", "role"},
        {"invite_token"},
    )
    name = _clean_name(body["name"])
    email = _clean_email(body["email"])
    role = body["role"]
    if not isinstance(role, str) or role not in {TEAM_LEADER, TEAM_MEMBER}:
        abort(400, description="role must be team_leader or team_member.")

    invitation = None
    if "invite_token" in body:
        invitation = _active_invitation(body["invite_token"])
        if email != invitation.email:
            abort(400, description="The account email must match the project invitation.")
        if role != TEAM_MEMBER:
            abort(400, description="Project invitations can only create Team Member accounts.")

    password_hash = generate_password_hash(_clean_password(body["password"]))

    user = User.query.filter_by(email=email).first()
    if user is not None and user.password_hash is not None:
        abort(409, description="An account already exists for this email. Please log in.")
    if user is not None and invitation is None:
        abort(
            409,
            description=(
                "This email is linked to existing project data. "
                "Use a project invitation to activate the legacy account."
            ),
        )
    if user is None:
        user = User(
            name=name,
            email=email,
            role=role,
        )
        db.session.add(user)
        flush_changes()
    else:
        user.name = name
        user.role = role
        user.is_active = True
    user.password_hash = password_hash

    flush_changes()
    commit_changes()
    db.session.refresh(user)
    return success_response(_establish_session(user), 201)


@auth_blueprint.post("/login")
def login():
    body = _request_body({"email", "password"})
    email = _clean_email(body["email"])
    password = body["password"]
    user = User.query.filter_by(email=email).first()
    if (
        user is None
        or not user.is_active
        or user.password_hash is None
        or not isinstance(password, str)
        or not check_password_hash(user.password_hash, password)
    ):
        abort(401, description="Email or password is incorrect.")
    return success_response(_establish_session(user))


@auth_blueprint.get("/me")
def current_account():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return success_response(
        {"user": serialize_account(g.current_user), "csrf_token": session["csrf_token"]}
    )


@auth_blueprint.post("/logout")
def logout():
    session.clear()
    return success_response({"logged_out": True})
