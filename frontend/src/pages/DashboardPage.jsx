import { Camera, CheckCircle, TrendingUp, Upload, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import StatusDot from '../components/ui/StatusDot.jsx'
import { getDetectionStats, getDetections } from '../services/detectionApi.js'

function StatCard({ icon: Icon, label, value, color = 'var(--color-accent-primary)' }) {
  return (
    <div style={{
      background: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius-xl)',
      padding: '20px',
      display: 'flex', alignItems: 'flex-start', gap: '14px',
    }}>
      <div style={{
        width: '40px', height: '40px', borderRadius: 'var(--radius-lg)',
        background: `${color}20`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
      }}>
        <Icon size={20} color={color} />
      </div>
      <div>
        <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--color-text-primary)', lineHeight: '1.2' }}>{value}</div>
        <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginTop: '2px' }}>{label}</div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { aiStatus } = useOutletContext()
  const [gatewayStatus] = useState('online')

  const [stats, setStats] = useState(null)
  const [recentDetections, setRecentDetections] = useState([])
  const [loadingStats, setLoadingStats] = useState(true)
  const [statsError, setStatsError] = useState(null)

  useEffect(() => {
    setLoadingStats(true)
    setStatsError(null)
    Promise.allSettled([
      getDetectionStats(),
      getDetections({ limit: 5 }),
    ]).then(([statsRes, detectionsRes]) => {
      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value)
      } else {
        setStatsError('Could not load statistics.')
      }
      if (detectionsRes.status === 'fulfilled') {
        const data = detectionsRes.value
        setRecentDetections(Array.isArray(data?.records) ? data.records : [])
      }
      setLoadingStats(false)
    })
  }, [])

  const totalValue = stats ? (stats.total ?? '—') : '—'
  const recognizedValue = stats ? (stats.recognized ?? '—') : '—'
  const unrecognizedValue = stats ? (stats.unrecognized ?? '—') : '—'
  const successRateValue = stats
    ? (stats.success_rate != null ? `${(stats.success_rate * 100).toFixed(1)}%` : '—')
    : '—'

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      {/* Welcome card */}
      <div style={{
        background: 'linear-gradient(135deg, #1e3a5f 0%, #1e293b 100%)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        padding: '28px 32px',
        marginBottom: '24px',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <div style={{
          position: 'absolute', top: '-20px', right: '-20px',
          width: '120px', height: '120px',
          background: 'rgba(59,130,246,0.1)',
          borderRadius: '50%',
        }} />
        <h2 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '6px' }}>
          Vehicle Number Plate Recognition
        </h2>
        <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginBottom: '20px', maxWidth: '500px' }}>
          AI-powered plate detection and OCR. YOLOv8n detector at conf=0.45 · EasyOCR recognition · Ethiopian plates.
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Button leftIcon={<Camera size={15} />} onClick={() => navigate('/camera')}>
            Open Camera
          </Button>
          <Button variant="secondary" leftIcon={<Upload size={15} />} onClick={() => navigate('/upload')}>
            Upload Image
          </Button>
        </div>
      </div>

      {/* Stats grid */}
      {loadingStats ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0', marginBottom: '24px' }}>
          <Spinner size={32} />
        </div>
      ) : (
        <>
          {statsError && (
            <p style={{ fontSize: '13px', color: 'var(--color-error)', marginBottom: '12px' }}>{statsError}</p>
          )}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '14px',
            marginBottom: '24px',
          }}>
            <StatCard icon={Zap} label="Total Detections" value={totalValue} color="var(--color-accent-primary)" />
            <StatCard icon={CheckCircle} label="Recognized" value={recognizedValue} color="var(--color-success)" />
            <StatCard icon={Upload} label="Unrecognized" value={unrecognizedValue} color="var(--color-warning)" />
            <StatCard icon={TrendingUp} label="Success Rate" value={successRateValue} color="var(--color-teal)" />
          </div>
        </>
      )}

      {/* System status */}
      <Card title="System Status" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500' }}>Express Gateway</div>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>Vite proxy → localhost:3001</div>
            </div>
            <StatusDot status={gatewayStatus} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500' }}>FastAPI AI Service</div>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>YOLOv8n + EasyOCR</div>
            </div>
            <StatusDot status={aiStatus} />
          </div>
        </div>
      </Card>

      {/* Recent detections */}
      <Card
        title="Recent Activity"
        description={
          loadingStats
            ? 'Loading…'
            : stats?.total === 0
              ? 'No detections yet.'
              : `Last ${Math.min(recentDetections.length, 5)} detections`
        }
      >
        {loadingStats ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
            <Spinner />
          </div>
        ) : stats?.total === 0 || recentDetections.length === 0 ? (
          <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', textAlign: 'center', padding: '24px 0' }}>
            No detections yet. Use the camera or upload an image to get started.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {recentDetections.slice(0, 5).map(r => (
              <div key={r.id} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '15px', fontFamily: 'var(--font-mono)', fontWeight: '700', color: 'var(--color-accent-primary)' }}>
                    {r.plate_text || <span style={{ fontStyle: 'italic', fontSize: '13px', fontFamily: 'var(--font-sans)', color: 'var(--color-text-muted)' }}>No plate</span>}
                  </span>
                  <span style={{ fontSize: '11px', background: r.source === 'camera' ? 'rgba(20,184,166,0.15)' : 'rgba(59,130,246,0.15)', color: r.source === 'camera' ? 'var(--color-teal)' : 'var(--color-accent-primary)', padding: '2px 7px', borderRadius: 'var(--radius-sm)' }}>
                    {r.source}
                  </span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--color-text-subtle)' }}>
                  {r.created_at ? new Date(r.created_at).toLocaleTimeString() : '—'}
                </span>
              </div>
            ))}
            <button onClick={() => navigate('/history')} style={{ background: 'none', border: 'none', color: 'var(--color-accent-primary)', fontSize: '13px', cursor: 'pointer', textAlign: 'left', padding: '4px 0' }}>
              View full history →
            </button>
          </div>
        )}
      </Card>
    </div>
  )
}
