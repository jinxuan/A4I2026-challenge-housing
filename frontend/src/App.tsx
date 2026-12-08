import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import BriefPage from './pages/Brief';
import Equity from './pages/Equity';
import Evidence from './pages/Evidence';
import HistoryMap from './pages/HistoryMap';
import Intake from './pages/Intake';
import Provenance from './pages/Provenance';
import Settings from './pages/Settings';
import { CaseProvider } from './state/CaseContext';

export default function App() {
  return (
    <BrowserRouter>
      <CaseProvider>
        <Shell>
          <Routes>
            <Route path="/" element={<Intake />} />
            <Route path="/brief" element={<BriefPage />} />
            <Route path="/brief/:caseId" element={<BriefPage />} />
            <Route path="/evidence-and-relief" element={<Evidence />} />
            <Route path="/equity-and-tracts" element={<Equity />} />
            <Route path="/history-map" element={<HistoryMap />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/provenance" element={<Provenance />} />
            <Route path="/settings-and-provenance" element={<Navigate to="/provenance" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </CaseProvider>
    </BrowserRouter>
  );
}
