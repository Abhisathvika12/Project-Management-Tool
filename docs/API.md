# AgileFlow API

The Flask API is rooted at `/api`. Local development uses
`http://127.0.0.1:5000`; the Vite development server proxies `/api` requests
to that backend.

## Response and security conventions

JSON success responses use:

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

JSON errors use the same envelope with `success: false`, `data: null`, and an
`error` object containing a machine-readable `code` and safe `message`.
Validation errors return `400`, unauthenticated requests return `401`,
unauthorized actions return `403`, missing or inaccessible resources return
`404`, and conflicting data returns `409`.

Except for health, invitation preview, signup, and login, API requests require
an authenticated session. Successful login/signup responses provide a CSRF
token. Send it as `X-CSRF-Token` on `POST`, `PUT`, `PATCH`, and `DELETE`
requests. The browser session uses an HttpOnly cookie. Never put passwords or
invitation tokens in logs or source control.

## Health

| Method and path | Parameters | Response |
|---|---|---|
| `GET /api/health` | None. | `data: { "status": "ok", "database": "connected" }` when the database is reachable; public. |

## Authentication

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/auth/invitations/{token}` | Invitation token in path. | `data` contains invited `email`, `project_name`, and `expires_at`; public preview. |
| `POST /api/auth/register` | JSON: required `name`, `email`, `password`, `role` (`team_leader` or `team_member`); optional `invite_token`. | `201`; creates the selected account and establishes a session. Signup is public and does not require an invitation. With a valid invitation token, the email must match and the new Team Member can review and accept the invitation after signup. |
| `POST /api/auth/login` | JSON: `email`, `password`. | `200`; establishes a session. Invalid credentials return `401`. |
| `GET /api/auth/me` | Authenticated session cookie. | `data: { "user": { "id", "name", "email", "role" }, "csrf_token": "..." }`. |
| `POST /api/auth/logout` | Authenticated session and CSRF header. | `data: { "logged_out": true }`; clears the session. |

Passwords are hashed with Werkzeug and must contain at least 12 characters.
Registration allows users to choose either supported role. A Team Leader can
invite a registered Team Member by email or share an optional seven-day
invitation URL for a new account. Signup never grants project membership by
itself; the invitee must accept the pending invitation while signed in.
Passwordless legacy accounts can only be claimed with a valid invitation so
existing project data is not exposed to an unverified claimant.

## Notifications

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/notifications` | None. | Up to 30 newest notifications belonging to the current account. Each includes its event, project, actor, optional task title, creation time, and nullable `read_at`. |
| `PATCH /api/notifications/{notification_id}` | JSON: `{ "read": true }`. | Marks the current user's notification as read and returns its updated representation. Other users' notifications are reported as `404`. |

Notifications are created when a member joins a project and when a task is
assigned or reassigned to a different member. The authenticated recipient can
read only their own notifications.

## Dashboard

| Method and path | Parameters | Response |
|---|---|---|
| `GET /api/dashboard/stats` | None. | Totals for accessible projects/stories and task status, completion percentage, team-member count, and account `role`. Team Member task metrics count only tasks assigned to that member; Team Leader metrics cover their accessible projects. |
| `GET /api/dashboard/activities` | None. | Latest ten activity records for accessible project work, newest first. Each contains `action`, `entity_type`, `entity_id`, `user_name`, and `created_at`. |

## Projects

Project objects contain `id`, `name`, `description`, `status`, `start_date`,
`end_date`, `owner_id`, `current_user_role`, `can_claim`, and `created_at`.
Dates are `YYYY-MM-DD` strings or `null`.

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/projects` | None. | Projects owned by or shared with the current account. |
| `POST /api/projects` | JSON: required `name`; optional `description`, `status`, `start_date`, `end_date`. | `201`; Team Leader only. The creator is the project leader. |
| `GET /api/projects/{project_id}` | Integer path ID. | Project details for a project member. |
| `PUT /api/projects/{project_id}` | JSON partial update of supported project fields. | Project leader only. |
| `DELETE /api/projects/{project_id}` | Integer path ID. | Project leader only; cascades to its work and project-scoped records. |
| `POST /api/projects/{project_id}/claim` | Empty JSON body. | Team Leader can explicitly claim a legacy project with no owner. Existing unowned work is retained. |

Project names are limited to 160 characters and status to 40. When both dates
are set, `end_date` must not precede `start_date`.

## Project members, invitations, and progress

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/projects/{project_id}/members` | Integer project path ID. | Project members with `project_role`; email is visible to the project leader and to the member viewing their own account. |
| `POST /api/projects/{project_id}/invitations` | JSON: `{ "email": "person@example.com" }`. | Project leader only. Creates a pending invitation for a registered Team Member or returns a one-time signup URL for a new/passwordless legacy account. Duplicate pending invitations and existing memberships return `409`; self-invites return `400`. |
| `GET /api/projects/{project_id}/invitations` | Integer project path ID. | Project leader only. Lists invitation email, status, inviter, and timestamps; token hashes are never returned. |
| `GET /api/invitations` | None. | Lists invitations addressed to the signed-in account only. |
| `POST /api/invitations/{invitation_id}/accept` | Integer invitation ID. | Invitee only; adds the invitee to the project and returns the accepted invitation. Expired or already answered invitations return `409`; another account's invitation returns `404`. |
| `POST /api/invitations/{invitation_id}/reject` | Integer invitation ID. | Invitee only; records a rejected state without adding project membership. Expired or already answered invitations return `409`; another account's invitation returns `404`. |
| `GET /api/projects/{project_id}/progress` | Integer project path ID. | Per-member `assigned`, `in_progress`, `completed`, and `overdue` counts, plus the same counts for unassigned tasks. Available to project members. |

