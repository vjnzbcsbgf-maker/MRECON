# MRECON

Open-source reconnaissance and intelligence workspace for authorized research, designed for self-hosted ARM64 hardware such as the Arduino UNO Q.

## Foundation status

This branch establishes the application shell and deployment baseline. It is **not yet a complete intelligence platform**.

- Responsive dark operations dashboard
- FastAPI service with health, overview and case-management endpoints
- SQLite persistence
- Docker Compose deployment
- ARM64-compatible base images
- API-key protected data endpoints
- No covert tracking, credential collection, or unscoped scanning

## Quick start

1. Copy `.env.example` to `.env`.
2. Generate a long random API key, for example with `openssl rand -hex 32`, and set `MRECON_API_KEY`.
3. Run `docker compose up -d --build`.
4. Open `http://localhost:8080` and enter the API key.

The API is not published as a host port. Keep the dashboard on a trusted network or expose it only through an authenticated private ingress such as Tailscale Serve. Do not publish port 8080 to the public Internet.

## Arduino UNO Q deployment

The Compose stack is intentionally lightweight: one FastAPI service and one static Nginx frontend. SQLite data lives in the named volume `mrecon_data`. Heavy geospatial processing and large datasets should remain on a more capable workstation.

## Development

Backend:
```sh
cd backend
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
MRECON_API_KEY=dev-only-key uvicorn app.main:app --reload
```

Frontend:
```sh
cd frontend
npm install
npm run dev
```

## Roadmap

1. Harden authentication, session handling and audit events.
2. Add MapLibre-based GEOINT with clearly attributed public map layers.
3. Add source registry, provenance and evidence capture for OSINT.
4. Add scoped asset inventory for systems the operator owns or is authorized to assess.
5. Add threat-feed ingestion with source timestamps and confidence labels.
6. Add exportable case reports and automated ARM64 integration tests.

## Security and responsible use

MRECON is an analyst workspace, not an anonymity system, a law-enforcement product, or a people-tracking system. Use public information and assess only assets you own or are explicitly authorized to test. Treat third-party feeds as untrusted input. Keep secrets out of Git, use private network access, and review provider terms before ingesting data.
