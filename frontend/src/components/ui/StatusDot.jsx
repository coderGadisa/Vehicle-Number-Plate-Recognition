/**
 * StatusDot — online/offline/loading indicator.
 * status: 'online' | 'offline' | 'loading' | 'unknown'
 */
export default function StatusDot({ status = 'unknown', label, showLabel = true }) {
  const colors = {
    online:  '#10b981',
    offline: '#ef4444',
    loading: '#f59e0b',
    unknown: '#94a3b8',
  }
  const color = colors[status] || colors.unknown
  const labels = { online: 'Online', offline: 'Offline', loading: 'Checking…', unknown: 'Unknown' }
  const displayLabel = label || labels[status]

  return (
    <span style={{display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
      <span style={{display: 'inline-block', width: '8px', height: '8px',
        borderRadius: '50%', background: color, flexShrink: 0,
        boxShadow: status === 'online' ? `0 0 0 2px rgba(16,185,129,0.2)` : undefined,
        animation: status === 'loading' ? 'pulse 1.5s ease-in-out infinite' : undefined,}} />
      {showLabel && (
        <span style={{fontSize: '13px', color: 'var(--color-text-muted)'}}>{displayLabel}</span>
      )}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </span>
  )
}
