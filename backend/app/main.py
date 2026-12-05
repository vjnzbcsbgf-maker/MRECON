import os, sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from uuid import uuid4
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = Path(os.getenv("MRECON_DB_PATH", "./mrecon.db"))
API_KEY = os.getenv("MRECON_API_KEY", "")
if not API_KEY: raise RuntimeError("MRECON_API_KEY must be configured")

@contextmanager
def db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH); conn.row_factory = sqlite3.Row
    try:
        yield conn; conn.commit()
    finally: conn.close()

def init_db():
    with db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS cases (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
          status TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY, level TEXT NOT NULL, message TEXT NOT NULL,
          created_at TEXT NOT NULL)""")

def require_api_key(x_mrecon_key: str | None = Header(default=None)):
    if x_mrecon_key != API_KEY: raise HTTPException(status_code=401, detail="Unauthorized")

app = FastAPI(title="MRECON API", version="0.1.0")
origins = [x.strip() for x in os.getenv("MRECON_CORS_ORIGINS", "http://localhost:8080").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET","POST","PATCH"], allow_headers=["*"])
@app.on_event("startup")
def startup(): init_db()

class CaseCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    category: Literal["GEOINT","OSINT","ASSET","THREAT","GENERAL"] = "GENERAL"
    summary: str = Field(default="", max_length=4000)
class CaseUpdate(BaseModel):
    status: Literal["OPEN","ACTIVE","CLOSED"]
def now(): return datetime.now(timezone.utc).isoformat()

@app.get("/health")
def health(): return {"status":"ok","service":"mrecon-api","time":now()}

@app.get("/api/v1/overview", dependencies=[Depends(require_api_key)])
def overview():
    with db() as conn:
        rows=conn.execute("SELECT status, COUNT(*) n FROM cases GROUP BY status").fetchall()
        total=conn.execute("SELECT COUNT(*) FROM cases").fetchone()[0]
        events=conn.execute("SELECT id,level,message,created_at FROM events ORDER BY created_at DESC LIMIT 8").fetchall()
    counts={r["status"]:r["n"] for r in rows}
    return {"system":"OPERATIONAL","cases_total":total,"open":counts.get("OPEN",0),
      "active":counts.get("ACTIVE",0),"closed":counts.get("CLOSED",0),"events":[dict(r) for r in events]}

@app.get("/api/v1/cases", dependencies=[Depends(require_api_key)])
def list_cases():
    with db() as conn: rows=conn.execute("SELECT * FROM cases ORDER BY updated_at DESC LIMIT 100").fetchall()
    return [dict(r) for r in rows]

@app.post("/api/v1/cases", status_code=201, dependencies=[Depends(require_api_key)])
def create_case(payload: CaseCreate):
    stamp,cid=now(),str(uuid4())
    with db() as conn:
        conn.execute("INSERT INTO cases VALUES (?,?,?,'OPEN',?,?,?)",(cid,payload.title,payload.category,payload.summary,stamp,stamp))
        conn.execute("INSERT INTO events VALUES (?,'INFO',?,?)",(str(uuid4()),f"Case created: {payload.title}",stamp))
    return {"id":cid,**payload.model_dump(),"status":"OPEN","created_at":stamp,"updated_at":stamp}

@app.patch("/api/v1/cases/{case_id}", dependencies=[Depends(require_api_key)])
def update_case(case_id: str, payload: CaseUpdate):
    with db() as conn:
        cur=conn.execute("UPDATE cases SET status=?,updated_at=? WHERE id=?",(payload.status,now(),case_id))
        if cur.rowcount==0: raise HTTPException(status_code=404,detail="Case not found")
        row=conn.execute("SELECT * FROM cases WHERE id=?",(case_id,)).fetchone()
        conn.execute("INSERT INTO events VALUES (?,'INFO',?,?)",(str(uuid4()),f"Case status changed: {case_id} -> {payload.status}",now()))
    return dict(row)
