import unittest
from datetime import datetime

from app import create_app
from app.extensions import db
from app.models import ActivityLog, Project, ProjectMembership, Task, User, UserStory
from tests.test_support import create_leader_client


class DashboardApiTestCase(unittest.TestCase):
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
    def response_data(response):
        return response.get_json()["data"]

    def test_stats_and_activities_on_empty_database(self):
        stats = self.client.get("/api/dashboard/stats")
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(
            self.response_data(stats),
            {
                "total_projects": 0,
                "total_user_stories": 0,
                "total_tasks": 0,
                "completed_tasks": 0,
                "pending_tasks": 0,
                "in_progress_tasks": 0,
                "overall_completion_percentage": 0.0,
                "team_members": 0,
                "role": "team_leader",
            },
        )

        activities = self.client.get("/api/dashboard/activities")
        self.assertEqual(activities.status_code, 200)
        self.assertEqual(self.response_data(activities), [])

    def test_stats_use_persisted_database_records(self):
        with self.app.app_context():
            user_one = User(name="Alex", email="alex@example.com")
            user_two = User(name="Riley", email="riley@example.com")
            project_one = Project(name="Project One", owner_id=self.leader["id"])
            project_two = Project(name="Project Two", owner_id=self.leader["id"])
            db.session.add_all([user_one, user_two, project_one, project_two])
            db.session.flush()
            db.session.add_all(
                [
                    ProjectMembership(
                        project_id=project_one.id,
                        user_id=self.leader["id"],
                        role="leader",
                    ),
                    ProjectMembership(
                        project_id=project_one.id,
                        user_id=user_one.id,
                        role="member",
                    ),
                    ProjectMembership(
                        project_id=project_two.id,
                        user_id=self.leader["id"],
                        role="leader",
                    ),
                    ProjectMembership(
                        project_id=project_two.id,
                        user_id=user_two.id,
                        role="member",
                    ),
                ]
            )

            story_one = UserStory(project_id=project_one.id, title="Story One")
            story_two = UserStory(project_id=project_one.id, title="Story Two")
            story_three = UserStory(project_id=project_two.id, title="Story Three")
            db.session.add_all([story_one, story_two, story_three])
            db.session.flush()
            db.session.add_all(
                [
                    Task(story_id=story_one.id, title="Todo", status="todo"),
                    Task(story_id=story_one.id, title="Progress", status="In Progress"),
                    Task(story_id=story_two.id, title="Done", status="Done"),
                    Task(story_id=story_three.id, title="Completed", status="completed"),
                ]
            )
            db.session.commit()

        response = self.client.get("/api/dashboard/stats")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.response_data(response),
            {
                "total_projects": 2,
                "total_user_stories": 3,
                "total_tasks": 4,
                "completed_tasks": 2,
                "pending_tasks": 1,
                "in_progress_tasks": 1,
                "overall_completion_percentage": 50.0,
                "team_members": 3,
                "role": "team_leader",
            },
        )

    def test_activities_return_latest_ten_in_newest_first_order(self):
        with self.app.app_context():
            project = Project(name="Activity project", owner_id=self.leader["id"])
            db.session.add(project)
            db.session.flush()
            story = UserStory(project_id=project.id, title="Activity story")
            db.session.add(story)
            db.session.flush()
            tasks = [
                Task(story_id=story.id, title=f"Activity task {index}")
                for index in range(12)
            ]
            db.session.add_all(tasks)
            db.session.flush()
            task_ids = [task.id for task in tasks]
            for index in range(12):
                db.session.add(
                    ActivityLog(
                        user_id=self.leader["id"] if index == 11 else None,
                        action=f"action-{index}",
                        entity_type="task",
                        entity_id=tasks[index].id,
                        created_at=datetime(2026, 1, 1, 0, 0, index),
                    )
                )
            db.session.commit()

        response = self.client.get("/api/dashboard/activities")
        self.assertEqual(response.status_code, 200)
        activities = self.response_data(response)
        self.assertEqual(len(activities), 10)
        self.assertEqual(
            [activity["entity_id"] for activity in activities],
            list(reversed(task_ids))[0:10],
        )
        self.assertEqual(activities[0]["user_name"], "Team Leader")
        self.assertIsNone(activities[1]["user_name"])
        self.assertEqual(activities[0]["action"], "action-11")
        self.assertEqual(activities[0]["created_at"], "2026-01-01T00:00:11")


if __name__ == "__main__":
    unittest.main()
