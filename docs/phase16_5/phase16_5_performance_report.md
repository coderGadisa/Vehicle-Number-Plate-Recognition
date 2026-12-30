# Phase 16.5 — Performance Report

## Frame rate vs inference rate

The live camera preview runs at the native browser frame rate (typically 25–30 fps). Auto-detection fires at most once every 2000 ms (`AUTO_DETECT_INTERVAL_MS`). These rates are intentionally decoupled: the user sees a smooth video feed while inference runs at a controlled, conservative rate that the backend can sustain.

## Single-flight guard

`inferenceInFlight` is a React ref (not state), so reads and writes happen synchronously without triggering re-renders. If an inference call takes longer than 2000 ms, the next interval tick checks the ref, finds it `true`, and returns immediately without queuing a new request. There is no request queue and no backpressure mechanism needed.

## CPU usage

Each auto-detect cycle encodes one JPEG blob via `canvas.toBlob()` at quality 0.92. At 2-second intervals this produces at most 30 blobs per minute — well within normal browser capability. The live video preview itself is handled entirely by the browser's native video decoder; no per-frame JavaScript processing occurs outside the inference path.

## Network usage

One JPEG blob per 2 seconds is transmitted to the Express backend. At 1280×720 resolution, a 0.92-quality JPEG is typically 80–200 KB. Peak sustained upload is therefore roughly 40–100 KB/s, comparable to a low-bitrate video stream.

## Duplicate suppression and database writes

In a static scene (vehicle parked in front of camera), only the first detection within each 10-second window is written to SQLite. Subsequent identical detections are suppressed client-side before `addDetection` is called. This reduces database writes from up to 30 per minute (one per detection) to at most 6 per minute (one per 10-second window), and in practice far fewer since the same plate is likely recognized continuously.

## React re-renders

`handleCapture` and `handleCameraStateChange` are both `useCallback` with stable dependency arrays. The auto-detect interval does not set state on each tick — it calls `captureRef.current()` which is a plain function reference. State updates occur only when an inference call completes (`setCamResult`, `setLatestResult`, `setCamLoading`). This keeps re-render frequency proportional to inference completions, not to interval ticks.

## Known limitations

- **Overlay resize edge case:** `liveCanvasRef` dimensions are sampled at `useEffect` time using `video.clientWidth/clientHeight`. If the browser window is resized between when a detection fires and when the next `latestResult` update arrives, the overlay box may appear slightly misaligned until the next detection redraws the canvas. This resolves automatically on the next 2-second cycle.
- **Cold start:** The first auto-detect fires 2000 ms after `cameraActive` becomes `true`. There is no immediate capture on camera start; the user may click Capture Frame manually if they want an instant result.
- **High-latency inference:** If the AI service is under load and inference takes >2000 ms, auto-detect skips ticks gracefully (single-flight guard). The UI remains responsive; `camLoading` is `true` and the fixed toast shows "Analysing frame…" during inference.
