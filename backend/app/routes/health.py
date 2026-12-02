from flask import Blueprint, jsonify
from sqlalchemy import text

from ..extensions import db

health_blueprint = Blueprint("health", __name__, url_prefix="/api")


@health_blueprint.get("/health")
def health_check():
    db.session.execute(text("SELECT 1"))
    return jsonify(
        {
            "success": True,
            "data": {"status": "ok", "database": "connected"},
            "error": None,
        }
    )
