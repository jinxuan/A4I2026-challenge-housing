/**
 * Tenant emotional-state cues for voice triage.
 *
 * What this is: a transparent ESTIMATE built from the tenant's own words (a phrase
 * lexicon) and, for live recordings, coarse voice cues (pace, pauses, volume swings).
 * Every cue shows the phrase that triggered it so the counselor can judge it.
 *
 * What this is not: a diagnosis, or an input to the case. Nothing here is read by
 * search, corroboration, relief eligibility or ranking. Only a state the counselor
 * explicitly confirms is carried into the brief, and only to shape how staff
 * communicate. Wording and prosody vary by language, accent, culture and disability,
 * so the estimate can be wrong; the counselor's judgment always wins.
 */
import type { EmotionLabel, Segment } from '../types';

export const EMOTION_LABELS: Record<EmotionLabel, string> = {
  fear: 'Worried or fearful',
  distress: 'Distressed',
  frustration: 'Frustrated',
  exhaustion: 'Exhausted',
  calm: 'Calm',
};

/** How staff might adjust the conversation. Communication guidance only. */
export const CARE_NOTES: Record<EmotionLabel, string> = {
  fear: 'Lead with the next concrete step and its date. Explain the hearing process in plain terms and say who will contact them and when.',
  distress: 'Slow the pace, acknowledge what they are carrying, and offer a pause. Confirm they have somewhere safe tonight before going through documents.',
  frustration: 'Acknowledge the earlier complaints that went unanswered. Write down the date of each one: those dates matter for notice and retaliation.',
  exhaustion: 'Keep requests to the minimum needed today. Offer to gather documents for them and set the follow-up at a time they choose.',
  calm: 'No adjustment needed.',
};

const LEXICON: Record<EmotionLabel, RegExp> = {
  fear: /\b(scared|afraid|terrified|frightened|worried|nervous|panick?\w*|can(?:'|no)t sleep|don'?t know what (?:to do|will happen)|threaten\w*|lose (?:my|our|the) (?:home|apartment|place))\b/gi,
  distress: /\b(desperate|crying|can(?:'|no)t take (?:it|this)|overwhelmed|hopeless|nowhere (?:else )?to go|on the street|homeless|please help|falling apart|breaking down)\b/gi,
  frustration: /\b(angry|furious|fed up|sick of|ignored|ignor(?:es|ing) (?:me|us)|nobody listens|no one listens|ridiculous|unacceptable|so many times|over and over)\b/gi,
  exhaustion: /\b(exhausted|so tired|tired of|worn out|drained|can(?:'|no)t keep (?:doing|going)|no energy)\b/gi,
  calm: /\b(fine|okay|ok|manageable|just need)\b/gi,
};

/** Language that calls for a direct human check-in, regardless of any estimate. */
const SAFETY_RE =
  /\b(kill myself|end (?:it all|my life)|hurt myself|suicid\w*|don'?t want to (?:live|be here)|no reason to live|(?:he|she|they|landlord) (?:hit|attacked|assaulted) me|threatened to (?:hurt|kill) (?:me|us))\b/i;

export interface ProsodySummary {
  durationSec: number;
  /** Share of the recording below the speech threshold. */
  pauseRatio: number;
  /** Volume std / mean over voiced samples. */
  variability: number;
}

export interface EmotionCue {
  label: EmotionLabel;
  score: number; // 0..1, strength of evidence, not a probability
  evidence: string[];
}

export interface StateEstimate {
  primary: EmotionLabel | null; // null = not enough evidence to say
  cues: EmotionCue[];
  voiceCues: string[];
  basis: 'words' | 'words + voice' | 'none';
  safetyPhrase: string | null;
  bySegment: Record<string, EmotionLabel>;
}

function hits(text: string, re: RegExp): string[] {
  return [...new Set((text.match(re) ?? []).map((m) => m.toLowerCase()))];
}

/** Summarise raw RMS samples (taken every 250 ms while recording). */
export function summariseProsody(levels: number[], durationSec: number): ProsodySummary | null {
  if (levels.length < 12) return null; // under ~3 s: too little to say anything
  const sorted = [...levels].sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)];
  if (p90 < 0.005) return null; // effectively silent input
  const threshold = p90 * 0.25; // relative to this mic, so gain does not matter
  const voiced = levels.filter((l) => l >= threshold);
  const mean = voiced.reduce((s, v) => s + v, 0) / (voiced.length || 1);
  const sd = Math.sqrt(voiced.reduce((s, v) => s + (v - mean) ** 2, 0) / (voiced.length || 1));
  return { durationSec, pauseRatio: 1 - voiced.length / levels.length, variability: mean ? sd / mean : 0 };
}

export function estimateState(segments: Segment[], prosody: ProsodySummary | null): StateEstimate {
  const tenant = segments.filter((s) => s.speaker === 'Tenant' && s.text.trim());
  const all = tenant.map((s) => s.text).join(' ');
  const labels = Object.keys(LEXICON) as EmotionLabel[];

  const cues: EmotionCue[] = labels
    .map((label) => {
      const evidence = hits(all, LEXICON[label]);
      const weight = label === 'calm' ? 0.2 : 0.34;
      return { label, evidence, score: Math.min(1, evidence.length * weight) };
    })
    .filter((c) => c.evidence.length > 0);

  // Voice cues are descriptive. They can strengthen a cue the words already support,
  // but never create an emotion on their own.
  const voiceCues: string[] = [];
  if (prosody) {
    const words = tenant.filter((s) => s.source === 'speech').reduce((n, s) => n + s.text.trim().split(/\s+/).length, 0);
    const wpm = prosody.durationSec > 5 && words > 0 ? (words / prosody.durationSec) * 60 : null;
    if (wpm !== null && wpm > 175) voiceCues.push(`fast pace (${Math.round(wpm)} words/min)`);
    if (wpm !== null && wpm < 95) voiceCues.push(`slow pace (${Math.round(wpm)} words/min)`);
    if (prosody.pauseRatio > 0.45) voiceCues.push(`long pauses (${Math.round(prosody.pauseRatio * 100)}% of the recording)`);
    if (prosody.variability > 0.8) voiceCues.push('uneven volume');
  }
  let basis: StateEstimate['basis'] = cues.length ? 'words' : 'none';
  if (voiceCues.length) {
    for (const c of cues) {
      if (c.label === 'fear' || c.label === 'distress') {
        c.score = Math.min(1, c.score + 0.15);
        basis = 'words + voice';
      }
    }
  }

  cues.sort((a, b) => b.score - a.score);
  const strong = cues.filter((c) => c.label !== 'calm' && c.score >= 0.34);
  const primary = strong[0]?.label ?? (cues.length === 1 && cues[0].label === 'calm' ? 'calm' : null);

  const bySegment: Record<string, EmotionLabel> = {};
  for (const s of tenant) {
    const best = labels
      .filter((l) => l !== 'calm')
      .map((l) => ({ l, n: hits(s.text, LEXICON[l]).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (best && best.n > 0) bySegment[s.id] = best.l;
  }

  return { primary, cues, voiceCues, basis, safetyPhrase: all.match(SAFETY_RE)?.[0] ?? null, bySegment };
}
