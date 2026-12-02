import argparse

from app import create_app
from app.services.report_worker import run_worker


def main():
    parser = argparse.ArgumentParser(description="Run the AgileFlow report worker.")
    parser.add_argument(
        "--poll-interval",
        type=float,
        default=2,
        help="Seconds to wait when no report jobs are pending.",
    )
    args = parser.parse_args()
    if args.poll_interval <= 0:
        parser.error("--poll-interval must be greater than zero.")

    app = create_app()
    run_worker(app, poll_interval=args.poll_interval)


if __name__ == "__main__":
    main()
