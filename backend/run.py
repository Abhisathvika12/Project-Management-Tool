from app import create_app
from app.services.worker_manager import start_report_worker

app = create_app()


def main():
    start_report_worker(app, use_reloader=app.debug)
    app.run()


if __name__ == "__main__":
    main()
