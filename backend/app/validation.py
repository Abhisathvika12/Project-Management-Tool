import re


EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def required_text(value, field_name):
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string.")

    normalized = value.strip()
    if not normalized:
        raise ValueError(f"{field_name} cannot be blank.")
    return normalized


def normalized_email(value):
    email = required_text(value, "email").lower()
    if not EMAIL_PATTERN.fullmatch(email):
        raise ValueError("email must be a valid email address.")
    return email
