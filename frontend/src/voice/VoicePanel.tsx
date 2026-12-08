import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { agentConfig, api } from '../api';
import { Badge, Icon, Info } from '../components/ui';
import { HAZARD_LABELS, METROS, blockLabel } from '../data/metros';
import { DocumentsPanel } from '../intake/DocumentsPanel';
import { presetsFor, type Preset } from '../data/presets';
import { CARE_NOTES, EMOTION_LABELS } from '../lib/emotion';
import { mmss } from '../lib/format';
import { useCase } from '../state/CaseContext';
import type { EmotionLabel, Hazard } from '../types';
import { useVoiceCapture, type VoiceStatus } from './useVoiceCapture';
import { Waveform } from './Waveform';

const STATUS_COPY: Record<VoiceStatus, { label: string; tone: 'sage' | 'amber' | 'rose' | 'neutral' }> = {
  idle: { label: 'Ready', tone: 'neutral' },
  requesting: { label: 'Waiting for microphone permission', tone: 'amber' },
  recording: { label: 'Recording', tone: 'rose' },
  paused: { label: 'Paused', tone: 'amber' },
  transcribing: { label: 'Transcribing', tone: 'amber' },
  denied: { label: 'Microphone blocked', tone: 'rose' },
  unavailable: { label: 'No microphone', tone: 'rose' },
  error: { label: 'Recording error', tone: 'rose' },
};

/** Recognition languages offered for live captions (BCP-47). */
const LANGS: [string, string][] = [
  ['en-US', 'English'],
  ['es-US', 'Español'],
  ['zh-CN', '中文 (普通话)'],
  ['yue-Hant-HK', '粵語'],
  ['ru-RU', 'Русский'],
  ['bn-BD', 'বাংলা'],
  ['ht-HT', 'Kreyòl ayisyen'],
  ['ko-KR', '한국어'],
  ['ar-EG', 'العربية'],
  ['fr-FR', 'Français'],
];

const HAZARD_RE = /\b(no heat|heat|radiators?|boiler|hot water|mold|leak(?:s|ing)?|dripping|water|fuse box|breaker|sparks?|sewage|roach(?:es)?|rats?|mice|bed ?bugs|asthma|ceiling)\b/i;
const DEADLINE_RE = /\b(hearing|court|evict(?:ion|ed)?|notice|marshal|rent|behind|arrears|monday|tuesday|wednesday|thursday|friday|tomorrow|\d+ (?:days?|hours?))\b/i;
const SPLIT_RE = new RegExp(`(${HAZARD_RE.source}|${DEADLINE_RE.source})`, 'gi');

