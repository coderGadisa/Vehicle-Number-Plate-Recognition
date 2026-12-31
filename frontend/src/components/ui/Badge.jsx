/**
 * Badge — status pill.
 * variant: 'success' | 'warning' | 'error' | 'info' | 'neutral'
 */
export default function Badge({ children, variant = 'neutral', className = '' }) {
  const styles = {
    success: { background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)' },
    warning: { background: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)' },
    error:   { background: 'rgba(239,68,68,0.15)',  color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' },
    info:    { background: 'rgba(59,130,246,0.15)', color: '#3b82f6', border: '1px solid rgba(59,130,246,0.3)' },
    neutral: { background: 'rgba(148,163,184,0.1)', color: '#94a3b8', border: '1px solid rgba(148,163,184,0.2)' },
    teal:    { background: 'rgba(20,184,166,0.15)', color: '#14b8a6', border: '1px solid rgba(20,184,166,0.3)' },
  }
  const s = styles[variant] || styles.neutral
  return (
    <span
      className={className}
      style={{display: 'inline-flex', alignItems: 'center', gap: '4px',
        padding: '2px 8px', borderRadius: '4px', fontSize: '12px',
        fontWeight: '600', letterSpacing: '0.02em', whiteSpace: 'nowrap',
        ...s,}}
    >
      {children}
    </span>
  )
}
