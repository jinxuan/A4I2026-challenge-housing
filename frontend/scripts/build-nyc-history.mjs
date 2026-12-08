// Builds public/data/nyc-311-history.json: HPD housing complaints by ZIP code, year
// and category, from NYC Open Data "311 Service Requests" (erm2-nwe9, 2020 to present).
//
// Why a snapshot: each yearly aggregate takes about a minute on the public API, far
// too slow to run when someone opens the map. Re-run with `npm run data:nyc-history`.
// Optional: set NYC_OPEN_DATA_APP_TOKEN to raise the anonymous rate limit.
import { mkdir, writeFile } from 'node:fs/promises';

const URL_BASE = 'https://data.cityofnewyork.us/resource/erm2-nwe9.json';
const TOKEN = process.env.NYC_OPEN_DATA_APP_TOKEN;
const FIRST_YEAR = 2020;
const now = new Date();
const years = Array.from({ length: now.getFullYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);

export const CATEGORIES = ['heat', 'water', 'electric', 'unsanitary', 'other'];
function category(type) {
  const t = (type || '').toUpperCase();
  if (t === 'HEAT/HOT WATER' || t === 'HEATING') return 0;
  if (t === 'WATER LEAK' || t === 'PLUMBING') return 1;
  if (t === 'ELECTRIC') return 2;
  if (t === 'UNSANITARY CONDITION') return 3;
  return 4;
}

async function fetchYear(year, attempt = 1) {
  const params = new URLSearchParams({
    $select: 'incident_zip, complaint_type, count(*) as n, avg(latitude) as lat, avg(longitude) as lon',
    $where: `agency='HPD' AND created_date between '${year}-01-01T00:00:00' and '${year}-12-31T23:59:59' AND latitude IS NOT NULL AND incident_zip IS NOT NULL`,
    $group: 'incident_zip, complaint_type',
    $limit: '50000',
  });
  try {
    const res = await fetch(`${URL_BASE}?${params}`, { headers: TOKEN ? { 'X-App-Token': TOKEN } : {}, signal: AbortSignal.timeout(280000) });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const rows = await res.json();
    console.log(`${year}: ${rows.length} rows`);
    return rows;
  } catch (err) {
    if (attempt >= 3) throw new Error(`${year} failed after 3 attempts: ${err.message}`);
    console.log(`${year}: attempt ${attempt} failed (${err.message}), retrying`);
    return fetchYear(year, attempt + 1);
  }
}

const zips = new Map(); // zip -> { zip, sumLat, sumLon, total, counts: { [year]: number[5] } }
const results = await Promise.all(years.map((y) => fetchYear(y).then((rows) => [y, rows])));
for (const [year, rows] of results) {
  for (const r of rows) {
    const zip = String(r.incident_zip).trim();
    const n = Number(r.n);
    const lat = Number(r.lat);
    const lon = Number(r.lon);
    if (!/^\d{5}$/.test(zip) || !n || !lat || !lon) continue;
    let z = zips.get(zip);
    if (!z) zips.set(zip, (z = { zip, sumLat: 0, sumLon: 0, total: 0, counts: {} }));
    z.sumLat += lat * n;
    z.sumLon += lon * n;
    z.total += n;
    (z.counts[year] ??= [0, 0, 0, 0, 0])[category(r.complaint_type)] += n;
  }
}

const out = {
  dataset: { id: 'erm2-nwe9', name: 'NYC Open Data · 311 Service Requests', filter: "agency = 'HPD'", url: 'https://data.cityofnewyork.us/resource/erm2-nwe9' },
  retrievedAt: now.toISOString(),
  partialYear: now.getFullYear(),
  years,
  categories: CATEGORIES,
  zips: [...zips.values()]
    .filter((z) => z.total >= 25) // drop stray mis-keyed ZIPs
    .map((z) => ({ zip: z.zip, lat: +(z.sumLat / z.total).toFixed(5), lon: +(z.sumLon / z.total).toFixed(5), counts: z.counts }))
    .sort((a, b) => a.zip.localeCompare(b.zip)),
};
await mkdir(new URL('../public/data/', import.meta.url), { recursive: true });
await writeFile(new URL('../public/data/nyc-311-history.json', import.meta.url), JSON.stringify(out));
console.log(`Wrote ${out.zips.length} ZIP codes, ${years[0]}-${years.at(-1)}`);
