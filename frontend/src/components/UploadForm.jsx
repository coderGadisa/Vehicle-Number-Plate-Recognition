import { useEffect, useRef, useState } from 'react'

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png'])
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png'])
const MAX_BYTES = 10 * 1024 * 1024 // 10 MB proposal

function validateFile(file) {
  if (!file) return 'No file selected.'
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(ext)) return 'Only JPEG and PNG files are supported.'
  if (!ALLOWED_MIMES.has(file.type)) return 'The file MIME type is not supported (must be image/jpeg or image/png).'
  if (file.size > MAX_BYTES) return `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 10 MB.`
  return null
}

export default function UploadForm({ onSubmit, loading }) {
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [validationError, setValidationError] = useState(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)
  const prevUrlRef = useRef(null)

  // Revoke any old object URL before creating a new one.
  useEffect(() => {
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current)
    if (file) {
      const url = URL.createObjectURL(file)
      prevUrlRef.current = url
      setPreviewUrl(url)
    } else {
      prevUrlRef.current = null
      setPreviewUrl(null)
    }
    return () => {
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current)
    }
  }, [file])

  function pick(newFile) {
    setValidationError(null)
    const err = validateFile(newFile)
    if (err) { setValidationError(err); setFile(null); return }
    setFile(newFile)
  }

  function handleInputChange(e) {
    if (e.target.files && e.target.files[0]) pick(e.target.files[0])
  }

  function handleDrop(e) {
    e.preventDefault(); setDragging(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) pick(e.dataTransfer.files[0])
  }

  function handleClear() {
    setFile(null); setValidationError(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!file || loading) return
    onSubmit(file)
  }

  const dropZoneStyle = {
    border: `2px dashed ${dragging ? 'var(--color-accent-primary)' : 'var(--color-border)'}`,
    borderRadius: '8px',
    padding: '24px',
    textAlign: 'center',
    cursor: 'pointer',
    background: dragging ? 'rgba(59,130,246,0.08)' : 'var(--color-input-bg)',
    transition: 'background 0.15s, border-color 0.15s',
    outline: 'none',
  }

  return (
    <form onSubmit={handleSubmit} style={{ width: '100%' }}>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload image. Click or drag a JPEG or PNG here."
        style={dropZoneStyle}
        onClick={() => !loading && inputRef.current && inputRef.current.click()}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !loading) inputRef.current && inputRef.current.click() }}
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Selected image preview"
            style={{ maxHeight: '220px', maxWidth: '100%', borderRadius: '4px', display: 'block', margin: '0 auto 12px' }}
          />
        ) : (
          <p style={{ color: 'var(--color-text-muted)', fontSize: '15px' }}>
            Click or drag &amp; drop a JPEG or PNG here<br />
            <span style={{ fontSize: '13px' }}>(max 10 MB)</span>
          </p>
        )}
        {file && (
          <p style={{ fontSize: '13px', color: 'var(--color-text-primary)', marginTop: '8px' }}>
            {file.name} — {(file.size / 1024).toFixed(0)} KB
          </p>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        style={{ display: 'none' }}
        onChange={handleInputChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      {validationError && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: '14px', marginTop: '8px' }}>
          {validationError}
        </p>
      )}

      <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
        <button
          type="submit"
          disabled={!file || loading}
          style={{
            flex: 1, padding: '10px 20px', borderRadius: '6px',
            border: 'none', background: (!file || loading) ? 'var(--color-surface-elevated)' : 'var(--color-accent-primary)',
            color: '#fff', fontWeight: '600', cursor: (!file || loading) ? 'not-allowed' : 'pointer',
            fontSize: '15px',
          }}
        >
          {loading ? 'Analysing…' : 'Detect plate'}
        </button>
        {file && !loading && (
          <button
            type="button"
            onClick={handleClear}
            style={{
              padding: '10px 16px', borderRadius: '6px', border: '1px solid var(--color-border)',
              background: 'var(--color-surface)', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: '15px',
            }}
            aria-label="Clear selected image"
          >
            Clear
          </button>
        )}
      </div>
    </form>
  )
}
