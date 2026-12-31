# VNPR API Contracts — Phase 8B (Proposed Design)

Status: **PROPOSED DESIGN — NOT IMPLEMENTED.** No endpoint described here exists in running code today. The only live endpoint in the system is the Express scaffold health check `GET /api/health` returning `{gateway:'ok', ai_service:'not_checked'}`. All numeric limits are labelled proposals and require implementation approval before enforcement. Frozen artifacts referenced (YOLO weights/metadata, OCR metadata/weights) are verified, read-only inputs to the future service and must not be modified by any layer.

## 1. Architecture and layer responsibilities

```
React (Vite dev server, :5173)
   │  same-origin '/api' requests (Vite proxy → :3001)
   ▼
Express gateway (Node.js, :3001)
   │  multipart forward via axios to AI_SERVICE_URL (:8000)
   ▼
FastAPI AI service (Python, :8000, CPU-only)
   │  frozen configuration + hash gates
   ├── YOLOv8n detector  (ai_service/models/plate_yolov8n.pt, conf 0.05, imgsz 640)
   └── EasyOCR 1.7.2     (~/.EasyOCR weights; PRE arm h=64 pad=8, allowlist OFF, greedy)
```

- **React frontend:** user interaction only — upload selection (image/video), client-side size/type pre-checks, request submission, loading/error/result presentation, and timing/confidence display. No ML logic, no direct AI-service access, no filesystem access.
- **Express gateway:** request admission and safety — CORS (localhost dev), multipart parsing with strict validation and limits, UUID temp filenames, forwarding to FastAPI with bounded timeouts, stable JSON error mapping, health aggregation, and guaranteed temp-file cleanup. No inference.
- **FastAPI AI service:** all inference — startup lazy loading with hash verification of both frozen model chains, image decoding, YOLO detection, crop extraction, frozen OCR preprocessing and recognition, plate normalisation/validation, timing measurement, and response assembly. CPU-only; serialised behind a single inference lock.
- **YOLOv8 + EasyOCR:** consumed exclusively through the frozen metadata (`plate_yolov8n_meta.json`, `ocr_meta.json`); confidence threshold, arm, allowlist, decoder, and preprocessing constants are read from metadata, never hard-coded, and startup hash gates fail closed.

## 2. Proposed endpoints (not implemented)

Express gateway:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Gateway liveness + aggregated AI-service reachability summary |
| GET | `/api/health/ai` | Deep AI-service status passthrough (models loaded, hash verification) |
| POST | `/api/detect/image` | Multipart image upload → single-image plate detection + OCR |
| POST | `/api/detect/video` | Multipart prerecorded-video upload → sampled-frame pipeline |

FastAPI AI service:

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service liveness, model-loaded flags, hash-verification booleans |
| POST | `/detect/image` | Multipart image inference (called by Express) |
| POST | `/detect/video` | Multipart video inference with frame sampling (called by Express) |

## 3. Image upload contract (proposed)

- Transport: HTTP `multipart/form-data`; single file field named **`image`**.
- Supported formats: **JPEG (.jpg/.jpeg) and PNG (.png)**. Content-Type and extension must agree, and the decoded image signature must match the declared type (magic-byte check at the FastAPI layer; extension/MIME whitelist at the Express layer).
- **Proposed limits (subject to implementation approval):** maximum upload size **10 MB** per image; exactly one file per request; zero additional form fields accepted in v1.
- Validation failures respond with the error codes of §6 (`UNSUPPORTED_FORMAT`, `FILE_TOO_LARGE`, `INVALID_FILE`) — never with a stack trace.

## 4. Image response (proposed)

Success envelope:

```json
{
  "success": true,
  "filename": "<uuid>.jpg",
  "plates": [
    {
      "text": "AB 12345",
      "ocr_conf": 0.93,
      "det_conf": 0.87,
      "format_valid": true,
      "box_norm": [0.51, 0.44, 0.42, 0.11],
      "box_px": [130, 221, 400, 291],
      "status": "recognized"
    }
  ],
  "timing_ms": { "detect": 124.4, "prep": 1.2, "ocr": 270.5, "total": 396.1 },
  "meta": {
    "yolo_conf": 0.05,
    "ocr_arm": "PRE", "allowlist": null, "decoder": "greedy",
    "weights_sha256": { "yolo": "703ed12c…", "craft": "4a5efbfb…", "english_g2": "e2272681…" }
  }
}
```

Per-plate `status` values distinguish the three outcome classes exactly:

