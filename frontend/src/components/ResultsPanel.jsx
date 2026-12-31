import PlateCard from './PlateCard.jsx'

function TimingRow({ label, ms }) {
  if (ms == null) return null
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '3px 0', borderBottom: '1px solid var(--color-border-subtle)' }}>
      <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
      <span style={{ fontWeight: '500' }}>{ms.toFixed(1)} ms</span>
    </div>
  )
}

export default function ResultsPanel({ result, error }) {
  if (error) {
    return (
      <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--color-error)', borderRadius: '8px', padding: '16px' }}>
        <p style={{ fontWeight: '600', color: 'var(--color-error)', marginBottom: '4px' }}>Error</p>
        <p style={{ fontSize: '14px', color: 'var(--color-error)' }}>
          {typeof error === 'string' ? error : (error.message || 'An unexpected error occurred.')}
        </p>
        {error.code && (
          <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '4px' }}>Code: {error.code}</p>
        )}
      </div>
    )
  }

  if (!result) return null

  const { status, plates = [], timing_ms } = result

  return (
    <div>
      {/* Status headline */}
      <p style={{ fontWeight: '600', fontSize: '16px', marginBottom: '12px', color: 'var(--color-text-primary)' }}>
        {status === 'no_detection'
          ? 'No number plate detected in this image.'
          : `${plates.length} plate${plates.length !== 1 ? 's' : ''} detected`}
      </p>

      {/* Per-plate cards */}
      {plates.length > 0 && plates.map((plate, i) => (
        <PlateCard key={i} plate={plate} />
      ))}

      {/* Timing summary */}
      {timing_ms && (
        <div style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
          <p style={{ fontWeight: '600', fontSize: '13px', marginBottom: '6px', color: 'var(--color-text-primary)' }}>Processing times</p>
          <TimingRow label="Detection" ms={timing_ms.detect} />
          <TimingRow label="Preprocessing" ms={timing_ms.prep} />
          <TimingRow label="OCR" ms={timing_ms.ocr} />
          <TimingRow label="Total" ms={timing_ms.total} />
        </div>
      )}
    </div>
  )
}
