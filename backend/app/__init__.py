import os
import secrets
import hmac
from datetime import timedelta

from flask import Flask, abort, g, request, session
from flask_cors import CORS
from sqlalchemy import event

from .errors import register_error_handlers
from .extensions import db, migrate
from .models import User
from .routes import (
    auth_blueprint,
    dashboard_blueprint,
    health_blueprint,
    invitations_blueprint,
    members_blueprint,
    notifications_blueprint,
    projects_blueprint,
    reports_blueprint,
    stories_blueprint,
    tasks_blueprint,
    users_blueprint,
)


def _enable_sqlite_foreign_keys(connection, _connection_record):
    cursor = connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_mapping(
        SQLALCHEMY_DATABASE_URI=os.environ.get(
            "AGILEFLOW_DATABASE_URL",
            "sqlite:///agileflow.sqlite3",
        ),
        SECRET_KEY=os.environ.get("AGILEFLOW_SECRET_KEY") or secrets.token_urlsafe(32),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get(
            "AGILEFLOW_COOKIE_SECURE", ""
        ).lower() in {"1", "true", "yes"},
        PERMANENT_SESSION_LIFETIME=timedelta(days=7),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        REPORTS_DIRECTORY=os.path.join(app.instance_path, "reports"),
        REPORT_MAX_RETRIES=3,
        REPORT_JOB_STALE_AFTER_SECONDS=300,
    )
    if test_config:
        app.config.update(test_config)

    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db)
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": [
                    "http://localhost:5173",
                    "http://127.0.0.1:5173",
                ]
            }
        },
        supports_credentials=True,
    )

    from . import models

    app.register_blueprint(auth_blueprint)
    app.register_blueprint(health_blueprint)
    app.register_blueprint(members_blueprint)
    app.register_blueprint(invitations_blueprint)
    app.register_blueprint(notifications_blueprint)
    app.register_blueprint(dashboard_blueprint)
    app.register_blueprint(reports_blueprint)
    app.register_blueprint(users_blueprint)
    app.register_blueprint(projects_blueprint)
    app.register_blueprint(stories_blueprint)
    app.register_blueprint(tasks_blueprint)
    register_error_handlers(app)

    @app.before_request
    def authenticate_api_request():
        if not request.path.startswith("/api/") or request.method in {"OPTIONS"}:
            return
        public_endpoints = {
            "auth.invitation_preview",
            "auth.login",
            "auth.register_account",
            "health.health",
        }
        if request.endpoint in public_endpoints:
            return

        user_id = session.get("user_id")
        user = db.session.get(User, user_id) if user_id else None
        if user is None or not user.is_active:
            session.clear()
            abort(401, description="Please sign in to continue.")
        g.current_user = user

        if request.method not in {"GET", "HEAD"}:
            expected_token = session.get("csrf_token")
            supplied_token = request.headers.get("X-CSRF-Token", "")
            if (
                not expected_token
                or not supplied_token
                or not hmac.compare_digest(expected_token, supplied_token)
            ):
                abort(403, description="A valid CSRF token is required.")

    with app.app_context():
        if app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite:"):
            event.listen(db.engine, "connect", _enable_sqlite_foreign_keys)
        db.create_all()

    return app
