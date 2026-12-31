# Phase 15 — Comprehensive Report
**Vehicle Number Plate Recognition System**

---

## 1. Phase 15 Overview

Phase 15 completes the VNPR application as a professional, integrated vehicle number plate detection and recognition system. Building on Phase 13 (core AI pipeline), Phase 14 (live camera), and Phase 14.5 (UI/UX redesign), Phase 15 adds full backend persistence, a complete frontend, database-driven dashboard and history pages, a functional vehicle registry, and a comprehensive test suite.

**Scope:**
- Persistent SQLite database via better-sqlite3
- Express backend routes for detection history and vehicle registry
- Security hardening (Helmet, rate limiting, input validation)
- Frontend rewrites: DashboardPage, HistoryPage, RegistryPage
- CSS variable migration for all UI components
- Backend integration tests (24/24 passing)
- Integrity documentation and manifest

**All Phase 13, Phase 14, and Phase 14.5 artifacts are preserved and unmodified.**

---

## 2. Architecture Summary

```
Browser (React 18 / Vite 5)          Port 5173
        │
        │ /api/*  (Axios, baseURL '/api')
        ▼
Express Gateway (Node.js / Express 4)  Port 3001
        │
        ├── /api/health           Gateway liveness
        ├── /api/health/ai        FastAPI passthrough
        ├── /api/detect/image     Image upload → FastAPI → response (+ saveDetection)
        ├── /api/detect/frame     Camera frame → FastAPI → response (+ saveDetection)
        ├── /api/detections/*     Detection history CRUD (SQLite)
        └── /api/vehicles/*       Vehicle registry CRUD (SQLite)
        │
        ▼
FastAPI AI Service (Python)           Port 8000  [FROZEN]
        │
        ├── YOLOv8n detector (plate_yolov8n.pt, conf=0.45)
        └── EasyOCR recognizer (CPU mode)

Persistence:
        backend/data/vnpr.db  (SQLite, WAL mode)
```

**Security layers:** Helmet (security headers), CORS (allowlist), express-rate-limit (60 req/min on /api/detect), 1 MB request body limit, input validation on all write endpoints.

---

## 3. All New/Modified Files

### New files

| Path | Purpose |
|------|---------|
| `backend/src/database/db.js` | SQLite singleton — opens/creates vnpr.db, creates tables, exports db instance |
| `backend/src/services/detectionStore.js` | Saves inference results to detections table; swallows all errors to never crash detection |
| `backend/src/routes/detectionRoutes.js` | Full CRUD + stats + bulk-clear routes for detection history |
| `backend/src/routes/vehicleRoutes.js` | Full CRUD + plate-lookup routes for vehicle registry |
| `backend/data/.gitkeep` | Tracks the data/ directory in git without committing the database |
| `frontend/src/services/detectionApi.js` | Axios wrapper for all detection endpoints |
| `frontend/src/services/vehicleApi.js` | Axios wrapper for all vehicle endpoints |
| `tests/backend/test_routes.js` | 24-case Node.js integration test suite (no test framework required) |
| `docs/phase15_comprehensive_report.md` | This document |
| `docs/phase15_comprehensive_report.json` | JSON mirror of this report |
| `docs/phase15_integrity_manifest.json` | Phase 15 integrity and verification manifest |
| `frontend/eslint.config.js` | ESLint 9 flat config (required for `npm run lint`) |

### Modified files

| Path | Change |
|------|--------|
| `backend/src/app.js` | Added Helmet, rate limiter, detectionRoutes, vehicleRoutes; updated CORS origins |
| `backend/src/routes/imageRoutes.js` | Added `saveDetection(result, 'upload')` call after inference |
| `backend/src/routes/videoRoutes.js` | Added `saveDetection(result, 'camera')` call after inference |
| `backend/.env` | Added DB_PATH, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX |
| `.gitignore` | Added `backend/data/vnpr.db` |
| `frontend/src/index.css` | Added `--color-surface-hover`, `--color-input-bg`, `--color-input-border` CSS variables |
| `frontend/src/pages/DashboardPage.jsx` | Rewritten to fetch stats from API; removed useDetectionHistory |
| `frontend/src/pages/HistoryPage.jsx` | Rewritten with DB-backed pagination, search, filter, sort, and delete |
| `frontend/src/pages/RegistryPage.jsx` | Fully implemented from Coming Soon placeholder |
| `frontend/src/components/PlateCard.jsx` | Migrated all hardcoded hex colors to CSS variables |
| `frontend/src/components/ResultsPanel.jsx` | Migrated all hardcoded hex colors to CSS variables |
| `frontend/src/components/CameraResultsPanel.jsx` | Migrated all hardcoded hex colors to CSS variables |
| `frontend/src/components/UploadForm.jsx` | Migrated all hardcoded hex colors to CSS variables |

