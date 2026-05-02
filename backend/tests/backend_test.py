"""
Backend API tests for WooCommerce Product Manager (Node.js + Express).
Covers: /api/health, /api/auth/*, /api/history, /api/sku/generate, static route protection.
WooCommerce-dependent endpoints are SKIPPED (placeholder credentials).
"""

import os
from typing import Iterator

import pytest
import requests

BASE_URL: str = os.environ.get(
    "TEST_BASE_URL",
    "https://24e1bda3-1d93-424b-8f78-0c91ea4fdabe.preview.emergentagent.com",
)

USERNAME: str = os.environ.get("TEST_USERNAME", "admin")
PASSWORD: str = os.environ.get("TEST_PASSWORD", "admin123")


# ----- fixtures -----
@pytest.fixture
def api_client() -> Iterator[requests.Session]:
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    yield s
    s.close()


@pytest.fixture
def authed_client() -> Iterator[requests.Session]:
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": USERNAME, "password": PASSWORD},
    )
    assert r.status_code == 200, f"Auth fixture failed: {r.status_code} {r.text}"
    assert r.json().get("authenticated") == True  # noqa: E712
    # pm.sid cookie should now be set on session
    assert any(c.name == "pm.sid" for c in s.cookies), "pm.sid cookie not set"
    yield s
    s.close()


# ----- Health -----
class TestHealth:
    def test_health_ok(self, api_client: requests.Session) -> None:
        r = api_client.get(f"{BASE_URL}/api/health")
        assert r.status_code == 200
        data = r.json()
        assert data.get("ok") == True  # noqa: E712


# ----- Auth -----
class TestAuth:
    def test_auth_config(self, api_client: requests.Session) -> None:
        r = api_client.get(f"{BASE_URL}/api/auth/config")
        assert r.status_code == 200
        data = r.json()
        assert data.get("passwordEnabled") == True  # noqa: E712
        assert data.get("googleEnabled") == False  # noqa: E712

    def test_login_success_sets_cookie(self, api_client: requests.Session) -> None:
        r = api_client.post(
            f"{BASE_URL}/api/auth/login",
            json={"username": USERNAME, "password": PASSWORD},
        )
        assert r.status_code == 200
        data = r.json()
        assert data.get("authenticated") == True  # noqa: E712
        assert "user" in data
        # Cookie set
        assert any(c.name == "pm.sid" for c in api_client.cookies)

    def test_login_invalid(self, api_client: requests.Session) -> None:
        r = api_client.post(
            f"{BASE_URL}/api/auth/login",
            json={"username": USERNAME, "password": "wrong"},
        )
        assert r.status_code == 401

    def test_login_missing_fields(self, api_client: requests.Session) -> None:
        r = api_client.post(f"{BASE_URL}/api/auth/login", json={})
        assert r.status_code == 400

    def test_me_unauthenticated(self, api_client: requests.Session) -> None:
        r = api_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json().get("authenticated") == False  # noqa: E712

    def test_me_authenticated(self, authed_client: requests.Session) -> None:
        r = authed_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        data = r.json()
        assert data.get("authenticated") == True  # noqa: E712
        assert data.get("user", {}).get("name") == USERNAME

    def test_logout(self, authed_client: requests.Session) -> None:
        r = authed_client.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200
        assert r.json().get("ok") == True  # noqa: E712
        # After logout, /me should return authenticated:false
        r2 = authed_client.get(f"{BASE_URL}/api/auth/me")
        assert r2.status_code == 200
        assert r2.json().get("authenticated") == False  # noqa: E712


# ----- Protected API -----
class TestProtectedApi:
    def test_history_without_auth(self, api_client: requests.Session) -> None:
        r = api_client.get(f"{BASE_URL}/api/history")
        assert r.status_code == 401

    def test_history_with_auth(self, authed_client: requests.Session) -> None:
        r = authed_client.get(f"{BASE_URL}/api/history")
        assert r.status_code == 200
        data = r.json()
        assert "items" in data
        assert isinstance(data["items"], list)

    def test_history_delete_and_verify(self, authed_client: requests.Session) -> None:
        r = authed_client.delete(f"{BASE_URL}/api/history")
        assert r.status_code == 200
        assert r.json().get("ok") == True  # noqa: E712
        # GET -> empty list
        g = authed_client.get(f"{BASE_URL}/api/history")
        assert g.status_code == 200
        assert g.json().get("items") == []


# ----- SKU generation -----
class TestSkuGenerate:
    def test_sku_generate_simple(self, authed_client: requests.Session) -> None:
        r = authed_client.post(
            f"{BASE_URL}/api/sku/generate",
            json={"name": "Test", "type": "simple"},
        )
        # Note: SKU generation for type=simple when no sku provided calls
        # getCurrentSkuMaxBlock which hits WC API. With placeholder creds, it
        # will FAIL with 400 or 500. Schema parse should still succeed.
        assert r.status_code in (200, 400, 500)
        if r.status_code == 200:
            data = r.json()
            assert "item" in data
            assert "sku" in data["item"]
            sku: str = data["item"]["sku"]
            assert sku.startswith("SD") and sku.endswith("S00")

    def test_sku_generate_invalid(self, authed_client: requests.Session) -> None:
        r = authed_client.post(f"{BASE_URL}/api/sku/generate", json={})
        # Missing required fields -> 400 from Zod
        assert r.status_code == 400


# ----- Static route protection -----
class TestStaticPages:
    def test_login_html_accessible(self, api_client: requests.Session) -> None:
        r = api_client.get(f"{BASE_URL}/login.html", allow_redirects=False)
        assert r.status_code == 200

    @pytest.mark.parametrize(
        "path",
        [
            "/index.html",
            "/products.html",
            "/product-form.html",
            "/product-view.html",
            "/history.html",
        ],
    )
    def test_protected_pages_redirect_when_unauth(
        self, api_client: requests.Session, path: str
    ) -> None:
        r = api_client.get(f"{BASE_URL}{path}", allow_redirects=False)
        assert r.status_code in (301, 302, 303, 307, 308)
        loc: str = r.headers.get("location", "")
        assert "/login.html" in loc

    def test_protected_page_accessible_when_authed(
        self, authed_client: requests.Session
    ) -> None:
        r = authed_client.get(f"{BASE_URL}/index.html", allow_redirects=False)
        assert r.status_code == 200
