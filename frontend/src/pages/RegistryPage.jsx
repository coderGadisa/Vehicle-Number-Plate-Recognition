import { Car, Edit2, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import {
  createVehicle,
  deleteVehicle,
  getVehicleByPlate,
  getVehicles,
  updateVehicle,
} from '../services/vehicleApi.js'

const PLATE_RE = /^[A-Z]{2} \d{5}$/

const inputStyle = {
  background: 'var(--color-input-bg)',
  border: '1px solid var(--color-input-border)',
  borderRadius: 'var(--radius-md)',
  color: 'var(--color-text-primary)',
  padding: '8px 10px',
  fontSize: '14px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}

const labelStyle = {
  display: 'block',
  fontSize: '12px',
  fontWeight: '600',
  color: 'var(--color-text-muted)',
  marginBottom: '4px',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
}

const EMPTY_FORM = { plate_number: '', owner_name: '', vehicle_type: 'Car', color: '', notes: '' }

export default function RegistryPage() {
  // Vehicle list state
  const [vehicles, setVehicles] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')

  // Form state
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState(null)
  const [formLoading, setFormLoading] = useState(false)
  const [formSuccess, setFormSuccess] = useState(null)
  const [plateFormatError, setPlateFormatError] = useState(null)
  const [editId, setEditId] = useState(null)

  // Delete state
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)

  // Lookup state
  const [lookupPlate, setLookupPlate] = useState('')
  const [lookupResult, setLookupResult] = useState(null)
  const [lookupError, setLookupError] = useState(null)
  const [lookupLoading, setLookupLoading] = useState(false)

  function fetchVehicles(p = 1, s = search) {
    setLoading(true)
    setError(null)
    getVehicles({ page: p, limit: 20, search: s || undefined })
      .then(data => {
        setVehicles(Array.isArray(data?.records) ? data.records : [])
        setTotal(data?.total ?? 0)
        setTotalPages(data?.totalPages ?? 1)
        setLoading(false)
      })
      .catch(err => {
        setError(err?.message || 'Failed to load vehicles.')
        setLoading(false)
      })
  }

  useEffect(() => {
    fetchVehicles(page, search)
  }, [page, search]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleFormChange(e) {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: name === 'plate_number' ? value.toUpperCase() : value,
    }))
    if (name === 'plate_number') setPlateFormatError(null)
  }

  function handlePlateBlur() {
    if (formData.plate_number && !PLATE_RE.test(formData.plate_number)) {
      setPlateFormatError('Format must be AA 00000 (two uppercase letters, space, five digits)')
    } else {
      setPlateFormatError(null)
    }
  }

  function openAddForm() {
    setEditId(null)
    setFormData(EMPTY_FORM)
    setFormError(null)
    setFormSuccess(null)
    setPlateFormatError(null)
    setShowForm(true)
  }

  function openEditForm(vehicle) {
    setEditId(vehicle.id)
    setFormData({
      plate_number: vehicle.plate_number || '',
      owner_name: vehicle.owner_name || '',
      vehicle_type: vehicle.vehicle_type || 'Car',
      color: vehicle.color || '',
      notes: vehicle.notes || '',
    })
    setFormError(null)
    setFormSuccess(null)
    setPlateFormatError(null)
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditId(null)
    setFormError(null)
    setFormSuccess(null)
    setPlateFormatError(null)
  }

  async function handleFormSubmit(e) {
    e.preventDefault()
    if (!PLATE_RE.test(formData.plate_number)) {
      setPlateFormatError('Format must be AA 00000 (two uppercase letters, space, five digits)')
      return
    }
    if (!formData.owner_name.trim()) {
      setFormError('Owner name is required.')
      return
    }
    setFormLoading(true)
    setFormError(null)
    setFormSuccess(null)
    try {
      if (editId) {
        await updateVehicle(editId, formData)
        setFormSuccess('Vehicle updated successfully.')
      } else {
        await createVehicle(formData)
        setFormSuccess('Vehicle registered successfully.')
      }
      setShowForm(false)
      setEditId(null)
      setFormData(EMPTY_FORM)
      fetchVehicles(1, search)
      setPage(1)
    } catch (err) {
      if (err?.code === 'DUPLICATE_PLATE' || err?.status === 409 || (typeof err?.message === 'string' && err.message.toLowerCase().includes('already'))) {
        setFormError('Plate number already registered.')
      } else {
        setFormError(err?.message || 'Failed to save vehicle.')
      }
    } finally {
      setFormLoading(false)
    }
  }

  async function handleDelete(id) {
    try {
      await deleteVehicle(id)
      setDeleteConfirmId(null)
      fetchVehicles(page, search)
    } catch (err) {
      setError(err?.message || 'Failed to delete vehicle.')
    }
  }

  async function handleLookup(e) {
    e.preventDefault()
    if (!lookupPlate.trim()) return
    setLookupLoading(true)
    setLookupResult(null)
    setLookupError(null)
    try {
      const result = await getVehicleByPlate(lookupPlate.trim().toUpperCase())
      setLookupResult(result)
    } catch (err) {
      if (err?.code === 'NOT_FOUND' || err?.status === 404) {
        setLookupError('Not found')
      } else {
        setLookupError(err?.message || 'Lookup failed.')
      }
    } finally {
      setLookupLoading(false)
    }
  }

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>

      {/* Section A — Plate Lookup */}
      <Card title="Plate Lookup" description="Look up a registered vehicle by plate number">
        <form onSubmit={handleLookup} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="AA 00000"
            value={lookupPlate}
            onChange={e => setLookupPlate(e.target.value.toUpperCase())}
            style={{ ...inputStyle, flex: '1 1 180px', maxWidth: '240px' }}
          />
          <Button type="submit" leftIcon={<Search size={15} />} disabled={lookupLoading}>
            {lookupLoading ? 'Searching…' : 'Search'}
          </Button>
        </form>
        {lookupError && (
          <p style={{ marginTop: '12px', fontSize: '14px', color: lookupError === 'Not found' ? 'var(--color-text-muted)' : 'var(--color-error)' }}>
            {lookupError === 'Not found' ? 'No vehicle found with that plate number.' : lookupError}
          </p>
        )}
        {lookupResult && (
          <div style={{ marginTop: '14px', padding: '14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 20px', fontSize: '14px' }}>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Plate: </span><strong style={{ fontFamily: 'var(--font-mono)' }}>{lookupResult.plate_number}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Owner: </span>{lookupResult.owner_name}</div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Type: </span>{lookupResult.vehicle_type}</div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Color: </span>{lookupResult.color || '—'}</div>
              {lookupResult.notes && <div style={{ gridColumn: '1 / -1' }}><span style={{ color: 'var(--color-text-muted)' }}>Notes: </span>{lookupResult.notes}</div>}
            </div>
          </div>
        )}
      </Card>

      {/* Section B — Add/Edit Form */}
      <div>
        {!showForm ? (
          <Button leftIcon={<Plus size={15} />} onClick={openAddForm}>Add Vehicle</Button>
        ) : (
          <Card
            title={editId ? 'Edit Vehicle' : 'Add Vehicle'}
            headerAction={
              <button onClick={closeForm} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center' }}>
                <X size={18} />
              </button>
            }
          >
            <form onSubmit={handleFormSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '16px' }}>
                <div>
                  <label style={labelStyle}>Plate Number *</label>
                  <input
                    name="plate_number"
                    value={formData.plate_number}
                    onChange={handleFormChange}
                    onBlur={handlePlateBlur}
                    placeholder="AA 00000"
                    style={{ ...inputStyle, borderColor: plateFormatError ? 'var(--color-error)' : 'var(--color-input-border)' }}
                    disabled={!!editId}
                  />
                  {plateFormatError && <p style={{ color: 'var(--color-error)', fontSize: '12px', marginTop: '4px' }}>{plateFormatError}</p>}
                </div>
                <div>
                  <label style={labelStyle}>Owner Name *</label>
                  <input
                    name="owner_name"
                    value={formData.owner_name}
                    onChange={handleFormChange}
                    placeholder="Full name"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Vehicle Type</label>
                  <select name="vehicle_type" value={formData.vehicle_type} onChange={handleFormChange} style={inputStyle}>
                    <option value="Car">Car</option>
                    <option value="Truck">Truck</option>
                    <option value="Bus">Bus</option>
                    <option value="Motorcycle">Motorcycle</option>
                    <option value="Van">Van</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Color</label>
                  <input
                    name="color"
                    value={formData.color}
                    onChange={handleFormChange}
                    placeholder="Optional"
                    style={inputStyle}
                  />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Notes</label>
                  <textarea
                    name="notes"
                    value={formData.notes}
                    onChange={handleFormChange}
                    placeholder="Optional notes"
                    rows={2}
                    style={{ ...inputStyle, resize: 'vertical', fontFamily: 'var(--font-sans)' }}
                  />
                </div>
              </div>
              {formError && <p style={{ color: 'var(--color-error)', fontSize: '13px', marginBottom: '12px' }}>{formError}</p>}
              {formSuccess && <p style={{ color: 'var(--color-success)', fontSize: '13px', marginBottom: '12px' }}>{formSuccess}</p>}
              <div style={{ display: 'flex', gap: '10px' }}>
                <Button type="submit" disabled={formLoading}>
                  {formLoading ? 'Saving…' : editId ? 'Save Changes' : 'Register Vehicle'}
                </Button>
                <Button type="button" variant="secondary" onClick={closeForm}>Cancel</Button>
              </div>
            </form>
          </Card>
        )}
      </div>

      {/* Section C — Vehicle Table */}
      <Card
        title={`Vehicle Registry${total > 0 ? ` — ${total} vehicle${total !== 1 ? 's' : ''}` : ''}`}
        noPadding
        headerAction={
          <input
            type="search"
            placeholder="Search…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            style={{ ...inputStyle, width: '180px' }}
          />
        }
      >
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
            <Spinner size={32} />
          </div>
        ) : error ? (
          <p style={{ color: 'var(--color-error)', fontSize: '14px', padding: '24px 16px' }}>{error}</p>
        ) : vehicles.length === 0 ? (
          <EmptyState
            icon={<Car size={48} />}
            title="No vehicles registered"
            message="Add vehicles using the form above, or search with a different term."
          />
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                    {['Plate Number', 'Owner', 'Type', 'Color', 'Registered', 'Actions'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', color: 'var(--color-text-muted)', fontWeight: '600', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map((v, i) => (
                    deleteConfirmId === v.id ? (
                      <tr key={v.id} style={{ background: 'rgba(239,68,68,0.07)', borderBottom: '1px solid var(--color-border-subtle)' }}>
                        <td colSpan={5} style={{ padding: '10px 16px', fontSize: '13px', color: 'var(--color-text-primary)' }}>
                          Delete <strong>{v.plate_number}</strong>? This cannot be undone.
                        </td>
                        <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                          <button onClick={() => handleDelete(v.id)} style={{ background: 'var(--color-error)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontSize: '12px', marginRight: '6px' }}>Confirm</button>
                          <button onClick={() => setDeleteConfirmId(null)} style={{ background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)', border: 'none', borderRadius: 'var(--radius-sm)', padding: '4px 10px', cursor: 'pointer', fontSize: '12px' }}>Cancel</button>
                        </td>
                      </tr>
                    ) : (
                      <tr key={v.id} style={{ borderBottom: i < vehicles.length - 1 ? '1px solid var(--color-border-subtle)' : 'none' }}>
                        <td style={{ padding: '10px 16px', fontFamily: 'var(--font-mono)', fontWeight: '700', color: 'var(--color-accent-primary)', letterSpacing: '1px' }}>
                          {v.plate_number}
                        </td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-primary)' }}>{v.owner_name}</td>
                        <td style={{ padding: '10px 16px' }}>
                          <Badge variant="neutral">{v.vehicle_type}</Badge>
                        </td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)' }}>{v.color || '—'}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                          {v.created_at ? new Date(v.created_at).toLocaleDateString() : '—'}
                        </td>
                        <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                          <button
                            onClick={() => openEditForm(v)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '2px 4px', marginRight: '4px' }}
                            aria-label="Edit vehicle"
                            title="Edit"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(v.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '2px 4px' }}
                            aria-label="Delete vehicle"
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
                {total} vehicle{total !== 1 ? 's' : ''}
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