---

## 4. Backend API Endpoints

All endpoints are mounted under `/api`.

### Health

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Gateway liveness. Returns `{ gateway: 'ok', ai_service: 'not_checked' }` |
| `GET` | `/api/health/ai` | Passthrough to FastAPI `/health` |

### Detection (image/frame inference)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/detect/image` | Accepts `multipart/form-data` with `image` field (JPEG/PNG, max 10 MB). Returns inference result. |
| `POST` | `/api/detect/frame` | Accepts `multipart/form-data` with `frame` field (JPEG). Camera frame inference. |

### Detection History (`/api/detections`)

| Method | Path | Request | Response |
|--------|------|---------|----------|
| `POST` | `/api/detections` | `{ source, plate_text?, det_conf?, ocr_conf?, status, format_valid?, total_ms?, ... }` | `201 { success: true, id }` |
| `GET` | `/api/detections/stats/summary` | Query: none | `200 { success: true, data: { total, recognized, unrecognized, success_rate, today_count } }` |
| `GET` | `/api/detections` | Query: `page, limit, search, status, source, sort` | `200 { success: true, data: { records[], total, page, limit, totalPages } }` |
| `GET` | `/api/detections/:id` | — | `200 { success: true, data: record }` or `404` |
| `DELETE` | `/api/detections/:id` | — | `200 { success: true }` or `404` |
| `DELETE` | `/api/detections` | Query: `confirm=true` required | `200 { success: true, deleted }` or `400` |

**Validation:** `source` must be `'upload'` or `'camera'`; `status` is required.

### Vehicle Registry (`/api/vehicles`)

| Method | Path | Request | Response |
|--------|------|---------|----------|
| `POST` | `/api/vehicles` | `{ plate_number, owner_name, vehicle_type?, color?, notes? }` | `201 { success: true, id, record }` or `400` / `409` |
| `GET` | `/api/vehicles/plate/:plate_number` | — | `200 { success: true, data: record }` or `404` |
| `GET` | `/api/vehicles` | Query: `page, limit, search` | `200 { success: true, data: { records[], total, page, limit, totalPages } }` |
| `GET` | `/api/vehicles/:id` | — | `200 { success: true, data: record }` or `404` |
| `PUT` | `/api/vehicles/:id` | `{ owner_name?, vehicle_type?, color?, notes? }` | `200 { success: true, data: updated }` or `404` |
| `DELETE` | `/api/vehicles/:id` | Body: `{ confirm: true }` | `200 { success: true }` or `400` / `404` |

**Validation:** `plate_number` must match `/^[A-Z]{2} \d{5}$/` (Ethiopian format). `owner_name` required. Duplicate plate returns `409 DUPLICATE_PLATE`.

**Error response shape:** `{ success: false, error: { code, message } }`

---

## 5. Database Schemas

### detections table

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

