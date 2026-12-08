import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Badge, Info } from '../components/ui';
import { METROS } from '../data/metros';
import { num, pct, signed } from '../lib/format';
import { useCase } from '../state/CaseContext';
import type { EquityAudit, Geoid, TractContext } from '../types';

export default function Equity() {
  const c = useCase();
  const metro = METROS[c.metro];
  const [tracts, setTracts] = useState<TractContext[]>([]);
  const [selected, setSelected] = useState<Geoid[]>([]);
  const [audit, setAudit] = useState<EquityAudit | null>(null);

  const briefGeoid = c.brief?.metro === c.metro ? c.brief.tract?.census_tract_geoid : undefined;

  useEffect(() => {
    let live = true;
    void api.listTracts(c.metro).then((t) => {
      if (!live) return;
      // Prioritisation uses NON-audit columns only: severe burden, then modeled filings.
      const sorted = [...t].sort((a, b) => b.severe_burden_pct - a.severe_burden_pct || b.annual_modeled_filings - a.annual_modeled_filings);
      setTracts(sorted);
      setSelected(briefGeoid ? [briefGeoid] : sorted.slice(0, 2).map((x) => x.census_tract_geoid));
    });
    return () => {
      live = false;
    };
  }, [c.metro, briefGeoid]);

  // Audit runs AFTER the selection exists, as a separate call.
  useEffect(() => {
    let live = true;
    void api.getEquityAudit(c.metro, selected).then((a) => live && setAudit(a));
    return () => {
      live = false;
    };
  }, [c.metro, selected]);

  const toggle = (g: Geoid) => setSelected((s) => (s.includes(g) ? s.filter((x) => x !== g) : [...s, g]));
  const maxQ = useMemo(() => Math.max(1, ...tracts.flatMap((t) => t.quarterly_modeled_filings)), [tracts]);
  const scale = useMemo(() => Math.max(10, ...(audit?.rows ?? []).flatMap((r) => [r.selected, r.baseline])), [audit]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Neighborhood context &amp; equity audit
            <Info label="About this page">Tract-level context for {metro.name}, then a post-output check of who the selected tracts do and do not include.</Info>
          </h1>
        </div>
      </div>

      <section className="glass" aria-labelledby="tr-h">
        <header>
          <h2 id="tr-h">
            Tract metrics
            <Info label="About tract metrics">
              Ordered by severe rent burden, then modeled filings. No demographic column is used to order or select. Tick tracts to include them in the audit below.
            </Info>
          </h2>
        </header>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Audit</th>
                <th>census_tract_geoid</th>
                <th className="num">Renter households</th>
                <th className="num">Rent 50%+ (count)</th>
                <th className="num">Severe burden</th>
                <th className="num">no_vehicle_rate</th>
                <th>Modeled filings by quarter</th>
                <th className="num">Annual (modeled)</th>
                <th className="num">Open res. 311</th>
                <th>Flag</th>
              </tr>
            </thead>
            <tbody>
              {tracts.map((t) => (
                <tr key={t.census_tract_geoid}>
                  <td>
                    <input type="checkbox" checked={selected.includes(t.census_tract_geoid)} onChange={() => toggle(t.census_tract_geoid)} aria-label={`Include tract ${t.census_tract_geoid} in the audit`} />
                  </td>
                  <td className="mono">
                    {t.census_tract_geoid}
                    {t.census_tract_geoid === briefGeoid && (
                      <div>
                        <Badge tone="sage">Current case</Badge>
                      </div>
                    )}
                  </td>
                  <td className="num">{num(t.renter_households)}</td>
                  <td className="num">{num(t.renter_hh_rent_50_pct_plus_count)}</td>
                  <td className="num">{pct(t.severe_burden_pct)}</td>
                  <td className="num">{pct(t.no_vehicle_rate)}</td>
                  <td>
                    <span className="qbars" aria-hidden="true">
                      {t.quarterly_modeled_filings.map((q, i) => (
                        <i key={i} style={{ height: `${Math.max(12, (q / maxQ) * 100)}%` }} />
                      ))}
                    </span>{' '}
                    <span className="small num muted">{t.quarterly_modeled_filings.join(' · ')}</span>
                  </td>
                  <td className="num">
                    <b>{num(t.annual_modeled_filings)}</b>
                  </td>
                  <td className="num">{num(t.open_residential_311)}</td>
                  <td>{t.silent_distress_flag ? <Badge tone="amber">Silent distress risk</Badge> : <span className="muted small">none</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>
          Metro baseline: severe burden <span className="num">{pct(metro.baselineSevereBurdenPct)}</span>, no vehicle <span className="num">{pct(metro.baselineNoVehicleRate)}</span>. Annual filings are the four modeled quarters summed once per tract before any join to 311 counts, so 311 rows are never repeated four times. Filings are modeled, not court dockets.
        </p>
      </section>

      <section className="glass" aria-labelledby="au-h" style={{ marginTop: 16 }}>
        <header>
          <h2 id="au-h">
            Post-output equity audit
            <Info label="About the equity audit">
              audit_* shares are compared with the metro only after tracts have been selected. They are read here and nowhere else: they are not inputs to search, ranking, relief eligibility or triage.
            </Info>
          </h2>
          <div className="legend" aria-hidden="true">
            <span>
              <i style={{ background: 'var(--sage)' }} />
              Selected tracts ({selected.length})
            </span>
            <span>
              <i style={{ background: 'var(--indigo)', opacity: 0.75 }} />
              Metro baseline
            </span>
          </div>
        </header>

        {selected.length === 0 || !audit || audit.rows.length === 0 ? (
          <p className="muted">Select at least one tract.</p>
        ) : (
          <div className="grid-2">
            <div>
              {audit.rows.map((r) => (
                <div className="bar-row" key={r.key}>
                  <div>
                    <div style={{ fontWeight: 550 }}>{r.label}</div>
                    <div className="mono small muted">{r.kind === 'audit' ? r.key : r.key === 'severe_burden' ? 'renter_hh_rent_50_pct_plus_count' : r.key}</div>
                  </div>
                  <div className="bars" role="img" aria-label={`${r.label}: selected ${pct(r.selected)}, baseline ${pct(r.baseline)}`}>
                    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <div className="bar-track" style={{ flex: 1 }}>
                        <div className="bar-fill sel" style={{ width: `${(r.selected / scale) * 100}%` }} />
                      </div>
                      <span className="bar-val" style={{ width: 44, textAlign: 'right' }}>{pct(r.selected)}</span>
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <div className="bar-track" style={{ flex: 1 }}>
                        <div className="bar-fill base" style={{ width: `${(r.baseline / scale) * 100}%` }} />
                      </div>
                      <span className="bar-val" style={{ width: 44, textAlign: 'right' }}>{pct(r.baseline)}</span>
                    </div>
                  </div>
                  <div className="num" style={{ textAlign: 'right', fontWeight: 600, color: Math.abs(r.delta) >= 5 ? 'var(--amber)' : 'var(--ink-2)' }}>
                    {signed(r.delta)} pts
                  </div>
                </div>
              ))}
            </div>
            <div className="stack">
              <h3>
                What this means
                <Info label="Silent distress" align="right">
                  A tract with high rent burden and few or no open 311s is not necessarily in good repair. Tenants who fear retaliation, lack transport, or don’t expect a response report less. Treat low complaint volume in a high-burden tract as a reason for outreach.
                </Info>
              </h3>
              <ul style={{ margin: 0, paddingLeft: 18 }} className="stack">
                {audit.commentary.map((x, i) => (
                  <li key={i} className="small">
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
