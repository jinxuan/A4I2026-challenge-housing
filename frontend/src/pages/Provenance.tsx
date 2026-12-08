import { Badge, BoundaryCallout, Info } from '../components/ui';
import { METROS, METRO_ORDER } from '../data/metros';
import { useCase } from '../state/CaseContext';

const TABLES: { name: string; kind: 'Real' | 'Modeled' | 'Reference'; note: string }[] = [
  { name: 'acs_tract_housing_tenure', kind: 'Real', note: 'ACS tract-level tenure, renter_hh_rent_50_pct_plus_count, no_vehicle_rate, and audit_* shares (audit use only).' },
  { name: 'municipal_311_housing_complaints', kind: 'Real', note: '311 housing complaints at 100-block precision (block_address). Contains planted DECOY-* near-miss rows. For New York this app can read live HPD 311 rows from NYC Open Data instead.' },
  { name: 'court_eviction_filings', kind: 'Modeled', note: 'Four modeled quarters per tract, calibrated to county and ACS baselines. Never a live court docket.' },
  { name: 'municipal_housing_ordinance_statutes', kind: 'Reference', note: 'code_citation, ordinance_title and protections per metro.' },
  { name: 'rental_relief_program_bulletins', kind: 'Reference', note: 'Four programs with requires_open_habitability_case, residential_tenants_only and intake_url.' },
];

const GUARDRAILS: { title: string; body: string; where: string }[] = [
  { title: 'GEOIDs are strings', body: 'census_tract_geoid is an 11-character string in every type, request body and table. It is never parsed to a number, so leading zeros survive.', where: 'types.ts → Geoid' },
  { title: 'No 4× join inflation', body: 'The four quarterly filing rows are summed to one annual row per tract before any join with 311 counts.', where: 'data/fixtures.ts → buildTracts' },
  { title: 'Vector search plus hard filters', body: "Similarity only nominates candidates. A record corroborates only if property_type = 'Residential' AND closed_date IS NULL and it is not a zero-violation inspection.", where: 'api/mockAdapter.ts → hardFilter' },
  { title: 'Decoys shown, with reasons', body: 'Excluded rows are never hidden. Each lists the filter it failed. The filter does not key on the DECOY- prefix.', where: 'Brief §1, Evidence explorer' },
  { title: 'audit_* separation', body: 'audit_* fields exist only on the EquityAudit types and are returned only by getEquityAudit, which is called after output. No search or triage request type can carry them.', where: 'types.ts, data/auditFixtures.ts' },
  { title: 'Emotion cues stay advisory', body: 'Tenant state is estimated from wording and voice pace with the triggering phrases shown. Only a counselor-confirmed state reaches the brief, as a communication note. It is never read by search, eligibility or ranking.', where: 'lib/emotion.ts, api/mockAdapter.ts → triage' },
  { title: 'Explanations behind "i"', body: 'Screens show data, labels and actions. Explanatory wording sits behind an information button next to the thing it explains. Alerts that need action stay visible.', where: 'components/ui.tsx → Info' },
  { title: 'Evidentiary boundary', body: 'Every surface that shows 311 or filing data repeats that it is block-level or modeled, not unit-level or a docket.', where: 'components/ui.tsx → BoundaryCallout' },
];

