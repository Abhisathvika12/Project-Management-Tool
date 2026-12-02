# AgileFlow architecture

## System overview

AgileFlow is a browser-based React single-page application backed by a Flask
JSON API, SQLite relational database, and a background report worker. The
development entry point runs the worker in a daemon thread; a standalone
worker process is also supported.

```text
Browser (React + Vite)
    │ Axios / JSON and CSV
    ▼
Flask application factory ─── Flask Blueprints
    │ Flask-SQLAlchemy
    ▼
SQLite database ◄──────────── Flask report-worker thread
      ▲                       or standalone Python worker
      │                             │
      └─────────────────────────────┴── backend/instance/reports/*.csv
```

In local development, the frontend runs on Vite at port `5173`, the API at
`127.0.0.1:5000`. Running `backend/run.py` starts the report-worker thread
automatically. See [README.md](../README.md) for Windows setup and run
commands.

## Frontend

- React with JavaScript (not TypeScript), Vite, React Router, Axios, CSS, and
  Lucide React.
- `src/main.jsx` mounts the app; `src/App.jsx` defines routes; `Layout`,
  `Sidebar`, and `Header` provide the shared application shell.
- Pages are split into Dashboard, Projects, Project Details (stories and
  tasks), My Tasks, Board, Team, and Reports. Account data remains available
  through the backend for assignment selectors; the application no longer
  includes a Users Management page.
- Public Welcome/Login/Sign Up pages are separated from authenticated routes
  by `AuthRoutes` and `AuthProvider`. The provider loads the current account
  and stores the CSRF token in memory.
- `src/services/api.js` is the shared credentialed Axios client. Its base URL
  is configured by `VITE_API_BASE_URL`; Vite proxies `/api` to
  `http://127.0.0.1:5000` when the variable is blank.
- Page services wrap API calls; pages own loading, error, empty, refresh, and
  interaction state.
- My Tasks and the personal dashboard request `/api/tasks?mine=true`; Board
  and project views use authenticated shared-project task APIs.
- The Team page displays a member's invitations with accept/decline actions.
  Team Leaders can select a project, review invitation states, display
  members and task assignments, read per-member progress, and invite a
  registered member or share a time-limited signup link.
- The Header polls the authenticated notifications endpoint and lets a
  recipient mark their own project/task notifications as read.

## Backend

- Flask application factory is in `backend/app/__init__.py`.
- Flask-SQLAlchemy is initialized through a shared extension module.
- Blueprints separate health, auth, dashboard, users, projects, stories,
  tasks, project membership/invitations/progress, notifications, and reports.
- The users API exposes sanitized account details only to Team Leaders;
  responses omit password hashes and authentication secrets. The frontend
  retains this endpoint for existing assignment flows but no longer has a
  Users directory page.
- `common.py` contains response serialization, field validation, relationship
  checks, activity logging, and database commit/rollback helpers.
- `errors.py` formats HTTP and unexpected server errors as a JSON envelope;
  unexpected errors are logged without exposing database internals to clients.
- `db.create_all()` creates missing tables at startup but does not alter
  existing columns. Flask-Migrate/Alembic tracks additive schema changes.
  Back up the SQLite file and run
  `python -m flask --app run db upgrade` before restarting after a schema
  update.
- SQLite is configured at `backend/instance/agileflow.sqlite3`; the factory
  enables SQLite foreign-key enforcement.
- User creation timestamps were added with a nullable, additive migration.
  Newly created accounts receive a timestamp; existing accounts remain null
  because their creation dates were not historically recorded.

## Database design

The schema includes `users`, `projects`, `user_stories`, `tasks`,
`activity_logs`, `report_jobs`, `project_memberships`, `project_invitations`,
and `notifications`. Accounts own or join projects. Accepted invitations create memberships and
notifications; pending and rejected invitations do not grant project access.
Task assignment creates notifications for assignees. The core hierarchy is:

```text
Project 1 ── * UserStory 1 ── * Task
User 1 ── * UserStory (optional assignee)
User 1 ── * Task (optional assignee)
User 1 ── * ActivityLog (optional actor)
User * ── * Project (through ProjectMembership)
User 1 ── * Notification (recipient or actor)
Project (optional owner)
ReportJob (optional requester and project)
```

Project deletion cascades to its stories, tasks, memberships, invitations,
and notifications; story deletion cascades to tasks. Deleting a user sets
assignee and activity actor foreign keys to null. The generic
activity/notification `entity_id` has no foreign key. See
[DATABASE.md](DATABASE.md) for every table field and constraint.

## Asynchronous report workflow

`POST /api/reports/generate` validates `report_type="project_summary"`,
persists a `ReportJob` as `Pending`, and returns HTTP 202 with a job ID. Report
generation does not run in the Flask request.

The Flask `run.py` entry point starts a daemon thread that polls the database,
claims one Pending job, creates a CSV project summary from current
project/story/task records, and stores the file in
`backend/instance/reports/`. The job is then marked `Completed`; job status,
retry count, errors, and file path are persisted in SQLite. The reports page
polls active jobs and offers a download only when the API reports `Completed`.
The standalone `backend/worker.py` command remains available when a worker is
managed separately. The Flask development reloader starts the thread only in
its serving subprocess, not in the reloader parent.

