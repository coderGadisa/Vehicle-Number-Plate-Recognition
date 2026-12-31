/**
 * TopBar — page title bar shown at the top of the main content area.
 */
import { useLocation } from 'react-router-dom'
import StatusDot from '../ui/StatusDot.jsx'

const PAGE_TITLES = {
  '/':         { title: 'Dashboard',       desc: 'Overview and system status' },
  '/dashboard':{ title: 'Dashboard',       desc: 'Overview and system status' },
  '/camera':   { title: 'Live Camera',     desc: 'Real-time plate detection from camera feed' },
  '/upload':   { title: 'Image Upload',    desc: 'Detect plates from uploaded images' },
  '/history':  { title: 'History',         desc: 'Session detection records' },
  '/registry': { title: 'Vehicle Registry',desc: 'Coming soon in Phase 15' },
  '/about':    { title: 'About',           desc: 'Project overview and technology stack' },
}

export default function TopBar({ aiStatus }) {
  const { pathname } = useLocation()
  const page = PAGE_TITLES[pathname] || { title: 'VNPR', desc: '' }

  return (
    <header style={{height: '56px', flexShrink: 0,
      background: 'var(--color-surface)',
      borderBottom: '1px solid var(--color-border)',
      display: 'flex', alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px',}}>
      <div>
        <h1 style={{fontSize: '16px', fontWeight: '700', margin: 0, lineHeight: '1.2'}}>
          {page.title}
        </h1>
        {page.desc && (
          <p style={{fontSize: '12px', color: 'var(--color-text-muted)', margin: 0}}>{page.desc}</p>
        )}
      </div>

      <div style={{display: 'flex', alignItems: 'center', gap: '16px'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-text-muted)'}}>
          <span>AI Service:</span>
          <StatusDot status={aiStatus} showLabel={true} />
        </div>
      </div>
    </header>
  )
}
