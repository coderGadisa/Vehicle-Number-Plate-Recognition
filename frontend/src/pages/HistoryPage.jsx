import { History, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { clearDetections, deleteDetection, getDetections } from '../services/detectionApi.js'

const STATUS_VARIANT = {
  recognized: 'success',
  unreadable_text: 'warning',
  invalid_format: 'error',
  no_detection: 'neutral',
  unknown: 'neutral',
}

const STATUS_LABEL = {
  recognized: 'Recognized',
  unreadable_text: 'Unreadable',
  invalid_format: 'Invalid format',
  no_detection: 'No detection',
  unknown: 'Unknown',
}

function pct(v) { return v == null ? '—' : `${(v * 100).toFixed(1)}%` }

const inputStyle = {
  background: 'var(--color-input-bg)',
  border: '1px solid var(--color-input-border)',
  borderRadius: 'var(--radius-md)',
  color: 'var(--color-text-primary)',
  padding: '7px 10px',
  fontSize: '13px',
  outline: 'none',
}

export default function HistoryPage() {
  const navigate = useNavigate()

  const [records, setRecords] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterSource, setFilterSource] = useState('')
  const [sort, setSort] = useState('newest')
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)

  const searchTimer = useRef(null)
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(searchTimer.current)
  }, [search])

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, filterStatus, filterSource, sort])

  useEffect(() => {
    setLoading(true)
    setError(null)
    getDetections({
      page,
      limit: 20,
      search: debouncedSearch || undefined,
      status: filterStatus || undefined,
      source: filterSource || undefined,
      sort: sort === 'newest' ? 'newest' : 'oldest',
    })
      .then(data => {
        setRecords(Array.isArray(data?.records) ? data.records : [])
        setTotal(data?.total ?? 0)
        setTotalPages(data?.totalPages ?? 1)
        setLoading(false)
      })
      .catch(err => {
        setError(err?.message || 'Failed to load detections.')
        setLoading(false)
      })
  }, [page, debouncedSearch, filterStatus, filterSource, sort])

  async function handleDelete(id) {
    try {
      await deleteDetection(id)
      setDeleteConfirmId(null)
      // Refresh current page
      setPage(p => p)
      // Force re-fetch by toggling loading
      setLoading(true)
      getDetections({
        page,
        limit: 20,
        search: debouncedSearch || undefined,
        status: filterStatus || undefined,
        source: filterSource || undefined,
        sort: sort === 'newest' ? 'newest' : 'oldest',
      }).then(data => {
        setRecords(Array.isArray(data?.records) ? data.records : [])
        setTotal(data?.total ?? 0)
        setTotalPages(data?.totalPages ?? 1)
        setLoading(false)
      }).catch(err => {
        setError(err?.message || 'Failed to load detections.')
        setLoading(false)
      })
    } catch (err) {
      setError(err?.message || 'Failed to delete detection.')
    }
  }

  async function handleClearAll() {
    if (!window.confirm('Delete all detection records? This cannot be undone.')) return
    try {
      await clearDetections()
      setPage(1)
      setRecords([])
      setTotal(0)
      setTotalPages(1)
    } catch (err) {
      setError(err?.message || 'Failed to clear detections.')
    }
  }

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <Card
        title="Detection History"
        description="Persistent records from all sessions"
        headerAction={
          <Button variant="ghost" size="sm" leftIcon={<Trash2 size={13} />} onClick={handleClearAll}>
            Clear All
          </Button>
        }
        noPadding
      >
        {/* Toolbar */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', padding: '14px 16px', borderBottom: '1px solid var(--color-border)' }}>
          <input
            type="search"
            placeholder="Search plate text…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...inputStyle, flex: '1 1 180px', minWidth: '140px' }}
          />
          <select value={filterSource} onChange={e => setFilterSource(e.target.value)} style={inputStyle}>
            <option value="">All sources</option>
            <option value="upload">Upload</option>
            <option value="camera">Camera</option>
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={inputStyle}>
            <option value="">All statuses</option>
            <option value="recognized">Recognized</option>
            <option value="unreadable_text">Unreadable</option>
            <option value="invalid_format">Invalid format</option>
            <option value="no_detection">No detection</option>
          </select>
          <select value={sort} onChange={e => setSort(e.target.value)} style={inputStyle}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>

        {/* Content */}
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
            <Spinner size={32} />
          </div>
        ) : error ? (
          <p style={{ color: 'var(--color-error)', fontSize: '14px', padding: '24px 16px' }}>{error}</p>
        ) : records.length === 0 ? (
          <EmptyState
            icon={<History size={48} />}
            title="No detections found"
            message="No detection records match your current filters, or no detections have been saved yet."
            action={
              <div style={{ display: 'flex', gap: '10px' }}>
                <Button onClick={() => navigate('/camera')}>Open Camera</Button>
                <Button variant="secondary" onClick={() => navigate('/upload')}>Upload Image</Button>
              </div>
            }
          />
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                    {['Time', 'Source', 'Plate Text', 'Det Conf', 'OCR Conf', 'Total ms', 'Status', 'Actions'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', color: 'var(--color-text-muted)', fontWeight: '600', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {records.map((r, i) => (
                    deleteConfirmId === r.id ? (
                      <tr key={r.id} style={{ background: 'rgba(239,68,68,0.07)', borderBottom: '1px solid var(--color-border-subtle)' }}>
                        <td colSpan={7} style={{ padding: '10px 16px', color: 'var(--color-text-primary)', fontSize: '13px' }}>
                          Delete this record? This cannot be undone.
                        </td>
                        <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                          <button onClick={() => handleDelete(r.id)} style={{ background: 'var(--color-error)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontSize: '12px', marginRight: '6px' }}>Confirm</button>
                          <button onClick={() => setDeleteConfirmId(null)} style={{ background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)', border: 'none', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontSize: '12px' }}>Cancel</button>
                        </td>
                      </tr>
                    ) : (
                      <tr key={r.id} style={{ borderBottom: i < records.length - 1 ? '1px solid var(--color-border-subtle)' : 'none', transition: 'background 0.1s' }}>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                          {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                        </td>
                        <td style={{ padding: '10px 16px' }}>
                          <Badge variant={r.source === 'camera' ? 'teal' : 'info'}>{r.source}</Badge>
                        </td>
                        <td style={{ padding: '10px 16px', fontFamily: 'var(--font-mono)', fontWeight: '700', fontSize: '15px', color: 'var(--color-text-primary)', letterSpacing: '1px' }}>
                          {r.plate_text || <span style={{ fontFamily: 'var(--font-sans)', fontStyle: 'italic', fontWeight: '400', fontSize: '13px', color: 'var(--color-text-subtle)' }}>—</span>}
                        </td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)' }}>{pct(r.det_conf)}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)' }}>{pct(r.ocr_conf)}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)' }}>
                          {r.total_ms != null ? `${Math.round(r.total_ms)} ms` : '—'}
                        </td>
                        <td style={{ padding: '10px 16px' }}>
                          <Badge variant={STATUS_VARIANT[r.status] || 'neutral'}>
                            {STATUS_LABEL[r.status] || r.status}
                          </Badge>
                        </td>
                        <td style={{ padding: '10px 16px' }}>
                          <button
                            onClick={() => setDeleteConfirmId(r.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '2px 4px' }}
                            aria-label="Delete record"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    )
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                {total} record{total !== 1 ? 's' : ''} total
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Button variant="secondary" size="sm" onClick={() => setPage(p => p - 1)} disabled={page <= 1}>
                  Previous
                </Button>
                <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                  Page {page} of {totalPages}
                </span>
                <Button variant="secondary" size="sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
