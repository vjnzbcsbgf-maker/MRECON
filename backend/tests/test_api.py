import os
os.environ["MRECON_API_KEY"] = "test-key"
os.environ["MRECON_DB_PATH"] = "/tmp/mrecon-test-unused.db"

from fastapi.testclient import TestClient
from app import main

def test_health_is_public():
    with TestClient(main.app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_case_lifecycle_is_authenticated(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB_PATH", tmp_path / "test.db")
    with TestClient(main.app) as client:
        assert client.get("/api/v1/cases").status_code == 401
        headers = {"X-MRECON-Key": "test-key"}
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
