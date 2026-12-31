import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { DetectionHistoryProvider } from './context/DetectionHistoryContext.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <DetectionHistoryProvider>
        <App />
      </DetectionHistoryProvider>
    </BrowserRouter>
  </StrictMode>,
)
