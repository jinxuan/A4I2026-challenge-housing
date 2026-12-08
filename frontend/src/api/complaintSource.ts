/**
 * Decides where 311 rows come from for a metro, and tells the UI which it was.
 *  - New York + "NYC Open Data" enabled → live rows for the reported block
 *    (or the three default blocks when no block is given yet).
 *  - Everything else, or any live failure → fixture rows (which include planted DECOY-*).
 * Live and fixture rows are never mixed in one result.
 */
import { COMPLAINTS } from '../data/fixtures';
import { METROS } from '../data/metros';
import { blockKey } from '../lib/signals';
import type { Complaint311, Geoid, IntakeSignals, MetroId } from '../types';
import { NYC_311_DATASET, fetchNyc311Block } from './nycOpenData';

export interface DataStatus {
  source: 'fixture' | 'nyc-open-data' | 'fixture-fallback';
  rows: number;
  fetchedAt: string | null;
  error: string | null;
  /** NYC only: whether the user wants live Open Data (true) or fixtures with decoys (false). */
  nycLive: boolean;
}

const LS = 'hsn.nycLive.v1';
function readPref(): boolean {
  try {
    return localStorage.getItem(LS) !== 'off';
  } catch {
    return true;
  }
}

let status: DataStatus = { source: 'fixture', rows: 0, fetchedAt: null, error: null, nycLive: readPref() };
const listeners = new Set<() => void>();
const emit = (next: Partial<DataStatus>) => {
  status = { ...status, ...next };
  listeners.forEach((l) => l());
};

export const dataStatus = {
  get: (): DataStatus => status,
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setNycLive(on: boolean): void {
    try {
      localStorage.setItem(LS, on ? 'on' : 'off');
    } catch {
      /* in-memory only */
    }
    emit({ nycLive: on });
  },
};

export const SOURCE_LABEL: Record<DataStatus['source'], string> = {
  fixture: 'Fixture 311 rows (with planted decoys)',
  'nyc-open-data': NYC_311_DATASET.name,
  'fixture-fallback': 'Fixture 311 rows (NYC Open Data unreachable)',
};

const cache = new Map<string, { at: number; rows: Promise<Complaint311[]> }>();
const TTL = 5 * 60 * 1000;

function parseBlock(text: string): { number: number; street: string } | null {
  const m = text.replace(/[.,]/g, '').match(/(\d{1,5})\s+(?:block\s+of\s+)?(.+)/i);
  return m ? { number: Math.floor(parseInt(m[1], 10) / 100) * 100, street: m[2].trim() } : null;
}

export interface LoadedComplaints {
  rows: Complaint311[];
  source: DataStatus['source'];
}

export async function loadComplaints(metro: MetroId, signals: IntakeSignals): Promise<LoadedComplaints> {
  const fixtures = () => COMPLAINTS.filter((c) => c.metro === metro);
  if (metro !== 'nyc' || !status.nycLive) {
    const rows = fixtures();
    emit({ source: 'fixture', rows: rows.length, error: null, fetchedAt: null });
    return { rows, source: 'fixture' };
  }

  const known = METROS.nyc.blocks;
  const reported = signals.block ? parseBlock(signals.block) : null;
  const targets: { number: number; street: string; geoid: Geoid }[] = reported
    ? [{ ...reported, geoid: known.find((b) => blockKey(`${b.number} ${b.street}`) === blockKey(`${reported.number} ${reported.street}`))?.geoid ?? '' }]
    : known.map((b) => ({ number: b.number, street: b.street, geoid: b.geoid }));

  try {
    const sets = await Promise.all(
      targets.map((t) => {
        const key = blockKey(`${t.number} ${t.street}`) ?? `${t.number}|${t.street}`;
        const hit = cache.get(key);
        if (hit && Date.now() - hit.at < TTL) return hit.rows;
        const rows = fetchNyc311Block(t.number, t.street, t.geoid);
        cache.set(key, { at: Date.now(), rows });
        rows.catch(() => cache.delete(key));
        return rows;
      }),
    );
    const rows = sets.flat();
    emit({ source: 'nyc-open-data', rows: rows.length, error: null, fetchedAt: new Date().toISOString() });
    return { rows, source: 'nyc-open-data' };
  } catch (err) {
    const rows = fixtures();
    emit({ source: 'fixture-fallback', rows: rows.length, error: err instanceof Error ? err.message : String(err), fetchedAt: null });
    return { rows, source: 'fixture-fallback' };
  }
}
