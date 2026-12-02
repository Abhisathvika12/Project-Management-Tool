import os
import runpy
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import app as app_package
from app.services import worker_manager


class WorkerStartupTestCase(unittest.TestCase):
    def setUp(self):
        self.previous_worker_thread = worker_manager._worker_thread
        worker_manager._worker_thread = None

    def tearDown(self):
        worker_manager._worker_thread = self.previous_worker_thread

    def test_worker_starts_when_reloader_is_disabled(self):
        app = SimpleNamespace(debug=False)
        worker_thread = Mock()
        worker_thread.is_alive.return_value = True

        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("WERKZEUG_RUN_MAIN", None)
            with patch(
                "app.services.worker_manager.Thread",
                return_value=worker_thread,
            ) as thread_factory:
                result = worker_manager.start_report_worker(app)

        self.assertIs(result, worker_thread)
        worker_thread.start.assert_called_once_with()
        thread_factory.assert_called_once_with(
            target=worker_manager.run_worker,
            args=(app,),
            name="agileflow-report-worker",
            daemon=True,
        )

    def test_debug_reloader_parent_does_not_start_worker(self):
        app = SimpleNamespace(debug=True)

        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("WERKZEUG_RUN_MAIN", None)
            with patch("app.services.worker_manager.Thread") as thread_factory:
                result = worker_manager.start_report_worker(app)

        self.assertIsNone(result)
        thread_factory.assert_not_called()

    def test_reloader_process_starts_worker_only_once(self):
        app = SimpleNamespace(debug=True)
        worker_thread = Mock()
        worker_thread.is_alive.return_value = True

        with patch.dict(os.environ, {"WERKZEUG_RUN_MAIN": "true"}):
            with patch(
                "app.services.worker_manager.Thread",
                return_value=worker_thread,
            ) as thread_factory:
                first_result = worker_manager.start_report_worker(app)
                second_result = worker_manager.start_report_worker(app)

        self.assertIs(first_result, worker_thread)
        self.assertIs(second_result, worker_thread)
        worker_thread.start.assert_called_once_with()
        thread_factory.assert_called_once()

    def test_run_entrypoint_starts_worker_before_serving(self):
        fake_app = Mock()
        events = []
        entrypoint = Path(__file__).resolve().parents[1] / "run.py"

        with patch.object(app_package, "create_app", return_value=fake_app):
            with patch(
                "app.services.worker_manager.start_report_worker",
                side_effect=lambda app, use_reloader: events.append("worker"),
            ) as start_worker:
                with patch.object(
                    fake_app,
                    "run",
                    side_effect=lambda: events.append("server"),
                ):
                    runpy.run_path(str(entrypoint), run_name="__main__")

        self.assertEqual(events, ["worker", "server"])
        start_worker.assert_called_once_with(fake_app, use_reloader=fake_app.debug)


if __name__ == "__main__":
    unittest.main()
