import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { agentStatus, api, type AgentStatus } from '../api';
import { DEFAULT_METRO, METROS } from '../data/metros';
import type { Preset } from '../data/presets';
import { hash6, uid } from '../lib/format';
import { emptySignals, extractSignals, transcriptPlain, transcriptText } from '../lib/signals';
import { ingestDocument } from '../lib/documents';
import { estimateState, type ProsodySummary, type StateEstimate } from '../lib/emotion';
import type { AgentTurn, Brief, EmotionLabel, IntakeSignals, MetroId, Segment, TenantDocument, TrackId, VoiceNote } from '../types';

type Theme = 'light' | 'dark';

interface CaseCtx {
  metro: MetroId;
  track: TrackId;
  setMetro: (m: MetroId) => void;
  setTrack: (t: TrackId) => void;
  theme: Theme;
  toggleTheme: () => void;

  segments: Segment[];
  addSegment: (s: Partial<Segment> & { text: string }) => void;
  updateSegment: (id: string, patch: Partial<Segment>) => void;
  removeSegment: (id: string) => void;
  clearIntake: () => void;
  loadPreset: (p: Preset) => void;
  transcript: string;

  signals: IntakeSignals;
  setSignal: <K extends keyof IntakeSignals>(key: K, value: IntakeSignals[K]) => void;

  /** Estimated tenant state (words + voice cues). Display only until confirmed. */
  stateEstimate: StateEstimate;
  /** The counselor's own assessment. Only this is sent with the transcript. */
  counselorState: EmotionLabel | null;
  setCounselorState: (s: EmotionLabel | null) => void;
  setProsody: (p: ProsodySummary | null) => void;

  documents: TenantDocument[];
  addDocuments: (files: File[]) => Promise<void>;
  updateDocument: (id: string, patch: Partial<TenantDocument>) => void;
  removeDocument: (id: string) => void;

  caseId: string;
  turns: AgentTurn[];
  busy: boolean;
  runTriage: () => Promise<Brief | null>;
  ask: (question: string) => Promise<void>;

  brief: Brief | null;
  briefs: Record<string, Brief>;

  notes: VoiceNote[];
  saveNote: (durationSec: number) => void;

  agent: AgentStatus;
}

const Ctx = createContext<CaseCtx | null>(null);
const LS_BRIEFS = 'hsn.briefs.v1';
const LS_NOTES = 'hsn.notes.v1';
const LS_PREFS = 'hsn.prefs.v2';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
/** Photo previews are too large for localStorage: persist briefs without them. */
function withoutPreviews(briefs: Record<string, Brief>): Record<string, Brief> {
  const out: Record<string, Brief> = {};
  for (const [k, b] of Object.entries(briefs)) {
    out[k] = b.documents ? { ...b, documents: b.documents.map(({ dataUrl: _drop, ...d }) => d) } : b;
  }
  return out;
}
function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: state stays in memory */
  }
}

