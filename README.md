# AgileFlow

AgileFlow is a small-team agile project management application built as the
KPIT Technologies Full-Stack Internship Assignment. It provides project,
story, task, team, dashboard, Kanban, and asynchronous report workflows using
real SQLite-backed API data.
## Project Demo

[**Click here to download and watch the AgileFlow demo video (MP4)**](Demo.mp4)

The video demonstrates the application workflow, features, and task management.


## Features

- Welcome page and self-service Team Leader / Team Member accounts.
- Hashed passwords, signed sessions, CSRF protection, and project-level API
  authorization.
- Dashboard statistics and recent activity from the backend.
- Project create, list, update, and delete.
- User stories grouped under their projects, with assignee management.
- Task create, list, update, and delete within a story.
- Authenticated My Tasks list with search, status/priority filters, and
  status-only updates for a member's own tasks.
- Kanban board with To Do, In Progress, and Done task statuses.
- Pending project invitations with accept/decline actions, member rosters,
  per-member task progress, and in-app notifications for project additions
  and task assignments.
- Asynchronous project summary CSV reports with persistent job history,
  polling, retry handling, and completed-report downloads.
- Responsive React layout with reusable navigation and forms.

## Technology

- **Frontend:** React 19, JavaScript, Vite 8, React Router, Axios, CSS, Lucide
  React.
- **Backend:** Python, Flask, Flask-SQLAlchemy, Flask-CORS.
- **Database:** SQLite with SQLAlchemy ORM.
- **Background processing:** A daemon worker thread starts with the Flask
  development server and processes persistent `ReportJob` records. A
  standalone worker command is also available.
- **Tests:** Python `unittest` cases run through pytest; frontend Oxlint and
  Vite production build.

## Project structure

```text
Agile-Project-Management-Tool/
├── backend/
│   ├── app/
│   │   ├── models/          # SQLAlchemy models
│   │   ├── routes/          # Auth, collaboration, and REST API blueprints
│   │   ├── services/        # Background report worker logic
│   │   ├── __init__.py      # Flask application factory
│   │   ├── errors.py
│   │   └── validation.py
│   ├── migrations/          # Alembic schema revisions
│   ├── tests/               # API, auth, authorization, migration, and report tests
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── run.py               # Flask development server entry point
│   └── worker.py            # Background report worker entry point
├── docs/
│   ├── API.md
│   ├── ARCHITECTURE.md
│   └── DATABASE.md
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/     # Shared layout, auth, project and dashboard UI
│   │   ├── context/        # Auth/session provider
│   │   ├── pages/          # Authenticated and public pages
│   │   └── services/        # Shared Axios client and API modules
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
└── .gitignore
```

The SQLite database and generated CSVs are created under
`backend/instance/` at runtime and are intentionally not committed.

## Prerequisites

- Windows PowerShell.
- Python 3.9 or newer (Python 3.12 is used in the current development
  environment).
- Node.js `^20.19.0` or `>=22.12.0` and npm. These satisfy the Vite 8 engine
  requirement.
- SQLite is provided by Python; no separate database server is needed.

## Setup and run

### 1. Install backend dependencies

From PowerShell:

```powershell
cd C:\Agile-Project-Management-Tool\backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Install the additional test runner if you plan to run the test suite:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

### 2. Start the Flask API

When upgrading an existing database after a schema change, stop the backend
and any standalone worker. From the backend directory, back up the database
if it exists, then apply the migration before restarting:

```powershell
cd C:\Agile-Project-Management-Tool\backend
if (Test-Path .\instance\agileflow.sqlite3) {
    Copy-Item .\instance\agileflow.sqlite3 ".\instance\agileflow-$(Get-Date -Format yyyyMMdd-HHmmss).sqlite3.bak"
}
.\.venv\Scripts\python.exe -m flask --app run db upgrade
```

For a new database, this command creates the schema. `db.create_all()` also
creates missing tables at app startup, but it does not add columns to an
existing SQLite schema.

Then start Flask in a PowerShell terminal:

```powershell
cd C:\Agile-Project-Management-Tool\backend
.\.venv\Scripts\python.exe run.py
```

The API is available at `http://127.0.0.1:5000`. The additive migration
preserves existing project data. Before starting Flask, configure a stable
session key in the same PowerShell window:

```powershell
$env:AGILEFLOW_SECRET_KEY = "replace-with-a-long-random-secret"
```

Open `http://localhost:5173/signup` to create an account and choose Team Leader
or Team Member. Signup creates a secure account and signs the user in
automatically. Team Leaders can invite registered Team Members by email.
Members see pending invitations on the Team page and must accept before
project data becomes available to them. For an unregistered member, the leader
can share the time-limited signup link; signup through that link still leaves
the invitation pending until accepted. Ordinary signup does not require an
invitation. Do not reuse the example secret in a shared or production
environment.

### 3. Report worker

The report worker starts automatically when you run `run.py`; no separate
terminal is needed. The standalone worker command remains available for
setups that manage the worker separately:

```powershell
cd C:\Agile-Project-Management-Tool\backend
.\.venv\Scripts\python.exe worker.py
```

Avoid running the standalone worker alongside `run.py` unless you
intentionally want multiple workers. SQLite job claiming prevents duplicate
processing.

### 4. Start the React frontend

In a third PowerShell terminal:

```powershell
cd C:\Agile-Project-Management-Tool\frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:5173`. The Vite environment variable
`VITE_API_BASE_URL` defaults in `.env.example` to `http://127.0.0.1:5000`.
To point to another backend, set that variable in a local environment file.

## API overview

The Flask API uses the `/api` prefix. It includes authentication, dashboard,
projects, stories, tasks, project membership/progress, notifications, and
report-job endpoints. Team Members can read shared-project work and update
only the status of tasks assigned to them; Team Leaders manage their own
projects. See
[docs/API.md](docs/API.md) for all methods, fields, filters, and response
formats.

## Testing and checks

Run the backend test suite from the backend directory:

```powershell
cd C:\Agile-Project-Management-Tool\backend
.\.venv\Scripts\python.exe -m pytest
```

Run frontend validation from the frontend directory:

```powershell
cd C:\Agile-Project-Management-Tool\frontend
npm run build
npm run lint
```

## Design, security, and limitations

The app uses a relational Project → User Story → Task hierarchy and SQLite to
keep local setup simple. Passwords are hashed; browser sessions use HttpOnly
cookies, same-site settings, and CSRF tokens for writes. Project authorization
is enforced by Flask APIs, not only by frontend visibility. CORS is restricted
to the local Vite development origins. Signup is open and lets users select
Team Leader or Team Member; deployments that should not allow open leader
registration need an additional account-approval policy. Invitations are
available as links for manual sharing; the application does not send email.
There is no password reset or multi-factor authentication. Report downloads
are restricted to completed jobs owned by the requester and the expected
report file path. CSV files are structurally escaped by Python's CSV writer,
but spreadsheet formula injection is not currently neutralized.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for further security
considerations, design decisions, AI usage disclosure, and future
improvements. See [docs/DATABASE.md](docs/DATABASE.md) for the actual schema.

## AI Usage

GitHub Copilot was used as a development assistant for coding suggestions and debugging. AI-generated suggestions were reviewed and tested during development. The final implementation and submission remain my responsibility.

## What I Would Improve or Build Next

With more time, I would:

- Add more automated frontend and backend tests
- Add email notifications for invitations and task assignments
- Improve report customization and analytics
- Add password reset and stronger account management
- Deploy the application to a production environment
- Further improve the user interface and accessibility
