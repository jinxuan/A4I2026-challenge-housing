import { useEffect, useRef } from 'react';

interface Props {
  analyser: AnalyserNode | null;
  /** true while recording; paused/idle draws a resting line. */
  active: boolean;
  /** show a slow breathing line (agent reasoning / transcribing). */
  breathing?: boolean;
}

/** Calm amplitude ribbon. Real mic level when recording, a quiet resting line otherwise. */
export function Waveform({ analyser, active, breathing = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = getComputedStyle(document.documentElement);
    const stroke = css.getPropertyValue(active ? '--sage' : '--ink-3').trim() || '#2A6F68';
    const fill = css.getPropertyValue('--sage-soft').trim() || 'rgba(42,111,104,.15)';
    const data = analyser ? new Uint8Array(analyser.fftSize) : null;
    const BARS = 72;
    const levels = new Float32Array(BARS);
    let raf = 0;
    let frame = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const mid = h / 2;

      if (active && analyser && data) {
        analyser.getByteTimeDomainData(data);
        // Scroll the ribbon left every 3rd frame and append the current RMS level.
        if (frame % 3 === 0) {
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
          levels.copyWithin(0, 1);
          levels[BARS - 1] = rms;
        }
      } else if (breathing && !reduce) {
        for (let i = 0; i < BARS; i++) levels[i] = 0.12 + 0.1 * Math.sin(frame / 38 + i / 6);
      } else {
        for (let i = 0; i < BARS; i++) levels[i] *= 0.9;
      }

      // Mirrored soft ribbon
      const step = w / (BARS - 1);
      g.beginPath();
      for (let i = 0; i < BARS; i++) g.lineTo(i * step, mid - Math.max(1, levels[i] * (mid - 4)));
      for (let i = BARS - 1; i >= 0; i--) g.lineTo(i * step, mid + Math.max(1, levels[i] * (mid - 4)));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1.25;
      g.strokeStyle = stroke;
      g.stroke();

      frame++;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser, active, breathing]);

  return <canvas ref={ref} className="waveform" role="img" aria-label={active ? 'Live microphone level' : 'Microphone idle'} />;
}
