import importlib.util
import tempfile
import unittest
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from app import create_app
from app.extensions import db
from app.models import Project, ProjectMembership
from tests.test_support import create_leader_client


class IdentityFoundationMigrationTestCase(unittest.TestCase):
    def test_upgrade_preserves_existing_project_data(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = (Path(directory) / "legacy.sqlite3").as_posix()
            engine = sa.create_engine(f"sqlite:///{database_path}")
            app = None
            try:
                with engine.begin() as connection:
                    connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                    self._create_legacy_schema(connection)
                    self._insert_legacy_rows(connection)

                migration_path = (
                    Path(__file__).resolve().parents[1]
                    / "migrations"
                    / "versions"
                    / "c36f16c9f85d_identity_and_project_access_foundation.py"
                )
                spec = importlib.util.spec_from_file_location(
                    "identity_foundation_migration",
                    migration_path,
                )
                migration = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(migration)

                with engine.begin() as connection:
                    connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                    context = MigrationContext.configure(connection)
                    with Operations.context(context):
                        migration.upgrade()

                with engine.begin() as connection:
                    connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                    context = MigrationContext.configure(connection)
                    with Operations.context(context):
                        migration.upgrade()

                account_timestamp_migration_path = (
                    Path(__file__).resolve().parents[1]
                    / "migrations"
                    / "versions"
                    / "8d1b4e7a2c90_user_account_created_at.py"
                )
                timestamp_spec = importlib.util.spec_from_file_location(
                    "user_account_created_at_migration",
                    account_timestamp_migration_path,
                )
                timestamp_migration = importlib.util.module_from_spec(timestamp_spec)
                timestamp_spec.loader.exec_module(timestamp_migration)
                for _ in range(2):
                    with engine.begin() as connection:
                        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                        context = MigrationContext.configure(connection)
                        with Operations.context(context):
                            timestamp_migration.upgrade()

                with engine.begin() as connection:
                    connection.exec_driver_sql(
                        "INSERT INTO project_invitations "
                        "(project_id, email, token_hash, invited_by_id, expires_at, accepted_at) "
                        "VALUES (1, 'accepted@example.com', :accepted_hash, 1, "
                        "'2099-12-31 00:00:00', CURRENT_TIMESTAMP)",
                        {"accepted_hash": "a" * 64},
                    )
                    connection.exec_driver_sql(
                        "INSERT INTO project_invitations "
                        "(project_id, email, token_hash, invited_by_id, expires_at) "
                        "VALUES (1, 'pending@example.com', :pending_hash, 1, "
                        "'2099-12-31 00:00:00')",
                        {"pending_hash": "b" * 64},
                    )

                invitation_migration_path = (
                    Path(__file__).resolve().parents[1]
                    / "migrations"
                    / "versions"
                    / "4f2c8a9d1e63_project_invitation_responses.py"
                )
                invitation_spec = importlib.util.spec_from_file_location(
                    "project_invitation_responses_migration",
                    invitation_migration_path,
                )
                invitation_migration = importlib.util.module_from_spec(invitation_spec)
                invitation_spec.loader.exec_module(invitation_migration)
                for _ in range(2):
                    with engine.begin() as connection:
                        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                        context = MigrationContext.configure(connection)
                        with Operations.context(context):
                            invitation_migration.upgrade()

                with engine.connect() as connection:
                    tables = {
                        row[0]
                        for row in connection.exec_driver_sql(
                            "SELECT name FROM sqlite_master WHERE type='table'"
                        )
                    }
                    self.assertTrue(
                        {
                            "project_memberships",
                            "project_invitations",
                            "notifications",
                        }.issubset(tables)
                    )
                    counts = {
                        table: connection.exec_driver_sql(
                            f'SELECT COUNT(*) FROM "{table}"'
                        ).scalar_one()
                        for table in (
                            "users",
                            "projects",
                            "user_stories",
                            "tasks",
                            "activity_logs",
                            "report_jobs",
                        )
                    }
                    self.assertEqual(
                        counts,
                        {
                            "users": 1,
                            "projects": 1,
                            "user_stories": 1,
                            "tasks": 1,
                            "activity_logs": 1,
                            "report_jobs": 1,
                        },
                    )
                    self.assertEqual(
                        connection.exec_driver_sql(
                            "SELECT is_active FROM users WHERE id=1"
                        ).scalar_one(),
                        1,
                    )
                    self.assertIsNone(
                        connection.exec_driver_sql(
                            "SELECT password_hash FROM users WHERE id=1"
                        ).scalar_one()
                    )
                    self.assertEqual(
                        connection.exec_driver_sql(
                            "SELECT owner_id FROM projects WHERE id=1"
                        ).scalar_one(),
                        None,
                    )
                    self.assertIsNone(
                        connection.exec_driver_sql(
                            "SELECT created_at FROM users WHERE id=1"
                        ).scalar_one(),
                    )
                    self.assertEqual(
                        connection.exec_driver_sql(
                            "SELECT COUNT(*) FROM project_invitations"
                        ).scalar_one(),
                        2,
                    )
                    invitations = {
                        row.email: (row.status, row.rejected_at)
                        for row in connection.exec_driver_sql(
                            "SELECT email, status, rejected_at FROM project_invitations"
                        )
                    }
                    self.assertEqual(invitations["accepted@example.com"][0], "accepted")
                    self.assertEqual(invitations["pending@example.com"][0], "pending")
                    self.assertIsNone(invitations["accepted@example.com"][1])
                    self.assertIsNone(invitations["pending@example.com"][1])
                    indexes = {
                        row[1]
                        for row in connection.exec_driver_sql(
                            "PRAGMA index_list(project_invitations)"
                        )
                    }
                    self.assertIn(
                        "uq_project_invitations_pending_project_email",
                        indexes,
                    )
                    self.assertEqual(
                        connection.exec_driver_sql(
                            "PRAGMA foreign_key_check"
                        ).all(),
                        [],
                    )

                app = create_app(
                    {
                        "TESTING": True,
                        "SQLALCHEMY_DATABASE_URI": f"sqlite:///{database_path}",
                        "SECRET_KEY": "test-secret",
                    }
                )
                client, leader = create_leader_client(
                    app,
                    email="newleader@example.com",
                )
                with app.app_context():
                    project = db.session.get(Project, 1)
                    project.owner_id = leader["id"]
                    db.session.add(
                        ProjectMembership(
                            project_id=project.id,
                            user_id=leader["id"],
                            role="leader",
                        )
                    )
                    db.session.commit()
                projects = client.get("/api/projects")
                users = client.get("/api/users")
                self.assertEqual(projects.status_code, 200)
                self.assertEqual(users.status_code, 200)
                self.assertEqual(
                    projects.get_json()["data"][0]["name"],
                    "Legacy Project",
                )
                accounts_by_email = {
                    account["email"]: account
                    for account in users.get_json()["data"]
                }
                self.assertIsNone(accounts_by_email["legacy@example.com"]["created_at"])
                self.assertIsNotNone(accounts_by_email["newleader@example.com"]["created_at"])
                self.assertTrue(
                    all("password_hash" not in account for account in accounts_by_email.values())
                )
            finally:
                if app is not None:
                    with app.app_context():
                        db.session.remove()
                        db.engine.dispose()
                engine.dispose()

    @staticmethod
    def _create_legacy_schema(connection):
        statements = (
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY,
                name VARCHAR(120) NOT NULL,
                email VARCHAR(254) NOT NULL UNIQUE,
                role VARCHAR(40) NOT NULL
            )
            """,
            """
            CREATE TABLE projects (
                id INTEGER PRIMARY KEY,
                name VARCHAR(160) NOT NULL,
                description TEXT,
                status VARCHAR(40) NOT NULL,
                start_date DATE,
                end_date DATE,
                created_at DATETIME NOT NULL
            )
            """,
            """
            CREATE TABLE user_stories (
                id INTEGER PRIMARY KEY,
                project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                title VARCHAR(200) NOT NULL,
                description TEXT,
                priority VARCHAR(20) NOT NULL,
                status VARCHAR(40) NOT NULL,
                assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                created_at DATETIME NOT NULL
            )
            """,
            """
            CREATE TABLE tasks (
                id INTEGER PRIMARY KEY,
                story_id INTEGER NOT NULL REFERENCES user_stories(id) ON DELETE CASCADE,
                title VARCHAR(200) NOT NULL,
                description TEXT,
                priority VARCHAR(20) NOT NULL,
                status VARCHAR(40) NOT NULL,
                assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                due_date DATE,
                created_at DATETIME NOT NULL
            )
            """,
            """
            CREATE TABLE activity_logs (
                id INTEGER PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                action VARCHAR(120) NOT NULL,
                entity_type VARCHAR(60) NOT NULL,
                entity_id INTEGER NOT NULL,
                created_at DATETIME NOT NULL
            )
            """,
            """
            CREATE TABLE report_jobs (
                id INTEGER PRIMARY KEY,
                status VARCHAR(30) NOT NULL,
                report_type VARCHAR(60) NOT NULL,
                file_path VARCHAR(500),
                retry_count INTEGER NOT NULL,
                error_message TEXT,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """,
        )
        for statement in statements:
            connection.exec_driver_sql(statement)

    @staticmethod
    def _insert_legacy_rows(connection):
        connection.exec_driver_sql(
            "INSERT INTO users (id, name, email, role) "
            "VALUES (1, 'Legacy User', 'legacy@example.com', 'member')"
        )
        connection.exec_driver_sql(
            "INSERT INTO projects "
            "(id, name, description, status, created_at) "
            "VALUES (1, 'Legacy Project', NULL, 'active', CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT INTO user_stories "
            "(id, project_id, title, description, priority, status, "
            "assignee_id, created_at) "
            "VALUES (1, 1, 'Legacy Story', NULL, 'medium', 'backlog', 1, "
            "CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT INTO tasks "
            "(id, story_id, title, description, priority, status, assignee_id, "
            "due_date, created_at) "
            "VALUES (1, 1, 'Legacy Task', NULL, 'medium', 'todo', 1, NULL, "
            "CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT INTO activity_logs "
            "(id, user_id, action, entity_type, entity_id, created_at) "
            "VALUES (1, 1, 'created', 'project', 1, CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT INTO report_jobs "
            "(id, status, report_type, retry_count, created_at, updated_at) "
            "VALUES (1, 'Completed', 'project_summary', 0, CURRENT_TIMESTAMP, "
            "CURRENT_TIMESTAMP)"
        )


if __name__ == "__main__":
    unittest.main()
