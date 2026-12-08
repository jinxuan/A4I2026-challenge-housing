import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Badge, Callout, Info } from '../components/ui';
import { num } from '../lib/format';
import { loadGoogleMaps, mapsConfig } from '../lib/googleMaps';
import { useCase } from '../state/CaseContext';

const CENTER = { lat: 40.73, lng: -73.94 };
/** Circle colours per category, read from the design tokens so both themes match. */
const CAT_TOKEN: Record<string, string> = { all: '--sage', heat: '--amber', water: '--indigo', electric: '--rose', unsanitary: '--sage' };
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#2a6f68';

/** Snapshot written by scripts/build-nyc-history.mjs from NYC Open Data (erm2-nwe9). */
interface History {
  dataset: { id: string; name: string; filter: string; url: string };
  retrievedAt: string;
  partialYear: number;
  years: number[];
  categories: string[];
  zips: { zip: string; lat: number; lon: number; counts: Record<string, number[]> }[];
}

type Cat = 'all' | 'heat' | 'water' | 'electric' | 'unsanitary';
const CATS: { id: Cat; label: string; idx: number | null }[] = [
  { id: 'all', label: 'All housing', idx: null },
  { id: 'heat', label: 'Heat / hot water', idx: 0 },
  { id: 'water', label: 'Leaks / plumbing', idx: 1 },
  { id: 'electric', label: 'Electrical', idx: 2 },
  { id: 'unsanitary', label: 'Unsanitary', idx: 3 },
];

function count(z: History['zips'][number], year: number, idx: number | null): number {
  const c = z.counts[String(year)];
  if (!c) return 0;
  return idx === null ? c.reduce((s, v) => s + v, 0) : c[idx];
}

