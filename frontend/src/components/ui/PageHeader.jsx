/**
 * PageHeader — page title + description block.
 */
export default function PageHeader({ title, description, action }) {
  return (
    <div style={{display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
      flexWrap: 'wrap', gap: '12px', marginBottom: '24px',}}>
      <div>
        <h1 style={{fontSize: '22px', fontWeight: '700',
          color: 'var(--color-text-primary)', margin: 0, lineHeight: '1.3',}}>
          {title}
        </h1>
        {description && (
          <p style={{fontSize: '14px', color: 'var(--color-text-muted)',
            marginTop: '4px', lineHeight: '1.5',}}>
            {description}
          </p>
        )}
      </div>
      {action && <div style={{flexShrink: 0}}>{action}</div>}
    </div>
  )
}
