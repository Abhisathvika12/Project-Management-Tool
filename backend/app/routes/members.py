import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, current_app

from ..extensions import db
from ..models import (
    Notification,
    Project,
    ProjectInvitation,
    ProjectMembership,
    Task,
    User,
    UserStory,
)
from ..security import (
    current_user,
    project_role,
    require_platform_leader,
    require_project_leader,
    require_project_member,
)
from ..validation import normalized_email
from .common import (
    commit_changes,
    flush_changes,
    log_activity,
    request_data,
    serialize_user,
    success_response,
)

members_blueprint = Blueprint("members", __name__, url_prefix="/api/projects")
invitations_blueprint = Blueprint(
    "invitations",
    __name__,
    url_prefix="/api/invitations",
)
INVITATION_LIFETIME = timedelta(days=7)
COMPLETED_STATUSES = {"done", "completed"}
IN_PROGRESS_STATUSES = {"in_progress", "in progress", "in-progress"}


def _project_member_rows(project):
    memberships = (
        ProjectMembership.query.filter_by(project_id=project.id)
        .join(User)
        .order_by(User.name, User.id)
        .all()
    )
    result = []
    seen = set()
    for membership in memberships:
        seen.add(membership.user_id)
        result.append((membership.user, membership.role))
    if project.owner is not None and project.owner.id not in seen:
        result.append((project.owner, "leader"))
    return result


def _utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _invitation_status(invitation):
    if invitation.status == "pending" and invitation.expires_at <= _utc_now():
        return "expired"
    return invitation.status


def _serialize_invitation(invitation):
    return {
        "id": invitation.id,
        "project_id": invitation.project_id,
        "project_name": invitation.project.name,
        "email": invitation.email,
        "status": _invitation_status(invitation),
        "invited_by_name": invitation.invited_by.name if invitation.invited_by else None,
        "created_at": invitation.created_at.isoformat() if invitation.created_at else None,
        "expires_at": invitation.expires_at.isoformat(),
        "accepted_at": invitation.accepted_at.isoformat() if invitation.accepted_at else None,
        "rejected_at": invitation.rejected_at.isoformat() if invitation.rejected_at else None,
    }


@members_blueprint.get("/<int:project_id>/members")
def list_project_members(project_id):
    project = require_project_member(project_id)
    leader_view = project_role(project) == "leader"
    return success_response(
        [
            {
                **serialize_user(user, include_email=leader_view or user.id == current_user().id),
                "project_role": role,
            }
            for user, role in _project_member_rows(project)
        ]
    )


@members_blueprint.post("/<int:project_id>/invitations")
def invite_project_member(project_id):
    project = require_project_member(project_id)
    require_project_leader(project)
    body = request_data({"email"}, {"email"})
    try:
        email = normalized_email(body["email"])
    except (TypeError, ValueError):
        abort(400, description="email must be a valid email address.")

    if email == current_user().email:
        abort(400, description="You cannot invite yourself to a project.")

    user = User.query.filter_by(email=email).first()
    if user is not None and not user.is_active:
        abort(409, description="This account is inactive and cannot be invited.")
    if user is not None and user.password_hash is not None:
        existing = ProjectMembership.query.filter_by(
            project_id=project.id,
            user_id=user.id,
        ).first()
        if existing is not None:
            abort(409, description="This account is already a project member.")
    if user is not None and user.password_hash is not None:
        if user.role != "team_member":
            abort(400, description="Only Team Member accounts can be invited.")

    pending = ProjectInvitation.query.filter_by(
        project_id=project.id,
        email=email,
        status="pending",
    ).first()
    if pending is not None:
        if pending.expires_at > _utc_now():
            abort(409, description="A pending invitation already exists for this account.")
        pending.status = "expired"
        flush_changes()

    token = secrets.token_urlsafe(32)
    invitation = ProjectInvitation(
        project_id=project.id,
        email=email,
        token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
        invited_by_id=current_user().id,
        expires_at=_utc_now() + INVITATION_LIFETIME,
    )
    db.session.add(invitation)
    flush_changes()
    commit_changes()
    base_url = current_app.config.get(
        "FRONTEND_BASE_URL",
        "http://localhost:5173",
    ).rstrip("/")
    invite_url = (
        f"{base_url}/signup?invite={token}"
        if user is None or user.password_hash is None
        else None
    )
    return success_response(
        {
            "added": False,
            "status": "pending",
            "invitation_id": invitation.id,
            "email": email,
            "invite_url": invite_url,
            "expires_at": invitation.expires_at.isoformat(),
        },
        201,
    )


@members_blueprint.get("/<int:project_id>/invitations")
def list_project_invitations(project_id):
    project = require_project_member(project_id)
    require_project_leader(project)
    invitations = (
        ProjectInvitation.query.filter_by(project_id=project.id)
        .order_by(ProjectInvitation.created_at.desc(), ProjectInvitation.id.desc())
        .all()
    )
    return success_response([_serialize_invitation(item) for item in invitations])


@invitations_blueprint.get("")
def list_my_invitations():
    invitations = (
        ProjectInvitation.query.filter_by(email=current_user().email)
        .order_by(ProjectInvitation.created_at.desc(), ProjectInvitation.id.desc())
        .all()
    )
    return success_response([_serialize_invitation(item) for item in invitations])


