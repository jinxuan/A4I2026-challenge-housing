/**
 * Intake Signal extraction from a transcript. Pure, deterministic, client-side.
 * Inputs are the tenant's words only: no audit_* or demographic data is read here.
 */
import type { Hazard, IntakeSignals, Segment } from '../types';
import { mmss } from './format';

const HAZARD_PATTERNS: Record<Hazard, RegExp> = {
  heat: /\b(no heat|heat(?:ing|er)?|hot water|radiators?|boiler|furnace|cold|freezing)\b/i,
  electrical: /\b(electric\w*|fuse ?box|fuse|breakers?|panel|outlets?|wiring|spark\w*)\b/i,
  water: /\b(leak\w*|drip\w*|flood\w*|water (?:damage|coming|dripping|intrusion|near|next)|standing water)\b/i,
  mold: /\b(mold|mildew|moisture|damp)\b/i,
  sewage: /\b(sewage|sewer|raw waste|toilet (?:is )?back\w*)\b/i,
  pests: /\b(roach\w*|rats?|mice|rodents?|bed ?bugs?|infest\w*|vermin)\b/i,
};

const STREET_SUFFIX =
  'St(?:reet)?|Ave(?:nue)?|Blvd|Boulevard|Rd|Road|Dr(?:ive)?|Ln|Lane|Hwy|Highway|Concourse';
const BLOCK_RE = new RegExp(
  `\\b(\\d{1,5})\\s+(?:block\\s+of\\s+)?((?:[NSEW]\\.?\\s+)?(?:[A-Z0-9][\\w']*\\s+){0,3}?(?:${STREET_SUFFIX}))\\b`,
  'i',
);

const LANG_RE =
  /\b(Spanish|Cantonese|Mandarin|Vietnamese|Tagalog|Russian|Arabic|Haitian Creole|French|Polish|Bengali|Korean|Portuguese)\b/i;
const ARREARS_RE =
  /\b(behind on (?:the |my )?rent|arrears|back rent|nonpayment|non-payment|late (?:on )?rent|can(?:'|no)t pay|months? behind|owe\w*)\b/i;
const WHEN_RE =
  /\b(?:hearing|court|trial)\b[^.]{0,60}?\b((?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|tonight)(?:\s+(?:morning|afternoon))?(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)?)/i;
const DUR_AFTER = /\b(?:hearing|court|trial)\b[^.]{0,80}?\b(\d{1,3})\s*-?\s*(hour|day|week)s?\b/i;
const DUR_BEFORE = /\b(\d{1,3})\s*-?\s*(hour|day|week)s?\b[^.]{0,40}\b(?:hearing|court|trial)\b/i;

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function toDays(n: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u === 'hour') return Math.max(0, Math.ceil(n / 24));
  if (u === 'week') return n * 7;
  return n;
}

function daysUntil(word: string, now: Date): number | null {
  const w = word.toLowerCase();
  if (w.startsWith('today') || w.startsWith('tonight')) return 0;
  if (w.startsWith('tomorrow')) return 1;
  const idx = WEEKDAYS.findIndex((d) => w.startsWith(d));
  if (idx < 0) return null;
  const diff = (idx - now.getDay() + 7) % 7;
  return diff === 0 ? 7 : diff;
}

export function detectHazards(text: string): Hazard[] {
  return (Object.keys(HAZARD_PATTERNS) as Hazard[]).filter((h) => HAZARD_PATTERNS[h].test(text));
}

export function emptySignals(): IntakeSignals {
  return { block: '', hazards: [], hearingDays: null, hearingText: '', language: '', arrears: false, notes: '' };
}

export function extractSignals(text: string, now: Date = new Date()): IntakeSignals {
  const s = emptySignals();
  if (!text.trim()) return s;

  s.hazards = (Object.keys(HAZARD_PATTERNS) as Hazard[]).filter((h) => HAZARD_PATTERNS[h].test(text));

  const b = text.match(BLOCK_RE);
  if (b) {
    const hundred = Math.floor(parseInt(b[1], 10) / 100) * 100; // street number, not a GEOID
    s.block = `${hundred} block of ${b[2].replace(/\s+/g, ' ').trim()}`;
  }

  const when = text.match(WHEN_RE);
  if (when) s.hearingText = when[1].trim();
  const dur = text.match(DUR_AFTER) ?? text.match(DUR_BEFORE);
  if (dur) s.hearingDays = toDays(parseInt(dur[1], 10), dur[2]);
  else if (when) s.hearingDays = daysUntil(when[1], now);

  const lang = text.match(LANG_RE);
  if (lang) s.language = lang[1].replace(/\b\w/g, (c) => c.toUpperCase());

  s.arrears = ARREARS_RE.test(text);
  return s;
}

/** Canonical key for matching a spoken block to a 311 `block_address`. */
export function blockKey(input: string): string | null {
  const m = input
    .toLowerCase()
    .replace(/[.,]/g, '')
    .match(/(\d{1,5})\s+(?:block\s+of\s+)?(.+)/);
  if (!m) return null;
  const hundred = Math.floor(parseInt(m[1], 10) / 100) * 100;
  const street = m[2]
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\bstreet\b/g, 'st')
    .replace(/\bavenue\b/g, 'ave')
    .replace(/\bboulevard\b/g, 'blvd')
    .replace(/\broad\b/g, 'rd')
    .replace(/\bdrive\b/g, 'dr')
    .replace(/\blane\b/g, 'ln')
    .replace(/\bhighway\b/g, 'hwy')
    .replace(/\b(north|south|east|west)\b/g, (d) => d[0])
    .replace(/\s+/g, ' ')
    .trim();
  return `${hundred}|${street}`;
}

export function transcriptText(segments: Segment[]): string {
  return segments
    .filter((s) => s.text.trim())
    .map((s) => `[${mmss(s.t)}] ${s.speaker}: ${s.text.trim()}`)
    .join('\n');
}

/** Plain words only, for extraction and embedding. */
export function transcriptPlain(segments: Segment[]): string {
  return segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ');
}
