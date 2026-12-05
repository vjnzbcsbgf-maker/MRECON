import os
os.environ["MRECON_API_KEY"] = "test-key-with-more-than-24-chars"
os.environ["MRECON_DB_PATH"] = "/tmp/mrecon-test-unused.db"

from fastapi.testclient import TestClient
from app import main

def client_for(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB_PATH", tmp_path / "test.db")
    return TestClient(main.app)

def test_health_is_public(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_case_lifecycle_is_authenticated(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        assert client.get("/api/v1/cases").status_code == 401
        headers = {"X-MRECON-Key": "test-key-with-more-than-24-chars"}
        created = client.post("/api/v1/cases", headers=headers, json={
            "title": "Authorized lab inventory",
            "category": "ASSET",
            "summary": "Test record only"
        })
        assert created.status_code == 201
        case_id = created.json()["id"]
        listed = client.get("/api/v1/cases", headers=headers)
        assert listed.status_code == 200
        assert len(listed.json()) == 1
        changed = client.patch(f"/api/v1/cases/{case_id}", headers=headers, json={"status": "ACTIVE"})
        assert changed.status_code == 200
        assert changed.json()["status"] == "ACTIVE"

def test_sources_observations_and_asset_catalogue(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        headers = {"X-MRECON-Key": "test-key-with-more-than-24-chars"}
        source = client.post("/api/v1/sources", headers=headers, json={
            "name": "Public research source",
            "kind": "RESEARCH",
            "url": "https://example.org/report",
            "reliability": "MEDIUM",
            "notes": "Fixture for API test"
        })
        assert source.status_code == 201
        observation = client.post("/api/v1/observations", headers=headers, json={
            "source_id": source.json()["id"],
            "kind": "GEOINT",
            "title": "Publicly documented site",
            "details": "Test coordinates only",
            "latitude": 19.4,
            "longitude": -99.1,
            "confidence": "UNASSESSED"
        })
        assert observation.status_code == 201
        assert len(client.get("/api/v1/observations", headers=headers).json()) == 1
        asset = client.post("/api/v1/assets", headers=headers, json={
            "label": "Owned test domain",
            "asset_type": "DOMAIN",
            "identifier": "example.org",
            "scope": "OWNED"
        })
        assert asset.status_code == 201
        summary = client.get("/api/v1/overview", headers=headers).json()
        assert summary["sources_total"] == 1
        assert summary["observations_total"] == 1
        assert summary["assets_total"] == 1

def test_observation_requires_coordinate_pair(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        headers = {"X-MRECON-Key": "test-key-with-more-than-24-chars"}
        response = client.post("/api/v1/observations", headers=headers, json={
            "kind": "GEOINT", "title": "Incomplete coordinate pair", "latitude": 20
        })
        assert response.status_code == 422

def test_readonly_role_can_read_but_cannot_write(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "READONLY_KEYS", {"readonly-test-key-with-32-chars"})
    with client_for(tmp_path, monkeypatch) as client:
        viewer = {"X-MRECON-Key": "readonly-test-key-with-32-chars"}
        assert client.get("/api/v1/cases", headers=viewer).status_code == 200
        denied = client.post("/api/v1/cases", headers=viewer, json={"title": "Blocked viewer"})
        assert denied.status_code == 403

def test_unknown_fields_are_rejected(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        headers = {"X-MRECON-Key": "test-key-with-more-than-24-chars"}
        response = client.post("/api/v1/cases", headers=headers, json={
            "title": "Strict schema test", "unexpected": "not accepted"
        })
        assert response.status_code == 422

def test_security_headers_are_present(tmp_path, monkeypatch):
    with client_for(tmp_path, monkeypatch) as client:
        response = client.get("/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
