# AgileFlow Database

## 1. Overview

AgileFlow uses SQLite with Flask-SQLAlchemy.

- Database: `backend/instance/agileflow.sqlite3`
- Primary key: Integer `id` in each application table
- Foreign keys: Enabled
- Migrations: Flask-Migrate/Alembic

`db.create_all()` creates missing tables but does not update existing columns. Back up the database before applying migrations.

## 2. Main Tables

| Table | Purpose |
|---|---|
| `users` | User accounts, roles, and password hashes |
| `projects` | Project details and ownership |
| `project_memberships` | Users associated with projects |
| `project_invitations` | Project invitations and their status |
| `user_stories` | Stories belonging to projects |
| `tasks` | Tasks belonging to stories |
| `notifications` | User notifications |
| `activity_logs` | Records of user actions |
| `report_jobs` | Background report requests and status |

## 3. Relationships

```text
Project
  └── User Stories
        └── Tasks

Users ── Project Memberships ── Projects
Users ── Notifications
Users ── Activity Logs
Users ── Report Jobs
```

A project contains multiple stories, and each story can contain multiple tasks. Users can own projects, join projects, and be assigned stories or tasks.

## 4. Important Constraints

- User email addresses are unique and stored in lowercase.
- Project membership is unique for each user and project.
- Invitations expire after seven days.
- Accepted invitations create project membership.
- Deleting a project or story removes its related child records.
- Deleting a user sets optional assignee and owner references to `NULL`.
- Report jobs store their status, retry count, and generated file path.

## 5. Database Notes

Task status and priority are stored as strings, not database enums. The application validates required fields and checks project permissions through the API.

Existing accounts may have a missing creation date because it was not recorded previously. Existing projects may also have no owner until a Team Leader claims them.

For complete column definitions and constraints, refer to the SQLAlchemy models in `backend/app/models/`.
