# Phase 16 — Integration Architecture Report

## ASCII Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        React Frontend (Vite)                        │
│    localhost:5173 (dev) / localhost:4173 (preview)                  │
│                                                                     │
│   DashboardPage   HistoryPage   RegistryPage   UploadPage   CameraPage │
│        │               │             │             │              │   │
│        └───────────────┴─────────────┴─────────────┴──────────────┘  │
│                                │                                     │
│         services/: api.js · detectionApi.js · vehicleApi.js         │
└─────────────────────────────────────┬───────────────────────────────┘
                                      │  Vite proxy → /api
                                      ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   Express Gateway (Node.js)                         │
│                        localhost:3001                               │
│                                                                     │
│  CORS · helmet() · express.json(1mb) · rateLimit(/api/detect)      │
│                                                                     │
│  GET  /api/health           → liveness check (no AI call)          │
│  GET  /api/health/ai        → passthrough to FastAPI /health        │
│  POST /api/detect/image     → imageRoutes → inferenceClient        │
│  POST /api/detect/frame     → videoRoutes → inferenceClient        │
│  *    /api/detections/*     → detectionRoutes → SQLite             │
│  *    /api/vehicles/*       → vehicleRoutes → SQLite               │
│                                                                     │
│        services/detectionStore.js → backend/data/vnpr.db           │
│        database/db.js (better-sqlite3)                              │
└───────────────────┬────────────────────┬────────────────────────────┘
                    │                    │
                    │ HTTP               │ better-sqlite3 (synchronous)
                    ▼                    ▼
┌───────────────────────────┐  ┌─────────────────────────┐
│   FastAPI AI Service      │  │   SQLite Database       │
│   localhost:8000          │  │   backend/data/vnpr.db  │
│                           │  │                         │
│  GET  /health             │  │  TABLE detections       │
│  POST /detect/image       │  │  TABLE vehicles         │
│                           │  │                         │
│  plate_yolov8n.pt (0.45)  │  └─────────────────────────┘
│  EasyOCR                  │
└───────────────────────────┘
```

## All Mounted Routes

### Express app.js route registration order

| Method | Path | Handler | Description |
|--------|------|---------|-------------|
| GET | /api/health | inline | Gateway liveness — always returns 200 |
| GET | /api/health/ai | inline → getAiHealth() | Passthrough to FastAPI /health |
| POST | /api/detect/image | imageRoutes | Image upload → FastAPI inference |
| POST | /api/detect/frame | videoRoutes | Camera frame → FastAPI inference |
| POST | /api/detections | detectionRoutes | Create detection record manually |
| GET | /api/detections/stats/summary | detectionRoutes | Aggregate statistics |
| GET | /api/detections | detectionRoutes | Paginated list with filters |
| GET | /api/detections/:id | detectionRoutes | Single record |
| DELETE | /api/detections | detectionRoutes | Bulk delete (requires ?confirm=true) |
| DELETE | /api/detections/:id | detectionRoutes | Delete single record |
| POST | /api/vehicles | vehicleRoutes | Register a vehicle |
| GET | /api/vehicles/plate/:plate_number | vehicleRoutes | Lookup by plate |
| GET | /api/vehicles | vehicleRoutes | Paginated list with search |
| GET | /api/vehicles/:id | vehicleRoutes | Single record |
| PUT | /api/vehicles/:id | vehicleRoutes | Update record |
| DELETE | /api/vehicles/:id | vehicleRoutes | Delete record (requires body confirm:true) |

## DB Schema (from db.js CREATE TABLE statements)

### Table: detections

```sql
CREATE TABLE IF NOT EXISTS detections (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source       TEXT    NOT NULL CHECK(source IN ('upload', 'camera')),
  plate_text   TEXT,
  det_conf     REAL,
  ocr_conf     REAL,
  status       TEXT    NOT NULL,
  format_valid INTEGER NOT NULL DEFAULT 0,
  total_ms     REAL,
  detect_ms    REAL,
  prep_ms      REAL,
  ocr_ms       REAL,
  raw_response TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
-- Indexes: idx_detections_created_at, idx_detections_plate_text
```

### Table: vehicles

```sql
CREATE TABLE IF NOT EXISTS vehicles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  plate_number  TEXT    NOT NULL UNIQUE,
  owner_name    TEXT    NOT NULL,
  vehicle_type  TEXT    NOT NULL DEFAULT 'Car',
  color         TEXT,
  notes         TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
-- Index: idx_vehicles_plate_number
```

## Security Middleware Order (app.js)

1. `cors()` — CORS whitelist: `localhost:5173`, `localhost:3000`, `localhost:4173`
2. `helmet()` — Security headers (X-Content-Type-Options, etc.)
3. `express.json({ limit: '1mb' })` — Body parsing with 1 MB cap
4. `rateLimit` on `/api/detect` — 60 req/min window (configurable via env)
5. Route handlers
6. `errorHandler` — Global error handler (last)

**Rate limiting scope:** Applied only to `/api/detect/*`. Detection history (`/api/detections/*`) and vehicle registry (`/api/vehicles/*`) are NOT rate-limited.

## Field-Name Mapping: Backend → Frontend

| Backend response field | Route | Frontend consumer(s) |
|------------------------|-------|----------------------|
| `data.records` (array) | GET /api/detections | HistoryPage, DashboardPage |
| `data.total` | GET /api/detections | HistoryPage, DashboardPage |
| `data.totalPages` | GET /api/detections | HistoryPage |
| `data.page` | GET /api/detections | HistoryPage |
| `data.total`, `data.recognized`, `data.unrecognized`, `data.success_rate`, `data.today_count` | GET /api/detections/stats/summary | DashboardPage |
| `data.records` (array) | GET /api/vehicles | RegistryPage |
| `data.total` | GET /api/vehicles | RegistryPage |
| `data.totalPages` | GET /api/vehicles | RegistryPage |
| `data` (single object) | GET /api/vehicles/plate/:plate | RegistryPage (lookupResult) |
| `id`, `success` | POST /api/detections | detectionRoutes consumer |
| `id`, `success`, `record` | POST /api/vehicles | vehicleRoutes consumer |

**Contract confirmed:** All pages use `data?.records` (not `data?.items`). DashboardPage uses `data?.records` with `Array.isArray` guard. HistoryPage and RegistryPage use `data?.totalPages` and `data?.total`. RegistryPage checks `err?.code === 'DUPLICATE_PLATE'`.

## How detectionStore.js is Called

Both `imageRoutes.js` (POST /api/detect/image) and `videoRoutes.js` (POST /api/detect/frame) call:

```javascript
try { saveDetection(result, 'upload'); } catch (_) { }  // imageRoutes
try { saveDetection(result, 'camera'); } catch (_) { }  // videoRoutes
```

The call is wrapped in a try/catch that discards all errors. `saveDetection` itself also wraps its DB `prepare().run()` in a try/catch with `console.error`. Additionally, `detectionStore.js` guards with `if (!db) { console.warn(...); return; }` at the top. Result: a DB failure at any level never propagates to the detection endpoint caller.
