import unittest

from app import create_app
from app.extensions import db
from app.models import ActivityLog, Project, ProjectMembership, Task, User, UserStory
from tests.test_support import create_leader_client, invite_member


class ApiTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "SECRET_KEY": "test-secret",
            }
        )
        self.client, self.leader = create_leader_client(self.app)

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    @staticmethod
    def data(response):
        return response.get_json()["data"]

    def create_user(self, project_id, email="member@example.com"):
        return invite_member(
            self.client,
            self.app,
            project_id,
            email,
            "Team Member",
        )

    def create_project(self):
        response = self.client.post(
            "/api/projects",
            json={
                "name": "AgileFlow",
                "description": "Project description",
                "start_date": "2026-01-02",
                "end_date": "2026-12-30",
            },
        )
        self.assertEqual(response.status_code, 201)
        return self.data(response)

    def create_story(self, project_id, assignee_id=None):
        response = self.client.post(
            f"/api/projects/{project_id}/stories",
            json={"title": "Plan release", "assignee_id": assignee_id},
        )
        self.assertEqual(response.status_code, 201)
        return self.data(response)

    def create_task(self, story_id, assignee_id=None, status="todo"):
        response = self.client.post(
            f"/api/stories/{story_id}/tasks",
            json={
                "title": "Prepare checklist",
                "status": status,
                "assignee_id": assignee_id,
                "due_date": "2026-08-15",
            },
        )
        self.assertEqual(response.status_code, 201)
        return self.data(response)

    def test_user_directory_lists_account_details_and_disables_global_mutations(self):
        project = self.create_project()
        created = self.create_user(project["id"])
        listed = self.data(self.client.get("/api/users"))
        account = next(user for user in listed if user["id"] == created["id"])
        self.assertEqual(account["name"], "Team Member")
        self.assertEqual(account["email"], "member@example.com")
        self.assertEqual(account["role"], "team_member")
        self.assertTrue(account["is_active"])
        self.assertIsNotNone(account["created_at"])
        self.assertNotIn("password_hash", account)
        self.assertEqual(
            self.data(self.client.get(f"/api/users/{created['id']}"))["name"],
            "Team Member",
        )

        updated = self.client.put(
            f"/api/users/{created['id']}",
            json={"name": "Updated Member"},
        )
        self.assertEqual(updated.status_code, 403)

        deleted = self.client.delete(f"/api/users/{created['id']}")
        self.assertEqual(deleted.status_code, 403)
        duplicate = self.client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "MEMBER@example.com"},
        )
        self.assertEqual(duplicate.status_code, 409)

    def test_project_crud_and_cascade_delete(self):
        project = self.create_project()
        self.assertEqual(
            self.data(self.client.get("/api/projects"))[0]["id"],
            project["id"],
        )
        self.assertEqual(
            self.data(self.client.get(f"/api/projects/{project['id']}"))["name"],
            "AgileFlow",
        )

        updated = self.client.put(
            f"/api/projects/{project['id']}",
            json={"status": "active"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(self.data(updated)["status"], "active")

        story = self.create_story(project["id"])
        task = self.create_task(story["id"])
        deleted = self.client.delete(f"/api/projects/{project['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(f"/api/stories/{story['id']}").status_code, 404)
        self.assertEqual(self.client.get(f"/api/tasks/{task['id']}").status_code, 404)

    def test_story_crud_and_assignee_relationship(self):
        project = self.create_project()
        user = self.create_user(project["id"])
        story = self.create_story(project["id"], user["id"])

        listed = self.client.get(f"/api/projects/{project['id']}/stories")
        self.assertEqual(self.data(listed)[0]["assignee_id"], user["id"])
        self.assertEqual(
            self.data(self.client.get(f"/api/stories/{story['id']}"))["title"],
            "Plan release",
        )

        updated = self.client.put(
            f"/api/stories/{story['id']}",
            json={"status": "in_progress"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(self.data(updated)["status"], "in_progress")

        deleted = self.client.delete(f"/api/stories/{story['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(f"/api/stories/{story['id']}").status_code, 404)

    def test_task_crud_filters_and_assignee_relationship(self):
        project = self.create_project()
        user = self.create_user(project["id"])
        story = self.create_story(project["id"])
        task = self.create_task(story["id"], user["id"])
        self.create_task(story["id"], status="done")

        filtered = self.client.get(
            f"/api/stories/{story['id']}/tasks?status=todo&assignee_id={user['id']}"
        )
        self.assertEqual([item["id"] for item in self.data(filtered)], [task["id"]])
        self.assertEqual(
            self.data(self.client.get(f"/api/tasks/{task['id']}"))["assignee_id"],
            user["id"],
        )

        updated = self.client.put(
            f"/api/tasks/{task['id']}",
            json={"status": "done"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(self.data(updated)["status"], "done")

        deleted = self.client.delete(f"/api/tasks/{task['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(f"/api/tasks/{task['id']}").status_code, 404)

    def test_validation_missing_records_and_invalid_relationships(self):
        self.assertEqual(
            self.client.post("/api/users", json={"email": "missing-name@example.com"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/users",
                json={"name": "Bad Email", "email": "not-an-email"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/projects", json={"name": "   "}).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/projects",
                json={"name": "Bad dates", "start_date": "2026-10-10", "end_date": "2026-01-01"},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/projects/999/stories",
                json={"title": "No project"},
            ).status_code,
            404,
        )

        project = self.create_project()
        self.assertEqual(
            self.client.post(
                f"/api/projects/{project['id']}/stories",
                json={"title": "Missing assignee", "assignee_id": 999},
            ).status_code,
            404,
        )
        story = self.create_story(project["id"])
        self.assertEqual(
            self.client.post(
                f"/api/stories/{story['id']}/tasks",
                json={"title": "Missing assignee", "assignee_id": 999},
            ).status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/users/999").status_code, 404)
        self.assertEqual(self.client.get("/api/projects/999").status_code, 404)
        self.assertEqual(self.client.get("/api/stories/999").status_code, 404)
        self.assertEqual(self.client.get("/api/tasks/999").status_code, 404)
        self.assertEqual(
            self.client.get(f"/api/stories/{story['id']}/tasks?assignee_id=bad").status_code,
            400,
        )

    def test_activity_logs_are_created_for_mutations(self):
        project = self.create_project()
        user = self.create_user(project["id"])
        story = self.create_story(project["id"])
        task = self.create_task(story["id"])
        self.client.put(f"/api/tasks/{task['id']}", json={"status": "done"})
        self.client.delete(f"/api/tasks/{task['id']}")

        with self.app.app_context():
            logs = ActivityLog.query.order_by(ActivityLog.id).all()
            self.assertGreaterEqual(len(logs), 6)
            self.assertTrue(
                any(log.entity_type == "task" and log.action == "deleted" for log in logs)
            )
            self.assertTrue(
                all(
                    log.user_id in {None, self.leader["id"], user["id"]}
                    for log in logs
                )
            )

    def test_member_cannot_be_deleted_globally_and_assignments_are_preserved(self):
        project = self.create_project()
        user = self.create_user(project["id"])
        story = self.create_story(project["id"], user["id"])
        task = self.create_task(story["id"], user["id"])

        deleted = self.client.delete(f"/api/users/{user['id']}")
        self.assertEqual(deleted.status_code, 403)
        self.assertEqual(
            self.data(self.client.get(f"/api/stories/{story['id']}"))["assignee_id"],
            user["id"],
        )
        self.assertEqual(
            self.data(self.client.get(f"/api/tasks/{task['id']}"))["assignee_id"],
            user["id"],
        )

    def test_health_endpoint_remains_available(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["success"])


if __name__ == "__main__":
    unittest.main()
