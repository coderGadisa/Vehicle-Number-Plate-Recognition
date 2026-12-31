import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'

const TECH_STACK = [
  { name: 'React 18', role: 'Frontend UI', desc: 'Vite build, hooks-based architecture', variant: 'info' },
  { name: 'React Router v6', role: 'Routing', desc: 'Client-side SPA navigation', variant: 'info' },
  { name: 'Express.js', role: 'API Gateway', desc: 'Node.js backend proxy on port 3001', variant: 'teal' },
  { name: 'FastAPI', role: 'AI Service', desc: 'Python async API on port 8000', variant: 'success' },
  { name: 'YOLOv8n', role: 'Detection', desc: 'Fine-tuned on OID+HF data, conf=0.45', variant: 'warning' },
  { name: 'EasyOCR', role: 'OCR', desc: 'Character recognition for plate text', variant: 'warning' },
  { name: 'Axios', role: 'HTTP Client', desc: 'API requests with 120s timeout', variant: 'neutral' },
]

const PHASES = [
  { phase: '1–5', label: 'Foundation', desc: 'Dataset preparation, environment setup, initial model training' },
  { phase: '6–8', label: 'API Layer', desc: 'Express gateway, FastAPI service, file upload detection' },
  { phase: '9–11', label: 'Model Improvement', desc: 'Hyperparameter tuning, augmentation, threshold calibration' },
  { phase: '12–13', label: 'OCR Integration', desc: 'EasyOCR pipeline, format validation, confidence reporting' },
  { phase: '14', label: 'Live Camera', desc: 'getUserMedia, frame capture, real-time detection, bounding-box overlay' },
  { phase: '14.5', label: 'UI/UX Redesign', desc: 'Professional dark-navy dashboard, React Router, design system' },
]

export default function AboutPage() {
  return (
    <div style={{maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px'}}>
      {/* Project overview */}
      <Card title="Vehicle Number Plate Recognition" description="BSc Computer Science Final-Year Project">
        <p style={{fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: '1.7', marginBottom: '16px'}}>
          An AI-powered system for detecting and reading Ethiopian vehicle number plates from still images and live camera feeds.
          The detector is a YOLOv8n model fine-tuned on labelled plate images; OCR uses EasyOCR with custom post-processing
          for plate format validation.
        </p>
        <div style={{display: 'flex', gap: '10px', flexWrap: 'wrap'}}>
          <div style={{background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)', padding: '12px 16px', flex: 1, minWidth: '160px'}}>
            <div style={{fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '4px'}}>Production Model</div>
            <div style={{fontSize: '14px', fontWeight: '600', fontFamily: 'var(--font-mono)'}}>plate_yolov8n.pt</div>
          </div>
          <div style={{background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)', padding: '12px 16px', flex: 1, minWidth: '160px'}}>
            <div style={{fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '4px'}}>Confidence Threshold</div>
            <div style={{fontSize: '14px', fontWeight: '600', fontFamily: 'var(--font-mono)'}}>0.45</div>
          </div>
          <div style={{background: 'var(--color-bg)', borderRadius: 'var(--radius-lg)', padding: '12px 16px', flex: 1, minWidth: '160px'}}>
            <div style={{fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '4px'}}>Test Result</div>
            <div style={{fontSize: '14px', fontWeight: '600', fontFamily: 'var(--font-mono)'}}>AA 12345 · 254.6 ms</div>
          </div>
        </div>
      </Card>

      {/* Tech stack */}
      <Card title="Technology Stack">
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px'}}>
          {TECH_STACK.map(({ name, role, desc, variant }) => (
            <div key={name} style={{background: 'var(--color-bg)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              padding: '14px',}}>
              <div style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px'}}>
                <span style={{fontWeight: '600', fontSize: '14px'}}>{name}</span>
                <Badge variant={variant}>{role}</Badge>
              </div>
              <p style={{fontSize: '12px', color: 'var(--color-text-muted)', margin: 0}}>{desc}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Phase history */}
      <Card title="Development Phases">
        <div style={{display: 'flex', flexDirection: 'column', gap: '0'}}>
          {PHASES.map(({ phase, label, desc }, i) => (
            <div key={phase} style={{display: 'flex', gap: '16px', padding: '14px 0',
              borderBottom: i < PHASES.length - 1 ? '1px solid var(--color-border-subtle)' : 'none',}}>
              <div style={{width: '56px', flexShrink: 0, fontSize: '12px',
                fontFamily: 'var(--font-mono)', color: 'var(--color-accent-primary)',
                fontWeight: '700', paddingTop: '2px',}}>Ph {phase}</div>
              <div>
                <div style={{fontSize: '14px', fontWeight: '600', marginBottom: '2px'}}>{label}</div>
                <div style={{fontSize: '13px', color: 'var(--color-text-muted)'}}>{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
