// Voice turns for the intake desk. Records the microphone in memory as 16 kHz mono WAV
// (a format Gemini reads directly), draws a live waveform, and can stop on silence.
// Nothing is saved: the Blob is sent once with the turn and then dropped.

export function createRecorder({ canvas, onSilence, silenceMs = 1600, maxMs = 90000 }) {
  let ctx, stream, src, proc, chunks = [], rate = 48000, t0 = 0, heard = false, quietSince = 0, raf = 0, level = 0, timer = 0;
  const peaks = [];

  function draw() {
    if (!canvas) return;
    const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    g.clearRect(0, 0, w, h);
    const n = 64, bw = w / n;
    const tail = peaks.slice(-n);
    g.fillStyle = "#b4532a";
    tail.forEach((p, i) => { const bh = Math.max(3, Math.min(h, p * h * 3.2)); g.fillRect(i * bw + 1, (h - bh) / 2, bw - 3, bh); });
    raf = requestAnimationFrame(draw);
  }

  async function start() {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    rate = ctx.sampleRate;
    src = ctx.createMediaStreamSource(stream);
    proc = ctx.createScriptProcessor(4096, 1, 1);
    chunks = []; peaks.length = 0; heard = false; quietSince = 0; t0 = performance.now();
    proc.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(d));
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      level = Math.sqrt(s / d.length); peaks.push(level);
      const now = performance.now();
      if (level > 0.02) { heard = true; quietSince = 0; } else if (heard) { quietSince ||= now; if (now - quietSince > silenceMs) onSilence?.(); }
      if (now - t0 > maxMs) onSilence?.();
    };
    src.connect(proc); proc.connect(ctx.destination);
    draw();
  }

  async function stop() {
    cancelAnimationFrame(raf); clearInterval(timer);
    try { proc && proc.disconnect(); src && src.disconnect(); } catch {}
    stream && stream.getTracks().forEach((t) => t.stop());
    ctx && (await ctx.close());
    const secs = (performance.now() - t0) / 1000;
    const blob = encodeWav(chunks, rate, 16000);
    chunks = [];
    const bars = summarize(peaks, 28);
    return { blob, secs, bars, heard };
  }

  return { start, stop, elapsed: () => (performance.now() - t0) / 1000 };
}

function summarize(p, n) {
  if (!p.length) return Array(n).fill(0.1);
  const step = p.length / n, out = [];
  for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) m = Math.max(m, p[j] || 0); out.push(Math.min(1, m * 4)); }
  return out;
}

function encodeWav(chunks, inRate, outRate) {
  let len = 0; for (const c of chunks) len += c.length;
  const all = new Float32Array(len); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = inRate / outRate, n = Math.floor(all.length / ratio);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, all[Math.floor(i * ratio)])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}

// Reads a reply aloud to the paralegal. Resolves when speech ends (or right away if unsupported).
export function speak(text) {
  return new Promise((res) => {
    if (!("speechSynthesis" in window) || !text) return res();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/DRAFT for paralegal review\.?/g, "").replace(/\b(NYC|BUL|STAT)-/g, "$1 "));
    u.rate = 1.05; u.onend = res; u.onerror = res;
    speechSynthesis.speak(u);
  });
}
