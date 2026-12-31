/**
 * EmptyState — icon + heading + message + optional CTA.
 */
export default function EmptyState({ icon, title, message, action }) {
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '48px 24px', textAlign: 'center',}}>
      {icon && (
        <div style={{marginBottom: '16px', color: 'var(--color-text-subtle)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',}}>
          {icon}
        </div>
      )}
      <h3 style={{fontSize: '16px', fontWeight: '600',
        color: 'var(--color-text-primary)', margin: '0 0 8px',}}>
        {title}
      </h3>
      {message && (
        <p style={{fontSize: '14px', color: 'var(--color-text-muted)',
          maxWidth: '320px', lineHeight: '1.6',}}>
          {message}
        </p>
      )}
      {action && (
        <div style={{marginTop: '20px'}}>{action}</div>
      )}
    </div>
  )
}
