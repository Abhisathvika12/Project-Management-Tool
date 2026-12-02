from flask import jsonify
from werkzeug.exceptions import HTTPException


def register_error_handlers(app):
    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        status_code = error.code or 500
        return (
            jsonify(
                {
                    "success": False,
                    "data": None,
                    "error": {
                        "code": error.name.lower().replace(" ", "_"),
                        "message": error.description,
                    },
                }
            ),
            status_code,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        app.logger.error(
            "Unhandled application error",
            exc_info=(type(error), error, error.__traceback__),
        )
        return (
            jsonify(
                {
                    "success": False,
                    "data": None,
                    "error": {
                        "code": "internal_server_error",
                        "message": "An unexpected error occurred.",
                    },
                }
            ),
            500,
        )
