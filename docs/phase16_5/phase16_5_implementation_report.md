# Phase 16.5 — Implementation Report: Automatic Live Camera Detection

## Constants

| Constant | Value | Purpose |
|---|---|---|
| `AUTO_DETECT_INTERVAL_MS` | 2000 | Milliseconds between automatic frame capture attempts |
| `DUPLICATE_WINDOW_MS` | 10000 | Milliseconds within which the same plate text is considered a duplicate |

---

## Single-flight guard

`inferenceInFlight` is a `useRef(false)` in `CameraPage`. It is set to `true` at the top of `handleCapture` and cleared in the `finally` block. The auto-detect `setInterval` callback checks this ref before calling `captureRef.current()`. If the previous inference is still running when the next tick fires, the tick is silently skipped. This prevents unbounded queue growth regardless of inference latency.

---

## Duplicate suppression

Before calling `addDetection`, `handleCapture` applies two criteria joined with AND:

1. The detected plate text equals `lastSavedPlate.current` (same plate).
2. `Date.now() - lastSavedAt.current < DUPLICATE_WINDOW_MS` (within 10 seconds).

A detection is saved only when at least one criterion is false — different plate text, or more than 10 seconds since the last save of the same text.

Additional guard: frames where `result.status === 'no_detection'` are never saved regardless of text, so an empty scene does not pollute the database.

After a successful save, `lastSavedPlate.current` and `lastSavedAt.current` are updated. Both refs are reset to `null` / `0` when the camera stops (`handleCameraStateChange(false)`).

---

## Live overlay

`liveCanvasRef` is a `useRef(null)` internal to `CameraPanel`. The canvas is rendered absolutely over the `<video>` element when `camState === STATE.ACTIVE`, with `pointerEvents: 'none'` and `aria-hidden="true"`.

A `useEffect` dependent on `[latestResult]` runs whenever `CameraPage` pushes a new detection result through the `latestResult` prop. It:

1. Reads `video.clientWidth` and `video.clientHeight` (display dimensions, not native resolution) to match what the user sees on screen.
2. Sets `canvas.width` and `canvas.height` to those dimensions.
3. Clears the canvas.
4. If `latestResult.plates[0].box_norm` exists, computes absolute pixel coordinates from the normalized `[cx, cy, w, h]` YOLO format.
5. Draws a black 4px outer border and a coloured 3px inner border (green `#10b981` for `recognized`, amber `#f59e0b` otherwise).
6. Draws a filled label rectangle and white plate text above the box.

Using `clientWidth/clientHeight` rather than `videoWidth/videoHeight` keeps the box aligned with the CSS `object-fit: contain` scaled display.

---

## Props added to CameraPanel

| Prop | Type | Purpose |
|---|---|---|
| `captureRef` | React ref | Parent writes `captureFrame` into `.current` while camera is active; parent reads it to trigger captures |
| `latestResult` | object \| null | Latest detection result; triggers overlay redraw on change |
| `autoDetecting` | boolean | Controls hint text at the bottom of the panel |
| `onCameraStateChange` | function(bool) | Called with `true` on `STATE.ACTIVE`, `false` on `STATE.IDLE` / `STATE.ERROR` / track ended / unmount |

---

## State added to CameraPage

| Name | Initial value | Purpose |
|---|---|---|
| `autoDetecting` | `true` | Whether the auto-detect interval is enabled |
| `latestResult` | `null` | Passed to `CameraPanel` for live overlay |
| `cameraActive` | `false` | Mirrors `CameraPanel`'s ACTIVE state; gates the interval |

---

## Refs added to CameraPage

| Name | Purpose |
|---|---|
| `captureRef` | Receives `captureFrame` from `CameraPanel` when camera is active |
| `inferenceInFlight` | Single-flight guard (bool) |
| `lastSavedPlate` | Text of the last persisted plate |
| `lastSavedAt` | `Date.now()` timestamp of the last persisted plate |
| `autoIntervalRef` | Handle returned by `setInterval` for the auto-detect loop |

---

## Files modified

- `frontend/src/components/CameraPanel.jsx` — added props (`captureRef`, `latestResult`, `autoDetecting`, `onCameraStateChange`), `liveCanvasRef`, live overlay effect, captureRef sync effect, `onCameraStateChange` calls in all state transitions.
- `frontend/src/pages/CameraPage.jsx` — full rewrite adding auto-detect interval, duplicate suppression, `cameraActive` state, toggle button, and updated `CameraPanel` props.

## Files not modified

- `frontend/src/components/CameraResultsPanel.jsx`
- All files under `ai_service/`
- All files under `backend/`
