/**
 * App — Phase 14.5 implementation.
 *
 * Replaces the previous two-tab layout with React Router + AppShell.
 * All existing functionality is preserved:
 *   - Camera workflow: CameraPage → CameraPanel + CameraResultsPanel
 *   - Upload workflow: UploadPage → UploadForm + ResultsPanel + PlateCard
 * Detection results are added to DetectionHistoryContext (session-only).
 */
import { Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/layout/AppShell.jsx'
import AboutPage from './pages/AboutPage.jsx'
import CameraPage from './pages/CameraPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import RegistryPage from './pages/RegistryPage.jsx'
import UploadPage from './pages/UploadPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="camera" element={<CameraPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="registry" element={<RegistryPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
