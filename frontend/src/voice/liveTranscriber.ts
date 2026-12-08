/**
 * Gemini Live transcription through the ADK server's bidirectional endpoint.
 *
 *   POST {base}/apps/{liveApp}/users/{user}/sessions/{id}      (the session must exist)
 *   WS   {base}/run_live?app_name=&user_id=&session_id=&modalities=
 *     → client sends text frames: {"blob":{"mime_type":"audio/pcm;rate=16000","data":"<base64>"}}
 *     ← server sends ADK events as JSON; speech-to-text arrives as
 *       {"inputTranscription":{"text","finished"},"partial"}
 *
 * The API key never reaches the browser: the ADK server holds it. Only input
 * transcription is used. Anything the model says back (text or audio) is
 * ignored, because nothing in this tool is addressed to the tenant.
 */
import type { AgentConfig } from '../api/agentConfig';

export interface LiveCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  /** The connection dropped mid-recording. The caller falls back to browser captions. */
  onLost: (reason: string) => void;
}

export interface LiveHandle {
  setPaused: (paused: boolean) => void;
  stop: () => Promise<void>;
}

const SAMPLE_RATE = 16000;
const enc = encodeURIComponent;

function wsUrl(base: string, path: string): string {
  const abs = new URL(`${base.replace(/\/+$/, '')}${path}`, window.location.href);
  abs.protocol = abs.protocol === 'https:' ? 'wss:' : 'ws:';
  return abs.toString();
}

/** 16-bit little-endian PCM, base64 (URL-safe alphabet, which every pydantic version accepts). */
function pcmBase64(samples: Float32Array): string {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
}

interface LiveEvent {
  partial?: boolean;
  inputTranscription?: { text?: string; finished?: boolean };
  input_transcription?: { text?: string; finished?: boolean };
  turnComplete?: boolean;
  interrupted?: boolean;
  errorMessage?: string;
}

/** Resolves once the socket is open and audio is flowing; rejects if the server cannot be reached. */
export async function startLiveTranscription(cfg: AgentConfig, stream: MediaStream, cb: LiveCallbacks): Promise<LiveHandle> {
  const base = cfg.adkBaseUrl.replace(/\/+$/, '');
  const sessionId = `live-${Date.now().toString(36)}`;
  const created = await fetch(`${base}/apps/${enc(cfg.liveAppName)}/users/${enc(cfg.userId)}/sessions/${sessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!created.ok) throw new Error(`${created.status} creating a session for app "${cfg.liveAppName}"`);

  const ws = new WebSocket(
    wsUrl(base, `/run_live?app_name=${enc(cfg.liveAppName)}&user_id=${enc(cfg.userId)}&session_id=${sessionId}&modalities=${cfg.liveModality}`),
  );
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timed out opening /run_live')), 5000);
    ws.onopen = () => {
      window.clearTimeout(timer);
      resolve();
    };
    ws.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('could not open /run_live'));
    };
    ws.onclose = (e) => {
      window.clearTimeout(timer);
      reject(new Error(e.reason || `closed (${e.code})`));
    };
  });

  let stopped = false;
  let paused = false;
  let pending = ''; // words heard in the current utterance, not yet committed
  let flushed = ''; // part of the current utterance already committed by the idle timer
  let idle = 0;

  const commit = (text: string) => {
    const t = text.trim();
    if (t) cb.onFinal(t);
  };
  const flushIdle = () => {
    if (!pending.trim()) return;
    commit(pending);
    flushed += pending;
    pending = '';
    cb.onInterim('');
  };

  ws.onmessage = (msg) => {
    if (typeof msg.data !== 'string') return;
    let ev: LiveEvent;
    try {
      ev = JSON.parse(msg.data) as LiveEvent;
    } catch {
      return;
    }
    const tr = ev.inputTranscription ?? ev.input_transcription;
    if (tr?.text) {
      window.clearTimeout(idle);
      if (tr.finished || ev.partial === false) {
        // Final event: carries the whole utterance (older servers send only the last piece).
        const whole = tr.text.length >= (flushed + pending).trim().length ? tr.text : flushed + pending + tr.text;
        commit(whole.startsWith(flushed) ? whole.slice(flushed.length) : whole);
        pending = '';
        flushed = '';
        cb.onInterim('');
      } else {
        pending += tr.text;
        cb.onInterim(pending.trim());
        // A long pause without a final event still becomes a transcript line.
        idle = window.setTimeout(flushIdle, 2500);
      }
    } else if ((ev.turnComplete || ev.interrupted) && pending.trim()) {
      flushIdle();
      flushed = '';
    }
  };
  ws.onerror = null;
  ws.onclose = (e) => {
    if (!stopped) cb.onLost(e.reason || `connection closed (${e.code})`);
  };

  // Dedicated 16 kHz context: the Live API takes 16-bit PCM at 16 kHz.
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  const source = ctx.createMediaStreamSource(stream);
  const tap = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  tap.onaudioprocess = (e) => {
    if (paused || stopped || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ blob: { mime_type: `audio/pcm;rate=${ctx.sampleRate}`, data: pcmBase64(e.inputBuffer.getChannelData(0)) } }));
  };
  source.connect(tap);
  tap.connect(mute);
  mute.connect(ctx.destination);

  return {
    setPaused(p) {
      paused = p;
      if (p) flushIdle();
    },
    async stop() {
      if (stopped) return;
      paused = true;
      tap.disconnect();
      source.disconnect();
      void ctx.close().catch(() => undefined);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ audio_stream_end: true }));
        // Give the server a moment to return the last final transcription.
        await new Promise((r) => window.setTimeout(r, 1200));
      }
      stopped = true;
      window.clearTimeout(idle);
      flushIdle();
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ close: true }));
        ws.close();
      } catch {
        /* already closed */
      }
    },
  };
}
