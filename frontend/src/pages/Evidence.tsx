import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { SOURCE_LABEL, dataStatus } from '../api/complaintSource';
import { api } from '../api';
import { Badge, BoundaryInfo, Info, VerdictBadges } from '../components/ui';
import { HAZARD_LABELS, METROS } from '../data/metros';
import { sim } from '../lib/format';
import { useCase } from '../state/CaseContext';
import type { ReliefProgram, ScoredComplaint, Statute } from '../types';

type Tab = '311' | 'statutes' | 'programs';
type View = 'corroborated' | 'excluded' | 'all';

const CATEGORY: Record<Statute['category'], string> = {
  habitability: 'Habitability duty',
  remedy: 'Tenant remedy',
  retaliation: 'Retaliation / other defense',
};

export default function Evidence() {
  const c = useCase();
  const [tab, setTab] = useState<Tab>('311');
  const [view, setView] = useState<View>('corroborated');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ScoredComplaint[]>([]);
  const [statutes, setStatutes] = useState<Statute[]>([]);
  const [programs, setPrograms] = useState<ReliefProgram[]>([]);
  const data = useSyncExternalStore(dataStatus.subscribe, dataStatus.get);

  useEffect(() => {
    let live = true;
    void api.searchComplaints({ metro: c.metro, transcript: c.transcript, signals: c.signals }).then((r) => live && setRows(r));
    return () => {
      live = false;
    };
  }, [c.metro, c.transcript, c.signals, data.nycLive]);

  useEffect(() => {
    void api.listStatutes(c.metro).then(setStatutes);
    void api.listPrograms().then(setPrograms);
  }, [c.metro]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => view === 'all' || r.verdict === view)
      .filter((r) => !q || `${r.request_id} ${r.block_address} ${r.raw_complaint_type} ${r.inspection_status} ${r.property_type}`.toLowerCase().includes(q));
  }, [rows, view, query]);

  const counts = { corroborated: rows.filter((r) => r.verdict === 'corroborated').length, excluded: rows.filter((r) => r.verdict === 'excluded').length, all: rows.length };
  const hasIntake = c.signals.hazards.length > 0;
  const openCases = c.brief?.corroborated.length ?? counts.corroborated;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Evidence &amp; relief explorer
            <Info label="About this explorer">Inspect every loaded 311 record with the reason it was kept or excluded, the statutes for {METROS[c.metro].name}, and the four relief programs side by side.</Info>
          </h1>
        </div>
        <div className="seg" role="group" aria-label="Explorer section">
          {(['311', 'statutes', 'programs'] as Tab[]).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === '311' ? '311 & decoy audit' : t === 'statutes' ? 'Housing statutes' : 'Relief programs'}
            </button>
          ))}
        </div>
      </div>

      {tab === '311' && (
        <section className="glass stack">
          <div className="row between">
            <div className="seg" role="group" aria-label="Record view">
              <button aria-pressed={view === 'corroborated'} onClick={() => setView('corroborated')}>
                Corroborated open residential <span className="num">({counts.corroborated})</span>
              </button>
              <button aria-pressed={view === 'excluded'} onClick={() => setView('excluded')}>
                Filtered out / decoys <span className="num">({counts.excluded})</span>
              </button>
              <button aria-pressed={view === 'all'} onClick={() => setView('all')}>
                All loaded <span className="num">({counts.all})</span>
              </button>
            </div>
            <input className="input" style={{ maxWidth: 260 }} placeholder="Filter by id, block, type, status" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter records" />
          </div>

          <div className="row">
            <Badge tone={data.source === 'nyc-open-data' ? 'sage' : data.source === 'fixture' ? 'indigo' : 'amber'}>{SOURCE_LABEL[data.source]}</Badge>
            <BoundaryInfo />
            <Info label="How records are scored and filtered">
              {hasIntake ? `Scored against the current intake (${c.signals.hazards.map((h) => HAZARD_LABELS[h]).join(', ')}${c.signals.block ? `, ${c.signals.block}` : ''}).` : 'There are no hazards in the current intake, so similarity is low for every row. Load a sample intake to see scoring and filtering at work.'}{' '}
              Hard filter: property_type = 'Residential' AND closed_date IS NULL, plus a violation check. A record that fails is shown with the reason.
              {data.source === 'nyc-open-data' && ' These are live rows from the last 12 months with addresses masked to the 100-block; the score is a keyword match, and violation counts are not published in this dataset.'}
              {data.source === 'fixture-fallback' && ` NYC Open Data could not be reached (${data.error}), so fixture rows are shown.`}
            </Info>
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>request_id</th>
                  <th>block_address</th>
                  <th>raw_complaint_type</th>
                  <th>property_type</th>
                  <th>inspection_status</th>
                  <th>closed_date</th>
                  <th className="num">Match score</th>
                  <th>Verdict and reason</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={8} className="muted">
                      No records in this view.
                    </td>
                  </tr>
                )}
                {shown.map((r) => (
                  <tr key={r.request_id} className={r.verdict}>
                    <td className="mono">{r.request_id}</td>
                    <td>
                      {r.block_address}
                      <div className="mono small muted">{r.census_tract_geoid || 'tract not resolved'}</div>
                    </td>
                    <td>
                      {r.raw_complaint_type}
                      <div className="small muted">{r.description}</div>
                    </td>
                    <td>{r.property_type}</td>
                    <td>
                      {r.inspection_status}
                      <div className="small muted num">{r.violation_count === null ? 'violations: n/a' : `${r.violation_count} violation(s)`}</div>
                    </td>
                    <td className="mono">{r.closed_date ?? 'NULL'}</td>
                    <td className="num">{sim(r.similarity)}</td>
                    <td style={{ minWidth: 240 }}>
                      <VerdictBadges c={r} />
                      {r.exclusion_reasons.map((x) => (
                        <div key={x.code} className="small" style={{ marginTop: 4 }}>
                          <b style={{ color: 'var(--rose)' }}>{x.label}.</b> {x.detail}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'statutes' && (
        <section className="grid-auto">
          {statutes.map((s) => {
            const match = c.brief?.metro === c.metro ? c.brief.statutes.find((x) => x.code_citation === s.code_citation) : undefined;
            return (
              <article key={s.code_citation} className="glass">
                <div className="row between">
                  <Badge tone="indigo">{CATEGORY[s.category]}</Badge>
                  {match && <Badge tone={match.applies ? 'sage' : 'neutral'}>{match.applies ? 'Applies to current intake' : 'Not triggered'}</Badge>}
                </div>
                <div className="mono" style={{ fontWeight: 600, marginTop: 10 }}>{s.code_citation}</div>
                <h3 style={{ margin: '2px 0 8px' }}>{s.ordinance_title}</h3>
                <p className="small">{s.summary}</p>
                <ul className="small" style={{ paddingLeft: 18, margin: '8px 0 0' }}>
                  {s.protections.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                {match && (
                  <p className="small" style={{ marginTop: 8 }}>
                    <b>Current intake:</b> {match.applicability}
                  </p>
                )}
              </article>
            );
          })}
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="row">
              <Badge tone="indigo">Fixture summaries</Badge>
              <Info label="About statute summaries">Summaries are plain-language orientation from the mock fixture. The live app renders rows from municipal_housing_ordinance_statutes; an attorney confirms current text before filing.</Info>
            </span>
          </div>
        </section>
      )}

      {tab === 'programs' && (
        <section className="glass">
          <p className="small muted" style={{ marginBottom: 10 }}>
            Compared against the current intake: <span className="num">{openCases}</span> open residential 311 record(s) on the block or tract.
          </p>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>program_name</th>
                  <th>requires_open_habitability_case</th>
                  <th>residential_tenants_only</th>
                  <th>Target use</th>
                  <th>Current intake</th>
                  <th>intake_url</th>
                </tr>
              </thead>
              <tbody>
                {programs.map((p) => {
                  const m = c.brief?.programs.find((x) => x.program_id === p.program_id);
                  const blocked = p.requires_open_habitability_case && openCases === 0;
                  return (
                    <tr key={p.program_id}>
                      <td>
                        <b>{p.program_name}</b>
                        <div className="small muted">{p.administering_agency}</div>
                      </td>
                      <td>
                        <Badge tone={p.requires_open_habitability_case ? 'amber' : 'neutral'}>{String(p.requires_open_habitability_case)}</Badge>
                      </td>
                      <td>
                        <Badge tone={p.residential_tenants_only ? 'sage' : 'rose'}>{String(p.residential_tenants_only)}</Badge>
                      </td>
                      <td className="small">{p.target_use}</td>
                      <td className="small">
                        {m ? (
                          <>
                            <Badge tone={m.eligible ? 'sage' : 'neutral'}>{m.eligible ? 'Eligible' : 'Not matched'}</Badge>
                            <div style={{ marginTop: 4 }}>{m.rationale}</div>
                          </>
                        ) : blocked ? (
                          <Badge tone="rose">Blocked: no open case</Badge>
                        ) : (
                          <span className="muted">Run triage to check fit</span>
                        )}
                      </td>
                      <td>
                        <a href={p.intake_url} target="_blank" rel="noreferrer" className="mono small">
                          {p.intake_url.replace('https://', '')}
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