export default function Provenance() {
  const { metro } = useCase();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Data provenance, stack &amp; guardrails
            <Info label="About this page">What is real, what is modeled, how the agent reaches its answers, and the rules the interface enforces. This is the reference page, so its explanations are shown in full.</Info>
          </h1>
        </div>
      </div>

      <div className="stack">
        <section className="glass">
          <header>
            <h2>Data provenance</h2>
          </header>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Status</th>
                  <th>What it is</th>
                </tr>
              </thead>
              <tbody>
                {TABLES.map((t) => (
                  <tr key={t.name}>
                    <td className="mono">{t.name}</td>
                    <td>
                      <Badge tone={t.kind === 'Real' ? 'sage' : t.kind === 'Modeled' ? 'indigo' : 'neutral'}>{t.kind}</Badge>
                    </td>
                    <td className="small">{t.note}</td>
                  </tr>
                ))}
                <tr>
                  <td className="mono">DECOY-*</td>
                  <td>
                    <Badge tone="rose">Planted</Badge>
                  </td>
                  <td className="small">Near-miss 311 rows (commercial, closed or abated, zero-violation) inserted to test that semantic search is paired with relational filters.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 12 }}>
            <BoundaryCallout />
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>Metro scope</h2>
          </header>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Metro</th>
                  <th>State FIPS</th>
                  <th>Counties</th>
                  <th>Structure note</th>
                </tr>
              </thead>
              <tbody>
                {METRO_ORDER.map((id) => (
                  <tr key={id}>
                    <td>
                      <b>{METROS[id].name}</b> {id === metro && <Badge tone="sage">Selected</Badge>}
                    </td>
                    <td className="mono">{METROS[id].stateFips}</td>
                    <td className="small">{METROS[id].countyLabel}</td>
                    <td className="small">{METROS[id].structureNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>Agent architecture</h2>
          </header>
          <ol className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
            <li>
              <b>ADK agent</b> (Cloud Run or Agent Runtime) holds the multi-turn conversation and decides which tools to call.
            </li>
            <li>
              <b>BigQuery <span className="mono">AI.EMBED</span></b> with <span className="mono">gemini-embedding-2</span> embeds the edited transcript.
            </li>
            <li>
              <b><span className="mono">VECTOR_SEARCH</span></b> retrieves the nearest 311 complaints for the selected metro.
            </li>
            <li>
              <b>Custom filter tool</b> applies the hard relational predicates and returns kept and excluded rows, each with reasons.
            </li>
            <li>
              <b>MCP tools</b> look up statutes and relief program bulletins.
            </li>
            <li>
              <b>Tract tool</b> reads ACS tenure and the pre-aggregated modeled filings by string GEOID.
            </li>
            <li>
              <b>Equity audit tool</b> runs only after the output exists and is the only tool that reads <span className="mono">audit_*</span>.
            </li>
          </ol>
        </section>

        <section className="glass">
          <header>
            <h2>Guardrails enforced in this frontend</h2>
          </header>
          <div className="grid-auto">
            {GUARDRAILS.map((g) => (
              <div key={g.title} className="glass tight sunken">
                <h3>{g.title}</h3>
                <p className="small" style={{ margin: '4px 0 6px' }}>{g.body}</p>
                <span className="mono small muted">{g.where}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>UI route rationale</h2>
          </header>
          <ul style={{ margin: 0, paddingLeft: 18 }} className="stack">
            <li>
              <b>Intake first.</b> A paralegal with a tenant on the phone needs capture, signals and the agent on one screen, so <span className="mono">/</span> is the workspace.
            </li>
            <li>
              <b>The brief is a document.</b> <span className="mono">/brief/:caseId</span> is linkable, printable and exportable so it can go to an attorney as is.
            </li>
            <li>
              <b>Evidence is inspectable.</b> <span className="mono">/evidence-and-relief</span> lets a reviewer check every excluded row instead of trusting a summary.
            </li>
            <li>
              <b>Equity is separate by design.</b> <span className="mono">/equity-and-tracts</span> keeps demographic comparison out of the triage flow and after the output.
            </li>
          </ul>
        </section>

        <section className="glass">
          <header>
            <h2>Bring-your-own-data rules</h2>
          </header>
          <ul style={{ margin: 0, paddingLeft: 18 }} className="stack">
            <li>Load only data you have the right to use, and record its source and license next to the table in this page’s provenance list.</li>
            <li>Keep tenant-identifying information (names, unit numbers, phone numbers, case numbers) out of shared datasets and public repositories. Transcripts and briefs in this app stay in the browser’s local storage unless you export them.</li>
            <li>Mark any synthetic or modeled table as such everywhere it is shown, the way modeled filings are marked here.</li>
            <li>Any added demographic column follows the <span className="mono">audit_*</span> rule: post-output audit only.</li>
          </ul>
          <p className="small muted" style={{ marginTop: 10 }}>Check these against the official challenge data-licensing terms before submission; this list is the frontend’s working summary, not the authoritative rules.</p>
        </section>
      </div>
    </>
  );
}
