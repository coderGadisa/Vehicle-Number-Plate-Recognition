import { useCallback, useEffect, useRef, useState } from 'react'
import CameraPanel from '../components/CameraPanel.jsx'
import CameraResultsPanel from '../components/CameraResultsPanel.jsx'
import Card from '../components/ui/Card.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { detectFrame } from '../services/api.js'
import { useDetectionHistory } from '../context/DetectionHistoryContext.jsx'

const AUTO_DETECT_INTERVAL_MS = 2000
const DUPLICATE_WINDOW_MS = 10000

export default function CameraPage() {
  const { addDetection } = useDetectionHistory()

  const [camLoading, setCamLoading] = useState(false)
  const [camResult, setCamResult] = useState(null)
  const [camError, setCamError] = useState(null)
  const [frameUrl, setFrameUrl] = useState(null)
  const [autoDetecting, setAutoDetecting] = useState(true)
  const [latestResult, setLatestResult] = useState(null)
  const [cameraActive, setCameraActive] = useState(false)

  const captureRef = useRef(null)
  const prevFrameUrlRef = useRef(null)
  const inferenceInFlight = useRef(false)
  const lastSavedPlate = useRef(null)
  const lastSavedAt = useRef(0)
  const autoIntervalRef = useRef(null)

  useEffect(() => {
    if (autoIntervalRef.current) {
      clearInterval(autoIntervalRef.current)
      autoIntervalRef.current = null
    }
    if (!autoDetecting || !cameraActive) return
    autoIntervalRef.current = setInterval(() => {
      if (inferenceInFlight.current) return
      const captureFn = captureRef.current
      if (!captureFn) return
      captureFn()
    }, AUTO_DETECT_INTERVAL_MS)
    return () => {
      if (autoIntervalRef.current) {
        clearInterval(autoIntervalRef.current)
        autoIntervalRef.current = null
      }
    }
  }, [autoDetecting, cameraActive])

  const handleCameraStateChange = useCallback((isActive) => {
    setCameraActive(isActive)
    if (!isActive) {
      setLatestResult(null)
      // Advisory fix 3: reset duplicate-suppression refs so a plate seen before
      // stopping is not incorrectly suppressed after a fresh camera start.
      lastSavedPlate.current = null
      lastSavedAt.current = 0
      if (autoIntervalRef.current) {
        clearInterval(autoIntervalRef.current)
        autoIntervalRef.current = null
      }
    }
  }, [])

  const handleCapture = useCallback(async (blob) => {
    if (inferenceInFlight.current) return
    inferenceInFlight.current = true
    setCamLoading(true)
    setCamError(null)
    if (prevFrameUrlRef.current) URL.revokeObjectURL(prevFrameUrlRef.current)
    const url = URL.createObjectURL(blob)
    prevFrameUrlRef.current = url
    setFrameUrl(url)
    try {
      const result = await detectFrame(blob)
      setCamResult(result)
      setLatestResult(result)
      const plateText = result?.plates?.[0]?.text
      const isNoDetection = result?.status === 'no_detection'
      if (!isNoDetection && plateText) {
        const now = Date.now()
        const isDuplicate =
          plateText === lastSavedPlate.current &&
          (now - lastSavedAt.current) < DUPLICATE_WINDOW_MS
        if (!isDuplicate) {
          addDetection(result, 'camera')
          lastSavedPlate.current = plateText
          lastSavedAt.current = now
        }
      }
    } catch (err) {
      setCamError(err)
    } finally {
      setCamLoading(false)
      inferenceInFlight.current = false
    }
  }, [addDetection])

  useEffect(() => {
    return () => {
      if (autoIntervalRef.current) clearInterval(autoIntervalRef.current)
      if (prevFrameUrlRef.current) URL.revokeObjectURL(prevFrameUrlRef.current)
    }
  }, [])

  const toggleAutoDetect = useCallback(() => {
    setAutoDetecting(prev => !prev)
  }, [])

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <Card
        title="Live Camera Preview"
        description={cameraActive
          ? (autoDetecting ? 'Auto-detection is ON \u2014 plates are detected automatically every 2 seconds' : 'Auto-detection is OFF \u2014 click Capture Frame to detect manually')
          : 'Start your camera to begin automatic plate detection'}
      >
        {cameraActive && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
            <button
              onClick={toggleAutoDetect}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer',
                border: '1.5px solid',
                borderColor: autoDetecting ? 'var(--color-success, #10b981)' : 'var(--color-border, #374151)',
                background: autoDetecting ? 'rgba(16,185,129,0.12)' : 'var(--color-surface-elevated, #1f2937)',
                color: autoDetecting ? 'var(--color-success, #10b981)' : 'var(--color-text-muted, #9ca3af)',
                transition: 'all 0.15s',
              }}
              aria-pressed={autoDetecting}
              aria-label={autoDetecting ? 'Disable automatic detection' : 'Enable automatic detection'}
            >
              {autoDetecting ? '\u2b24 Auto-detect ON' : '\u25cb Auto-detect OFF'}
            </button>
          </div>
        )}
        <CameraPanel
          onCapture={handleCapture}
          disabled={camLoading}
          captureRef={captureRef}
          latestResult={latestResult}
          autoDetecting={autoDetecting && cameraActive}
          onCameraStateChange={handleCameraStateChange}
        />
      </Card>

      {(frameUrl || camLoading || camResult || camError) && (
        <Card title="Last Detection Result">
          <CameraResultsPanel
            frameUrl={frameUrl}
            result={camResult}
            error={camError}
            loading={camLoading}
          />
        </Card>
      )}

      {camLoading && (
        <div role="status" aria-live="polite" style={{
          position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)',
          background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)',
          padding: '10px 20px', borderRadius: 'var(--radius-full)',
          fontSize: '14px', fontWeight: '500', boxShadow: 'var(--shadow-elevated)',
          border: '1px solid var(--color-border)',
          display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <Spinner size={14} />
          Analysing frame\u2026
        </div>
      )}
    </div>
  )
}
