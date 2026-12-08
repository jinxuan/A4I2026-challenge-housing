/**
 * NYC Open Data integration: live 311 housing complaints for New York.
 *
 * Dataset: "311 Service Requests" (Socrata id erm2-nwe9) on data.cityofnewyork.us,
 * filtered to agency = 'HPD' (Housing Preservation & Development).
 *
 * Privacy: the query sends only a street name and a 100-block house-number pattern
 * (e.g. "15__ GRAND CONCOURSE"). The tenant's exact address, unit and transcript are
 * never sent. Returned addresses are masked back to the 100-block before display, in
 * line with the app's evidentiary boundary.
 *
 * What the dataset does NOT give us, and how that is handled:
 *  - No census tract column → the GEOID is filled only when the block is one the app
 *    already knows; otherwise it is left empty (shown as "not resolved").
 *  - No violation count → `violation_count` is null (shown as "n/a"); the
 *    zero-violation filter fires only when the resolution text says none was issued.
 *  - No embeddings client-side → similarity for these rows is keyword overlap, and
 *    the UI labels it that way. True VECTOR_SEARCH needs the backend.
 */
import type { Complaint311, Geoid } from '../types';

export const NYC_311_DATASET = { id: 'erm2-nwe9', name: 'NYC Open Data · 311 Service Requests (HPD)', url: 'https://data.cityofnewyork.us/resource/erm2-nwe9.json' };
const TOKEN = import.meta.env.VITE_NYC_OPEN_DATA_APP_TOKEN?.trim();
const MONTHS_BACK = 12;
const ROW_LIMIT = 200;

interface Row {
  unique_key: string;
  created_date: string;
  closed_date?: string;
  complaint_type?: string;
  descriptor?: string;
  descriptor_2?: string;
  location_type?: string;
  incident_address?: string;
  street_name?: string;
  status?: string;
  resolution_description?: string;
}

const ABBREV: [RegExp, string][] = [
  [/\bST\b/g, 'STREET'], [/\bAVE?\b/g, 'AVENUE'], [/\bBLVD\b/g, 'BOULEVARD'], [/\bRD\b/g, 'ROAD'],
  [/\bDR\b/g, 'DRIVE'], [/\bPL\b/g, 'PLACE'], [/\bPKWY\b/g, 'PARKWAY'], [/\bLN\b/g, 'LANE'],
  [/^E\b/, 'EAST'], [/^W\b/, 'WEST'], [/^N\b/, 'NORTH'], [/^S\b/, 'SOUTH'],
];

/** "E 116th St" → "EAST 116 STREET", the form the 311 dataset uses. */
export function toNycStreet(street: string): string {
  let s = street.toUpperCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/\b(\d+)(ST|ND|RD|TH)\b/g, '$1');
  for (const [re, full] of ABBREV) s = s.replace(re, full);
  return s;
}

const NO_VIOLATION = /no violations? (?:were|was) (?:issued|found|observed)|did not observe|conditions? (?:were|was) not observed/i;
const title = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

function mapRow(r: Row, blockNumber: number, street: string, geoid: Geoid): Complaint311 {
  const noViolation = NO_VIOLATION.test(r.resolution_description ?? '');
  const detail = [r.descriptor, r.descriptor_2].filter(Boolean).join(' · ');
  // HPD takes residential complaints only; anything else on the record is treated as non-residential.
  const residential = /apartment|building|residential/i.test(r.location_type ?? '');
  return {
    request_id: r.unique_key,
    metro: 'nyc',
    block_address: `${blockNumber} Block of ${title(street)}`, // exact house number deliberately dropped
    census_tract_geoid: geoid,
    raw_complaint_type: title(r.complaint_type ?? 'Unspecified'),
    description: `${detail}${r.resolution_description ? `${detail ? '. ' : ''}${r.resolution_description}` : ''}`.slice(0, 260),
    property_type: residential ? 'Residential' : 'Commercial',
    inspection_status: noViolation ? `${r.status ?? 'Unknown'} - No Violation Found` : (r.status ?? 'Unknown'),
    violation_count: noViolation ? 0 : null,
    opened_date: (r.created_date ?? '').slice(0, 10),
    closed_date: r.closed_date ? r.closed_date.slice(0, 10) : null,
  };
}

/** Recent HPD 311 complaints on one 100-block. Throws on network or API error. */
export async function fetchNyc311Block(blockNumber: number, street: string, geoid: Geoid): Promise<Complaint311[]> {
  const nycStreet = toNycStreet(street);
  const since = new Date();
  since.setMonth(since.getMonth() - MONTHS_BACK);
  const hundreds = blockNumber >= 100 ? String(Math.floor(blockNumber / 100)) : '';
  const where = [
    "agency = 'HPD'",
    `street_name = '${nycStreet.replace(/'/g, "''")}'`,
    `incident_address like '${hundreds}__ %'`,
    `created_date > '${since.toISOString().slice(0, 19)}'`,
  ].join(' AND ');
  const params = new URLSearchParams({
    $select: 'unique_key,created_date,closed_date,complaint_type,descriptor,descriptor_2,location_type,incident_address,street_name,status,resolution_description',
    $where: where,
    $order: 'created_date DESC',
    $limit: String(ROW_LIMIT),
  });
  const res = await fetch(`${NYC_311_DATASET.url}?${params}`, { headers: TOKEN ? { 'X-App-Token': TOKEN } : undefined });
  if (!res.ok) throw new Error(`NYC Open Data returned ${res.status} ${res.statusText}`);
  const rows = (await res.json()) as Row[];
  return rows.map((r) => mapRow(r, blockNumber, nycStreet, geoid));
}