### Claiming, retry, and recovery

- A worker claims a job under SQLite's `BEGIN IMMEDIATE` write lock and moves
  it to `Processing`, preventing concurrent workers from claiming the same
  pending row.
- A processing failure records an error and requeues the job up to three
  times. This allows the initial attempt plus at most three retries. After
  those attempts are exhausted, the job is marked `Failed`.
- If a worker stops after claiming a job, the record can remain `Processing`.
  By default, claims older than five minutes are considered stale. Workers
  check stale claims at startup and periodically while running. Stale jobs
  are requeued with an incremented retry count or marked Failed if retries
  are exhausted.
- The report is written to a temporary file and atomically renamed after the
  write succeeds. A failed write does not mark the job Completed.
- The download route verifies both Completed status and the resolved expected
  file path (`project-summary-{job_id}.csv`) inside the configured reports
  directory.

SQLite and this polling worker are intentionally simple for a small local
assignment. Large workloads, multiple hosts, or heavy concurrent writes would
need a different database/queue design.

## API conventions

- API prefix is `/api`.
- JSON success envelope: `{ "success": true, "data": ..., "error": null }`.
- JSON error envelope: `{ "success": false, "data": null, "error": { "code": ..., "message": ... } }`.
- API inputs use allow-listed fields, trimmed required text, length limits,
  date parsing, and reference checks.
- User email is lowercased, format-checked, and unique.
- CORS allows `http://localhost:5173` and `http://127.0.0.1:5173` for `/api/*`.
- The API does not enforce a fixed task status or priority enum; frontend
  board controls use `todo`, `in_progress`, and `done`.

## Security considerations and limitations

- **Authentication and authorization:** Werkzeug password hashes are used
  with signed Flask sessions, HttpOnly cookies, and CSRF checks on writes.
  Team Leader, project leader, and project member checks are enforced by
  backend routes. Team Members may update only their own task statuses.
- **Account onboarding:** Public signup creates either a Team Leader or Team
  Member account; invitations are optional and remain pending until explicitly
  accepted. Passwordless legacy records can only be claimed with a valid
  project invitation. Invitation delivery is manual—the app does not send
  email.
  Because signup is open and users may select Team Leader, deployments that
  need restricted leader registration require an account-approval policy.
- **Input validation:** allow-listed JSON fields, required text, length
  limits, email format/uniqueness, dates, and referenced IDs are checked.
- **Database errors:** failed transactions are rolled back. Integrity
  conflicts return a generic conflict response; unexpected database failures
  are logged server-side and return a generic server message.
- **CORS:** the development origins are allow-listed, but CORS is not an
  authentication or authorization mechanism. Production origins need an
  intentional deployment configuration.
- **Session secrets:** set a stable, unpredictable `AGILEFLOW_SECRET_KEY`.
  Without it the development factory generates a process-local secret, which
  invalidates sessions when the backend restarts.
- **Account recovery:** password reset, email verification, and multi-factor
  authentication are not implemented.
- **Report paths:** callers cannot supply a path; downloads are restricted to
  the expected resolved file under the reports directory and completed jobs.
- **CSV spreadsheet formula injection:** CSV serialization quotes values
  according to CSV rules, but it does not neutralize spreadsheet formulas in
  user-controlled project names/status. Avoid opening untrusted generated
  files in spreadsheet software until formula-safe export is added.
- **Secrets:** the frontend API URL is configuration, not a secret. Local
  `.env` files, SQLite databases, and generated reports are excluded by the
  root `.gitignore`.
- **Migrations and scale:** `db.create_all()` does not update an existing
  schema. The SQLite polling worker is not intended for high-throughput or
  multi-host deployment.

## Design decisions and trade-offs

- SQLite and SQLAlchemy avoid a separately managed database for local
  development and testing.
- The Flask factory and blueprints keep request handling, models, and worker
  logic separate without adding a larger application framework.
- A persistent SQLite report table plus a small worker avoids external queue
  services; SQLite locking is used to prevent duplicate claims.
- Task status and priority are stored as strings instead of enums to keep
  existing values extensible. The UI offers the assignment's three canonical
  task states.
- API responses are serialized explicitly rather than exposing ORM objects.
- Project ownership and membership scope every project, story, task, report,
  dashboard, and team-progress operation.
- The task collection supports `mine=true` and project/status/assignee
  filtering so personal views do not aggregate every project in the browser.

## AI usage disclosure

GitHub Copilot was used as a development assistant for code implementation,
refinement, and documentation. Generated suggestions were reviewed, and
behavior was checked with the project's tests and runtime verification. The
maintainers are responsible for reviewing and validating the final work.

## Future improvements

- Add email delivery for invitations, account verification, and password
  recovery.
- Add pagination and more granular notification preferences.
- Add automated frontend component/end-to-end tests and accessibility checks.
- Harden CSV export against spreadsheet formula injection.
- Add report retention/cleanup, richer job observability, backoff policy, and
  a heartbeat/lease mechanism if worker load increases.
- Move to a server database and dedicated queue only if concurrency and
  deployment scale require them.