Invitation states are `pending`, `accepted`, `rejected`, and `expired`.
Pending invitations expire after seven days. Only Team Leaders can manage
projects and send invitations. Team Members can view shared project work and
progress after accepting an invitation.

Invitation list objects contain `id`, `project_id`, `project_name`, `email`,
`status`, `invited_by_name`, `created_at`, `expires_at`, `accepted_at`, and
`rejected_at`. The create endpoint returns `added: false`, `status: "pending"`,
`invitation_id`, `email`, `invite_url`, and `expires_at`. `invite_url` is
`null` for an existing registered account and contains the one-time signup
link only for a new or passwordless legacy account. Token hashes are never
included in API responses.

## Users

Account representations contain `id`, `name`, `email`, `role`, `created_at`,
and `is_active`. `created_at` is an ISO 8601 timestamp or `null` for legacy
accounts whose creation time was not recorded. Password hashes and other
authentication secrets are never returned.

| Method and path | Parameters | Response and access |
|---|---|---|
| `GET /api/users` | None. | All registered accounts, ordered by name; Team Leader only. Team Members receive `403`. |
| `GET /api/users/{user_id}` | Integer path ID. | One account; Team Leader only. Missing accounts return `404`; Team Members receive `403`. |
| `POST /api/users`, `PUT /api/users/{user_id}`, `DELETE /api/users/{user_id}` | Any body. | `403`; legacy direct account CRUD is disabled. Accounts are created through public signup. |

## User stories

Story objects contain `id`, `project_id`, `title`, `description`, `priority`,
`status`, `assignee_id`, and `created_at`.

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/projects/{project_id}/stories` | Integer project path ID. | Stories for a shared project. |
| `POST /api/projects/{project_id}/stories` | JSON: required `title`; optional `description`, `priority`, `status`, `assignee_id`. | `201`; project leader only. |
| `GET /api/stories/{story_id}` | Integer path ID. | Story details for a project member. |
| `PUT /api/stories/{story_id}` | JSON partial update of supported story fields. | Project leader only. |
| `DELETE /api/stories/{story_id}` | Integer path ID. | Project leader only; deletes its tasks. |

## Tasks

Task objects contain `id`, `story_id`, `story_title`, `project_id`,
`project_name`, `title`, `description`, `priority`, `status`, `assignee_id`,
`assignee_name`, `due_date`, `can_update`, `can_manage`, and `created_at`.

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `GET /api/stories/{story_id}/tasks` | Optional exact-match `status`, `assignee_id` query filters. | Tasks for a story in a shared project. |
| `POST /api/stories/{story_id}/tasks` | JSON: required `title`; optional `description`, `priority`, `status`, `assignee_id`, `due_date`. | `201`; project leader only. Assignees must belong to the project. Assignment creates a notification for the assignee. |
| `GET /api/tasks` | Optional `status`, `assignee_id`, `project_id`, and `mine=true|false` filters. | Tasks in accessible projects. `mine=true` limits results to the current account's assigned tasks. |
| `GET /api/tasks/{task_id}` | Integer path ID. | Task details for a project member. |
| `PUT /api/tasks/{task_id}` | JSON partial update of supported task fields. | Project leaders can manage all fields. Team Members can update only `status` on tasks assigned to themselves. A changed assignee receives a notification. |
| `DELETE /api/tasks/{task_id}` | Integer path ID. | Project leader only. |

Task due dates are `YYYY-MM-DD` strings or `null`. The UI uses `todo`,
`in_progress`, and `done`; the database stores status and priority as strings.

## Reports

Report job objects contain `id`, `status`, `report_type`, `project_id`,
`retry_count`, `error_message`, `created_at`, `updated_at`, and `download_url`.

| Method and path | Parameters/body | Response and access |
|---|---|---|
| `POST /api/reports/generate` | JSON: `report_type: "project_summary"` and optional integer `project_id`. | `202`; Team Leader only. Returns a persistent job ID immediately. A supplied project must be led by the requester. |
| `GET /api/reports/jobs` | None. | Jobs requested by the current account, newest first. |
| `GET /api/reports/jobs/{job_id}` | Integer path ID. | One job owned by the current account; others return `404`. |
| `GET /api/reports/download/{job_id}` | Integer path ID. | Completed job owned by the current account: `200 text/csv`. Incomplete jobs return `409`; missing/unsafe files return `404`. |

Statuses are `Pending`, `Processing`, `Completed`, and `Failed`. The worker
retries failed jobs up to three times after the initial attempt. CSV content
includes project/story/task totals and task status counts.
