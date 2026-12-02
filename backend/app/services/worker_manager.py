import os
from threading import Lock, Thread

from .report_worker import run_worker

_worker_lock = Lock()
_worker_thread = None


def start_report_worker(app, use_reloader=None):
    """Start one daemon worker in the Flask serving process."""
    if use_reloader is None:
        use_reloader = app.debug

    if use_reloader and os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        return None

    global _worker_thread
    with _worker_lock:
        if _worker_thread is not None and _worker_thread.is_alive():
            return _worker_thread

        worker_thread = Thread(
            target=run_worker,
            args=(app,),
            name="agileflow-report-worker",
            daemon=True,
        )
        worker_thread.start()
        _worker_thread = worker_thread
        return worker_thread
