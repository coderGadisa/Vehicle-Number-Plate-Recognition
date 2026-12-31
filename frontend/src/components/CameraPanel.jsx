/**
 * CameraPanel — Phase 16.5 live camera interface.
 *
 * Responsibilities:
 *   - Request browser camera permission via getUserMedia().
 *   - Display the live video preview in a <video> element.
 *   - Provide Start Camera / Stop Camera / Capture Frame controls.
 *   - Capture a frame by drawing the current video frame onto a hidden
 *     <canvas>, then calling toBlob() to produce a JPEG Blob.
 *   - Notify the parent of the captured Blob via onCapture(blob).
 *   - Handle permission denial, missing cameras, and stream errors.
 *   - Release all MediaStream tracks on Stop or unmount.
 *   - Prevent duplicate streams (never starts a new stream while one is live).
 *   - Expose captureFrame via captureRef so parent can trigger auto-detection.
 *   - Draw live bounding-box overlay from latestResult on the liveCanvasRef.
 *   - Notify parent of camera active/idle state via onCameraStateChange.
 *
 * Props:
 *   onCapture(blob)        — called with the JPEG Blob when user clicks Capture Frame
 *   disabled               — when true, Capture Frame is disabled (inference in flight)
 *   captureRef             — ref whose .current is set to captureFrame while camera is active
 *   latestResult           — latest detection result for live overlay drawing
 *   autoDetecting          — when true, hint text shows auto-detect mode
 *   onCameraStateChange(b) — called with true when camera becomes active, false when it stops
 */
import { useCallback, useEffect, useRef, useState } from 'react'

// Camera state machine values
const STATE = {
  IDLE: 'idle',
  REQUESTING: 'requesting',
  ACTIVE: 'active',
  ERROR: 'error',
}

