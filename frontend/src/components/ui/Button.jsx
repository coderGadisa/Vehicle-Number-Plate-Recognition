/**
 * Button — primary / secondary / ghost / danger variants.
 */
import { useState } from 'react'

export default function Button({
  children, onClick, type = 'button', variant = 'primary',
  size = 'md', disabled = false, fullWidth = false,
  leftIcon, rightIcon, style = {}, ...props
}) {
  const [hovered, setHovered] = useState(false)

  const base = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    gap: '6px', borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-sans)',
    fontWeight: '600', cursor: disabled ? 'not-allowed' : 'pointer',
    border: 'none', transition: 'all 0.15s ease',
    width: fullWidth ? '100%' : undefined,
    opacity: disabled ? 0.5 : 1,
  }

  const sizes = {
    sm: { fontSize: '12px', padding: '5px 12px' },
    md: { fontSize: '14px', padding: '8px 16px' },
    lg: { fontSize: '15px', padding: '10px 20px' },
  }

  const variants = {
    primary: {
      background: hovered && !disabled ? '#2563eb' : 'var(--color-accent-primary)',
      color: '#fff',
    },
    secondary: {
      background: hovered && !disabled ? 'var(--color-surface-elevated)' : 'var(--color-surface)',
      color: 'var(--color-text-primary)',
      border: '1px solid var(--color-border)',
    },
    ghost: {
      background: hovered && !disabled ? 'rgba(255,255,255,0.05)' : 'transparent',
      color: 'var(--color-text-muted)',
    },
    danger: {
      background: hovered && !disabled ? '#dc2626' : 'var(--color-error)',
      color: '#fff',
    },
    teal: {
      background: hovered && !disabled ? '#0d9488' : 'var(--color-teal)',
      color: '#fff',
    },
  }

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{...base, ...sizes[size] || sizes.md, ...variants[variant] || variants.primary, ...style}}
      {...props}
    >
      {leftIcon && <span style={{display: 'flex', alignItems: 'center'}}>{leftIcon}</span>}
      {children}
      {rightIcon && <span style={{display: 'flex', alignItems: 'center'}}>{rightIcon}</span>}
    </button>
  )
}
