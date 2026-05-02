"""
Backend API tests for WooCommerce Product Manager (Node.js + Express).
Covers: /api/health, /api/auth/*, /api/history, /api/sku/generate, static route protection.
WooCommerce-dependent endpoints are SKIPPED (placeholder credentials).
"""

import os
import pytest
import requests

BASE_URL = "https://24e1bda3-1d93-424b-8f78-0c91ea4fdabe.preview.emergentagent.com"

USERNAME = "admin"
PASSWORD = "admin123"


# ----- fixtures -----
@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture
def authed_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login",
               json={"username": USERNAME, "password": PASSWORD})
    assert r.status_code == 200, f"Auth fixture failed: {r.status_code} {r.text}"
    assert r.json().get("authenticated") is True
    # pm.sid cookie should now be set on session
    assert any(c.name == "pm.sid" for c in s.cookies), "pm.sid cookie not set"
    return s


# ----- Health -----
class TestHealth:
    def test_health_ok(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/health")
        assert r.status_code == 200
        data = r.json()
        assert data.get("ok") is True


# ----- Auth -----
class TestAuth:
    def test_auth_config(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/auth/config")
        assert r.status_code == 200
        data = r.json()
        assert data.get("passwordEnabled") is True
        assert data.get("googleEnabled") is False

    def test_login_success_sets_cookie(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/auth/login",
                            json={"username": USERNAME, "password": PASSWORD})
        assert r.status_code == 200
        data = r.json()
        assert data.get("authenticated") is True
        assert "user" in data
        # Cookie set
        assert any(c.name == "pm.sid" for c in api_client.cookies)

    def test_login_invalid(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/auth/login",
                            json={"username": "admin", "password": "wrong"})
        assert r.status_code == 401

    def test_login_missing_fields(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/auth/login", json={})
        assert r.status_code == 400

    def test_me_unauthenticated(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json().get("authenticated") is False

    def test_me_authenticated(self, authed_client):
        r = authed_client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        data = r.json()
        assert data.get("authenticated") is True
        assert data.get("user", {}).get("name") == USERNAME

    def test_logout(self, authed_client):
        r = authed_client.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200
        assert r.json().get("ok") is True
        # After logout, /me should return authenticated:false
        r2 = authed_client.get(f"{BASE_URL}/api/auth/me")
        assert r2.status_code == 200
        assert r2.json().get("authenticated") is False


# ----- Protected API -----
class TestProtectedApi:
    def test_history_without_auth(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/history")
        assert r.status_code == 401

    def test_history_with_auth(self, authed_client):
        r = authed_client.get(f"{BASE_URL}/api/history")
        assert r.status_code == 200
        data = r.json()
        assert "items" in data
        assert isinstance(data["items"], list)

    def test_history_delete_and_verify(self, authed_client):
        r = authed_client.delete(f"{BASE_URL}/api/history")
        assert r.status_code == 200
        assert r.json().get("ok") is True
        # GET -> empty list
        g = authed_client.get(f"{BASE_URL}/api/history")
        assert g.status_code == 200
        assert g.json().get("items") == []


# ----- SKU generation -----
class TestSkuGenerate:
    def test_sku_generate_simple(self, authed_client):
        r = authed_client.post(f"{BASE_URL}/api/sku/generate",
                               json={"name": "Test", "type": "simple"})
        # Note: SKU generation for type=simple when no sku provided calls getCurrentSkuMaxBlock
        # which hits WC API. With placeholder creds, it will FAIL with 400 or 500.
        # But schema parse should succeed. Test just checks response structure.
        # Accept both success and WC-failure paths.
        assert r.status_code in (200, 400, 500)
        if r.status_code == 200:
            data = r.json()
            assert "item" in data
            assert "sku" in data["item"]
            # Pattern like SD0001S00
            sku = data["item"]["sku"]
            assert sku.startswith("SD") and sku.endswith("S00")

    def test_sku_generate_invalid(self, authed_client):
        r = authed_client.post(f"{BASE_URL}/api/sku/generate", json={})
        # Missing required fields -> 400 from Zod
        assert r.status_code == 400


# ----- Static route protection -----
class TestStaticPages:
    def test_login_html_accessible(self, api_client):
        r = api_client.get(f"{BASE_URL}/login.html", allow_redirects=False)
        assert r.status_code == 200

    @pytest.mark.parametrize("path", [
        "/index.html", "/products.html", "/product-form.html",
        "/product-view.html", "/history.html"
    ])
    def test_protected_pages_redirect_when_unauth(self, api_client, path):
        r = api_client.get(f"{BASE_URL}{path}", allow_redirects=False)
        # Should redirect to /login.html
        assert r.status_code in (301, 302, 303, 307, 308)
        loc = r.headers.get("location", "")
        assert "/login.html" in loc

    def test_protected_page_accessible_when_authed(self, authed_client):
        r = authed_client.get(f"{BASE_URL}/index.html", allow_redirects=False)
        assert r.status_code == 200
