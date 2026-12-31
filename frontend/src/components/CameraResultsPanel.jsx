/**
 * CameraResultsPanel — Phase 14 camera detection result display.
 *
 * Shows:
 *   - The captured frame with a bounding box overlay drawn on a canvas.
 *   - Plate text, detection confidence, OCR confidence.
 *   - Processing latency.
 *   - Appropriate messages when no plate is detected.
 *
 * The overlay is only drawn when the box coordinates come from the same
 * capture as the displayed frame (enforced by the frameUrl prop being set
 * at the same time as the result).
 *
 * Props:
 *   frameUrl  — object URL of the captured frame Blob (or null)
 *   result    — FastAPI response object (or null)
 *   error     — { code, message } (or null)
 *   loading   — boolean; true while inference is in flight
 */
import { useEffect, useRef } from 'react'

const STATUS_STYLES = {
  recognized: { bg: 'rgba(16,185,129,0.15)', text: 'var(--color-success)', label: 'Recognized' },
  unreadable_text: { bg: 'rgba(245,158,11,0.15)', text: 'var(--color-warning)', label: 'Unreadable' },
  invalid_format: { bg: 'rgba(239,68,68,0.15)', text: 'var(--color-error)', label: 'Invalid format' },
  no_detection: { bg: 'var(--color-surface-elevated)', text: 'var(--color-text-primary)', label: 'No plate detected' },
}

function pct(v) { return v == null ? '—' : `${(v * 100).toFixed(1)} %` }

export default function CameraResultsPanel({ frameUrl, result, error, loading }) {
  const canvasRef = useRef(null)

  // Draw bounding box overlay onto the canvas whenever frame + result change.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    if (!frameUrl) {
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      return
    }

    const img = new Image()
    img.onload = () => {
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)

      // Draw bounding box if the result has a detected plate with box_norm.
      const plate = result?.plates?.[0]
      if (plate?.box_norm) {
        const [cx, cy, bw, bh] = plate.box_norm
        const iw = img.naturalWidth
        const ih = img.naturalHeight
        const x0 = (cx - bw / 2) * iw
        const y0 = (cy - bh / 2) * ih
        const pw = bw * iw
        const ph = bh * ih

        // Outer border (dark, for contrast on any background)
        ctx.lineWidth = 4
        ctx.strokeStyle = '#000'
        ctx.strokeRect(x0 - 1, y0 - 1, pw + 2, ph + 2)
        // Coloured inner border
        ctx.lineWidth = 3
        ctx.strokeStyle = plate.status === 'recognized' ? '#10b981' : '#f59e0b'
        ctx.strokeRect(x0, y0, pw, ph)

        // Label background
        const label = plate.text || plate.status
        ctx.font = `bold ${Math.max(14, Math.round(iw / 30))}px monospace`
        const textWidth = ctx.measureText(label).width
        const labelH = Math.max(20, Math.round(iw / 20))
        ctx.fillStyle = plate.status === 'recognized' ? '#10b981' : '#f59e0b'
        ctx.fillRect(x0, y0 - labelH - 2, textWidth + 10, labelH + 2)
        ctx.fillStyle = '#fff'
        ctx.fillText(label, x0 + 5, y0 - 5)
      }
    }
    img.src = frameUrl
  }, [frameUrl, result])

  // ── Layout ────────────────────────────────────────────────────────────────
  if (!frameUrl && !loading && !error) {
    return (
      <p style={{ color: 'var(--color-text-subtle)', fontSize: '14px', textAlign: 'center', padding: '24px 0' }}>
        No frame captured yet. Use the camera controls above to capture a frame.
      </p>
    )
  }

  const plate = result?.plates?.[0]
  const statusKey = result?.status === 'no_detection' ? 'no_detection' : (plate?.status ?? null)
  const statusStyle = STATUS_STYLES[statusKey] ?? STATUS_STYLES['no_detection']

  return (
    <div>
      {/* Annotated frame */}
      {(frameUrl || loading) && (
        <div style={{ position: 'relative', marginBottom: '14px', borderRadius: '8px', overflow: 'hidden', background: '#000' }}>
          <canvas
            ref={canvasRef}
            style={{ width: '100%', display: 'block', maxHeight: '400px', objectFit: 'contain' }}
            aria-label="Captured frame with detection overlay"
          />
          {loading && (
            <div style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
              justifyContent: 'center', background: 'rgba(0,0,0,0.45)',
            }}>
              <span style={{ color: '#fff', fontSize: '15px', fontWeight: '600' }}>Analysing…</span>
            </div>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--color-error)', borderRadius: '8px', padding: '12px 16px', marginBottom: '10px' }}>
          <p style={{ fontWeight: '600', color: 'var(--color-error)', marginBottom: '4px' }}>Detection error</p>
          <p style={{ fontSize: '14px', color: 'var(--color-error)' }}>{error.message || 'An unexpected error occurred.'}</p>
          {error.code && <p style={{ fontSize: '12px', color: 'var(--color-text-subtle)', marginTop: '4px' }}>Code: {error.code}</p>}
        </div>
      )}

      {/* Result */}
      {result && !loading && (
        <div>
          {/* Status badge + plate text */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <span style={{
              display: 'inline-block', padding: '3px 12px', borderRadius: '999px',
              background: statusStyle.bg, color: statusStyle.text,
              fontWeight: '600', fontSize: '13px',
            }}>
              {statusStyle.label}
            </span>
            {plate?.text && (
              <span style={{
                fontFamily: 'monospace', fontSize: '26px', fontWeight: '700',
                letterSpacing: '3px', color: 'var(--color-accent-primary)',
              }}>
                {plate.text}
              </span>
            )}
            {result.status === 'no_detection' && (
              <span style={{ fontSize: '14px', color: 'var(--color-text-muted)' }}>No number plate was found in this frame.</span>
            )}
          </div>

          {/* Confidence + timing grid */}
          {plate && (
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px',
              fontSize: '13px', background: 'var(--color-bg)', border: '1px solid var(--color-border)',
              borderRadius: '8px', padding: '10px 14px', marginBottom: '10px',
            }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Detection conf</span>
                <span style={{ float: 'right', fontWeight: '600' }}>{pct(plate.det_conf)}</span>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>OCR conf</span>
                <span style={{ float: 'right', fontWeight: '600' }}>{pct(plate.ocr_conf)}</span>
              </div>
              {result.timing_ms && (
                <>
                  <div>
                    <span style={{ color: 'var(--color-text-muted)' }}>Detect time</span>
                    <span style={{ float: 'right', fontWeight: '600' }}>{result.timing_ms.detect?.toFixed(1)} ms</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--color-text-muted)' }}>Total time</span>
                    <span style={{ float: 'right', fontWeight: '600' }}>{result.timing_ms.total?.toFixed(1)} ms</span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Detection advisory */}
          {plate?.detection_confidence_advisory === true && (
            <div style={{
              background: 'rgba(239,68,68,0.1)', border: '1px solid var(--color-error)', borderRadius: '6px',
              padding: '7px 12px', fontSize: '12px', color: 'var(--color-error)',
            }}>
              ⚠ Detection confidence is low. This frame may be outside the training distribution.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
