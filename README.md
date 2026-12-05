# MRECON

MRECON is a self-hosted, ARM64-friendly analyst workspace for lawful OSINT, GEOINT, source provenance, threat observations, and authorized asset cataloguing.

## Current modules

- Operations dashboard with live API-backed counters and an event log
- Interactive MapLibre map with OpenStreetMap attribution; plots only coordinates explicitly entered by an analyst
- OSINT observation register with source and case relationships
- Source registry with analyst-assessed reliability
- Threat-intelligence observation board (manual, source-attributed records; no fake live feeds)
- Asset inventory for owned, authorized, or reference assets; no scanning is performed
- Case management and event audit trail
- Session-scoped API key, SQLite persistence, Docker Compose, and ARM64 CI

## Deploy on Arduino UNO Q

Requires Docker Engine and Docker Compose plugin.

```sh
git clone https://github.com/vjnzbcsbgf-maker/MRECON.git
cd MRECON
git checkout recon-foundation
cp .env.example .env
openssl rand -hex 32
# Put the generated value in MRECON_API_KEY in .env
docker compose up -d --build
```

Open `http://UNO-Q-IP:8080` from a trusted network. The API is not published on the host. For remote access, expose the dashboard only through a private authenticated network such as Tailscale; do not port-forward it to the public Internet.

## Resource profile

The deployment uses one Python API container, SQLite, and a static Nginx frontend. Map tiles are fetched from OpenStreetMap and therefore require internet connectivity. The map remains usable for locally stored records when tile service is unavailable, but the basemap may not render. Heavy GIS processing is intentionally outside the UNO Q's resource budget.

## Data model

- Cases: analyst-created investigation records
- Sources: URLs and human-assessed reliability
- Observations: GEOINT / OSINT / THREAT / NOTE records, optional source/case links, optional coordinates, confidence and timestamps
- Assets: manually catalogued identifiers and authorization scope
- Events: application audit trail

## API

All `/api/v1/*` endpoints require `X-MRECON-Key`.

- `GET /health`
- `GET /api/v1/overview`
- `GET|POST /api/v1/cases`
- `PATCH /api/v1/cases/{id}`
- `GET|POST /api/v1/sources`
- `GET|POST /api/v1/observations`
- `GET|POST /api/v1/assets`
- `GET /api/v1/events`

## Security model and limits

MRECON is not an anonymity system, a law-enforcement tool, or a people-tracking platform. It does not provide covert geolocation, credential harvesting, intrusive scanning, or automatic attribution of individuals. GEOINT pins must be analyst-entered and linked to public/contextual sources where possible. Assess only assets you own or are explicitly authorized to assess. Reliability and confidence are analyst assessments, not machine-verified truth.

The API key is a single shared-instance credential, not multi-user identity management. Put the UI behind a trusted private network, rotate the key if exposed, and back up the Docker volume before upgrades. Do not treat the current baseline as a hardened internet-facing deployment.

## Roadmap

Next hardening work: user accounts and roles, encrypted backups, exportable evidence bundles, source-specific feed adapters with SSRF-safe allowlists, schema migrations, and on-device UNO Q performance testing.
## Updating an existing Docker deployment

Before updating, keep the current `.env` and named volume. Do **not** run `docker compose down -v`.

For the hardening branch:

```sh
cd ~/MRECON
git fetch origin
git switch hardening-v1
git pull --ff-only origin hardening-v1
docker compose config
docker compose build --pull
docker compose up -d
docker compose ps
docker compose logs --tail=80 api web
```

The commands rebuild and recreate services without deleting `mrecon_data`. The existing API key in `.env` is preserved. If `docker compose config` reports an error, stop there and do not run the build/up commands until it is resolved.

## Hardening branch status

The `hardening-v1` branch currently improves the MapLibre map (navigation, fullscreen, scale, automatic framing of recorded coordinates and a tile-error notice), fixes the OpenStreetMap Content Security Policy permission, and runs the frontend as an unprivileged Nginx user with read-only container filesystems, temporary writable mounts, dropped Linux capabilities, PID limits and health checks.

**Important:** this is an incremental hardening pass, not yet the complete security roadmap. The current shared API-key authentication remains in place; individual user accounts and role-based authorization still need implementation and testing before describing the deployment as multi-user secure.
