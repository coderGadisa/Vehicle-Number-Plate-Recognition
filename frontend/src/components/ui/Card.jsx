/**
 * Card — dark surface card with optional header.
 * Props: title, description, headerAction (node), noPadding, style
 */
export default function Card({ children, title, description, headerAction, noPadding = false, style = {} }) {
  return (
    <div style={{background: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius-xl)',
      boxShadow: 'var(--shadow-card)',
      overflow: 'hidden',
      ...style,}}>
      {(title || headerAction) && (
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--color-border)',}}>
          <div>
            {title && (
              <h3 style={{fontSize: '15px', fontWeight: '600', color: 'var(--color-text-primary)', margin: 0}}>
                {title}
              </h3>
            )}
            {description && (
              <p style={{fontSize: '13px', color: 'var(--color-text-muted)', marginTop: '2px'}}>
                {description}
              </p>
            )}
          </div>
          {headerAction && <div>{headerAction}</div>}
        </div>
      )}
      <div style={noPadding ? {} : { padding: '20px' }}>
        {children}
      </div>
    </div>
  )
}