export default function CameraPanel({ onCapture, disabled, captureRef, latestResult, autoDetecting, onCameraStateChange }) {
  const [camState, setCamState] = useState(STATE.IDLE)
  const [errorMsg, setErrorMsg] = useState(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const liveCanvasRef = useRef(null)
  const streamRef = useRef(null)

  // ── Stop and release the stream ─────────────────────────────────────────
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCamState(STATE.IDLE)
    setErrorMsg(null)
    if (captureRef) captureRef.current = null
    if (onCameraStateChange) onCameraStateChange(false)
  }, [captureRef, onCameraStateChange])

  // Release on unmount — Advisory fix 2: also notify parent state change
  useEffect(() => () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
    }
    if (captureRef) captureRef.current = null
    if (onCameraStateChange) onCameraStateChange(false)
  }, [captureRef, onCameraStateChange])

  // ── Start camera ─────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    if (camState === STATE.REQUESTING || camState === STATE.ACTIVE) return

    setErrorMsg(null)
    setCamState(STATE.REQUESTING)

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Camera access is not supported in this browser.')
      setCamState(STATE.ERROR)
      if (captureRef) captureRef.current = null
      if (onCameraStateChange) onCameraStateChange(false)
      return
    }

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
    } catch (err) {
      let msg
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg = 'Camera permission was denied. Allow camera access in your browser settings and try again.'
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        msg = 'No camera found on this device.'
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        msg = 'Camera is in use by another application.'
      } else if (err.name === 'OverconstrainedError') {
        msg = 'The requested camera resolution is not supported on this device.'
      } else {
        msg = `Camera error: ${err.message || err.name || 'unknown'}`
      }
      setErrorMsg(msg)
      setCamState(STATE.ERROR)
      if (captureRef) captureRef.current = null
      if (onCameraStateChange) onCameraStateChange(false)
      return
    }

    streamRef.current = stream

    // Wire stream into the video element
    if (videoRef.current) {
      videoRef.current.srcObject = stream
      try {
        await videoRef.current.play()
      } catch {
        // play() rejection is non-fatal if the browser auto-plays muted streams
      }
    }

    // Listen for stream end (device disconnect, permissions revoked)
    stream.getTracks().forEach(track => {
      track.addEventListener('ended', () => {
        setErrorMsg('Camera stream ended unexpectedly. The device may have been disconnected.')
        setCamState(STATE.ERROR)
        streamRef.current = null
        if (videoRef.current) videoRef.current.srcObject = null
        if (captureRef) captureRef.current = null
        if (onCameraStateChange) onCameraStateChange(false)
      })
    })

    setCamState(STATE.ACTIVE)
    // Advisory fix 4: captureRef is managed exclusively by the sync useEffect below.
    // The inline assignment here is removed to avoid stale-closure confusion.
    if (onCameraStateChange) onCameraStateChange(true)
  }, [camState, captureRef, onCameraStateChange])

  // ── Capture frame ─────────────────────────────────────────────────────────
  const captureFrame = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || camState !== STATE.ACTIVE) return
    if (video.readyState < 2) return // HAVE_CURRENT_DATA not met yet

    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) return

    canvas.width = vw
    canvas.height = vh
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, vw, vh)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorMsg('Failed to capture frame from camera.')
          return
        }
        onCapture(blob)
      },
      'image/jpeg',
      0.92, // quality — high enough for OCR, small enough for fast upload
    )
  }, [camState, onCapture])

  // Keep captureRef in sync whenever captureFrame identity changes
  useEffect(() => {
    if (camState === STATE.ACTIVE && captureRef) {
      captureRef.current = captureFrame
    }
  }, [captureFrame, camState, captureRef])

  // ── Live overlay drawing — Advisory fix 1: guard against zero layout dimensions ──
  useEffect(() => {
    const video = videoRef.current
    const canvas = liveCanvasRef.current
    if (!video || !canvas) return

    const plate = latestResult?.plates?.[0]

    const doDraw = () => {
      const w = video.clientWidth
      const h = video.clientHeight
      // Guard: skip draw if the video element has not yet been laid out
      if (!w || !h) return
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, w, h)
      if (!plate?.box_norm) return
      const [cx, cy, bw, bh] = plate.box_norm
      const x0 = (cx - bw / 2) * w
      const y0 = (cy - bh / 2) * h
      const pw = bw * w
      const ph = bh * h
      ctx.lineWidth = 4
      ctx.strokeStyle = '#000'
      ctx.strokeRect(x0 - 1, y0 - 1, pw + 2, ph + 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = plate.status === 'recognized' ? '#10b981' : '#f59e0b'
      ctx.strokeRect(x0, y0, pw, ph)
      const label = plate.text || plate.status || ''
      ctx.font = `bold ${Math.max(12, Math.round(w / 40))}px monospace`
      const textWidth = ctx.measureText(label).width
      const labelH = Math.max(18, Math.round(w / 25))
      ctx.fillStyle = plate.status === 'recognized' ? '#10b981' : '#f59e0b'
      ctx.fillRect(x0, y0 - labelH - 2, textWidth + 10, labelH + 2)
      ctx.fillStyle = '#fff'
      ctx.fillText(label, x0 + 5, y0 - 5)
    }

    // Defer one animation frame so clientWidth/clientHeight are settled after
    // any pending layout paint (handles the first-detection zero-dimension case).
    const raf = requestAnimationFrame(doDraw)
    return () => cancelAnimationFrame(raf)
  }, [latestResult])

  // ── Styles ────────────────────────────────────────────────────────────────
  const btnBase = {
    padding: '8px 16px', borderRadius: '6px', fontSize: '14px',
    fontWeight: '600', cursor: 'pointer', border: 'none',
    transition: 'background 0.15s',
  }

  return (
    <div>
      {/* Controls row */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
        {camState !== STATE.ACTIVE ? (
          <button
            onClick={startCamera}
            disabled={camState === STATE.REQUESTING}
            style={{
              ...btnBase,
              background: camState === STATE.REQUESTING ? '#d1d5db' : '#2563eb',
              color: '#fff',
              cursor: camState === STATE.REQUESTING ? 'not-allowed' : 'pointer',
            }}
            aria-label="Start camera"
          >
            {camState === STATE.REQUESTING ? 'Requesting…' : '▶ Start Camera'}
          </button>
        ) : (
          <>
            <button
              onClick={stopCamera}
              style={{ ...btnBase, background: '#6b7280', color: '#fff' }}
              aria-label="Stop camera"
            >
              ■ Stop Camera
            </button>
            <button
              onClick={captureFrame}
              disabled={disabled}
              style={{
                ...btnBase,
                background: disabled ? '#d1d5db' : '#059669',
                color: '#fff',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
              aria-label="Capture frame and detect plate"
            >
              {disabled ? 'Processing…' : '📷 Capture Frame'}
            </button>
          </>
        )}
      </div>

      {/* Error message */}
      {errorMsg && (
        <div
          role="alert"
          style={{
            background: '#fef2f2', border: '1px solid #fca5a5',
            borderRadius: '6px', padding: '10px 14px',
            fontSize: '14px', color: '#7f1d1d', marginBottom: '12px',
          }}
        >
          ⚠ {errorMsg}
          {(camState === STATE.ERROR) && (
            <button
              onClick={startCamera}
              style={{
                marginLeft: '12px', fontSize: '13px', padding: '3px 10px',
                borderRadius: '4px', border: '1px solid #fca5a5',
                background: '#fff', color: '#7f1d1d', cursor: 'pointer',
              }}
            >
              Try again
            </button>
          )}
        </div>
      )}

      {/* Video preview */}
      <div style={{ position: 'relative', background: '#000', borderRadius: '8px', overflow: 'hidden', minHeight: camState === STATE.ACTIVE ? '0' : '160px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {camState === STATE.IDLE && (
          <p style={{ color: '#9ca3af', fontSize: '14px', padding: '32px' }}>
            Camera is off. Click <strong>Start Camera</strong> to begin.
          </p>
        )}
        {camState === STATE.REQUESTING && (
          <p style={{ color: '#9ca3af', fontSize: '14px', padding: '32px' }}>
            Requesting camera access…
          </p>
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            width: '100%',
            maxHeight: '400px',
            display: camState === STATE.ACTIVE ? 'block' : 'none',
            objectFit: 'contain',
          }}
          aria-label="Live camera preview"
        />
        {/* Live bounding-box overlay */}
        {camState === STATE.ACTIVE && (
          <canvas
            ref={liveCanvasRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
            aria-hidden="true"
          />
        )}
        {/* Hidden canvas for frame capture */}
        <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />
      </div>

      {camState === STATE.ACTIVE && (
        <p style={{ fontSize: '12px', color: '#6b7280', marginTop: '6px' }}>
          {autoDetecting
            ? 'Auto-detecting\u2026 Plates are sent for recognition automatically.'
            : 'Live preview \u00b7 Click Capture Frame to detect a plate in the current frame.'}
        </p>
      )}
    </div>
  )
}
