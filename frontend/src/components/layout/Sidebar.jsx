/**
 * Sidebar — left navigation panel.
 * Collapsible on mobile. Desktop: always visible.
 */
import { Camera, Car, History, Info, LayoutDashboard, Menu, Upload, X } from 'lucide-react'
import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import Badge from '../ui/Badge.jsx'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/camera', label: 'Live Camera', icon: Camera },
  { to: '/upload', label: 'Image Upload', icon: Upload },
  { to: '/history', label: 'History', icon: History },
  { to: '/registry', label: 'Vehicle Registry', icon: Car, badge: 'Soon' },
  { to: '/about', label: 'About', icon: Info },
]

export default function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false)

  const navLinkStyle = ({ isActive }) => ({
    display: 'flex', alignItems: 'center', gap: '10px',
    padding: '9px 14px', borderRadius: 'var(--radius-lg)',
    fontSize: '14px', fontWeight: '500',
    color: isActive ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
    background: isActive ? 'var(--color-surface-elevated)' : 'transparent',
    textDecoration: 'none',
    transition: 'all 0.15s ease',
    marginBottom: '2px',
  })

  const SidebarContent = () => (
    <nav style={{ padding: '8px' }} aria-label="Main navigation">
      {/* Logo area */}
      <div style={{
        padding: '12px 14px 20px',
        borderBottom: '1px solid var(--color-border)',
        marginBottom: '12px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '32px', height: '32px', borderRadius: 'var(--radius-md)',
            background: 'var(--color-accent-primary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            <Car size={18} color="#fff" />
          </div>
          <div>
            <div style={{ fontSize: '14px', fontWeight: '700', color: 'var(--color-text-primary)', lineHeight: '1.2' }}>VNPR</div>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Plate Recognition</div>
          </div>
        </div>
      </div>

      {/* Nav links */}
      {NAV_ITEMS.map(({ to, label, icon: Icon, badge }) => (
        <NavLink key={to} to={to} end={to === '/'} style={navLinkStyle} onClick={() => setMobileOpen(false)}>
          <Icon size={16} />
          <span style={{ flex: 1 }}>{label}</span>
          {badge && <Badge variant="neutral">{badge}</Badge>}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside style={{
        width: '220px', flexShrink: 0,
        background: 'var(--color-surface)',
        borderRight: '1px solid var(--color-border)',
        display: 'flex', flexDirection: 'column',
        height: '100vh', position: 'sticky', top: 0,
        overflowY: 'auto',
      }}
        className="sidebar-desktop"
      >
        <SidebarContent />
      </aside>

      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileOpen(v => !v)}
        style={{
          position: 'fixed', top: '12px', left: '12px', zIndex: 200,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-md)',
          padding: '8px', cursor: 'pointer',
          color: 'var(--color-text-primary)',
          display: 'none',
        }}
        className="sidebar-hamburger"
        aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={mobileOpen}
      >
        {mobileOpen ? <X size={18} /> : <Menu size={18} />}
      </button>

      {/* Mobile overlay + drawer */}
      {mobileOpen && (
        <>
          <div
            onClick={() => setMobileOpen(false)}
            style={{
              position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
              zIndex: 150,
            }}
            className="sidebar-overlay"
          />
          <aside style={{
            position: 'fixed', top: 0, left: 0, bottom: 0, width: '240px',
            zIndex: 160, background: 'var(--color-surface)',
            borderRight: '1px solid var(--color-border)',
            overflowY: 'auto',
          }}
            className="sidebar-mobile"
          >
            <SidebarContent />
          </aside>
        </>
      )}
    </>
  )
}
