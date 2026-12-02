import unittest
from datetime import date, timedelta
from urllib.parse import parse_qs, urlparse

from werkzeug.security import check_password_hash

from app import create_app
from app.extensions import db
from app.models import Project, ProjectMembership, Task, User, UserStory
from app.security import TEAM_LEADER, TEAM_MEMBER
from tests.test_support import (
    TEST_PASSWORD,
    create_leader_client,
    register_invited_member,
)


class AccountAndTeamWorkflowTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "SECRET_KEY": "test-secret",
            }
        )
        self.leader_client, self.leader = create_leader_client(self.app)

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def create_project(self):
        response = self.leader_client.post(
            "/api/projects",
            json={"name": "Workflow project"},
        )
        self.assertEqual(response.status_code, 201)
        return response.get_json()["data"]

    def invite(self, project_id, email, name):
        response = self.leader_client.post(
            f"/api/projects/{project_id}/invitations",
            json={"email": email},
        )
        self.assertEqual(response.status_code, 201)
        data = response.get_json()["data"]
        self.assertFalse(data["added"])
        token = parse_qs(urlparse(data["invite_url"]).query)["invite"][0]
        member, member_client = register_invited_member(self.app, token, name)
        accepted = member_client.post(
            f"/api/invitations/{data['invitation_id']}/accept",
        )
        self.assertEqual(accepted.status_code, 200)
        return member, member_client

    def test_first_team_leader_can_sign_up_and_is_logged_in(self):
        app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "SECRET_KEY": "test-secret",
            }
        )
        try:
            client = app.test_client()
            signup = client.post(
                "/api/auth/register",
                json={
                    "name": "First Leader",
                    "email": "first-leader@example.com",
                    "password": TEST_PASSWORD,
                    "role": TEAM_LEADER,
                },
            )
            self.assertEqual(signup.status_code, 201)
            self.assertEqual(signup.get_json()["data"]["user"]["role"], TEAM_LEADER)
            self.assertEqual(client.get("/api/auth/me").status_code, 200)
        finally:
            with app.app_context():
                db.session.remove()
                db.engine.dispose()

    def test_public_signup_creates_selected_roles_and_hashes_passwords(self):
        member_client = self.app.test_client()
        signup = member_client.post(
            "/api/auth/register",
            json={
                "name": "Self Registered Member",
                "email": "self-member@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        self.assertEqual(signup.status_code, 201)
        member = signup.get_json()["data"]["user"]
        self.assertEqual(member["role"], TEAM_MEMBER)
        self.assertEqual(member_client.get("/api/auth/me").status_code, 200)

        with self.app.app_context():
            saved_user = db.session.get(User, member["id"])
            self.assertTrue(check_password_hash(saved_user.password_hash, TEST_PASSWORD))
            self.assertNotEqual(saved_user.password_hash, TEST_PASSWORD)

        login_client = self.app.test_client()
        login = login_client.post(
            "/api/auth/login",
            json={"email": "self-member@example.com", "password": TEST_PASSWORD},
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.get_json()["data"]["user"]["role"], TEAM_MEMBER)

    def test_signup_rejects_invalid_role_short_password_and_duplicate_email(self):
        client = self.app.test_client()
        payload = {
            "name": "Candidate",
            "email": "candidate@example.com",
            "password": TEST_PASSWORD,
            "role": "administrator",
        }
        self.assertEqual(client.post("/api/auth/register", json=payload).status_code, 400)
        self.assertEqual(
            client.post(
                "/api/auth/register",
                json={**payload, "password": "short", "role": TEAM_MEMBER},
            ).status_code,
            400,
        )
        valid_payload = {**payload, "role": TEAM_MEMBER}
        self.assertEqual(client.post("/api/auth/register", json=valid_payload).status_code, 201)
        self.assertEqual(client.post("/api/auth/register", json=valid_payload).status_code, 409)

    def test_users_directory_is_leader_only_and_excludes_secrets(self):
        member_client = self.app.test_client()
        signup = member_client.post(
            "/api/auth/register",
            json={
                "name": "Directory Member",
                "email": "directory-member@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        self.assertEqual(signup.status_code, 201)
        member_id = signup.get_json()["data"]["user"]["id"]

        with self.app.app_context():
            inactive = User(
                name="Inactive Member",
                email="inactive@example.com",
                role=TEAM_MEMBER,
                is_active=False,
            )
            db.session.add(inactive)
            db.session.commit()

        directory_response = self.leader_client.get("/api/users")
        self.assertEqual(directory_response.status_code, 200)
        accounts = directory_response.get_json()["data"]
        self.assertEqual(
            {account["email"] for account in accounts},
            {
                self.leader["email"],
                "directory-member@example.com",
                "inactive@example.com",
            },
        )
        account_by_email = {account["email"]: account for account in accounts}
        member = account_by_email["directory-member@example.com"]
        self.assertEqual(member["id"], member_id)
        self.assertEqual(member["role"], TEAM_MEMBER)
        self.assertTrue(member["is_active"])
        self.assertIsNotNone(member["created_at"])
        self.assertFalse(account_by_email["inactive@example.com"]["is_active"])
        self.assertTrue(all("password_hash" not in account for account in accounts))

        member_directory = member_client.get("/api/users")
        self.assertEqual(member_directory.status_code, 403)
        member_detail = member_client.get(f"/api/users/{member_id}")
        self.assertEqual(member_detail.status_code, 403)
        leader_detail = self.leader_client.get(f"/api/users/{member_id}")
        self.assertEqual(leader_detail.status_code, 200)
        self.assertNotIn("password_hash", leader_detail.get_json()["data"])

    def test_invited_registration_hashes_password_and_login_is_verified(self):
        project = self.create_project()
        invitation_response = self.leader_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "member@example.com"},
        )
        invitation = invitation_response.get_json()["data"]
        token = parse_qs(urlparse(invitation["invite_url"]).query)["invite"][0]
        member, member_client = register_invited_member(self.app, token, "Project Member")
        self.assertEqual(member["role"], "team_member")
        self.assertNotIn("password_hash", member)

        with self.app.app_context():
            user = db.session.get(User, member["id"])
            self.assertIsNotNone(user.password_hash)
            self.assertNotEqual(user.password_hash, TEST_PASSWORD)
            self.assertTrue(check_password_hash(user.password_hash, TEST_PASSWORD))
            self.assertIsNone(
                ProjectMembership.query.filter_by(
                    project_id=project["id"],
                    user_id=member["id"],
                ).first()
            )

        pending = member_client.get("/api/invitations")
        self.assertEqual(pending.status_code, 200)
        self.assertEqual(pending.get_json()["data"][0]["status"], "pending")
        accepted = member_client.post(
            f"/api/invitations/{invitation['invitation_id']}/accept",
        )
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.get_json()["data"]["status"], "accepted")
        with self.app.app_context():
            self.assertIsNotNone(
                ProjectMembership.query.filter_by(
                    project_id=project["id"],
                    user_id=member["id"],
                    role="member",
                ).first()
            )

        anonymous = self.app.test_client()
        self.assertEqual(anonymous.get("/api/projects").status_code, 401)
        wrong_password = anonymous.post(
            "/api/auth/login",
            json={"email": "member@example.com", "password": "not the password"},
        )
        self.assertEqual(wrong_password.status_code, 401)
        login = anonymous.post(
            "/api/auth/login",
            json={"email": "member@example.com", "password": TEST_PASSWORD},
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.get_json()["data"]["user"]["id"], member["id"])

    def test_team_member_cannot_create_project_or_invite_members(self):
        project = self.create_project()
        member_client = self.app.test_client()
        signup = member_client.post(
            "/api/auth/register",
            json={
                "name": "Self Registered Member",
                "email": "member@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        self.assertEqual(signup.status_code, 201)
        member_client.environ_base["HTTP_X_CSRF_TOKEN"] = (
            signup.get_json()["data"]["csrf_token"]
        )
        add_member = self.leader_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "member@example.com"},
        )
        self.assertEqual(add_member.status_code, 201)
        invitation_id = add_member.get_json()["data"]["invitation_id"]
        self.assertEqual(
            member_client.post(
                f"/api/invitations/{invitation_id}/accept"
            ).status_code,
            200,
        )

        create_response = member_client.post(
            "/api/projects",
            json={"name": "Member-created project"},
        )
        self.assertEqual(create_response.status_code, 403)

        invitation_response = member_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "new-member@example.com"},
        )
        self.assertEqual(invitation_response.status_code, 403)

    def test_team_member_can_view_stories_but_only_leader_can_manage_them(self):
        project = self.create_project()
        story_response = self.leader_client.post(
            f"/api/projects/{project['id']}/stories",
            json={"title": "Shared project story"},
        )
        self.assertEqual(story_response.status_code, 201)
        story = story_response.get_json()["data"]
        _, member_client = self.invite(
            project["id"],
            "story-member@example.com",
            "Story Member",
        )

        listed = member_client.get(f"/api/projects/{project['id']}/stories")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(
            [item["id"] for item in listed.get_json()["data"]],
            [story["id"]],
        )
        self.assertEqual(
            member_client.post(
                f"/api/projects/{project['id']}/stories",
                json={"title": "Unauthorized story"},
            ).status_code,
            403,
        )
        self.assertEqual(
            member_client.put(
                f"/api/stories/{story['id']}",
                json={"title": "Unauthorized edit"},
            ).status_code,
            403,
        )
        self.assertEqual(
            member_client.delete(f"/api/stories/{story['id']}").status_code,
            403,
        )
        self.assertEqual(
            self.leader_client.get(f"/api/stories/{story['id']}").get_json()["data"]["title"],
            "Shared project story",
        )

    def test_project_invitations_require_acceptance_and_support_rejection(self):
        project = self.create_project()
        member_client = self.app.test_client()
        member_signup = member_client.post(
            "/api/auth/register",
            json={
                "name": "Invited Member",
                "email": "invited@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        member_client.environ_base["HTTP_X_CSRF_TOKEN"] = (
            member_signup.get_json()["data"]["csrf_token"]
        )
        created = self.leader_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "invited@example.com"},
        )
        self.assertEqual(created.status_code, 201)
        invitation = created.get_json()["data"]
        self.assertEqual(invitation["status"], "pending")
        self.assertIsNone(invitation["invite_url"])
        self.assertEqual(
            member_client.get(f"/api/projects/{project['id']}").status_code,
            403,
        )
        self.assertEqual(
            self.leader_client.post(
                f"/api/projects/{project['id']}/invitations",
                json={"email": "INVITED@example.com"},
            ).status_code,
            409,
        )
        self.assertEqual(
            self.leader_client.post(
                f"/api/projects/{project['id']}/invitations",
                json={"email": self.leader["email"]},
            ).status_code,
            400,
        )
        own_invitations = member_client.get("/api/invitations")
        self.assertEqual(own_invitations.status_code, 200)
        self.assertEqual(
            [item["id"] for item in own_invitations.get_json()["data"]],
            [invitation["invitation_id"]],
        )
        leader_invitations = self.leader_client.get(
            f"/api/projects/{project['id']}/invitations"
        )
        self.assertEqual(leader_invitations.status_code, 200)
        self.assertEqual(leader_invitations.get_json()["data"][0]["status"], "pending")

        accepted = member_client.post(
            f"/api/invitations/{invitation['invitation_id']}/accept"
        )
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.get_json()["data"]["status"], "accepted")
        self.assertEqual(
            [item["id"] for item in member_client.get("/api/projects").get_json()["data"]],
            [project["id"]],
        )
        self.assertEqual(
            self.leader_client.post(
                f"/api/projects/{project['id']}/invitations",
                json={"email": "invited@example.com"},
            ).status_code,
            409,
        )
        self.assertEqual(
            member_client.post(
                f"/api/invitations/{invitation['invitation_id']}/reject"
            ).status_code,
            409,
        )
        self.assertEqual(
            member_client.get(
                f"/api/projects/{project['id']}/invitations"
            ).status_code,
            403,
        )
        self.assertEqual(
            self.leader_client.get(
                f"/api/projects/{project['id']}/invitations"
            ).get_json()["data"][0]["status"],
            "accepted",
        )
        self.assertNotIn(
            "token_hash",
            self.leader_client.get(
                f"/api/projects/{project['id']}/invitations"
            ).get_json()["data"][0],
        )

        rejected_member = self.app.test_client()
        rejected_signup = rejected_member.post(
            "/api/auth/register",
            json={
                "name": "Declining Member",
                "email": "declining@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        rejected_member.environ_base["HTTP_X_CSRF_TOKEN"] = (
            rejected_signup.get_json()["data"]["csrf_token"]
        )
        rejected_response = self.leader_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "declining@example.com"},
        )
        rejected_id = rejected_response.get_json()["data"]["invitation_id"]
        self.assertEqual(
            rejected_member.post(f"/api/invitations/{rejected_id}/reject").status_code,
            200,
        )
        self.assertEqual(
            rejected_member.get(f"/api/projects/{project['id']}").status_code,
            403,
        )
        self.assertEqual(
            rejected_member.post(
                f"/api/invitations/{invitation['invitation_id']}/accept"
            ).status_code,
            404,
        )
        statuses = {
            item["email"]: item["status"]
            for item in self.leader_client.get(
                f"/api/projects/{project['id']}/invitations"
            ).get_json()["data"]
        }
        self.assertEqual(statuses["invited@example.com"], "accepted")
        self.assertEqual(statuses["declining@example.com"], "rejected")

    def test_leader_adds_existing_account_and_creates_project_notification(self):
        project = self.create_project()
        member_client = self.app.test_client()
        signup = member_client.post(
            "/api/auth/register",
            json={
                "name": "Self Registered Member",
                "email": "member@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_MEMBER,
            },
        )
        self.assertEqual(signup.status_code, 201)
        member = signup.get_json()["data"]["user"]
        member_client.environ_base["HTTP_X_CSRF_TOKEN"] = (
            signup.get_json()["data"]["csrf_token"]
        )

        add_response = self.leader_client.post(
            f"/api/projects/{project['id']}/invitations",
            json={"email": "member@example.com"},
        )
        self.assertEqual(add_response.status_code, 201)
        invitation = add_response.get_json()["data"]
        self.assertFalse(invitation["added"])
        self.assertEqual(invitation["status"], "pending")
        self.assertIsNone(invitation["invite_url"])
        self.assertEqual(
            member_client.get("/api/projects").get_json()["data"],
            [],
        )
        accepted = member_client.post(
            f"/api/invitations/{invitation['invitation_id']}/accept",
        )
        self.assertEqual(accepted.status_code, 200)

        story = self.leader_client.post(
            f"/api/projects/{project['id']}/stories",
            json={"title": "Assigned after signup"},
        ).get_json()["data"]
        task = self.leader_client.post(
            f"/api/stories/{story['id']}/tasks",
            json={"title": "Member task", "assignee_id": member["id"]},
        ).get_json()["data"]
        my_tasks = member_client.get("/api/tasks?mine=true")
        self.assertEqual(my_tasks.status_code, 200)
        self.assertEqual([item["id"] for item in my_tasks.get_json()["data"]], [task["id"]])

        notifications = member_client.get("/api/notifications")
        self.assertEqual(notifications.status_code, 200)
        self.assertTrue(
            any(
                item["event_type"] == "project_added"
                and item["project_id"] == project["id"]
                for item in notifications.get_json()["data"]
            )
        )
        leader_invitations = self.leader_client.get(
            f"/api/projects/{project['id']}/invitations"
        )
        self.assertEqual(leader_invitations.status_code, 200)
        self.assertEqual(leader_invitations.get_json()["data"][0]["status"], "accepted")

    def test_legacy_account_requires_invitation_and_preserves_existing_work(self):
        app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "SECRET_KEY": "test-secret",
            }
        )
        with app.app_context():
            legacy = User(
                name="Legacy Owner",
                email="legacy@example.com",
                role="member",
            )
            db.session.add(legacy)
            db.session.flush()
            project = Project(name="Legacy project")
            db.session.add(project)
            db.session.flush()
            story = UserStory(project_id=project.id, title="Legacy story")
            db.session.add(story)
            db.session.flush()
            task = Task(story_id=story.id, title="Legacy task", assignee_id=legacy.id)
            db.session.add(task)
            db.session.commit()
            legacy_id = legacy.id
            project_id = project.id
            story_id = story.id
            task_id = task.id

        anonymous = app.test_client()
        attempted_claim = anonymous.post(
            "/api/auth/register",
            json={
                "name": "Legacy Owner",
                "email": "legacy@example.com",
                "password": TEST_PASSWORD,
                "role": TEAM_LEADER,
            },
        )
        self.assertEqual(attempted_claim.status_code, 409)

        leader_client, leader = create_leader_client(app)
        claim_project = leader_client.post(f"/api/projects/{project_id}/claim", json={})
        self.assertEqual(claim_project.status_code, 200)
        self.assertEqual(
            leader_client.get(f"/api/stories/{story_id}").get_json()["data"]["title"],
            "Legacy story",
        )
        self.assertEqual(
            leader_client.get(f"/api/tasks/{task_id}").get_json()["data"]["title"],
            "Legacy task",
        )
        invitation_response = leader_client.post(
            f"/api/projects/{project_id}/invitations",
            json={"email": "legacy@example.com"},
        )
        self.assertEqual(invitation_response.status_code, 201)
        invitation = invitation_response.get_json()["data"]
        invitation_url = invitation["invite_url"]
        token = parse_qs(urlparse(invitation_url).query)["invite"][0]
        member, member_client = register_invited_member(app, token, "Legacy Owner")
        self.assertEqual(member["id"], legacy_id)
        self.assertEqual(
            member_client.post(
                f"/api/invitations/{invitation['invitation_id']}/accept"
            ).status_code,
            200,
        )

        with app.app_context():
            legacy = db.session.get(User, legacy_id)
            self.assertEqual(legacy.role, TEAM_MEMBER)
            self.assertTrue(check_password_hash(legacy.password_hash, TEST_PASSWORD))
            self.assertEqual(db.session.get(Project, project_id).owner_id, leader["id"])
            self.assertIsNotNone(db.session.get(Task, task_id))
            self.assertEqual(
                ProjectMembership.query.filter_by(
                    project_id=project_id,
                    user_id=legacy_id,
                ).count(),
                1,
            )

        tasks = member_client.get("/api/tasks?mine=true")
        self.assertEqual(tasks.status_code, 200)
        self.assertEqual([task["id"] for task in tasks.get_json()["data"]], [task_id])
        with app.app_context():
            db.session.remove()
            db.engine.dispose()

    def test_member_sees_shared_tasks_but_updates_only_their_assigned_status(self):
        project = self.create_project()
        member, member_client = self.invite(
            project["id"],
            "member@example.com",
            "Member One",
        )
        other_member, other_member_client = self.invite(
            project["id"],
            "other@example.com",
            "Member Two",
        )
        story_response = self.leader_client.post(
            f"/api/projects/{project['id']}/stories",
            json={"title": "Shared work"},
        )
        story_id = story_response.get_json()["data"]["id"]
        own_task_response = self.leader_client.post(
            f"/api/stories/{story_id}/tasks",
            json={
                "title": "Own task",
                "assignee_id": member["id"],
                "due_date": (date.today() - timedelta(days=1)).isoformat(),
            },
        )
        other_task_response = self.leader_client.post(
            f"/api/stories/{story_id}/tasks",
            json={
                "title": "Other member task",
                "assignee_id": other_member["id"],
                "status": "in_progress",
            },
        )
        own_task_id = own_task_response.get_json()["data"]["id"]
        other_task_id = other_task_response.get_json()["data"]["id"]

        shared_tasks = member_client.get("/api/tasks")
        self.assertEqual(shared_tasks.status_code, 200)
        self.assertEqual(
            {task["id"] for task in shared_tasks.get_json()["data"]},
            {own_task_id, other_task_id},
        )
        personal_tasks = member_client.get("/api/tasks?mine=true")
        self.assertEqual(
            [task["id"] for task in personal_tasks.get_json()["data"]],
            [own_task_id],
        )
        notification_response = member_client.get("/api/notifications")
        self.assertEqual(notification_response.status_code, 200)
        task_notification = next(
            item
            for item in notification_response.get_json()["data"]
            if item["event_type"] == "task_assigned"
            and item["entity_id"] == own_task_id
        )
        self.assertEqual(task_notification["entity_title"], "Own task")
        marked_notification = member_client.patch(
            f"/api/notifications/{task_notification['id']}",
            json={"read": True},
        )
        self.assertEqual(marked_notification.status_code, 200)
        self.assertIsNotNone(marked_notification.get_json()["data"]["read_at"])
        other_user_attempt = other_member_client.patch(
            f"/api/notifications/{task_notification['id']}",
            json={"read": True},
        )
        self.assertEqual(other_user_attempt.status_code, 404)

        member_dashboard = member_client.get("/api/dashboard/stats")
        self.assertEqual(member_dashboard.status_code, 200)
        self.assertEqual(
            member_dashboard.get_json()["data"]["total_tasks"],
            1,
        )

        changed_own_task = member_client.put(
            f"/api/tasks/{own_task_id}",
            json={"status": "in_progress"},
        )
        self.assertEqual(changed_own_task.status_code, 200)
        self.assertEqual(changed_own_task.get_json()["data"]["status"], "in_progress")
        logout = member_client.post("/api/auth/logout")
        self.assertEqual(logout.status_code, 200)
        login = member_client.post(
            "/api/auth/login",
            json={"email": "member@example.com", "password": TEST_PASSWORD},
        )
        self.assertEqual(login.status_code, 200)
        member_client.environ_base["HTTP_X_CSRF_TOKEN"] = (
            login.get_json()["data"]["csrf_token"]
        )
        persisted_tasks = member_client.get("/api/tasks?mine=true")
        self.assertEqual(persisted_tasks.status_code, 200)
        self.assertEqual(persisted_tasks.get_json()["data"][0]["status"], "in_progress")
        persisted_progress = self.leader_client.get(
            f"/api/projects/{project['id']}/progress"
        )
        self.assertEqual(persisted_progress.status_code, 200)
        progress_by_member = {
            entry["id"]: entry
            for entry in persisted_progress.get_json()["data"]["members"]
        }
        self.assertEqual(progress_by_member[member["id"]]["in_progress"], 1)
        unauthorized_task_change = member_client.put(
            f"/api/tasks/{other_task_id}",
            json={"status": "done"},
        )
        self.assertEqual(unauthorized_task_change.status_code, 403)
        unauthorized_task_edit = member_client.put(
            f"/api/tasks/{own_task_id}",
            json={"status": "done", "title": "Tampered"},
        )
        self.assertEqual(unauthorized_task_edit.status_code, 403)

    def test_leader_progress_reports_counts_per_member_and_overdue_tasks(self):
        project = self.create_project()
        first_member, _ = self.invite(
            project["id"],
            "first@example.com",
            "First Member",
        )
        second_member, _ = self.invite(
            project["id"],
            "second@example.com",
            "Second Member",
        )
        story = self.leader_client.post(
            f"/api/projects/{project['id']}/stories",
            json={"title": "Progress story"},
        ).get_json()["data"]
        yesterday = (date.today() - timedelta(days=1)).isoformat()
        for title, assignee_id, status, due_date in (
            ("In progress", first_member["id"], "in_progress", yesterday),
            ("Completed", second_member["id"], "done", yesterday),
        ):
            response = self.leader_client.post(
                f"/api/stories/{story['id']}/tasks",
                json={
                    "title": title,
                    "assignee_id": assignee_id,
                    "status": status,
                    "due_date": due_date,
                },
            )
            self.assertEqual(response.status_code, 201)

        response = self.leader_client.get(
            f"/api/projects/{project['id']}/progress"
        )
        self.assertEqual(response.status_code, 200)
        members = {
            entry["id"]: entry for entry in response.get_json()["data"]["members"]
        }
        self.assertEqual(
            {
                key: members[first_member["id"]][key]
                for key in ("assigned", "in_progress", "completed", "overdue")
            },
            {"assigned": 1, "in_progress": 1, "completed": 0, "overdue": 1},
        )
        self.assertEqual(
            {
                key: members[second_member["id"]][key]
                for key in ("assigned", "in_progress", "completed", "overdue")
            },
            {"assigned": 1, "in_progress": 0, "completed": 1, "overdue": 0},
        )


if __name__ == "__main__":
    unittest.main()
