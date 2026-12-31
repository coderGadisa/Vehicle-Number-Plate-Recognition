/**
 * PlateCard — Phase 16.8
 *
 * Status values emitted by the backend (detector.py):
 *   recognized           — text matches a supported plate format
 *                          (ethiopian_standard, ethiopian_diplomatic,
 *                           or generic_alphanumeric)
 *   invalid_format       — text is readable but does not match any
 *                          supported plate pattern
 *   unreadable_text      — OCR produced no usable text
 *
 * Legacy status values (may appear in older database records):
 *   recognized_other_format — treated the same as recognized
 */

const STATUS_STYLES = {
  recognized: { background: 'rgba(16,185,129,0.15)', color: 'var(--color-success)', label: 'Recognized' },
  recognized_other_format: { background: 'rgba(16,185,129,0.15)', color: 'var(--color-success)', label: 'Recognized' },   // legacy — same display as recognized
  invalid_format: { background: 'rgba(239,68,68,0.15)', color: 'var(--color-error)', label: 'Not a Valid Plate' },
  unreadable_text: { background: 'rgba(245,158,11,0.15)', color: 'var(--color-warning)', label: 'Unreadable' },
}

// Formats that count as a successful recognition
const RECOGNIZED_STATUSES = new Set(['recognized', 'recognized_other_format'])

function pct(v) {
  if (v == null) return '—'
  return `${(v * 100).toFixed(1)} %`
}

export default function PlateCard({ plate }) {
  const { text, ocr_conf, det_conf, format_valid, box_norm, box_px, status,
    detection_confidence_advisory } = plate
  const style = STATUS_STYLES[status] || { background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)', label: status }
  const isRecognized = RECOGNIZED_STATUSES.has(status)

  return (
    <div style={{
      border: '1px solid var(--color-border)', borderRadius: '8px', padding: '16px',
      background: 'var(--color-surface)', marginBottom: '12px', fontSize: '14px',
    }}>
      {/* Status badge */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <span style={{
          display: 'inline-block', padding: '3px 10px', borderRadius: '999px',
          background: style.background, color: style.color, fontWeight: '600', fontSize: '12px',
        }}>
          {style.label}
        </span>
        {/* Format subtitle — shown when recognised */}
        {isRecognized && plate.plate_format && plate.plate_format !== 'unknown' && (
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
            {plate.plate_format === 'ethiopian_standard' && '✓ Ethiopian AA 00000'}
            {plate.plate_format === 'ethiopian_diplomatic' && '✓ Ethiopian diplomatic'}
            {plate.plate_format === 'generic_alphanumeric' && '✓ Alphanumeric (international)'}
          </span>
        )}
        {/* Fallback for old records that only carry format_valid */}
        {isRecognized && !plate.plate_format && format_valid && (
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>✓ Plate format valid</span>
        )}
      </div>

      {/* Plate text — prominent when recognised, muted otherwise */}
      <p style={{
        fontFamily: 'monospace',
        fontSize: isRecognized ? '28px' : '18px',
        fontWeight: '700',
        letterSpacing: '3px',
        color: isRecognized ? 'var(--color-accent-primary)' : 'var(--color-text-muted)',
        margin: '0 0 12px',
      }}>
        {text || <span style={{ fontStyle: 'italic', fontSize: '14px' }}>(no text returned)</span>}
      </p>

      {/* Confidence grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px' }}>
        <div>
          <span style={{ color: 'var(--color-text-muted)' }}>OCR confidence</span>
          <span style={{ float: 'right', fontWeight: '600' }}>{pct(ocr_conf)}</span>
        </div>
        <div>
          <span style={{ color: 'var(--color-text-muted)' }}>Detection confidence</span>
          <span style={{ float: 'right', fontWeight: '600' }}>{pct(det_conf)}</span>
        </div>
      </div>

      {/* Detection confidence advisory */}
      {detection_confidence_advisory === true && (
        <div style={{
          background: 'rgba(239,68,68,0.1)', border: '1px solid var(--color-error)', borderRadius: '6px',
          padding: '7px 12px', fontSize: '12px', color: 'var(--color-error)', marginTop: '10px',
        }}>
          ⚠ Detection confidence is unusually low. This image may be outside the
          training distribution. The result may not be reliable.
        </div>
      )}

      {/* Bounding boxes (informational) */}
      <details style={{ marginTop: '12px' }}>
        <summary style={{ cursor: 'pointer', color: 'var(--color-text-muted)', fontSize: '12px', userSelect: 'none' }}>
          Bounding box details
        </summary>
        <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--color-text-primary)', lineHeight: '1.8' }}>
          {box_norm && (
            <p>
              Normalised (cx,cy,w,h): {box_norm.map(v => v.toFixed(4)).join(', ')}
            </p>
          )}
          {box_px && (
            <p>
              Pixel (x0,y0,x1,y1): {box_px.join(', ')} px
            </p>
          )}
        </div>
      </details>
    </div>
  )
}
