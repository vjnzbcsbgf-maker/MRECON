import os, sqlite3, hmac, time
from collections import defaultdict, deque
from threading import Lock
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from uuid import uuid4
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, HttpUrl

DB_PATH = Path(os.getenv("MRECON_DB_PATH", "./mrecon.db"))
API_KEY = os.getenv("MRECON_API_KEY", "")
READONLY_KEYS = {x.strip() for x in os.getenv("MRECON_READONLY_API_KEYS", "").split(",") if len(x.strip()) >= 24}
if len(API_KEY) < 24:
    raise RuntimeError("MRECON_API_KEY must be configured with at least 24 characters")

@contextmanager
def db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()

def now():
    return datetime.now(timezone.utc).isoformat()

def event(conn, level, message):
    conn.execute("INSERT INTO events VALUES (?,?,?,?)", (str(uuid4()), level, message[:500], now()))

def init_db():
    with db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS cases (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
          status TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY, level TEXT NOT NULL, message TEXT NOT NULL,
          created_at TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
          url TEXT NOT NULL, reliability TEXT NOT NULL, notes TEXT NOT NULL,
          created_at TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS observations (
          id TEXT PRIMARY KEY, case_id TEXT, source_id TEXT, kind TEXT NOT NULL,
          title TEXT NOT NULL, details TEXT NOT NULL, latitude REAL, longitude REAL,
          confidence TEXT NOT NULL, observed_at TEXT NOT NULL, created_at TEXT NOT NULL,
          FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE SET NULL,
          FOREIGN KEY(source_id) REFERENCES sources(id) ON DELETE SET NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS assets (
          id TEXT PRIMARY KEY, label TEXT NOT NULL, asset_type TEXT NOT NULL,
          identifier TEXT NOT NULL, scope TEXT NOT NULL, notes TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")

def require_api_key(request: Request, x_mrecon_key: str | None = Header(default=None)):
    if not x_mrecon_key:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if hmac.compare_digest(x_mrecon_key, API_KEY):
        request.state.mrecon_role = "admin"
        return "admin"
    if any(hmac.compare_digest(x_mrecon_key, candidate) for candidate in READONLY_KEYS):
        if request.method not in ("GET", "HEAD"):
            raise HTTPException(status_code=403, detail="Read-only credential")
        request.state.mrecon_role = "viewer"
        return "viewer"
    raise HTTPException(status_code=401, detail="Unauthorized")

app = FastAPI(title="MRECON API", version="0.3.0", docs_url=None, redoc_url=None)\n\n@app.middleware("http")\nasync def security_headers(request: Request, call_next):\n    response = await call_next(request)\n    response.headers["X-Content-Type-Options"] = "nosniff"\n    response.headers["X-Frame-Options"] = "DENY"\n    response.headers["Referrer-Policy"] = "no-referrer"\n    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"\n    response.headers["Cache-Control"] = "no-store"\n    return response
origins = [x.strip() for x in os.getenv("MRECON_CORS_ORIGINS", "http://localhost:8080").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET","POST","PATCH"], allow_headers=["*"])

@app.on_event("startup")
def startup():
    init_db()

class StrictModel(BaseModel):\n    model_config = {"extra": "forbid", "str_strip_whitespace": True}\n\nclass CaseCreate(StrictModel):
    title: str = Field(min_length=3, max_length=120)
    category: Literal["GEOINT","OSINT","ASSET","THREAT","GENERAL"] = "GENERAL"
    summary: str = Field(default="", max_length=4000)

class CaseUpdate(StrictModel):
    status: Literal["OPEN","ACTIVE","CLOSED"]

class SourceCreate(StrictModel):
    name: str = Field(min_length=2, max_length=120)
    kind: Literal["NEWS","GOVERNMENT","RESEARCH","SOCIAL","TECHNICAL","OTHER"] = "OTHER"
    url: HttpUrl
    reliability: Literal["UNASSESSED","HIGH","MEDIUM","LOW"] = "UNASSESSED"
    notes: str = Field(default="", max_length=2000)

class ObservationCreate(StrictModel):
    case_id: str | None = None
    source_id: str | None = None
    kind: Literal["GEOINT","OSINT","THREAT","NOTE"] = "NOTE"
    title: str = Field(min_length=3, max_length=160)
    details: str = Field(default="", max_length=5000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    confidence: Literal["UNASSESSED","HIGH","MEDIUM","LOW"] = "UNASSESSED"
    observed_at: str = Field(default="", max_length=64)

class AssetCreate(StrictModel):
    label: str = Field(min_length=2, max_length=120)
    asset_type: Literal["DOMAIN","IP","URL","SERVICE","OTHER"] = "OTHER"
    identifier: str = Field(min_length=2, max_length=255)
    scope: Literal["OWNED","AUTHORIZED","REFERENCE"] = "REFERENCE"
    notes: str = Field(default="", max_length=2000)

@app.get("/health")
def health():
    return {"status":"ok","service":"mrecon-api","version":"0.3.0","time":now()}

@app.get("/api/v1/overview", dependencies=[Depends(require_api_key)])
def overview():
    with db() as conn:
        total = conn.execute("SELECT COUNT(*) FROM cases").fetchone()[0]
        counts = {r["status"]: r["n"] for r in conn.execute("SELECT status,COUNT(*) n FROM cases GROUP BY status")}
        sources = conn.execute("SELECT COUNT(*) FROM sources").fetchone()[0]
        observations = conn.execute("SELECT COUNT(*) FROM observations").fetchone()[0]
        assets = conn.execute("SELECT COUNT(*) FROM assets").fetchone()[0]
        events = [dict(r) for r in conn.execute("SELECT * FROM events ORDER BY created_at DESC LIMIT 10")]
    return {"system":"OPERATIONAL","cases_total":total,"open":counts.get("OPEN",0),
            "active":counts.get("ACTIVE",0),"closed":counts.get("CLOSED",0),
            "sources_total":sources,"observations_total":observations,"assets_total":assets,"events":events}

@app.get("/api/v1/cases", dependencies=[Depends(require_api_key)])
def list_cases(q: str = Query(default="", max_length=120)):
    with db() as conn:
        rows = conn.execute("SELECT * FROM cases WHERE title LIKE ? OR summary LIKE ? ORDER BY updated_at DESC LIMIT 200",
                            (f"%{q}%",f"%{q}%")).fetchall()
    return [dict(r) for r in rows]

@app.post("/api/v1/cases", status_code=201, dependencies=[Depends(require_api_key)])
def create_case(payload: CaseCreate):
    stamp, cid = now(), str(uuid4())
    with db() as conn:
        conn.execute("INSERT INTO cases VALUES (?,?,?,'OPEN',?,?,?)",
                     (cid,payload.title,payload.category,payload.summary,stamp,stamp))
        event(conn,"INFO",f"Case created: {payload.title}")
    return {"id":cid,**payload.model_dump(),"status":"OPEN","created_at":stamp,"updated_at":stamp}

@app.patch("/api/v1/cases/{case_id}", dependencies=[Depends(require_api_key)])
def update_case(case_id: str, payload: CaseUpdate):
    with db() as conn:
        cur = conn.execute("UPDATE cases SET status=?,updated_at=? WHERE id=?",(payload.status,now(),case_id))
        if not cur.rowcount:
            raise HTTPException(status_code=404,detail="Case not found")
        row = conn.execute("SELECT * FROM cases WHERE id=?",(case_id,)).fetchone()
        event(conn,"INFO",f"Case status changed: {case_id} -> {payload.status}")
    return dict(row)

@app.get("/api/v1/sources", dependencies=[Depends(require_api_key)])
def list_sources():
    with db() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM sources ORDER BY created_at DESC LIMIT 500")]

@app.post("/api/v1/sources", status_code=201, dependencies=[Depends(require_api_key)])
def create_source(payload: SourceCreate):
    sid, stamp = str(uuid4()), now()
    with db() as conn:
        conn.execute("INSERT INTO sources VALUES (?,?,?,?,?,?,?)",
                     (sid,payload.name,payload.kind,str(payload.url),payload.reliability,payload.notes,stamp))
        event(conn,"INFO",f"Source registered: {payload.name}")
    return {"id":sid,**payload.model_dump(),"created_at":stamp}

@app.get("/api/v1/observations", dependencies=[Depends(require_api_key)])
def list_observations(kind: str = Query(default="", max_length=20)):
    with db() as conn:
        if kind:
            rows = conn.execute("""SELECT o.*,s.name source_name,c.title case_title FROM observations o
              LEFT JOIN sources s ON s.id=o.source_id LEFT JOIN cases c ON c.id=o.case_id
              WHERE o.kind=? ORDER BY o.created_at DESC LIMIT 500""",(kind,)).fetchall()
        else:
            rows = conn.execute("""SELECT o.*,s.name source_name,c.title case_title FROM observations o
              LEFT JOIN sources s ON s.id=o.source_id LEFT JOIN cases c ON c.id=o.case_id
              ORDER BY o.created_at DESC LIMIT 500""").fetchall()
    return [dict(r) for r in rows]

@app.post("/api/v1/observations", status_code=201, dependencies=[Depends(require_api_key)])
def create_observation(payload: ObservationCreate):
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(status_code=422,detail="Latitude and longitude must be supplied together")
    oid, stamp = str(uuid4()), now()
    observed = payload.observed_at or stamp
    with db() as conn:
        if payload.case_id and not conn.execute("SELECT 1 FROM cases WHERE id=?",(payload.case_id,)).fetchone():
            raise HTTPException(status_code=404,detail="Case not found")
        if payload.source_id and not conn.execute("SELECT 1 FROM sources WHERE id=?",(payload.source_id,)).fetchone():
            raise HTTPException(status_code=404,detail="Source not found")
        conn.execute("INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          (oid,payload.case_id,payload.source_id,payload.kind,payload.title,payload.details,
           payload.latitude,payload.longitude,payload.confidence,observed,stamp))
        event(conn,"INFO",f"Observation recorded: {payload.title}")
    return {"id":oid,**payload.model_dump(),"observed_at":observed,"created_at":stamp}

@app.get("/api/v1/assets", dependencies=[Depends(require_api_key)])
def list_assets():
    with db() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM assets ORDER BY updated_at DESC LIMIT 500")]

@app.post("/api/v1/assets", status_code=201, dependencies=[Depends(require_api_key)])
def create_asset(payload: AssetCreate):
    aid, stamp = str(uuid4()), now()
    with db() as conn:
        conn.execute("INSERT INTO assets VALUES (?,?,?,?,?,?,?,?)",
          (aid,payload.label,payload.asset_type,payload.identifier,payload.scope,payload.notes,stamp,stamp))
        event(conn,"INFO",f"Asset catalogued: {payload.identifier} ({payload.scope})")
    return {"id":aid,**payload.model_dump(),"created_at":stamp,"updated_at":stamp}

@app.get("/api/v1/events", dependencies=[Depends(require_api_key)])
def list_events():
    with db() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM events ORDER BY created_at DESC LIMIT 100")]
