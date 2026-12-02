from urllib.parse import parse_qs, urlparse


TEST_PASSWORD = "correct horse battery staple"


def create_leader_client(app, email="leader@example.com"):
    client = app.test_client()
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Team Leader",
            "email": email,
            "password": TEST_PASSWORD,
            "role": "team_leader",
        },
    )
    if response.status_code != 201:
        raise AssertionError(f"Leader signup failed: {response.get_json()}")
    client.environ_base["HTTP_X_CSRF_TOKEN"] = response.get_json()["data"]["csrf_token"]
    return client, response.get_json()["data"]["user"]


def invite_member(leader_client, app, project_id, email, name):
    invitation_response = leader_client.post(
        f"/api/projects/{project_id}/invitations",
        json={"email": email},
    )
    if invitation_response.status_code != 201:
        raise AssertionError(
            f"Project invitation failed: {invitation_response.get_json()}"
        )
    invitation = invitation_response.get_json()["data"]
    if invitation["added"]:
        return invitation["member"]

    token = parse_qs(urlparse(invitation["invite_url"]).query)["invite"][0]
    user, member_client = register_invited_member(app, token, name)
    accepted = member_client.post(
        f"/api/invitations/{invitation['invitation_id']}/accept",
    )
    if accepted.status_code != 200:
        raise AssertionError(f"Project invitation acceptance failed: {accepted.get_json()}")
    return user


def register_invited_member(app, token, name):
    member_client = app.test_client()
    preview_response = member_client.get(f"/api/auth/invitations/{token}")
    if preview_response.status_code != 200:
        raise AssertionError(f"Invitation preview failed: {preview_response.get_json()}")
    registration_response = member_client.post(
        "/api/auth/register",
        json={
            "email": preview_response.get_json()["data"]["email"],
            "invite_token": token,
            "name": name,
            "password": TEST_PASSWORD,
            "role": "team_member",
        },
    )
    if registration_response.status_code != 201:
        raise AssertionError(
            f"Member registration failed: {registration_response.get_json()}"
        )
    member_client.environ_base["HTTP_X_CSRF_TOKEN"] = (
        registration_response.get_json()["data"]["csrf_token"]
    )
    return registration_response.get_json()["data"]["user"], member_client