export function CaseProvider({ children }: { children: ReactNode }) {
  const prefs = useMemo(() => load<{ metro?: MetroId; track?: TrackId; theme?: Theme }>(LS_PREFS, {}), []);
  const [metro, setMetroState] = useState<MetroId>(prefs.metro && METROS[prefs.metro] ? prefs.metro : DEFAULT_METRO);
  const [track, setTrack] = useState<TrackId>(prefs.track ?? 'intake');
  const [theme, setTheme] = useState<Theme>(
    prefs.theme ?? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  );
  const [segments, setSegments] = useState<Segment[]>([]);
  const [signals, setSignals] = useState<IntakeSignals>(emptySignals);
  const touched = useRef<Set<keyof IntakeSignals>>(new Set());
  const [prosody, setProsody] = useState<ProsodySummary | null>(null);
  const [counselorState, setCounselorState] = useState<EmotionLabel | null>(null);
  const [documents, setDocuments] = useState<TenantDocument[]>([]);
  const [turns, setTurns] = useState<AgentTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [briefs, setBriefs] = useState<Record<string, Brief>>(() => load(LS_BRIEFS, {}));
  const [activeBriefId, setActiveBriefId] = useState<string | null>(null);
  const [notes, setNotes] = useState<VoiceNote[]>(() => load(LS_NOTES, []));
  const agent = useSyncExternalStore(agentStatus.subscribe, agentStatus.get);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => save(LS_PREFS, { metro, track, theme }), [metro, track, theme]);
  useEffect(() => save(LS_BRIEFS, withoutPreviews(briefs)), [briefs]);
  useEffect(() => save(LS_NOTES, notes), [notes]);

  const transcript = useMemo(() => transcriptText(segments), [segments]);
  const plain = useMemo(() => transcriptPlain(segments), [segments]);
  const stateEstimate = useMemo(() => estimateState(segments, prosody), [segments, prosody]);
  const caseId = useMemo(() => `CASE-${metro.toUpperCase()}-${hash6(metro + '|' + plain)}`, [metro, plain]);

  // Auto-extract signals from the transcript; never overwrite a field the user edited by hand.
  useEffect(() => {
    const ex = extractSignals(plain);
    setSignals((prev) => {
      const next = { ...prev };
      (Object.keys(ex) as (keyof IntakeSignals)[]).forEach((k) => {
        if (!touched.current.has(k)) (next[k] as IntakeSignals[typeof k]) = ex[k];
      });
      return next;
    });
  }, [plain]);

  const setSignal = useCallback(<K extends keyof IntakeSignals>(key: K, value: IntakeSignals[K]) => {
    touched.current.add(key);
    setSignals((p) => ({ ...p, [key]: value }));
  }, []);

  const addSegment = useCallback((s: Partial<Segment> & { text: string }) => {
    setSegments((prev) => [
      ...prev,
      {
        id: uid('seg'),
        t: s.t ?? (prev.length ? prev[prev.length - 1].t + 8 : 0),
        text: s.text,
        confidence: s.confidence ?? null,
        speaker: s.speaker ?? 'Tenant',
        highlighted: s.highlighted ?? false,
        source: s.source ?? 'typed',
      },
    ]);
  }, []);
  const updateSegment = useCallback((id: string, patch: Partial<Segment>) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);
  const removeSegment = useCallback((id: string) => setSegments((prev) => prev.filter((s) => s.id !== id)), []);

  const clearIntake = useCallback(() => {
    touched.current.clear();
    setSegments([]);
    setSignals(emptySignals());
    setProsody(null);
    setCounselorState(null);
    setDocuments([]);
    setTurns([]);
    setActiveBriefId(null);
  }, []);

  const loadPreset = useCallback((p: Preset) => {
    touched.current.clear();
    setProsody(null);
    setCounselorState(null);
    setDocuments([]);
    setTurns([]);
    setActiveBriefId(null);
    setSegments(
      p.lines.map((l) => ({ id: uid('seg'), t: l.t, text: l.text, speaker: l.speaker, confidence: null, highlighted: false, source: 'preset' as const })),
    );
  }, []);

  const setMetro = useCallback(
    (m: MetroId) => {
      setMetroState(m);
      clearIntake();
    },
    [clearIntake],
  );

  const runTriage = useCallback(async (): Promise<Brief | null> => {
    if (!plain.trim() || busy) return null;
    setBusy(true);
    const userTurn: AgentTurn = { id: uid('turn'), role: 'user', at: new Date().toISOString(), text: `Sent the edited transcript for ${caseId} (${segments.length} segment${segments.length === 1 ? '' : 's'}).` };
    setTurns((t) => [...t, userTurn]);
    try {
      // Only the counselor-confirmed label travels; the raw estimate stays on this screen.
      const tenantState = counselorState || stateEstimate.safetyPhrase ? { label: counselorState, safetyPhrase: stateEstimate.safetyPhrase } : null;
      // Document previews are attached here, in the browser. Only their extracted text travels, and only the ADK agent reads it.
      const b: Brief = { ...(await api.triage({ caseId, metro, track, transcript, signals, tenantState, documents: documents.map(({ name, kind, content }) => ({ name, kind, content })) })), documents };
      setBriefs((prev) => ({ ...prev, [b.caseId]: b }));
      setActiveBriefId(b.caseId);
      setTurns((t) => [
        ...t,
        { id: uid('turn'), role: 'agent', at: b.createdAt, text: b.summary, steps: b.steps, boundary: b.boundary[0].replace(/`/g, ''), briefCaseId: b.caseId },
      ]);
      return b;
    } catch (err) {
      setTurns((t) => [...t, { id: uid('turn'), role: 'agent', at: new Date().toISOString(), text: `Triage failed: ${err instanceof Error ? err.message : String(err)}. Your transcript is unchanged; try again.` }]);
      return null;
    } finally {
      setBusy(false);
    }
  }, [plain, busy, caseId, segments.length, metro, track, transcript, signals, counselorState, stateEstimate.safetyPhrase, documents]);

  const brief = activeBriefId ? (briefs[activeBriefId] ?? null) : null;

  // Documents added or edited after triage flow into the active brief.
  useEffect(() => {
    if (!activeBriefId) return;
    setBriefs((prev) => (prev[activeBriefId] && prev[activeBriefId].documents !== documents ? { ...prev, [activeBriefId]: { ...prev[activeBriefId], documents } } : prev));
  }, [documents, activeBriefId]);

  const addDocuments = useCallback(async (files: File[]) => {
    const docs = await Promise.all(files.map(ingestDocument));
    setDocuments((prev) => [...prev, ...docs]);
  }, []);
  const updateDocument = useCallback((id: string, patch: Partial<TenantDocument>) => {
    setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);
  const removeDocument = useCallback((id: string) => setDocuments((prev) => prev.filter((d) => d.id !== id)), []);

  const ask = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q || busy) return;
      setBusy(true);
      setTurns((t) => [...t, { id: uid('turn'), role: 'user', at: new Date().toISOString(), text: q }]);
      try {
        const turn = await api.followUp(brief, q, metro);
        setTurns((t) => [...t, turn]);
      } catch (err) {
        setTurns((t) => [...t, { id: uid('turn'), role: 'agent', at: new Date().toISOString(), text: `Could not reach the agent: ${err instanceof Error ? err.message : String(err)}.` }]);
      } finally {
        setBusy(false);
      }
    },
    [brief, busy, metro],
  );

  const saveNote = useCallback(
    (durationSec: number) => {
      if (!transcript.trim()) return;
      setNotes((n) => [{ id: uid('note'), caseId, savedAt: new Date().toISOString(), transcript, durationSec }, ...n].slice(0, 50));
    },
    [caseId, transcript],
  );

  const value: CaseCtx = {
    metro, track, setMetro, setTrack,
    theme, toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
    segments, addSegment, updateSegment, removeSegment, clearIntake, loadPreset, transcript,
    signals, setSignal,
    stateEstimate, counselorState, setCounselorState, setProsody,
    documents, addDocuments, updateDocument, removeDocument,
    caseId, turns, busy, runTriage, ask,
    brief, briefs,
    notes, saveNote,
    agent,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCase(): CaseCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCase must be used inside <CaseProvider>');
  return v;
}