CREATE INDEX IF NOT EXISTS idx_detections_created_at
  ON detections(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_detections_plate_text
  ON detections(plate_text);
```

### vehicles table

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

CREATE INDEX IF NOT EXISTS idx_vehicles_plate_number
  ON vehicles(plate_number);
```

**Database location:** `backend/data/vnpr.db` (auto-created on first backend start). WAL journal mode enabled for safe concurrent access.

---

## 6. Frontend Changes

### New service files

- **`frontend/src/services/detectionApi.js`** — Exports `getDetectionStats`, `getDetections`, `getDetection`, `deleteDetection`, `clearDetections`. All wrap axios in try/catch with unified error extraction.
- **`frontend/src/services/vehicleApi.js`** — Exports `createVehicle`, `getVehicles`, `getVehicleByPlate`, `getVehicle`, `updateVehicle`, `deleteVehicle`.

### Pages rewritten

- **DashboardPage.jsx** — Fetches stats from `/api/detections/stats/summary` and recent detections from `/api/detections`. Shows Total, Today, Recognized, Success Rate stats cards. Shows recent detection activity from the database. Removed `useDetectionHistory` dependency.
- **HistoryPage.jsx** — Fully DB-backed. Toolbar with search, source filter, status filter, and sort controls. Paginated table (20 per page) with delete-with-confirmation per row. Empty state for no records.
- **RegistryPage.jsx** — Full vehicle registry replacing the Coming Soon placeholder. Plate lookup bar, inline Add/Edit form with format validation, vehicle table with pagination, Edit/Delete actions.

### Components migrated to CSS variables

All four components (`PlateCard`, `ResultsPanel`, `CameraResultsPanel`, `UploadForm`) had hardcoded light-mode hex colors replaced with `var(--color-*)` design tokens from `index.css :root`. No behavior changed.

### New CSS variables added to `index.css :root`

```css
--color-surface-hover: #263348;
--color-input-bg: #0f172a;
--color-input-border: #334155;
```

---

## 7. Startup Commands

### Backend

```bash
cd D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\backend
node src/app.js
# → Gateway running on http://localhost:3001
# → [db] SQLite database ready: ...backend/data/vnpr.db
```

### Frontend (development)

```bash
cd D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\frontend
npm run dev
# → http://localhost:5173
```

### Frontend (production build)

```bash
cd D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\frontend
npm run build
# → dist/ produced, 0 errors
```

### AI service (FastAPI) — if needed

```bash
cd D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\ai_service
python main.py
# → Uvicorn on http://localhost:8000
```

### Run backend tests

```bash
# Backend must be running first
node D:\OneDrive\Desktop\Vehicle-Number-Plate-Recognition\tests\backend\test_routes.js
```

---

## 8. Known Limitations

1. **AI service is frozen.** The FastAPI service, YOLOv8n model, EasyOCR configuration, and confidence threshold (0.45) are unchanged from Phase 13/14. No retraining or recalibration was performed in Phase 15.
2. **No authentication.** The backend has no user authentication or authorization. It is designed for a local/trusted network deployment.
3. **SQLite concurrency.** WAL mode supports multiple readers and one writer. High-concurrency production deployments would need a different database.
4. **Session history context retained.** `DetectionHistoryContext` and `useDetectionHistory` remain available in the app for the camera and upload pages (which use in-session result state). They are not used by DashboardPage or HistoryPage in Phase 15.
5. **No image storage.** Uploaded images are processed in memory and not saved to disk or database. Detection history records metadata only.
6. **Rate limiter applies to `/api/detect` only.** History and vehicle endpoints are not rate-limited.
7. **`raw_response` field.** Detection records store the full JSON inference response as a text field. For high-volume systems this could grow large; no auto-pruning is implemented.

---

## 9. Verification Results

### FEAT-001 — Backend foundation

From FEAT-001.json findings:

- `express-rate-limit` v7+ uses named export `{ rateLimit }` — changed from default import to avoid deprecation warning.
- DB verification: `node -e 'const db=require("./src/database/db.js"); console.log(db?"DB OK":"DB NULL")'` → outputs **DB OK**.
- Backend starts cleanly on port 3001 with no errors — `[db] SQLite database ready` and `Gateway running on http://localhost:3001` logged.
- `vnpr.db` auto-created on first start at `backend/data/vnpr.db`.
- `better-sqlite3`, `helmet`, `express-rate-limit` installed (7 packages added).
- All `.pre_15_backup` files created.
- `detectionStore.js` swallows all errors — DB failures never crash detection endpoints.

### FEAT-002 — Frontend

From FEAT-002.json findings:

- Build: **0 errors** (2349 modules transformed, dist produced in 4.03s).
- Lint: **0 errors**, 2 warnings in pre-existing `DetectionHistoryContext.jsx` (`react-refresh/only-export-components` — not introduced by Phase 15).
- `eslint.config.js` was missing (ESLint 9 flat config) — created with standard Vite+React settings to unblock lint.
- All `.pre_15_backup` files created.
- CSS variables `--color-surface-hover`, `--color-input-bg`, `--color-input-border` added to `index.css :root`.
- `detectionApi.js` and `vehicleApi.js` created.
- DashboardPage, HistoryPage, RegistryPage rewritten.
- PlateCard, ResultsPanel, CameraResultsPanel, UploadForm migrated to CSS variables.
- `DetectionHistoryContext` preserved in `main.jsx`.

### FEAT-003 — Tests and documentation

Backend integration tests run result:

```
PASS: Health: GET /api/health → 200, body.gateway === ok
PASS: Security headers: x-content-type-options present
PASS: Detection CRUD: POST /api/detections → 201, success true, id integer
PASS: Detection CRUD: GET /api/detections → 200, records is array
PASS: Detection CRUD: GET /api/detections/stats/summary → 200, total >= 1
PASS: Detection CRUD: GET /api/detections/:id → 200, plate_text matches
PASS: Detection validation: POST with invalid source → 400
PASS: Detection validation: POST with missing source → 400
PASS: Detection CRUD: DELETE /api/detections/:id → 200
PASS: Detection CRUD: GET /api/detections/:id after delete → 404
PASS: Detection clear: DELETE /api/detections (no confirm) → 400
PASS: Detection clear: DELETE /api/detections?confirm=true → 200
PASS: Vehicle CRUD: POST /api/vehicles → 201
PASS: Vehicle CRUD: POST duplicate plate → 409, code DUPLICATE_PLATE
PASS: Vehicle CRUD: GET /api/vehicles/plate/:plate → 200, owner_name matches
PASS: Vehicle CRUD: GET /api/vehicles → 200, records is array
PASS: Vehicle CRUD: GET /api/vehicles/:id → 200
PASS: Vehicle CRUD: PUT /api/vehicles/:id → 200
PASS: Vehicle CRUD: DELETE /api/vehicles/:id (no confirm) → 400
PASS: Vehicle CRUD: DELETE /api/vehicles/:id { confirm: true } → 200
PASS: Vehicle CRUD: GET /api/vehicles/:id after delete → 404
PASS: Vehicle validation: POST with invalid plate → 400, code VALIDATION_ERROR
PASS: Vehicle validation: POST with lowercase plate → 400
PASS: Duplicate plate (after re-create): POST same plate → 409, code DUPLICATE_PLATE

Results: 24/24 PASS
```

---

## 10. Model Integrity Results

From FEAT-001 verification and `plate_yolov8n_meta.json`:

| File | Expected SHA-256 | Actual SHA-256 | Match |
|------|-----------------|----------------|-------|
| `ai_service/models/plate_yolov8n.pt` | `26e2839b6b6365c93bc42456c09066c2670c82925af9a140cbb66acc40ee1924` | `26e2839b6b6365c93bc42456c09066c2670c82925af9a140cbb66acc40ee1924` | ✅ YES |
| `ai_service/services/ocr.py` | `7e0377b16cae68d2136ae2a1f2ce71be77bdcab46d8e641bc39a0a8ef64e40c7` | `7e0377b16cae68d2136ae2a1f2ce71be77bdcab46d8e641bc39a0a8ef64e40c7` | ✅ YES |

Confidence threshold from `plate_yolov8n_meta.json`: **0.45** (matches expected).

---

## 11. Final Status

| Item | Status |
|------|--------|
| SQLite database and schema | ✅ Complete |
| Backend detection history routes | ✅ Complete |
| Backend vehicle registry routes | ✅ Complete |
| Security middleware (Helmet, rate limit) | ✅ Complete |
| Frontend DashboardPage (DB-backed) | ✅ Complete |
| Frontend HistoryPage (DB-backed, paginated) | ✅ Complete |
| Frontend RegistryPage (fully implemented) | ✅ Complete |
| CSS variable migration (4 components) | ✅ Complete |
| Backend integration tests (24/24) | ✅ Complete |
| AI service integrity preserved | ✅ Verified |
| Phase 13/14/14.5 artifacts preserved | ✅ Verified |
| All `.pre_15_backup` files created | ✅ Complete |
| `backend/data/vnpr.db` in `.gitignore` | ✅ Complete |
| Frontend build: 0 errors | ✅ Verified |
| Frontend lint: 0 errors | ✅ Verified |

**Phase 15: COMPLETE**
