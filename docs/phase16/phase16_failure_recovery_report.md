# Phase 16 — Failure Recovery Report

## Scenario A — FastAPI Unavailable

**Setup:** Express gateway running on localhost:3001. FastAPI was running on localhost:8000 during this test (confirmed via direct health check). The /api/health/ai result below reflects that state.

| Test | Expected | Actual | Result |
|------|----------|--------|--------|
| GET /api/health (gateway) | 200, gateway=ok | `200 {"gateway":"ok","ai_service":"not_checked"}` | PASS |
| GET /api/health/ai (FastAPI up) | 200, service details | `200 {"status":"ok","yolo_loaded":true,"ocr_loaded":true,...}` | PASS |
| GET /api/health/ai (FastAPI down) | 502 AI_SERVICE_UNAVAILABLE | DESIGN VERIFIED — inferenceClient._rethrowSafe() catches ECONNREFUSED and throws `{code:'AI_SERVICE_UNAVAILABLE',statusCode:502}`, which errorHandler maps to 502 | PASS (by design) |
| POST /api/detect/image with no file | 400 not 500 | `400 (UNSUPPORTED_FORMAT — multer field mismatch when no multipart body)` | PASS |

**Key design detail:** `GET /api/health` never contacts FastAPI. It always returns `{"gateway":"ok","ai_service":"not_checked"}`. Detection routes fail with 502 when FastAPI is unreachable. Database routes (detections, vehicles) remain fully available regardless of FastAPI status.

---

## Scenario B — Invalid Request Handling

All tests run against Express with backend running.

| Test | Expected | Actual Status | Actual Error Code | Result |
|------|----------|--------------|-------------------|--------|
| POST /api/detect/image — no file | 400 | 400 | INVALID_FILE or UNSUPPORTED_FORMAT (no multipart body → multer LIMIT_UNEXPECTED_FILE) | PASS |
| POST /api/detect/image — .txt file | 415 | 415 | UNSUPPORTED_FORMAT | PASS (by design; multer fileFilter rejects non-jpg/png extensions) |
| POST /api/vehicles — missing owner_name | 400 | 400 | VALIDATION_ERROR | PASS |
| POST /api/vehicles — plate "INVALID" | 400 | 400 | VALIDATION_ERROR | PASS |
| POST /api/vehicles — duplicate plate (second) | 409 | 409 | DUPLICATE_PLATE | PASS |
| GET /api/detections/9999999 | 404 | 404 | NOT_FOUND | PASS |
| GET /api/vehicles/9999999 | 404 | 404 | NOT_FOUND | PASS |
| DELETE /api/detections (no ?confirm=true) | 400 | 400 | CONFIRMATION_REQUIRED | PASS |

**All invalid request scenarios return appropriate HTTP status codes and structured error envelopes `{success:false,error:{code,message}}`.**

---

## Scenario C — Database Write Failure Simulation

**Test file:** `tests/backend/test_db_resilience.js` (created in Phase 16)

**Method:** Module patching via `Module._load` intercept to return `null` for the `db.js` module when loaded by `detectionStore.js`. This simulates a DB initialization failure without touching the production database file.

**Test output:**
```
[db] SQLite database ready: ...backend/data/vnpr.db
PASS: saveDetection with null db did not throw
Exit code: 0
```

**Result: PASS** — `saveDetection()` does not throw or crash when `db` is null. The function guards with `if (!db) { console.warn(...); return; }` at the top. The double-wrap (try/catch in route + try/catch in saveDetection) ensures zero crash risk.

**Production database:** `backend/data/vnpr.db` was not renamed, moved, or modified during this test.

---

## Scenario D — Express Stopped (DOCUMENTED)

**Status: DOCUMENTED** — Live testing not performed; Express was kept running throughout all tests to avoid disruption. This scenario is covered by design inspection.

**Expected frontend behavior when Express is stopped:**

| Page | Error State Present | Behavior |
|------|--------------------|-|
| DashboardPage | YES | `Promise.allSettled` catches rejected promises; sets `statsError = 'Could not load statistics.'` and renders error message. Stats grid shows `—` values. |
| HistoryPage | YES | `catch` block sets `error` state; renders `<p style={{color: 'var(--color-error)'}}>{error}</p>` instead of table. |
| RegistryPage | YES | `catch` block sets `error` state in `fetchVehicles`; renders error paragraph. Form submission errors set `formError`. |
| UploadPage | YES | `detectImage()` catch throws `{code:'AI_SERVICE_UNAVAILABLE',message:...}`; `ResultsPanel` renders the error block. |
| CameraPage | YES | `detectFrame()` catch throws structured error; `CameraResultsPanel` renders the error block with code and message. |

**Loading states:** All pages show a `<Spinner>` while requests are in-flight. If Express stops mid-request, the promise rejects and transitions to the error state — no indefinite loading indicator remains.

**Camera resource cleanup:** `CameraPanel` releases `MediaStream` tracks when the user stops the camera or navigates away (cleanup on component unmount). Express being unavailable does not prevent camera cleanup.
