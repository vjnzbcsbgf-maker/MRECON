# MRECON

MRECON is a self-hosted, ARM64-friendly analyst workspace for lawful OSINT, GEOINT, source provenance, threat observations, and authorized asset cataloguing.

## Current modules

- Operations dashboard with live API-backed counters and an event log
- Interactive MapLibre map with OpenStreetMap attribution, automatic zoom-to-records, and explicit analyst-entered coordinates
- OSINT observation register with source and case relationships
- Source registry with analyst-assessed reliability
- Threat-intelligence observation board (manual, source-attributed records; no fake live feeds)
- Asset inventory for owned, authorized, or reference assets; no scanning is performed
- Case management and event audit trail
- API-key authentication with administrator and optional read-only roles, strict request schemas, response security headers, SQLite persistence, Docker Compose isolation, and ARM64 CI


## Global GeoINT workspace

The GEOINT workspace adds a worldwide satellite basemap, a globe projection, optional 3D terrain, and a browser-local image evidence inspector. The inspector accepts user-supplied images only after an explicit permission confirmation and reads available EXIF/TIFF metadata in the browser with Exifr. Images are not uploaded to the MRECON API by this feature. Embedded GPS is reported as file metadata, never represented as a visual inference.

Visual review is an analyst worksheet for documenting public landmarks, signage, and independently verifiable references. It does not perform face search, private-person tracking, automated residence identification, or covert geolocation. A visual hypothesis must be corroborated by independent public sources and clearly distinguished from confirmed metadata. Satellite imagery and terrain tiles are external services and require internet access; provider terms, availability, and attribution apply. The terrain layer uses MapLibre demo elevation tiles and is intended as a visualization layer, not a survey-grade elevation product.

## Deploy on Arduino UNO Q

Requires Docker Engine and Docker Compose plugin.

```sh
git clone https://github.com/vjnzbcsbgf-maker/MRECON.git
cd MRECON
git checkout security-hardening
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

All `/api/v1/*` endpoints require `X-MRECON-Key`. The `MRECON_API_KEY` is the administrator credential. Optional comma-separated `MRECON_READONLY_API_KEYS` credentials can read data but cannot create or modify records. Keep each credential private and at least 24 characters.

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

This release provides instance-level API-key roles (administrator and read-only), not individual named accounts or per-user identity/audit attribution. The event log records application write actions. Strict Pydantic schemas reject unknown fields; response headers restrict browser capabilities. Containers use non-root Nginx, read-only root filesystems, dropped Linux capabilities, no-new-privileges, temporary filesystems, and memory/PID limits. The Docker volume remains persistent. Keep credentials private, restrict access with Tailscale, and back up the volume before upgrades. This is not a hardened public-Internet service.

## Roadmap

Next hardening work: user accounts and roles, encrypted backups, exportable evidence bundles, source-specific feed adapters with SSRF-safe allowlists, schema migrations, and on-device UNO Q performance testing.

## GeoINT stability, case files and local audit

- The Nginx Content Security Policy explicitly permits the Esri satellite and MapLibre elevation tile hosts used by the GeoINT view, while retaining a restricted origin allowlist. If Esri tiles fail, the globe switches to an OpenStreetMap fallback layer.
- Map containers resize when their panels change dimensions; the UI applies wrapping and minimum-width rules to prevent long case titles, URLs and evidence notes from stretching the layout.
- Case files can be opened directly from the dashboard, authorized-research register and case registry. The detail view groups observations linked to that case and provides shortcuts back to GEOINT and evidence entry.
- Browser-local audit entries are encrypted with AES-256-GCM. A 256-bit key is derived from the entered API key using HKDF-SHA-256 and a random local salt. The API key is not written into the audit journal. Browser Web Crypto requires a secure context, so access the workspace over HTTPS (for example, private Tailscale Serve) or localhost. The journal is local to that browser profile and is not a server-side, tamper-proof or multi-user audit log; clearing browser storage removes it.
- The threat-intelligence workspace includes passive cross-case correlation for indicators already present in analyst-entered assets and observations (domains, IPv4 addresses and common file hashes). It performs no scanning, probing or external lookups.
- The Rust WebAssembly module computes a compact 64-bit perceptual fingerprint from a user-supplied image in the browser. It is useful for repeatable visual comparison only; it does not identify a place, person, address or image source. EXIF/XMP GPS remains unverified file metadata and should be corroborated independently.
- Build requirements: Docker builds the Rust/WASM module before the Vite frontend. The frontend CI also compiles the module before running the production build.
