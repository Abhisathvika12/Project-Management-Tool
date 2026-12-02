import os
import tempfile
import unittest
from datetime import datetime
from unittest.mock import patch

from app import create_app
from app.extensions import db
from app.models import Project, ReportJob, Task, UserStory
from app.services.report_worker import (
    COMPLETED,
    FAILED,
    PENDING,
    PROCESSING,
    claim_next_job,
    process_claimed_job,
    recover_stale_jobs,
    run_one_job,
)
from tests.test_support import create_leader_client


class ReportApiTestCase(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.reports_directory = os.path.join(
            self.temporary_directory.name,
            "reports",
        )
        self.app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "SECRET_KEY": "test-secret",
                "REPORTS_DIRECTORY": self.reports_directory,
                "REPORT_JOB_STALE_AFTER_SECONDS": 300,
                "REPORT_MAX_RETRIES": 3,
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

    def create_job(self):
        response = self.client.post(
            "/api/reports/generate",
            json={"report_type": "project_summary"},
        )
        self.assertEqual(response.status_code, 202)
        self.assertEqual(self.data(response)["status"], PENDING)
        return self.data(response)["job_id"]

    def test_job_creation_is_accepted_and_persisted_pending(self):
        job_id = self.create_job()

        with self.app.app_context():
            job = db.session.get(ReportJob, job_id)
            self.assertIsNotNone(job)
            self.assertEqual(job.status, PENDING)
            self.assertEqual(job.report_type, "project_summary")
            self.assertEqual(job.retry_count, 0)

        status_response = self.client.get(f"/api/reports/jobs/{job_id}")
        self.assertEqual(status_response.status_code, 200)
        self.assertEqual(self.data(status_response)["status"], PENDING)

    def test_worker_generates_real_csv_and_updates_job_status(self):
        with self.app.app_context():
            project = Project(
                name="AgileFlow",
                status="active",
                owner_id=self.leader["id"],
            )
            db.session.add(project)
            db.session.flush()
            story = UserStory(project_id=project.id, title="Launch")
            db.session.add(story)
            db.session.flush()
            db.session.add_all(
                [
                    Task(story_id=story.id, title="Completed task", status="done"),
                    Task(story_id=story.id, title="Upcoming task", status="todo"),
                ]
            )
            db.session.commit()

        job_id = self.create_job()
        claimed_id = claim_next_job(self.app)
        self.assertEqual(claimed_id, job_id)
        processing = self.data(self.client.get(f"/api/reports/jobs/{job_id}"))
        self.assertEqual(processing["status"], PROCESSING)
        self.assertTrue(process_claimed_job(self.app, job_id))

        response = self.client.get(f"/api/reports/jobs/{job_id}")
        self.assertEqual(response.status_code, 200)
        job = self.data(response)
        self.assertEqual(job["status"], COMPLETED)
        self.assertEqual(job["retry_count"], 0)
        self.assertIsNone(job["error_message"])
        self.assertEqual(job["download_url"], f"/api/reports/download/{job_id}")

        download = self.client.get(f"/api/reports/download/{job_id}")
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download.mimetype, "text/csv")
        report_text = download.get_data(as_text=True)
        download.close()
        self.assertIn("project_name,project_status,total_stories,total_tasks", report_text)
        self.assertIn("AgileFlow,active,1,2,1,1,0", report_text)

        jobs = self.client.get("/api/reports/jobs")
        self.assertEqual(jobs.status_code, 200)
        self.assertEqual(self.data(jobs)[0]["id"], job_id)

    def test_invalid_report_type_is_rejected(self):
        invalid = self.client.post(
            "/api/reports/generate",
            json={"report_type": "secret_file"},
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertFalse(invalid.get_json()["success"])

        missing = self.client.post("/api/reports/generate", json={})
        self.assertEqual(missing.status_code, 400)

    def test_download_requires_completed_job_and_rejects_external_path(self):
        job_id = self.create_job()
        pending_download = self.client.get(f"/api/reports/download/{job_id}")
        self.assertEqual(pending_download.status_code, 409)

        outside_file = os.path.join(self.temporary_directory.name, "outside.csv")
        with open(outside_file, "w", encoding="utf-8") as file:
            file.write("not a report")
        with self.app.app_context():
            job = db.session.get(ReportJob, job_id)
            job.status = COMPLETED
            job.file_path = outside_file
            db.session.commit()

        unsafe_download = self.client.get(f"/api/reports/download/{job_id}")
        self.assertEqual(unsafe_download.status_code, 404)
        self.assertEqual(self.client.get("/api/reports/download/999").status_code, 404)

    def test_failed_jobs_retry_three_times_then_become_failed(self):
        job_id = self.create_job()
        with patch(
            "app.services.report_worker.write_project_summary",
            side_effect=OSError("report storage is unavailable"),
        ), patch("app.services.report_worker.logger.exception"):
            for retry_count in range(1, 4):
                self.assertTrue(run_one_job(self.app))
                job = self.data(self.client.get(f"/api/reports/jobs/{job_id}"))
                self.assertEqual(job["status"], PENDING)
                self.assertEqual(job["retry_count"], retry_count)
                self.assertIn("report storage is unavailable", job["error_message"])

            self.assertTrue(run_one_job(self.app))

        failed_job = self.data(self.client.get(f"/api/reports/jobs/{job_id}"))
        self.assertEqual(failed_job["status"], FAILED)
        self.assertEqual(failed_job["retry_count"], 3)
        self.assertIn("report storage is unavailable", failed_job["error_message"])
        self.assertEqual(
            self.client.get(f"/api/reports/download/{job_id}").status_code,
            409,
        )

    def test_stale_processing_jobs_are_requeued_or_failed(self):
        with self.app.app_context():
            retrying_job = ReportJob(
                status=PROCESSING,
                report_type="project_summary",
                requested_by_id=self.leader["id"],
                updated_at=datetime(2000, 1, 1),
            )
            exhausted_job = ReportJob(
                status=PROCESSING,
                report_type="project_summary",
                retry_count=3,
                requested_by_id=self.leader["id"],
                updated_at=datetime(2000, 1, 1),
            )
            db.session.add_all([retrying_job, exhausted_job])
            db.session.commit()
            retrying_id = retrying_job.id
            exhausted_id = exhausted_job.id

        self.assertEqual(recover_stale_jobs(self.app), 2)
        retrying = self.data(self.client.get(f"/api/reports/jobs/{retrying_id}"))
        exhausted = self.data(self.client.get(f"/api/reports/jobs/{exhausted_id}"))
        self.assertEqual(retrying["status"], PENDING)
        self.assertEqual(retrying["retry_count"], 1)
        self.assertEqual(exhausted["status"], FAILED)
        self.assertEqual(exhausted["retry_count"], 3)
        self.assertIn("Worker stopped", exhausted["error_message"])


if __name__ == "__main__":
    unittest.main()
