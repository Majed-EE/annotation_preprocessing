"""AoE Collection API tests - covers clips CRUD, upload, stats, profile, seed."""
import os
import pytest
import requests

BASE_URL = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') if os.environ.get('EXPO_PUBLIC_BACKEND_URL') else None
if not BASE_URL:
    # fall back to frontend .env
    from pathlib import Path
    for line in Path('/app/frontend/.env').read_text().splitlines():
        if line.startswith('EXPO_PUBLIC_BACKEND_URL='):
            BASE_URL = line.split('=', 1)[1].strip().strip('"').rstrip('/')

API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


# ----- health -----
def test_root(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    assert r.json().get("status") == "online"


# ----- seed -----
def test_seed(s):
    r = s.post(f"{API}/seed")
    assert r.status_code == 200
    data = r.json()
    assert "seeded" in data
    assert isinstance(data["seeded"], int)
    assert data["seeded"] >= 1


# ----- list clips & filters -----
def test_list_all(s):
    r = s.get(f"{API}/clips")
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list)
    assert len(arr) >= 1
    c = arr[0]
    assert "id" in c and "name" in c and "status" in c
    assert c["name"].startswith("vid_")
    assert "_id" not in c


@pytest.mark.parametrize("status", ["pending", "reviewed", "uploaded"])
def test_list_filter(s, status):
    r = s.get(f"{API}/clips", params={"status": status})
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list)
    for c in arr:
        assert c["status"] == status


# ----- create clip -----
def test_create_clip_and_verify(s):
    payload = {"duration_sec": 7.3, "detected_objects": ["cup", "knife"], "scene": "kitchen", "confidence": 0.91, "hue": 30}
    r = s.post(f"{API}/clips", json=payload)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["name"].startswith("vid_")
    assert c["status"] == "pending"
    assert c["duration_sec"] == 7.3
    assert c["captured_at"]
    assert c["detected_objects"] == ["cup", "knife"]
    assert c["trim_end"] == 7.3
    # verify persistence
    r2 = s.get(f"{API}/clips/{c['id']}")
    assert r2.status_code == 200
    assert r2.json()["id"] == c["id"]
    return c


# ----- patch clip -----
def test_patch_clip(s):
    create = s.post(f"{API}/clips", json={"duration_sec": 10.0}).json()
    cid = create["id"]
    r = s.patch(f"{API}/clips/{cid}", json={
        "trim_start": 1.5, "trim_end": 8.0,
        "sensitive_marked": True, "deidentified": True,
        "status": "reviewed",
    })
    assert r.status_code == 200
    body = r.json()
    assert body["trim_start"] == 1.5
    assert body["trim_end"] == 8.0
    assert body["sensitive_marked"] is True
    assert body["deidentified"] is True
    assert body["status"] == "reviewed"
    # GET verify
    g = s.get(f"{API}/clips/{cid}").json()
    assert g["status"] == "reviewed"
    assert g["trim_start"] == 1.5


def test_patch_not_found(s):
    r = s.patch(f"{API}/clips/non-existent-id", json={"status": "reviewed"})
    assert r.status_code == 404


# ----- upload clips -----
def test_upload_clips(s):
    c1 = s.post(f"{API}/clips", json={"duration_sec": 5.0}).json()
    c2 = s.post(f"{API}/clips", json={"duration_sec": 6.0}).json()
    r = s.post(f"{API}/clips/upload", json={"clip_ids": [c1["id"], c2["id"]]})
    assert r.status_code == 200
    body = r.json()
    assert body["uploaded"] == 2
    # verify each is uploaded
    for cid in [c1["id"], c2["id"]]:
        assert s.get(f"{API}/clips/{cid}").json()["status"] == "uploaded"


def test_upload_empty_payload(s):
    r = s.post(f"{API}/clips/upload", json={"clip_ids": []})
    assert r.status_code == 400


# ----- delete clip -----
def test_delete_clip(s):
    c = s.post(f"{API}/clips", json={"duration_sec": 4.0}).json()
    r = s.delete(f"{API}/clips/{c['id']}")
    assert r.status_code == 200
    assert r.json()["deleted"] is True
    # verify 404
    assert s.get(f"{API}/clips/{c['id']}").status_code == 404


def test_delete_not_found(s):
    r = s.delete(f"{API}/clips/non-existent-id")
    assert r.status_code == 404


# ----- stats -----
def test_stats(s):
    r = s.get(f"{API}/stats")
    assert r.status_code == 200
    body = r.json()
    for k in ["total_hours", "effective_hours", "total_clips", "counts", "activity", "top_objects"]:
        assert k in body
    assert isinstance(body["activity"], list)
    assert len(body["activity"]) == 84
    assert all("date" in d and "seconds" in d for d in body["activity"])
    assert set(body["counts"].keys()) >= {"pending", "reviewed", "uploaded"}
    assert isinstance(body["top_objects"], list)
    assert len(body["top_objects"]) <= 5


# ----- profile -----
def test_profile(s):
    r = s.get(f"{API}/profile")
    assert r.status_code == 200
    body = r.json()
    for k in ["id", "name", "handle", "device", "rank", "clips"]:
        assert k in body
    assert isinstance(body["clips"], int)
