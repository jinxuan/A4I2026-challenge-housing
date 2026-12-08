/**
 * Microphone capture with two parallel paths:
 *  - MediaRecorder: always records a blob (for backend transcription and as a fallback).
 *  - Web Speech API: streams interim/final text live where the browser supports it.
 * An AnalyserNode feeds the waveform. If the mic is denied or missing, status says so
 * and the rest of the intake (typing, upload, presets) keeps working.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { agentConfig } from '../api/agentConfig';
import { summariseProsody, type ProsodySummary } from '../lib/emotion';
import { startLiveTranscription, type LiveHandle } from './liveTranscriber';

/** Which engine is producing captions for the current recording. */
export type CaptionEngine = 'gemini-live' | 'browser' | 'none';

export type VoiceStatus =
  | 'idle'
  | 'requesting'
  | 'recording'
  | 'paused'
  | 'transcribing'
  | 'denied'
  | 'unavailable'
  | 'error';

interface Options {
  lang?: string;
  onFinal: (text: string, confidence: number | null, t: number) => void;
  /** Called on stop with the recorded audio. `hadLiveText` is false when no speech engine produced text. */
  onAudio: (audio: Blob, hadLiveText: boolean, durationSec: number, prosody: ProsodySummary | null) => void | Promise<void>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRecognition = any;

function getRecognitionCtor(): (new () => AnyRecognition) | null {
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceCapture(opts: Options) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const [status, setStatusState] = useState<VoiceStatus>('idle');
  const statusRef = useRef<VoiceStatus>('idle');
  const setStatus = (s: VoiceStatus) => {
    statusRef.current = s;
    setStatusState(s);
  };

  const [elapsed, setElapsed] = useState(0);
  const [interim, setInterim] = useState('');
  const [message, setMessage] = useState('');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const browserSpeech = !!getRecognitionCtor();
  const [engine, setEngine] = useState<CaptionEngine>('none');
  const live = useRef<LiveHandle | null>(null);
  const engineRef = useRef<CaptionEngine>('none');
  const useEngine = (e: CaptionEngine) => {
    engineRef.current = e;
    setEngine(e);
  };
  const micSupported = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const audioCtx = useRef<AudioContext | null>(null);
  const recognition = useRef<AnyRecognition>(null);
  const finals = useRef(0);
  const levels = useRef<number[]>([]); // RMS sampled every 250 ms, for coarse voice cues
  const acc = useRef(0); // ms accumulated before the current run
  const runStart = useRef(0);

  const nowSec = () => (acc.current + (statusRef.current === 'recording' ? performance.now() - runStart.current : 0)) / 1000;

  useEffect(() => {
    if (status !== 'recording') return;
    const buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    const id = window.setInterval(() => {
      setElapsed(nowSec());
      if (analyser && buf) {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        levels.current.push(Math.sqrt(sum / buf.length));
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [status, analyser]);

  const teardown = useCallback(() => {
    try {
      recognition.current?.abort?.();
    } catch {
      /* already stopped */
    }
    recognition.current = null;
    void live.current?.stop();
    live.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audioCtx.current?.close().catch(() => undefined);
    audioCtx.current = null;
    setAnalyser(null);
    setInterim('');
  }, []);

  useEffect(() => teardown, [teardown]);

  const startRecognition = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      useEngine('none');
      return;
    }
    useEngine('browser');
    const rec = new Ctor();
    rec.lang = optsRef.current.lang ?? 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: any) => {
      let pending = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text: string = r[0].transcript.trim();
        if (r.isFinal) {
          if (text) {
            finals.current += 1;
            const conf = typeof r[0].confidence === 'number' && r[0].confidence > 0 ? r[0].confidence : null;
            optsRef.current.onFinal(text, conf, nowSec());
          }
        } else {
          pending += `${text} `;
        }
      }
      setInterim(pending.trim());
    };
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setMessage('Live speech recognition was blocked. Audio is still recording and will be transcribed on stop.');
      }
    };
    // Browsers end recognition after a silence; keep it alive while we are recording.
    rec.onend = () => {
      if (statusRef.current === 'recording' && recognition.current === rec) {
        try {
          rec.start();
        } catch {
          /* restart race: ignore */
        }
      }
    };
    recognition.current = rec;
    try {
      rec.start();
    } catch {
      /* ignore double start */
    }
  }, []);

  const start = useCallback(async () => {
    if (statusRef.current === 'recording' || statusRef.current === 'requesting') return;
    if (!micSupported) {
      setStatus('unavailable');
      setMessage('This browser cannot record audio. Type the statement or use a sample intake.');
      return;
    }
    setStatus('requesting');
    setMessage('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const ctx = new AudioContext();
      audioCtx.current = ctx;
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      node.smoothingTimeConstant = 0.85;
      ctx.createMediaStreamSource(s).connect(node);
      setAnalyser(node);

      chunks.current = [];
      finals.current = 0;
      levels.current = [];
      const mr = new MediaRecorder(s);
      mr.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      mr.start(1000);
      recorder.current = mr;

      acc.current = 0;
      runStart.current = performance.now();
      setElapsed(0);
      setStatus('recording');
      if (agentConfig.get().transcription === 'gemini-live') {
        // Gemini Live first; if the ADK live endpoint is not there, browser captions take over.
        const fallBack = (why: string) => {
          live.current = null;
          if (statusRef.current !== 'recording' && statusRef.current !== 'paused') return;
          setInterim('');
          setMessage(getRecognitionCtor() ? `Gemini Live is not reachable (${why}). Using browser captions for this recording.` : `Gemini Live is not reachable (${why}). The recording will be transcribed when you stop.`);
          if (statusRef.current === 'recording') startRecognition();
          else useEngine(getRecognitionCtor() ? 'browser' : 'none');
        };
        useEngine('gemini-live');
        startLiveTranscription(agentConfig.get(), s, {
          onInterim: setInterim,
          onFinal: (text) => {
            finals.current += 1;
            optsRef.current.onFinal(text, null, nowSec());
          },
          onLost: fallBack,
        })
          .then((handle) => {
            if (stream.current !== s) void handle.stop();
            else {
              live.current = handle;
              handle.setPaused(statusRef.current === 'paused');
            }
          })
          .catch((err: unknown) => stream.current === s && fallBack(err instanceof Error ? err.message : String(err)));
      } else {
        startRecognition();
      }
    } catch (err) {
      teardown();
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setStatus('denied');
        setMessage('Microphone permission was denied. Allow it in the browser address bar, or type the statement or use a sample intake.');
      } else if (name === 'NotFoundError') {
        setStatus('unavailable');
        setMessage('No microphone was found. Type the statement or use a sample intake.');
      } else {
        setStatus('error');
        setMessage(`Could not start recording: ${(err as Error)?.message ?? 'unknown error'}.`);
      }
    }
  }, [micSupported, startRecognition, teardown]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'recording') return;
    acc.current += performance.now() - runStart.current;
    setStatus('paused');
    setElapsed(acc.current / 1000);
    try {
      recorder.current?.pause();
      live.current?.setPaused(true);
      recognition.current?.stop?.();
    } catch {
      /* ignore */
    }
    setInterim('');
  }, []);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    runStart.current = performance.now();
    setStatus('recording');
    try {
      recorder.current?.resume();
    } catch {
      /* ignore */
    }
    if (engineRef.current === 'gemini-live') live.current?.setPaused(false);
    else startRecognition();
  }, [startRecognition]);

  const stop = useCallback(() => {
    const mr = recorder.current;
    if (!mr || (statusRef.current !== 'recording' && statusRef.current !== 'paused')) return;
    if (statusRef.current === 'recording') acc.current += performance.now() - runStart.current;
    const duration = acc.current / 1000;
    setElapsed(duration);
    setStatus('transcribing');
    const liveHandle = live.current;
    live.current = null;
    mr.onstop = async () => {
      // Wait for Gemini Live to return its last final line before deciding whether text was captured.
      await liveHandle?.stop();
      const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
      const hadLive = finals.current > 0;
      teardown();
      recorder.current = null;
      try {
        await optsRef.current.onAudio(blob, hadLive, duration, summariseProsody(levels.current, duration));
      } finally {
        setStatus('idle');
      }
    };
    // Give the recognizer a beat to flush its last final result before tearing down.
    try {
      recognition.current?.stop?.();
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      try {
        mr.stop();
      } catch {
        teardown();
        setStatus('idle');
      }
    }, 350);
  }, [teardown]);

  const reset = useCallback(() => {
    if (statusRef.current === 'recording' || statusRef.current === 'paused') {
      try {
        if (recorder.current) recorder.current.onstop = null;
        recorder.current?.stop();
      } catch {
        /* ignore */
      }
      recorder.current = null;
    }
    teardown();
    acc.current = 0;
    setElapsed(0);
    setMessage('');
    setStatus('idle');
  }, [teardown]);

  const liveSpeech = browserSpeech || engine === 'gemini-live';
  return { status, elapsed, interim, message, analyser, liveSpeech, engine, micSupported, start, pause, resume, stop, reset };
}