- `"recognized"` — detection present **and** OCR produced non-empty text (regardless of format validity; `format_valid` reports the `^[A-Z]{2} \d{5}$` outcome of the normalised text).
- `"unreadable_text"` — detection present (`det_conf`, boxes populated) but OCR returned no text box (`ocr_conf: null`, `text: null`).
- `"invalid_format"` — OCR text present but fails format validation (`format_valid: false`); text/ocr_conf still reported verbatim.

No detection at all is **not** a per-plate entry: the success envelope carries `"plates": []` and a top-level `"status": "no_detection"` (see §6 `NO_PLATE_DETECTED` for the error-path variant when the client requires strict semantics).

## 5. Video upload contract (proposed — prerecorded files only)

- **Uploaded prerecorded video files only. No webcam, live camera, or `getUserMedia` path exists or is planned.**
- Initial supported container/format: **MP4** (`.mp4`). Multipart field name: **`video`**.
- **Proposed limits (subject to implementation approval):** maximum upload size **100 MB**; maximum processed frames **60**; default frame stride **5** (configurable within bounds 1–30); proposed maximum source duration ceiling **120 seconds** — clips exceeding duration after decoding are rejected with `VIDEO_LIMIT_EXCEEDED` rather than silently truncated.
- Processing semantics: the file is saved under a UUID name, forwarded to FastAPI, decoded with OpenCV `cv2.VideoCapture`; frames are sampled at the stride (frame indices 0, stride, 2·stride, …) until the processed-frame cap or end-of-stream; each sampled frame runs the identical image pipeline (YOLO detect → crop → PRE preprocess → OCR → normalise/validate); the capture is released and the temp file deleted in `finally` regardless of outcome.
- Plate deduplication: results are grouped by `plate_parser`-normalised text; each unique plate reports best `ocr_conf`, occurrence count, and the first sampled frame index it appeared at. Per-frame summaries record detection counts and OCR outcome counts without duplicating full plate payloads.
- **Nothing in this section is implemented yet**, and no annotated-video rendering is promised for v1; the response is JSON only (§11).

## 6. Error handling (proposed codes)

All errors share one envelope: `{"success": false, "error": {"code": "<CODE>", "message": "<safe, client-presentable text>"}}`. No stack traces, filesystem paths, or internal details are exposed.

| Code | HTTP (proposed) | Meaning |
|---|---|---|
| `INVALID_FILE` | 400 | Missing/empty field, undecodable file, signature mismatch |
| `FILE_TOO_LARGE` | 413 | Upload exceeds the image (10 MB) or video (100 MB) proposed cap |
| `UNSUPPORTED_FORMAT` | 415 | Extension/MIME outside whitelist, or non-MP4 video |
| `NO_PLATE_DETECTED` | 200* | Zero detections on an otherwise successful image request (*success envelope with empty plates; error-code form reserved for strict clients) |
| `AI_SERVICE_UNAVAILABLE` | 502 | FastAPI unreachable or connection refused at `AI_SERVICE_URL` |
| `MODEL_VERIFICATION_FAILED` | 503 | Startup/inline frozen-hash gate failed; service refuses inference |
| `PROCESSING_TIMEOUT` | 504 | Inference exceeded the bounded processing timeout |
| `VIDEO_LIMIT_EXCEEDED` | 413 | Duration/processed-frame cap exceeded |
| `INTERNAL_ERROR` | 500 | Unexpected failure; generic message only |

Examples:

```json
{"success": false, "error": {"code": "FILE_TOO_LARGE", "message": "Image exceeds the 10 MB upload limit."}}
{"success": false, "error": {"code": "AI_SERVICE_UNAVAILABLE", "message": "The recognition service is not reachable. Please retry shortly."}}
{"success": false, "error": {"code": "MODEL_VERIFICATION_FAILED", "message": "Model integrity verification failed; inference is disabled."}}
```

## 7. Health checks (proposed)

`GET /api/health` (gateway): `{"gateway":"ok","ai_service":{"reachable":true,"status":"ok"}}` — reachability only, no model detail.
`GET /api/health/ai` (deep passthrough of FastAPI `/health`):

```json
{
  "status": "ok",
  "yolo_loaded": true,
  "ocr_loaded": true,
  "yolo_hash_verified": true,
  "ocr_weights_verified": true,
  "ocr_config_verified": true,
  "inference_lock_busy": false
}
```

Public responses expose booleans and short status strings only — never local paths, weight filenames' full locations, secrets, or stack traces.

