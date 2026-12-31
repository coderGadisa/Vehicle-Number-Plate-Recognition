import { useState } from 'react'
import Card from '../components/ui/Card.jsx'
import Button from '../components/ui/Button.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import UploadForm from '../components/UploadForm.jsx'
import ResultsPanel from '../components/ResultsPanel.jsx'
import { detectImage } from '../services/api.js'
import { useDetectionHistory } from '../context/DetectionHistoryContext.jsx'

export default function UploadPage() {
  const { addDetection } = useDetectionHistory()
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  async function handleSubmit(file) {
    if (loading) return
    setLoading(true)
    setResult(null)
    setError(null)
    try {
      const res = await detectImage(file)
      setResult(res)
      addDetection(res, 'upload')
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  function handleNew() {
    setResult(null)
    setError(null)
  }

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <Card title="Upload Image" description="Drag and drop or browse a JPEG or PNG (max 10 MB)">
        <UploadForm onSubmit={handleSubmit} loading={loading} onNewImage={handleNew} />
      </Card>

      {(result || error) && (
        <Card
          title="Detection Results"
          headerAction={
            <Button variant="secondary" size="sm" onClick={handleNew}>
              Upload another
            </Button>
          }
        >
          <ResultsPanel result={result} error={error} />
        </Card>
      )}

      {loading && (
        <div role="status" aria-live="polite" style={{
          position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)',
          background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)',
          padding: '10px 20px', borderRadius: 'var(--radius-full)',
          fontSize: '14px', fontWeight: '500', boxShadow: 'var(--shadow-elevated)',
          border: '1px solid var(--color-border)',
          display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <Spinner size={14} />
          Analysing image…
        </div>
      )}
    </div>
  )
}
