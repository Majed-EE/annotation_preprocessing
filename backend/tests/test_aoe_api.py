"""AoE Collection API tests - JWT auth, per-user clip isolation, stats, profile.

Covers:
  - Auth: signup (admin/contributor roles), login, /me, 401/403 paths
  - Clips: create (vid_*), list + status filter, get/patch/delete, isolation
  - Upload: POST /clips/upload sets uploaded status
  - Stats: total_hours/effective_hours/counts/84-day activity/top_objects
  - Profile: returns name/email/handle/role/rank/clips
"""
import os
import time
import uuid
import pytest
import requests
from pathlib import Path


def _resolve_base():
    b = os.environ.get('EXPO_PUBLIC_BACKEND_URL')
    if not b:
        for line in Path('/app/frontend/.env').read_text().splitlines():
            if line.startswith('EXPO_PUBLIC_BACKEND_URL='):
                b = line.split('=', 1)[1].strip().strip('"')
                break
    return b.rstrip('/') if b else None


BASE_URL = _resolve_base()
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def admin_token():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    # try login first
    r = sess.post(f"{API}/auth/login", json={"email": "owner@aoe.io", "password": "secret123"})
    if r.status_code == 200:
        return r.json()["access_token"]
    # else signup (first user becomes admin)
    r = sess.post(f"{API}/auth/signup", json={"email": "owner@aoe.io", "password": "secret123", "full_name": "Org Owner"})
    assert r.status_code == 200, f"signup failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def user_a_token(admin_token):
    email = f"test_user_a_{uuid.uuid4().hex[:8]}@aoe.io"
    r = requests.post(f"{API}/auth/signup", json={"email": email, "password": "passw0rd", "full_name": "User A"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


@pytest.fixture(scope="session")
def user_b_token(admin_token):
    email = f"test_user_b_{uuid.uuid4().hex[:8]}@aoe.io"
    r = requests.post(f"{API}/auth/signup", json={"email": email, "password": "passw0rd", "full_name": "User B"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


def _h(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---------------- health ----------------
def test_root_online():
    r = requests.get(f"{API}/")
    assert r.status_code == 200
    assert r.json().get("status") == "online"


# ---------------- auth ----------------
class TestAuth:
    def test_signup_duplicate_email_returns_400(self, admin_token):
        r = requests.post(f"{API}/auth/signup", json={"email": "owner@aoe.io", "password": "secret123"})
        assert r.status_code == 400
        assert "already" in r.json().get("detail", "").lower()

    def test_login_success_returns_token(self):
        r = requests.post(f"{API}/auth/login", json={"email": "owner@aoe.io", "password": "secret123"})
        assert r.status_code == 200
        body = r.json()
        assert body.get("token_type") == "bearer"
        assert isinstance(body.get("access_token"), str) and len(body["access_token"]) > 20

    def test_login_wrong_password_returns_401(self):
        r = requests.post(f"{API}/auth/login", json={"email": "owner@aoe.io", "password": "WRONG"})
        assert r.status_code == 401

    def test_login_unknown_email_returns_401(self):
        r = requests.post(f"{API}/auth/login", json={"email": "nobody_xx@aoe.io", "password": "whatever"})
        assert r.status_code == 401

    def test_me_with_token(self, admin_token):
        r = requests.get(f"{API}/auth/me", headers=_h(admin_token))
        assert r.status_code == 200
        body = r.json()
        assert body["email"] == "owner@aoe.io"
        assert body["role"] == "admin"
        assert "id" in body and "created_at" in body

    def test_me_without_token_returns_401_or_403(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code in (401, 403)

    def test_me_with_bad_token_returns_401(self):
        r = requests.get(f"{API}/auth/me", headers={"Authorization": "Bearer not-a-real-jwt"})
        assert r.status_code == 401

    def test_new_user_role_is_contributor(self, user_a_token):
        token, email = user_a_token
        r = requests.get(f"{API}/auth/me", headers=_h(token))
        assert r.status_code == 200
        assert r.json()["role"] == "contributor"
        assert r.json()["email"] == email


# ---------------- clips ----------------
class TestClips:
    def test_clips_requires_auth(self):
        r = requests.get(f"{API}/clips")
        assert r.status_code in (401, 403)
        r2 = requests.post(f"{API}/clips", json={"duration_sec": 5.0})
        assert r2.status_code in (401, 403)

    def test_create_clip_returns_vid_prefix_and_local_status(self, user_a_token):
        token, _ = user_a_token
        r = requests.post(f"{API}/clips", headers=_h(token), json={"duration_sec": 12.5, "detected_objects": ["mug", "cup"]})
        assert r.status_code == 200
        c = r.json()
        assert c["name"].startswith("vid_")
        assert c["status"] == "local"
        assert c["duration_sec"] == 12.5
        assert c["trim_end"] == 12.5
        assert "owner_id" in c
        # GET to confirm persistence
        gr = requests.get(f"{API}/clips/{c['id']}", headers=_h(token))
        assert gr.status_code == 200
        assert gr.json()["id"] == c["id"]

    def test_list_and_status_filter(self, user_a_token):
        token, _ = user_a_token
        # create 3 clips
        for _ in range(3):
            requests.post(f"{API}/clips", headers=_h(token), json={"duration_sec": 4.0})
        r_all = requests.get(f"{API}/clips", headers=_h(token))
        assert r_all.status_code == 200
        assert len(r_all.json()) >= 3
        r_local = requests.get(f"{API}/clips?status=local", headers=_h(token))
        assert r_local.status_code == 200
        assert all(c["status"] == "local" for c in r_local.json())
        r_up = requests.get(f"{API}/clips?status=uploaded", headers=_h(token))
        assert r_up.status_code == 200

    def test_patch_updates_trim_status_flags(self, user_a_token):
        token, _ = user_a_token
        c = requests.post(f"{API}/clips", headers=_h(token), json={"duration_sec": 20.0}).json()
        cid = c["id"]
        pr = requests.patch(
            f"{API}/clips/{cid}",
            headers=_h(token),
            json={"trim_start": 2.0, "trim_end": 15.0, "status": "reviewed", "sensitive_marked": True, "deidentified": True},
        )
        assert pr.status_code == 200
        body = pr.json()
        assert body["trim_start"] == 2.0
        assert body["trim_end"] == 15.0
        assert body["status"] == "reviewed"
        assert body["sensitive_marked"] is True
        assert body["deidentified"] is True

    def test_delete_clip(self, user_a_token):
        token, _ = user_a_token
        c = requests.post(f"{API}/clips", headers=_h(token), json={"duration_sec": 3.0}).json()
        cid = c["id"]
        dr = requests.delete(f"{API}/clips/{cid}", headers=_h(token))
        assert dr.status_code == 200
        # confirm 404 afterwards
        gr = requests.get(f"{API}/clips/{cid}", headers=_h(token))
        assert gr.status_code == 404

    def test_user_isolation(self, user_a_token, user_b_token):
        a_tok, _ = user_a_token
        b_tok, _ = user_b_token
        # A creates a clip
        c = requests.post(f"{API}/clips", headers=_h(a_tok), json={"duration_sec": 9.0}).json()
        a_id = c["id"]
        # B cannot see A's clip
        all_b = requests.get(f"{API}/clips", headers=_h(b_tok)).json()
        assert a_id not in [x["id"] for x in all_b]
        # B cannot GET A's clip
        rb = requests.get(f"{API}/clips/{a_id}", headers=_h(b_tok))
        assert rb.status_code == 404
        # B cannot PATCH A's clip
        pb = requests.patch(f"{API}/clips/{a_id}", headers=_h(b_tok), json={"status": "uploaded"})
        assert pb.status_code == 404
        # B cannot DELETE A's clip
        db = requests.delete(f"{API}/clips/{a_id}", headers=_h(b_tok))
        assert db.status_code == 404
        # A still sees their clip
        ga = requests.get(f"{API}/clips/{a_id}", headers=_h(a_tok))
        assert ga.status_code == 200

    def test_upload_marks_uploaded_for_caller_only(self, user_a_token, user_b_token):
        a_tok, _ = user_a_token
        b_tok, _ = user_b_token
        # A: 2 clips
        a1 = requests.post(f"{API}/clips", headers=_h(a_tok), json={"duration_sec": 6.0}).json()
        a2 = requests.post(f"{API}/clips", headers=_h(a_tok), json={"duration_sec": 6.0}).json()
        # B: 1 clip
        b1 = requests.post(f"{API}/clips", headers=_h(b_tok), json={"duration_sec": 6.0}).json()
        # B tries to upload A's clips - should not affect them
        ru = requests.post(f"{API}/clips/upload", headers=_h(b_tok), json={"clip_ids": [a1["id"], a2["id"]]})
        assert ru.status_code == 200
        assert ru.json()["uploaded"] == 0
        # A uploads their own
        ru2 = requests.post(f"{API}/clips/upload", headers=_h(a_tok), json={"clip_ids": [a1["id"], a2["id"]]})
        assert ru2.status_code == 200
        assert ru2.json()["uploaded"] == 2
        # verify
        a1g = requests.get(f"{API}/clips/{a1['id']}", headers=_h(a_tok)).json()
        assert a1g["status"] == "uploaded"
        # B's clip should still be local
        b1g = requests.get(f"{API}/clips/{b1['id']}", headers=_h(b_tok)).json()
        assert b1g["status"] == "local"


# ---------------- stats ----------------
class TestStats:
    def test_stats_requires_auth(self):
        r = requests.get(f"{API}/stats")
        assert r.status_code in (401, 403)

    def test_stats_shape(self, user_a_token):
        token, _ = user_a_token
        r = requests.get(f"{API}/stats", headers=_h(token))
        assert r.status_code == 200
        s = r.json()
        for k in ("total_hours", "effective_hours", "total_clips", "counts", "activity", "top_objects"):
            assert k in s, f"missing key {k}"
        assert set(s["counts"].keys()) >= {"local", "reviewed", "uploaded"}
        assert isinstance(s["activity"], list) and len(s["activity"]) == 84
        assert all(set(item.keys()) >= {"date", "seconds"} for item in s["activity"])


# ---------------- profile ----------------
class TestProfile:
    def test_profile_requires_auth(self):
        r = requests.get(f"{API}/profile")
        assert r.status_code in (401, 403)

    def test_profile_admin(self, admin_token):
        r = requests.get(f"{API}/profile", headers=_h(admin_token))
        assert r.status_code == 200
        p = r.json()
        assert p["email"] == "owner@aoe.io"
        assert p["role"] == "admin"
        assert p["handle"].startswith("@")
        assert "Admin" in p["rank"]
        assert isinstance(p["clips"], int)

    def test_profile_contributor(self, user_a_token):
        token, email = user_a_token
        r = requests.get(f"{API}/profile", headers=_h(token))
        assert r.status_code == 200
        p = r.json()
        assert p["email"] == email
        assert p["role"] == "contributor"
        assert "Contributor" in p["rank"]