def _require_my_pending_invitation(invitation_id):
    invitation = db.session.get(ProjectInvitation, invitation_id)
    if invitation is None or invitation.email != current_user().email:
        abort(404, description="Project invitation was not found.")
    if invitation.status != "pending":
        abort(409, description="This invitation is no longer pending.")
    if invitation.expires_at <= _utc_now():
        invitation.status = "expired"
        commit_changes()
        abort(409, description="This invitation has expired.")
    if current_user().role != "team_member":
        abort(403, description="Only Team Member accounts can respond to invitations.")
    return invitation


@invitations_blueprint.post("/<int:invitation_id>/accept")
def accept_project_invitation(invitation_id):
    invitation = _require_my_pending_invitation(invitation_id)
    membership = ProjectMembership.query.filter_by(
        project_id=invitation.project_id,
        user_id=current_user().id,
    ).first()
    if membership is None:
        membership = ProjectMembership(
            project_id=invitation.project_id,
            user_id=current_user().id,
            role="member",
        )
        db.session.add(membership)
        db.session.add(
            Notification(
                recipient_id=current_user().id,
                actor_id=invitation.invited_by_id,
                project_id=invitation.project_id,
                event_type="project_added",
                entity_type="project",
                entity_id=invitation.project_id,
            )
        )
        log_activity("added", "project_member", current_user().id)
    invitation.status = "accepted"
    invitation.accepted_at = _utc_now()
    invitation.rejected_at = None
    commit_changes()
    return success_response(_serialize_invitation(invitation))


@invitations_blueprint.post("/<int:invitation_id>/reject")
def reject_project_invitation(invitation_id):
    invitation = _require_my_pending_invitation(invitation_id)
    invitation.status = "rejected"
    invitation.rejected_at = _utc_now()
    commit_changes()
    return success_response(_serialize_invitation(invitation))


@members_blueprint.get("/<int:project_id>/progress")
def project_member_progress(project_id):
    project = require_project_member(project_id)
    tasks = (
        Task.query.join(UserStory, Task.story_id == UserStory.id)
        .filter(UserStory.project_id == project.id)
        .all()
    )
    today = datetime.now(timezone.utc).date()
    counts = {}
    for task in tasks:
        entry = counts.setdefault(
            task.assignee_id,
            {"assigned": 0, "in_progress": 0, "completed": 0, "overdue": 0},
        )
        entry["assigned"] += 1
        normalized_status = task.status.strip().lower()
        if normalized_status in COMPLETED_STATUSES:
            entry["completed"] += 1
        elif normalized_status in IN_PROGRESS_STATUSES:
            entry["in_progress"] += 1
        if (
            task.due_date is not None
            and task.due_date < today
            and normalized_status not in COMPLETED_STATUSES
        ):
            entry["overdue"] += 1

    leader_view = project_role(project) == "leader"
    members = []
    for user, role in _project_member_rows(project):
        members.append(
            {
                **serialize_user(
                    user,
                    include_email=leader_view or user.id == current_user().id,
                ),
                "project_role": role,
                **counts.get(
                    user.id,
                    {"assigned": 0, "in_progress": 0, "completed": 0, "overdue": 0},
                ),
            }
        )
    return success_response(
        {
            "members": members,
            "unassigned": counts.get(
                None,
                {"assigned": 0, "in_progress": 0, "completed": 0, "overdue": 0},
            ),
        }
    )


@members_blueprint.post("/<int:project_id>/claim")
def claim_legacy_project(project_id):
    require_platform_leader()
    project = db.session.get(Project, project_id)
    if project is None:
        abort(404, description=f"Project {project_id} was not found.")
    if project.owner_id is not None and project.owner_id != current_user().id:
        abort(403, description="This project already has a different owner.")

    project.owner_id = current_user().id
    leader_membership = ProjectMembership.query.filter_by(
        project_id=project.id,
        user_id=current_user().id,
    ).first()
    if leader_membership is None:
        db.session.add(
            ProjectMembership(
                project_id=project.id,
                user_id=current_user().id,
                role="leader",
            )
        )
    elif leader_membership.role != "leader":
        leader_membership.role = "leader"

    assigned_user_ids = {
        row[0]
        for row in db.session.query(Task.assignee_id)
        .join(UserStory, Task.story_id == UserStory.id)
        .filter(UserStory.project_id == project.id, Task.assignee_id.isnot(None))
        .all()
    }
    assigned_user_ids.update(
        row[0]
        for row in db.session.query(UserStory.assignee_id)
        .filter(
            UserStory.project_id == project.id,
            UserStory.assignee_id.isnot(None),
        )
        .all()
    )
    existing_members = {
        row[0]
        for row in db.session.query(ProjectMembership.user_id)
        .filter_by(project_id=project.id)
        .all()
    }
    for user_id in assigned_user_ids - existing_members:
        db.session.add(
            ProjectMembership(
                project_id=project.id,
                user_id=user_id,
                role="member",
            )
        )

    log_activity("claimed", "project", project.id)
    commit_changes()
    return success_response(
        {
            "id": project.id,
            "owner_id": project.owner_id,
            "current_user_role": "leader",
        }
    )