## 8. Security and lifecycle (proposed)

- **UUID temporary filenames:** uploads are stored as `<uuid>.<whitelisted-ext>` under `backend/uploads/`; original client filenames never touch disk or responses.
- **Validation:** extension + Content-Type whitelist at the gateway; decoded-content signature verification at the AI service; disagreement ⇒ `UNSUPPORTED_FORMAT`/`INVALID_FILE`.
- **Upload limits:** proposed caps of §3/§5 enforced before forwarding; oversized requests rejected at admission.
- **Temp-file cleanup:** deletion in `finally` per request, plus a startup sweep of stale uploads; no persistence beyond request lifetime.
- **CORS:** localhost-development origins only (`http://localhost:5173`); tighten before any non-local exposure.
- **CPU inference lock:** a single lock/semaphore serialises detect+OCR work to bound memory on the CPU-only host; concurrent requests queue with bounded wait and otherwise receive `PROCESSING_TIMEOUT`.
- **Startup model hash verification:** both frozen chains (YOLO weights↔metadata↔pinned digest; OCR weights MD5/SHA-256 + metadata config) are verified at service start using the existing gate implementations; failure keeps the service up but marks `/health` degraded and refuses inference with `MODEL_VERIFICATION_FAILED`.
- **No database:** no MongoDB/SQLite or any persistence layer is used anywhere; all state is request-scoped.

## 9. Timing definitions

`timing_ms.detect` = YOLO `predict` call duration (model warm); `timing_ms.prep` = frozen PRE preprocessing duration; `timing_ms.ocr` = single-crop `recognise_crop` decode duration; `timing_ms.total` = detect + prep + ocr for a single plate (per-frame sum for video entries). All values are wall-clock milliseconds measured around the individual calls, consistent with the Phase 7 benchmark harness. **Measured latency varies with CPU load** (documented contention variance: OCR decode has ranged ~96–380 ms across runs); reported numbers are indicative, not guarantees.

## 10. Compatibility

- **Frontend → Express:** the React app calls same-origin `/api/...` paths; in development the existing Vite proxy (`frontend/vite.config.js`: `/api → http://localhost:3001`, `changeOrigin`) forwards them. For any non-dev serving, a static-serving/proxy strategy must be chosen (and the stale `frontend/dist` rebuilt).
- **Express → FastAPI:** the gateway forwards multipart bodies via axios to `AI_SERVICE_URL` from `backend/.env` (`http://localhost:8000`), preserving the field names `image`/`video`.
- **Compatibility constraints to revisit:** the frontend axios client currently sets a **120-second timeout** (`frontend/src/services/api.js`). Long CPU video jobs may exceed it; either cap video work well under it or move video to a job/poll contract before enabling long clips. The Vite proxy is development-only.

## 11. Video response (proposed)

```json
{
  "success": true,
  "filename": "<uuid>.mp4",
  "frames_processed": 24,
  "frame_stride": 5,
  "unique_plates": [
    {
      "text": "AB 12345",
      "format_valid": true,
      "best_ocr_conf": 0.94,
      "occurrences": 6,
      "first_frame_index": 0,
      "box_norm_last": [0.51, 0.44, 0.42, 0.11]
    }
  ],
  "per_frame": {
    "frames_with_detection": 23,
    "frames_with_ocr_text": 21,
    "frames_no_detection": 1
  },
  "timing_ms": { "total": 9120.4, "detect_mean": 126.1, "prep_mean": 1.1, "ocr_mean": 263.7 }
}
```

Fields: `frames_processed` (sampled frames actually run), `frame_stride`, `unique_plates[]` (deduplicated normalised text with best confidence, occurrence count, first sampled-frame index, last-seen box), `per_frame` aggregate detection/OCR outcome counts, and mean/total timing per §9. No frame image data is returned in v1.

## Unresolved design decisions (explicit)

1. Final numeric caps (10 MB image / 100 MB video / 60 frames / stride 5 / 120 s duration) — proposals pending approval.
2. Express-side enforcement of limits before forwarding versus FastAPI-side revalidation (recommended: both, gateway-first).
3. Video processing model for long clips — synchronous within the 120-second client timeout versus job/poll (or SSE) contract.
4. Optional annotated key-frame payloads (base64) in a later video response revision — deliberately excluded from v1.
5. Multer upload middleware hardening on the pinned 1.x line versus a separately approved 2.x migration.
6. Production serving strategy for the frontend (static `dist` behind Express versus separate static host), including rebuilding the currently stale `frontend/dist`.