export default function HistoryMap() {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [year, setYear] = useState<number>(0);
  const [cat, setCat] = useState<Cat>('heat');
  const [zip, setZip] = useState<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const gmap = useRef<google.maps.Map | null>(null);
  const gmarkers = useRef<google.maps.Marker[]>([]);
  const [provider, setProvider] = useState<'google' | 'osm' | null>(null);
  const [mapNote, setMapNote] = useState('');
  const maps = useSyncExternalStore(mapsConfig.subscribe, mapsConfig.get);
  const { theme } = useCase();

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/nyc-311-history.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`snapshot not found (${r.status})`);
        return r.json() as Promise<History>;
      })
      .then((d) => {
        setData(d);
        // Default to the last complete year.
        const full = d.years.filter((y) => y !== d.partialYear);
        setYear(full[full.length - 1] ?? d.years[d.years.length - 1]);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  // Google Maps when a key is set and accepted; OpenStreetMap tiles otherwise.
  useEffect(() => {
    if (!holder.current || !data) return;
    const el = holder.current;
    let cancelled = false;
    const useOsm = () => {
      if (cancelled) return;
      const m = L.map(el, { center: [CENTER.lat, CENTER.lng], zoom: 11, minZoom: 10, maxZoom: 15, scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
      layer.current = L.layerGroup().addTo(m);
      map.current = m;
      setProvider('osm');
    };
    if (maps.key && !maps.authFailed) {
      loadGoogleMaps()
        .then((gm) => {
          if (cancelled) return;
          gmap.current = new gm.Map(el, {
            center: CENTER,
            zoom: 11,
            minZoom: 10,
            maxZoom: 16,
            colorScheme: theme === 'dark' ? 'DARK' : 'LIGHT',
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            clickableIcons: false,
            gestureHandling: 'cooperative',
          });
          setProvider('google');
        })
        .catch((e: Error) => {
          setMapNote(e.message);
          useOsm();
        });
    } else {
      useOsm();
    }
    return () => {
      cancelled = true;
      gmarkers.current.forEach((mk) => mk.setMap(null));
      gmarkers.current = [];
      gmap.current = null;
      map.current?.remove();
      map.current = null;
      layer.current = null;
      el.replaceChildren();
      el.removeAttribute('class');
      setProvider(null);
    };
  }, [data, maps.key, maps.authFailed, theme]);

  const idx = CATS.find((c) => c.id === cat)!.idx;
  const ranked = useMemo(() => {
    if (!data || !year) return [];
    return data.zips.map((z) => ({ z, n: count(z, year, idx) })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  }, [data, year, idx]);
  // One scale across all years so circles are comparable as the slider moves.
  const max = useMemo(() => (data ? Math.max(1, ...data.zips.flatMap((z) => data.years.map((y) => count(z, y, idx)))) : 1), [data, idx]);

  useEffect(() => {
    if (provider === 'google' && gmap.current) {
      gmarkers.current.forEach((mk) => mk.setMap(null));
      const colour = token(CAT_TOKEN[cat]);
      // Largest first so small circles stay clickable on top.
      gmarkers.current = ranked.map(({ z, n }, i) => {
        const mk = new google.maps.Marker({
          map: gmap.current,
          position: { lat: z.lat, lng: z.lon },
          title: `ZIP ${z.zip} · ${num(n)} complaints · ${year}`,
          zIndex: i,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 3 + Math.sqrt(n / max) * 26,
            fillColor: colour,
            fillOpacity: z.zip === zip ? 0.78 : 0.38,
            strokeColor: colour,
            strokeWeight: z.zip === zip ? 2.4 : 1.2,
          },
        });
        mk.addListener('click', () => setZip(z.zip));
        return mk;
      });
      return;
    }
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    // Largest first so small circles stay clickable on top.
    for (const { z, n } of ranked) {
      L.circleMarker([z.lat, z.lon], { radius: 3 + Math.sqrt(n / max) * 26, className: `zip-dot${z.zip === zip ? ' sel' : ''}` })
        .bindTooltip(`ZIP ${z.zip} · ${num(n)} complaints · ${year}`, { direction: 'top' })
        .on('click', () => setZip(z.zip))
        .addTo(g);
    }
  }, [ranked, max, zip, year, provider, cat, theme]);

  const sel = data?.zips.find((z) => z.zip === zip) ?? null;
  const total = ranked.reduce((s, r) => s + r.n, 0);
  const partial = data && year === data.partialYear;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Complaint history map
            <Info label="About this map">
              Each circle is a New York ZIP code, sized by the number of HPD housing complaints made through 311 in the selected year. Counts come from NYC Open Data and are grouped by ZIP: no addresses are shown. The circle sits at the average location of that ZIP’s complaints.
              <br />
              <br />
              Read counts as reporting volume, not as a measure of conditions. Bigger and denser ZIP codes file more complaints, and tenants who fear retaliation or don’t expect a response file fewer. A small circle in a high-rent-burden area can mean silent distress.
            </Info>
          </h1>
        </div>
        {data && (
          <span className="row">
            <Badge tone="sage">NYC Open Data · historical</Badge>
            {provider && <Badge tone={provider === 'google' ? 'sage' : 'neutral'}>{provider === 'google' ? 'Google Maps' : 'OpenStreetMap'}</Badge>}
            <Info label="Source and freshness" align="right">
              {data.dataset.name} (<span className="mono">{data.dataset.id}</span>), filtered to <span className="mono">{data.dataset.filter}</span>. The dataset starts in {data.years[0]}. Snapshot retrieved {new Date(data.retrievedAt).toLocaleString()}; {data.partialYear} is a partial year. Rebuild it with <span className="mono">npm run data:nyc-history</span>. The base map is Google Maps when an API key is set under Provenance → Google Maps, and OpenStreetMap otherwise (tiles © OpenStreetMap contributors).
            </Info>
          </span>
        )}
      </div>

      {error && (
        <Callout tone="amber" title="History snapshot is not available">
          {error}. Build it with <span className="mono">npm run data:nyc-history</span> in the frontend folder, then reload.
        </Callout>
      )}

      {(maps.authFailed || mapNote) && (
        <Callout tone="amber" title="Google Maps is not available">
          {maps.authFailed ? 'Google rejected the API key (check that the Maps JavaScript API is enabled, billing is on, and this site is an allowed referrer)' : mapNote}. Showing OpenStreetMap instead.
        </Callout>
      )}

      {data && (
        <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1.7fr) minmax(280px, 1fr)' }}>
          <section className="glass" aria-label="Map of complaints by ZIP code">
            <div className="row between" style={{ marginBottom: 12 }}>
              <div className="seg" role="group" aria-label="Complaint category">
                {CATS.map((c) => (
                  <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>
              <label className="row" style={{ gap: 8 }}>
                <span className="eyebrow">Year</span>
                <input type="range" min={data.years[0]} max={data.years[data.years.length - 1]} step={1} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year" />
                <b className="num">{year}</b>
                {partial && <Badge tone="amber">Partial year</Badge>}
              </label>
            </div>
            <div className={`map-frame cat-${cat}`}>
              <div ref={holder} style={{ height: '100%' }} />
            </div>
            <div className="row small muted num" style={{ marginTop: 8 }}>
              <span>
                {num(total)} complaints · {ranked.length} ZIP codes · {year}
              </span>
            </div>
          </section>

          <div className="stack">
            <section className="glass" aria-live="polite">
              <header>
                <h2>{sel ? `ZIP ${sel.zip}` : 'Select a ZIP code'}</h2>
                {sel && (
                  <button className="btn sm" onClick={() => setZip(null)}>
                    Clear
                  </button>
                )}
              </header>
              {!sel ? (
                <p className="small muted">Click a circle or a row below.</p>
              ) : (
                <>
                  <div className="eyebrow" style={{ marginBottom: 6 }}>{CATS.find((c) => c.id === cat)!.label} by year</div>
                  <div className="trend" role="img" aria-label={`Complaints by year for ZIP ${sel.zip}: ${data.years.map((y) => `${y}: ${count(sel, y, idx)}`).join(', ')}`}>
                    {(() => {
                      const peak = Math.max(1, ...data.years.map((y) => count(sel, y, idx)));
                      return data.years.map((y) => (
                        <div key={y} className={y === year ? 'cur' : ''}>
                          <span>{num(count(sel, y, idx))}</span>
                          <i style={{ height: `${(count(sel, y, idx) / peak) * 70}%` }} />
                          <span>{String(y).slice(2)}{y === data.partialYear ? '*' : ''}</span>
                        </div>
                      ));
                    })()}
                  </div>
                  <hr className="divider" />
                  <div className="eyebrow" style={{ marginBottom: 6 }}>{year} by category</div>
                  {CATS.filter((c) => c.idx !== null).map((c) => (
                    <div key={c.id} className="row between small" style={{ padding: '2px 0' }}>
                      <span>{c.label}</span>
                      <b className="num">{num(count(sel, year, c.idx))}</b>
                    </div>
                  ))}
                  <div className="row between small" style={{ padding: '2px 0' }}>
                    <span>Other housing</span>
                    <b className="num">{num(count(sel, year, 4))}</b>
                  </div>
                </>
              )}
            </section>

            <section className="glass">
              <header>
                <h2>Most complaints, {year}</h2>
              </header>
              {ranked.slice(0, 10).map((r, i) => (
                <button key={r.z.zip} className="rank" aria-pressed={r.z.zip === zip} onClick={() => { setZip(r.z.zip); map.current?.panTo([r.z.lat, r.z.lon]); gmap.current?.panTo({ lat: r.z.lat, lng: r.z.lon }); }}>
                  <span className="num muted">{i + 1}</span>
                  <span className="mono">{r.z.zip}</span>
                  <span className="bar-track">
                    <span className="bar-fill sel" style={{ display: 'block', width: `${(r.n / ranked[0].n) * 100}%` }} />
                  </span>
                  <span className="num" style={{ textAlign: 'right' }}>{num(r.n)}</span>
                </button>
              ))}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
