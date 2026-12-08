"""Auth tests: password login, sessions, CSRF, logout, rate limit, Google allowlist.

Run from the repo root:  python -m pytest api/tests -q
Uses a throwaway SQLite file; never touches Postgres.
"""
from __future__ import annotations

import pytest

from api.app import ratelimit
from api.app.routes import auth as auth_routes
from api.tests.conftest import GOOD


def login(client, body=GOOD):
    return client.post("/api/auth/login", json=body)


def test_providers_public(client):
    assert client.get("/api/auth/providers").json() == {"password": True, "google": True}


def test_protected_requires_session(client):
    assert client.get("/api/session/ping").status_code == 401


def test_wrong_password_rejected(client):
    r = login(client, {"username": "admin", "password": "nope"})
    assert r.status_code == 401 and "cx_session" not in r.cookies


def test_unknown_user_same_error(client):
    r = login(client, {"username": "ghost", "password": "nope"})
    assert r.status_code == 401 and r.json()["detail"] == "Wrong username or password"


def test_login_sets_httponly_cookie_and_returns_csrf(client):
    r = login(client)
    assert r.status_code == 200
    assert r.json()["username"] == "admin" and len(r.json()["csrf"]) > 20
    cookie = r.headers["set-cookie"].lower()
    assert "cx_session=" in cookie and "httponly" in cookie and "samesite=lax" in cookie
    assert client.get("/api/session/ping").status_code == 200
    assert client.get("/api/auth/me").json()["csrf"] == r.json()["csrf"]


def test_username_case_insensitive(client):
    assert login(client, {"username": "ADMIN", "password": GOOD["password"]}).status_code == 200


def test_login_requires_json(client):
    r = client.post("/api/auth/login", data=GOOD)  # form-encoded, like a cross-site HTML form
    assert r.status_code in (415, 422)


def test_writes_need_csrf_and_logout_kills_all_sessions(client):
    csrf = login(client).json()["csrf"]
    old_cookie = client.cookies.get("cx_session")
    assert client.post("/api/auth/logout").status_code == 403                      # no header
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": "x" * 43}).status_code == 403
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    client.cookies.set("cx_session", old_cookie)                                   # replay old token
    assert client.get("/api/session/ping").status_code == 401


def test_rate_limit_after_five_failures(client):
    for _ in range(ratelimit.PER_ACCOUNT):
        assert login(client, {"username": "admin", "password": "bad"}).status_code == 401
    r = login(client)  # right password, but locked out
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0


def test_tampered_token_rejected(client):
    login(client)
    token = client.cookies.get("cx_session")
    client.cookies.set("cx_session", token[:-2] + ("A" if token[-1] != "A" else "B") + token[-1])
    assert client.get("/api/session/ping").status_code == 401


def test_security_headers(client):
    h = client.get("/api/auth/providers").headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
    assert h["cache-control"] == "no-store"


def test_unknown_api_route_404(client):
    assert client.get("/api/nope").status_code == 404


class _FakeGoogle:
    def __init__(self, info, error: Exception | None = None):
        self.info = info
        self.error = error

    async def authorize_access_token(self, request):
        if self.error is not None:
            raise self.error
        return {"userinfo": self.info}


@pytest.mark.parametrize("email,verified,allowed,expected_error", [
    ("allowed@example.com", True, True, None),
    ("other@example.com", True, True, None),        # allowlist is case-insensitive
    ("intruder@example.com", True, False, "not_allowed"),
    ("allowed@example.com", False, False, "no_verified_email"),    # unverified email
])
def test_google_allowlist(client, monkeypatch, email, verified, allowed, expected_error):
    monkeypatch.setattr(auth_routes, "_google", lambda: _FakeGoogle({"email": email, "email_verified": verified}))
    r = client.get("/api/auth/google/callback", follow_redirects=False)
    assert r.status_code == 303
    if allowed:
        assert r.headers["location"] == "http://testserver/" and "cx_session=" in r.headers.get("set-cookie", "")
        assert client.get("/api/auth/me").json()["email"] == email
    else:
        assert r.headers["location"] == f"http://testserver/login?error={expected_error}"
        assert "cx_session=" not in r.headers.get("set-cookie", "")


def test_google_callback_error_codes(client, monkeypatch):
    from authlib.integrations.starlette_client import OAuthError
    from sqlalchemy import select
    from src import db
    from src.db.models import User

    monkeypatch.setattr(auth_routes, "_google", lambda: _FakeGoogle({}, error=OAuthError(error="access_denied")))
    r_cancel = client.get("/api/auth/google/callback", follow_redirects=False)
    assert r_cancel.status_code == 303
    assert r_cancel.headers["location"] == "http://testserver/login?error=google_cancelled"

    monkeypatch.setattr(auth_routes, "_google", lambda: _FakeGoogle({"email": "allowed@example.com", "email_verified": True}))
    assert client.get("/api/auth/google/callback", follow_redirects=False).status_code == 303
    with db.session() as s:
        u = s.scalars(select(User).where(User.email == "allowed@example.com")).first()
        assert u is not None
        u.is_active = False
    try:
        r_disabled = client.get("/api/auth/google/callback", follow_redirects=False)
        assert r_disabled.status_code == 303
        assert r_disabled.headers["location"] == "http://testserver/login?error=disabled"
    finally:
        with db.session() as s:
            u = s.scalars(select(User).where(User.email == "allowed@example.com")).first()
            if u is not None:
                u.is_active = True


def test_edge_portable_pbkdf2_password_verification():
    from api.app.security import hash_password_pbkdf2, verify_password
    pw = "super-secret-passphrase-42"
    pbkdf2_hash = hash_password_pbkdf2(pw)
    assert pbkdf2_hash.startswith("pbkdf2:sha256:100000$")
    assert verify_password(pw, pbkdf2_hash) is True
    assert verify_password("wrong-password", pbkdf2_hash) is False