/** Marks safety and deadline language in caption text as it is heard. */
function highlight(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(SPLIT_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <mark key={i} className={HAZARD_RE.test(m[0]) ? 'hz' : 'dl'}>
        {m[0]}
      </mark>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function VoicePanel() {
  const c = useCase();
  const metro = METROS[c.metro];
  const [append, setAppend] = useState('');
  const [notice, setNotice] = useState('');
  const [lang, setLang] = useState('en-US');
  const [demoText, setDemoText] = useState('');
  const [demoOn, setDemoOn] = useState(false);
  const demoRun = useRef(0);
  const captionRef = useRef<HTMLDivElement>(null);
  const preferred = useSyncExternalStore(agentConfig.subscribe, agentConfig.get).transcription;

  async function transcribe(audio: Blob, name: string) {
    const segs = await api.transcribeAudio(audio, name);
    segs.forEach((s) => c.addSegment({ text: s.text, t: s.t, confidence: s.confidence, source: 'speech' }));
  }

  const voice = useVoiceCapture({
    lang,
    onFinal: (text, confidence, t) => c.addSegment({ text, confidence, t, source: 'speech' }),
    onAudio: async (audio, hadLiveText, _duration, prosody) => {
      c.setProsody(prosody);
      // Live speech already produced text: keep it. Otherwise send the clip for transcription.
      if (!hadLiveText) await transcribe(audio, 'recording.webm');
    },
  });

  const recording = voice.status === 'recording';
  const active = recording || voice.status === 'paused' || demoOn;
  const liveText = demoOn ? demoText : voice.interim;
  // While recording: the engine actually in use. Otherwise: the one a recording will try first.
  const captionEngine = voice.status === 'recording' || voice.status === 'paused' ? voice.engine : preferred === 'gemini-live' ? 'gemini-live' : voice.liveSpeech ? 'browser' : 'none';
  const heard = c.segments.slice(-3);

  useEffect(() => {
    captionRef.current?.scrollTo({ top: captionRef.current.scrollHeight });
  }, [liveText, c.segments.length]);
  useEffect(() => () => void (demoRun.current += 1), []);

  /** Streams a sample intake word by word, the way live recognition delivers it. */
  async function playDemo(p: Preset) {
    const run = (demoRun.current += 1);
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    c.clearIntake();
    setDemoOn(true);
    for (const line of p.lines) {
      const words = line.text.split(' ');
      for (let i = 1; i <= words.length; i++) {
        if (demoRun.current !== run) return;
        setDemoText(words.slice(0, i).join(' '));
        await wait(85);
      }
      if (demoRun.current !== run) return;
      c.addSegment({ text: line.text, t: line.t, speaker: line.speaker, source: 'preset' });
      setDemoText('');
      await wait(350);
    }
    setDemoOn(false);
  }
  function stopDemo() {
    demoRun.current += 1;
    setDemoOn(false);
    setDemoText('');
  }
  const st = STATUS_COPY[voice.status];
  const est = c.stateEstimate;

  function addNote() {
    if (!append.trim()) return;
    c.addSegment({ text: append.trim(), speaker: 'Counselor', source: 'typed' });
    setAppend('');
  }

  function toggleHazard(h: Hazard) {
    const has = c.signals.hazards.includes(h);
    c.setSignal('hazards', has ? c.signals.hazards.filter((x) => x !== h) : [...c.signals.hazards, h]);
  }

  return (
    <div className="stack">
      {/* ---------- Recorder ---------- */}
      <section className="glass" aria-labelledby="rec-h">
        <header>
          <h2 id="rec-h">
            Tenant voice intake
            <Info label="Recording and transcription">
              Press the microphone to record. Captions appear word by word as the tenant speaks. By default the audio is streamed to Gemini Live through the ADK server, which detects the spoken language itself; if that server cannot be reached, the recording switches to the browser’s own speech recognition (Chrome, Edge, Safari) in the language you pick, and the badge shows which engine is in use. Either way and each finished sentence becomes an editable transcript line; safety and deadline words are marked as they are heard. In other browsers the recording is transcribed when you stop: by the connected agent if one is set up, otherwise as a labelled placeholder. Play demo streams a sample intake the same way without a microphone. You can also type the statement or load a sample intake. If the microphone is blocked or missing, the other options still work.
            </Info>
          </h2>
          <span className="row" role="status" aria-live="polite">
            <span className={`dot ${st.tone === 'neutral' ? '' : st.tone} ${recording ? 'pulse' : ''}`} />
            <span className="small">{st.label}</span>
            <Badge tone={captionEngine === 'none' ? 'neutral' : 'sage'} title="Engine producing live captions. Change it under Provenance → Live transcription.">
              {captionEngine === 'gemini-live' ? 'Live · Gemini Live' : captionEngine === 'browser' ? 'Live · browser captions' : 'Transcribe on stop'}
            </Badge>
            <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={lang} onChange={(e) => setLang(e.target.value)} disabled={active} aria-label="Spoken language for browser captions" title="Used by browser captions. Gemini Live detects the language itself.">
              {LANGS.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </span>
        </header>

        <div className="recorder">
          <Waveform analyser={voice.analyser} active={recording} breathing={voice.status === 'transcribing'} />
          <div className="captions" ref={captionRef} aria-live="polite" aria-label="Live captions" lang={lang}>
            {heard.length === 0 && !liveText ? (
              <span className="muted">{active ? (voice.liveSpeech || demoOn ? 'Listening…' : 'Recording. Text will appear after you stop.') : 'Live captions appear here.'}</span>
            ) : (
              <>
                {heard.map((s) => (
                  <span key={s.id}>{highlight(s.text)} </span>
                ))}
                {liveText && <span className="live">{highlight(liveText)}</span>}
                {active && <span className="caret" aria-hidden="true" />}
              </>
            )}
          </div>
          <div className="row between">
            <div className="row" style={{ gap: 12 }}>
              {demoOn ? (
                <button className="rec-btn live" onClick={stopDemo} aria-label="Stop demo playback">
                  <Icon name="stop" size={22} />
                </button>
              ) : !active ? (
                <button className="rec-btn" onClick={voice.start} disabled={voice.status === 'requesting' || voice.status === 'transcribing'} aria-label="Start recording">
                  <Icon name="mic" size={22} />
                </button>
              ) : (
                <button className={`rec-btn ${recording ? 'live' : ''}`} onClick={voice.stop} aria-label="Stop and transcribe">
                  <Icon name="stop" size={22} />
                </button>
              )}
              <div>
                <div className="timer" aria-label="Elapsed recording time">{mmss(voice.elapsed)}</div>
                <div className="small muted">{demoOn ? 'Demo playback' : active ? 'Stop to finish and transcribe' : 'Start recording'}</div>
              </div>
            </div>
            <div className="row">
              {recording && (
                <button className="btn" onClick={voice.pause}>
                  <Icon name="pause" size={16} /> Pause
                </button>
              )}
              {voice.status === 'paused' && (
                <button className="btn" onClick={voice.resume}>
                  <Icon name="play" size={16} /> Resume
                </button>
              )}
              {active && !demoOn && (
                <button className="btn primary" onClick={voice.stop}>
                  Stop &amp; transcribe
                </button>
              )}
              <button
                className="btn danger"
                onClick={() => {
                  stopDemo();
                  voice.reset();
                  c.clearIntake();
                }}
                disabled={!c.segments.length && !active}
              >
                Clear
              </button>
            </div>
          </div>
          {(voice.message || notice) && (
            <div className="callout amber" role="alert">
              <Icon name="info" />
              <div>{voice.message || notice}</div>
            </div>
          )}
        </div>

        <hr className="divider" />
        <div className="eyebrow" style={{ marginBottom: 6 }}>Sample intakes</div>
        <div className="row">
          {presetsFor(metro).map((p) => (
            <span key={p.id} className="row" style={{ gap: 4 }}>
              <button className="chip" onClick={() => c.loadPreset(p)} disabled={active}>
                {p.label}
              </button>
              <button className="btn icon ghost" onClick={() => void playDemo(p)} disabled={active} aria-label={`Play demo: ${p.label}`} title="Play as live transcription">
                <Icon name="play" size={14} />
              </button>
            </span>
          ))}
        </div>
      </section>

      {/* ---------- Transcript ---------- */}
      <section className="glass" aria-labelledby="tx-h">
        <header>
          <h2 id="tx-h">
            Transcript
            <Info label="Editing the transcript">
              Edit any line to fix misheard street numbers, hearing dates or hazard details before sending. Star a line to highlight it for the attorney, switch the speaker, delete a line, or append your own. The signals below update as you edit.
            </Info>
          </h2>
          <span className="small muted num">
            {c.segments.length} segment{c.segments.length === 1 ? '' : 's'}
          </span>
        </header>

        {c.segments.length === 0 ? (
          <p className="muted small">Nothing captured yet.</p>
        ) : (
          <div className="segments">
            {c.segments.map((s) => (
              <div key={s.id} className={`segment ${s.highlighted ? 'hl' : ''}`}>
                <span className="stamp mono">[{mmss(s.t)}]</span>
                <div>
                  <textarea rows={1} value={s.text} onChange={(e) => c.updateSegment(s.id, { text: e.target.value })} aria-label={`Transcript line at ${mmss(s.t)}`} />
                  <div className="who row" style={{ gap: 6 }}>
                    <button className="btn sm ghost" style={{ padding: '0 6px' }} onClick={() => c.updateSegment(s.id, { speaker: s.speaker === 'Tenant' ? 'Counselor' : 'Tenant' })} title="Switch speaker">
                      {s.speaker}
                    </button>
                    {s.confidence !== null && <span className="num">confidence {Math.round(s.confidence * 100)}%</span>}
                    <span>{s.source}</span>
                    {est.bySegment[s.id] && <Badge tone="indigo" title="Estimated from the wording of this line">{EMOTION_LABELS[est.bySegment[s.id]].toLowerCase()}</Badge>}
                  </div>
                </div>
                <div className="row" style={{ gap: 2 }}>
                  <button className="btn icon ghost" aria-pressed={s.highlighted} aria-label={s.highlighted ? 'Remove highlight' : 'Highlight for attorney'} title="Highlight for attorney" onClick={() => c.updateSegment(s.id, { highlighted: !s.highlighted })} style={s.highlighted ? { color: 'var(--amber)' } : undefined}>
                    <Icon name="star" size={16} />
                  </button>
                  <button className="btn icon ghost" aria-label="Delete line" onClick={() => c.removeSegment(s.id)}>
                    <Icon name="x" size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <form
          className="row"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            addNote();
          }}
        >
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Type or append a line (e.g. corrected street number, hearing date)" value={append} onChange={(e) => setAppend(e.target.value)} aria-label="Append a line to the transcript" />
          <button className="btn" type="submit" disabled={!append.trim()}>
            Append
          </button>
        </form>
      </section>

      {/* ---------- Tenant state cues ---------- */}
      <section className="glass" aria-labelledby="emo-h">
        <header>
          <h2 id="emo-h">
            Tenant state cues
            <Info label="About tenant state cues">
              An estimate from the tenant’s wording and, for live recordings, voice pace and pauses. It can be wrong, especially across languages, accents and speech differences, and finding no cues is not evidence that the tenant is fine. It guides how you talk with the tenant. It is never used in 311 corroboration, relief eligibility or ranking, and only your own assessment is saved to the brief.
            </Info>
          </h2>
          <Badge tone="indigo" title="Estimated from wording and, for live recordings, voice pace and pauses.">
            Estimate · {est.basis === 'none' ? 'no cues yet' : `from ${est.basis}`}
          </Badge>
        </header>

        {est.safetyPhrase && (
          <div className="callout rose" role="alert" style={{ marginBottom: 12 }}>
            <Icon name="info" />
            <div>
              <strong>Possible safety concern</strong>
              The tenant said “{est.safetyPhrase}”. Pause the intake and check in with them directly. In the US, the 988 Suicide &amp; Crisis Lifeline takes calls and texts at 988. Follow your organisation’s safety protocol.
            </div>
          </div>
        )}

        {est.cues.length === 0 ? (
          <p className="small muted">No cues detected.</p>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {est.cues.map((cue) => (
              <div key={cue.label} className="row" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'center' }}>
                <span style={{ width: 150, flex: 'none', fontWeight: cue.label === est.primary ? 650 : 500 }}>{EMOTION_LABELS[cue.label]}</span>
                <div className="bar-track" style={{ flex: 1 }} role="img" aria-label={`${EMOTION_LABELS[cue.label]}: evidence strength ${Math.round(cue.score * 100)} of 100`}>
                  <div className="bar-fill base" style={{ width: `${cue.score * 100}%` }} />
                </div>
                <span className="small muted" style={{ flex: '1 1 40%' }}>
                  {cue.evidence.map((e) => `“${e}”`).join(', ')}
                </span>
              </div>
            ))}
          </div>
        )}
        {est.voiceCues.length > 0 && (
          <p className="small" style={{ marginTop: 8 }}>
            <b>Voice cues from this recording:</b> {est.voiceCues.join(', ')}.
          </p>
        )}

        <hr className="divider" />
        <div className="row between">
          <label className="field" style={{ minWidth: 220 }}>
            <span>Counselor assessment</span>
            <select className="input" value={c.counselorState ?? ''} onChange={(e) => c.setCounselorState((e.target.value || null) as EmotionLabel | null)}>
              <option value="">Not assessed</option>
              {(Object.keys(EMOTION_LABELS) as EmotionLabel[]).map((l) => (
                <option key={l} value={l}>
                  {EMOTION_LABELS[l]}
                </option>
              ))}
            </select>
          </label>
          {est.primary && c.counselorState !== est.primary && (
            <button className="btn sm" onClick={() => c.setCounselorState(est.primary)}>
              Agree with estimate: {EMOTION_LABELS[est.primary].toLowerCase()}
            </button>
          )}
        </div>
        {c.counselorState && c.counselorState !== 'calm' && (
          <div className="callout sage" role="note" style={{ marginTop: 10 }}>
            <Icon name="check" />
            <div>
              <strong>Suggested approach</strong>
              {CARE_NOTES[c.counselorState]}
            </div>
          </div>
        )}
      </section>

      <DocumentsPanel />

      {/* ---------- Signals + metadata ---------- */}
      <section className="glass" aria-labelledby="sig-h">
        <header>
          <h2 id="sig-h">
            Intake signals
            <Info label="About intake signals">
              Block, hazards, hearing window and language are extracted from the transcript and update as it changes. Edit anything that was misheard: a field you change by hand is no longer overwritten. The raw transcript is kept intact.
            </Info>
          </h2>
        </header>

        <div className="eyebrow" style={{ marginBottom: 6 }}>Hazards</div>
        <div className="row" role="group" aria-label="Hazard types">
          {(Object.keys(HAZARD_LABELS) as Hazard[]).map((h) => (
            <button key={h} className="chip" aria-pressed={c.signals.hazards.includes(h)} onClick={() => toggleHazard(h)}>
              {HAZARD_LABELS[h]}
            </button>
          ))}
          <button className="chip" aria-pressed={c.signals.arrears} onClick={() => c.setSignal('arrears', !c.signals.arrears)}>
            Rent arrears
          </button>
        </div>

        <div className="grid-auto" style={{ marginTop: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
          <label className="field">
            <span>Reported 100-block</span>
            <input className="input" list="blocks" value={c.signals.block} onChange={(e) => c.setSignal('block', e.target.value)} placeholder="e.g. 1400 block of Mission St" />
            <datalist id="blocks">
              {metro.blocks.map((b) => (
                <option key={b.geoid} value={blockLabel(b)} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>Days until hearing</span>
            <input className="input num" type="number" min={0} max={365} value={c.signals.hearingDays ?? ''} onChange={(e) => c.setSignal('hearingDays', e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} placeholder="none" />
          </label>
          <label className="field">
            <span>Hearing as stated</span>
            <input className="input" value={c.signals.hearingText} onChange={(e) => c.setSignal('hearingText', e.target.value)} placeholder="e.g. Monday at 9am" />
          </label>
          <label className="field">
            <span>Preferred language</span>
            <input className="input" value={c.signals.language} onChange={(e) => c.setSignal('language', e.target.value)} placeholder="e.g. Spanish" />
          </label>
        </div>
        <label className="field" style={{ marginTop: 12 }}>
          <span>Counselor notes</span>
          <input className="input" value={c.signals.notes} onChange={(e) => c.setSignal('notes', e.target.value)} placeholder="Anything the attorney should know" />
        </label>

        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn primary" onClick={() => void c.runTriage()} disabled={!c.segments.length || c.busy || active}>
            <Icon name="send" size={16} /> {c.busy ? 'Agent working…' : 'Send transcript to agent'}
          </button>
          <button
            className="btn"
            onClick={() => {
              c.saveNote(voice.elapsed);
              setNotice('');
            }}
            disabled={!c.segments.length}
          >
            Save voice note to case
          </button>
          {c.notes.filter((n) => n.caseId === c.caseId).length > 0 && (
            <Badge tone="sage">
              <span className="num">{c.notes.filter((n) => n.caseId === c.caseId).length}</span> note(s) saved to this case
            </Badge>
          )}
        </div>
      </section>
    </div>
  );
}
