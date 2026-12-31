/**
 * AppShell — root layout wrapper: Sidebar + TopBar + main content.
 */
import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import api from '../../services/api.js'
import Sidebar from './Sidebar.jsx'
import TopBar from './TopBar.jsx'

export default function AppShell() {
  const [aiStatus, setAiStatus] = useState('loading')

  useEffect(() => {
    let cancelled = false
    async function checkAi() {
      try {
        await api.get('/health/ai', { timeout: 5000 })
        if (!cancelled) setAiStatus('online')
      } catch {
        if (!cancelled) setAiStatus('offline')
      }
    }
    checkAi()
    // Re-check every 60 seconds
    const id = setInterval(checkAi, 60000)
    return () => { cancelled = true; clearInterval(id) }
  }, [])

  return (
    <div style={{display: 'flex', minHeight: '100vh', background: 'var(--color-bg)'}}>
      <Sidebar />
      <div style={{flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0}}>
        <TopBar aiStatus={aiStatus} />
        <main
          style={{flex: 1, padding: '24px',
            overflowY: 'auto',}}
          id="main-content"
        >
          <Outlet context={{aiStatus}} />
        </main>
      </div>
    </div>
  )
}
