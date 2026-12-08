import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { SOURCE_LABEL } from '../api/complaintSource';
import { downloadBriefPdf } from '../lib/pdf';
import { Badge, BoundaryCallout, Callout, Icon, Info, VerdictBadges } from '../components/ui';
import { HAZARD_LABELS, METROS, TRACKS } from '../data/metros';
import { downloadText, hearingLabel, num, pct, signed, sim } from '../lib/format';
import { CARE_NOTES, EMOTION_LABELS } from '../lib/emotion';
import { DOC_KINDS, fileSize } from '../lib/documents';
import { briefToMarkdown, fullMemo } from '../lib/memo';
import { useCase } from '../state/CaseContext';
import type { EquityAudit, ScoredComplaint } from '../types';

export default function BriefPage() {
  const { caseId } = useParams();
  const c = useCase();
  const brief = caseId ? (c.briefs[caseId] ?? null) : c.brief;
  const [audit, setAudit] = useState<EquityAudit | null>(null);
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  // Post-output: the equity audit is fetched separately, after the brief exists.
  const geoid = brief?.tract?.census_tract_geoid;
  const metroId = brief?.metro;
  useEffect(() => {
    setAudit(null);
    if (!geoid || !metroId) return;
    let live = true;
    void api.getEquityAudit(metroId, [geoid]).then((a) => live && setAudit(a));
    return () => {
      live = false;
    };
  }, [geoid, metroId]);

  if (!brief) {
    const saved = Object.values(c.briefs).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return (
      <div className="doc">
        <div className="glass empty">
          <h2>{caseId ? `No brief found for ${caseId}` : 'No brief yet'}</h2>
          
          <p style={{ marginTop: 14 }}>
            <Link className="btn primary" to="/">
              Go to intake
            </Link>
          </p>
        </div>
        {saved.length > 0 && (
          <div className="glass" style={{ marginTop: 16 }}>
            <h2 style={{ marginBottom: 10 }}>Saved briefs on this device</h2>
            <div className="stack" style={{ gap: 8 }}>
              {saved.map((b) => (
                <Link key={b.caseId} to={`/brief/${b.caseId}`} className="row between glass tight sunken" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className="mono">{b.caseId}</span>
                  <span className="small muted">
                    {METROS[b.metro].name} · {new Date(b.createdAt).toLocaleString()}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const metro = METROS[brief.metro];
  const urgent = brief.signals.hearingDays !== null && brief.signals.hearingDays <= 3;
  const primary = brief.programs[0];
  const t = brief.tract;

  async function copyMemo() {
    await navigator.clipboard.writeText(fullMemo(brief!));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="doc">
      <div className="page-head">
        <div>
          <span className="eyebrow">Tenant Stabilization Brief</span>
          <h1 className="mono" style={{ fontSize: '1.3rem' }}>{brief.caseId}</h1>
          <p>
            {metro.name} · {TRACKS[brief.track].label} · drafted <span className="num">{new Date(brief.createdAt).toLocaleString()}</span>
          </p>
        </div>
        <div className="row no-print">
          <button
            className="btn primary"
            disabled={pdfBusy}
            onClick={async () => {
              setPdfBusy(true);
              setPdfError('');
              try {
                await downloadBriefPdf(brief, audit);
              } catch (err) {
                setPdfError(`Could not create the PDF: ${err instanceof Error ? err.message : String(err)}`);
              } finally {
                setPdfBusy(false);
              }
            }}
          >
            <Icon name="doc" size={16} /> {pdfBusy ? 'Creating PDF…' : 'PDF draft for attorney review'}
          </button>
          <button className="btn" onClick={() => downloadText(`${brief.caseId}-brief.md`, briefToMarkdown(brief, audit))}>
            Export Markdown
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print view
          </button>
        </div>
      </div>

      {pdfError && (
        <div style={{ marginBottom: 12 }}>
          <Callout tone="rose" title="PDF not created">{pdfError}</Callout>
        </div>
      )}
      <section className="glass tight">
        <div className="row">
          <Badge tone={urgent ? 'amber' : 'neutral'}>{hearingLabel(brief.signals.hearingDays)}</Badge>
          {brief.signals.block && <Badge>{brief.signals.block}</Badge>}
          {brief.signals.hazards.map((h) => (
            <Badge key={h} tone="sage">
              {HAZARD_LABELS[h]}
            </Badge>
          ))}
          {brief.signals.arrears && <Badge tone="amber">Rent arrears</Badge>}
          {brief.signals.language && <Badge>Language: {brief.signals.language}</Badge>}
          {brief.tenantState?.label && <Badge tone="indigo">Counselor noted: {EMOTION_LABELS[brief.tenantState.label].toLowerCase()}</Badge>}
        </div>
        <p style={{ marginTop: 10 }}>{brief.summary}</p>
        {brief.tenantState?.safetyPhrase && (
          <div style={{ marginTop: 10 }}>
            <Callout tone="rose" title="Safety language flagged at intake">
              Tenant said “{brief.tenantState.safetyPhrase}”. Confirm a counselor has checked in directly.
            </Callout>
          </div>
        )}
        {brief.tenantState?.label && brief.tenantState.label !== 'calm' && (
          <p className="small muted" style={{ marginTop: 8 }}>
            <b>Communication note:</b> {CARE_NOTES[brief.tenantState.label]} Counselor-confirmed; not used in corroboration, eligibility or ranking.
          </p>
        )}
      </section>

      {/* 1 */}
      <section className="glass" aria-labelledby="s1">
        <header>
          <h2 id="s1">
            <span className="sec-num">1</span>Corroborating 100-block 311 records
          </h2>
          <span className="row">
            {brief.source311 && <Badge tone={brief.source311 === 'nyc-open-data' ? 'sage' : 'indigo'}>{brief.source311 === 'nyc-open-data' ? 'Live · NYC Open Data' : 'Fixture rows'}</Badge>}
            <Badge tone="sage">
              <span className="num">{brief.totals?.corroborated ?? brief.corroborated.length}</span> open residential
            </Badge>
            <Info label="About these records" align="right">
              {brief.source311 && <>Source: {SOURCE_LABEL[brief.source311]}. </>}
              {brief.source311 === 'nyc-open-data' && 'Addresses are masked to the 100-block. The score is a keyword match with the reported conditions; this dataset does not publish violation counts. '}
              {brief.totals && brief.totals.corroborated > brief.corroborated.length && `Showing the top ${brief.corroborated.length} of ${brief.totals.corroborated}; see Evidence & Relief for all. `}
              A record is listed here only if it is residential, still open, and not a zero-violation inspection. Excluded records matched the tenant’s words but failed one of those filters; they are listed below so an attorney can see what was set aside and why.
            </Info>
          </span>
        </header>

        {brief.corroborated.length === 0 ? (
          <Callout tone="amber" title="No open residential 311 record found">
            Nothing on the reported block or tract passed the residential, open-case and violation filters. See the fallback path in section 5.
          </Callout>
        ) : (
          <ComplaintTable rows={brief.corroborated} />
        )}
        <details className="acc" style={{ marginTop: 12 }}>
          <summary>
            Excluded records and decoys (<span className="mono">DECOY-*</span>) · <span className="num">{brief.totals?.excluded ?? brief.excluded.length}</span>
          </summary>
          <div className="acc-body stack" style={{ gap: 10 }}>
            {brief.excluded.length === 0 && <p className="small">None.</p>}
            {brief.excluded.map((r) => (
              <div key={r.request_id} className="glass tight sunken">
                <div className="row between">
                  <span>
                    <span className="mono">{r.request_id}</span> · {r.raw_complaint_type}
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    {r.is_planted_decoy && <Badge tone="rose">Planted decoy</Badge>}
                    <Badge>score <span className="num">{sim(r.similarity)}</span></Badge>
                  </span>
                </div>
                <div className="small muted" style={{ marginTop: 2 }}>
                  {r.block_address} · {r.property_type} · {r.inspection_status}
                </div>
                <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {r.exclusion_reasons.map((x) => (
                    <li key={x.code}>
                      <b style={{ color: 'var(--rose)' }}>{x.label}.</b> {x.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* 2 */}
      <section className="glass" aria-labelledby="s2">
        <header>
          <h2 id="s2">
            <span className="sec-num">2</span>Applicable statute citation
          </h2>
          {urgent && <Badge tone="amber">Hearing inside 72 hours</Badge>}
        </header>
        <div className="stack">
          {brief.statutes.map((s) => (
            <div key={s.code_citation} className="glass tight sunken">
              <div className="row between">
                <span className="mono" style={{ fontWeight: 600 }}>{s.code_citation}</span>
                <Badge tone={s.applies ? 'sage' : 'neutral'}>{s.applies ? 'Applies to this intake' : 'For reference'}</Badge>
              </div>
              <h3 style={{ margin: '4px 0' }}>{s.ordinance_title}</h3>
              <p className="small">{s.summary}</p>
              <p className="small" style={{ marginTop: 6 }}>
                <b>Here:</b> {s.applicability}
              </p>
            </div>
          ))}
        </div>
        {urgent && (
          <div style={{ marginTop: 12 }}>
            <Callout tone="amber" title="Hearing urgency">
              With the hearing this close, confirm written-notice dates and any rent withheld today, and ask the attorney whether to seek an adjournment.
            </Callout>
          </div>
        )}
      </section>

      {/* 3 */}
      <section className="glass" aria-labelledby="s3">
        <header>
          <h2 id="s3">
            <span className="sec-num">3</span>Matched emergency relief program
          </h2>
          <Badge tone={primary.eligible ? 'sage' : 'amber'}>{primary.eligible ? 'Eligibility checks pass' : 'Checks not met'}</Badge>
        </header>
        <h3 style={{ fontSize: '1.05rem' }}>{primary.program_name}</h3>
        <p className="small muted">{primary.administering_agency}</p>
        <p style={{ margin: '8px 0' }}>{primary.rationale}</p>
        {primary.checks.map((k) => (
          <div className="check" key={k.label}>
            <span style={{ color: k.pass ? 'var(--sage)' : 'var(--rose)' }}>
              <Icon name={k.pass ? 'check' : 'x'} size={16} />
            </span>
            <span>
              <span className="mono">{k.label}</span>
              {k.label in primary && <> = {String(primary[k.label as 'residential_tenants_only' | 'requires_open_habitability_case'])}</>}. {k.detail}
            </span>
          </div>
        ))}
        <p style={{ marginTop: 12 }}>
          <a className="btn primary" href={primary.intake_url} target="_blank" rel="noreferrer">
            Open program intake
          </a>{' '}
          <span className="mono small muted">{primary.intake_url}</span>
        </p>
        <details className="acc" style={{ marginTop: 12 }}>
          <summary>Other programs considered</summary>
          <div className="acc-body stack" style={{ gap: 8 }}>
            {brief.programs.slice(1).map((p) => (
              <div key={p.program_id} className="row between">
                <span>
                  <b>{p.program_name}</b>
                  <span className="small muted"> · {p.rationale}</span>
                </span>
                <Badge tone={p.eligible ? 'sage' : 'neutral'}>{p.eligible ? 'Also eligible' : 'Not matched'}</Badge>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* 4 */}
      <section className="glass" aria-labelledby="s4">
        <header>
          <h2 id="s4">
            <span className="sec-num">4</span>Tract context and equity audit note
          </h2>
          <span className="row">
            {t && <span className="mono">GEOID {t.census_tract_geoid}</span>}
            <Info label="About tract context" align="right">
              The annual filing figure is the four modeled quarters summed once per tract before joining to 311 counts, so nothing is multiplied by four. It is a modeled neighborhood baseline, not this tenant’s docket. The equity audit is run after the brief is produced; its demographic columns are not used in search, ranking or triage.
            </Info>
          </span>
        </header>
        {!t ? (
          <p className="muted">No tract could be resolved from the reported location. Add a block address on the intake page.</p>
        ) : (
          <>
            <div className="kv">
              <div>
                <span>Severe rent burden (50%+)</span>
                <b>{pct(t.severe_burden_pct)}</b>
                <div className="small muted num">metro {pct(metro.baselineSevereBurdenPct)}</div>
              </div>
              <div>
                <span>Renter households at 50%+</span>
                <b>{t.renter_households ? num(t.renter_hh_rent_50_pct_plus_count) : 'n/a'}</b>
                <div className="small muted num">{t.renter_households ? `of ${num(t.renter_households)}` : 'not returned by the agent'}</div>
              </div>
              <div>
                <span>Modeled filings, annual</span>
                <b>{num(t.annual_modeled_filings)}</b>
                {t.quarterly_modeled_filings.some((q) => q > 0) && <div className="small muted num">quarters {t.quarterly_modeled_filings.join(' + ')}</div>}
              </div>
              <div>
                <span>Open residential 311</span>
                <b>{num(t.open_residential_311)}</b>
                <div className="small muted">in loaded records</div>
              </div>
            </div>
            <hr className="divider" />
            <div className="row between" style={{ marginBottom: 6 }}>
              <h3>Post-output equity audit</h3>
              <Link className="btn sm no-print" to="/equity-and-tracts">
                Full audit
              </Link>
            </div>
            {!audit ? (
              <p className="small muted">Loading audit…</p>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Measure</th>
                        <th className="num">This tract</th>
                        <th className="num">Metro baseline</th>
                        <th className="num">Difference (pts)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.rows.map((r) => (
                        <tr key={r.key}>
                          <td>{r.label}</td>
                          <td className="num">{pct(r.selected)}</td>
                          <td className="num">{pct(r.baseline)}</td>
                          <td className="num">{signed(r.delta)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="small" style={{ paddingLeft: 18, marginBottom: 0 }}>
                  {audit.commentary.map((x, i) => (
                    <li key={i} style={{ marginTop: 4 }}>
                      {x}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>

      {/* 5 */}
      <section className="glass" aria-labelledby="s5">
        <header>
          <h2 id="s5">
            <span className="sec-num">5</span>Explicit evidentiary boundary
          </h2>
        </header>
        <BoundaryCallout />
        {brief.fallback && (
          <div className="stack" style={{ marginTop: 14 }}>
            <Callout tone="amber" title={brief.fallback.title}>
              <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {brief.fallback.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </Callout>
            <div className="grid-auto">
              <div className="glass tight sunken">
                <h3 style={{ marginBottom: 6 }}>Draft 311 inspection request</h3>
                <p className="small">{brief.fallback.draft311Request}</p>
              </div>
              <div className="glass tight sunken">
                <h3 style={{ marginBottom: 6 }}>Photo checklist</h3>
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {brief.fallback.photoChecklist.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 6 */}
      <section className="glass" aria-labelledby="s6">
        <header>
          <h2 id="s6">
            <span className="sec-num">6</span>Drafted legal-aid intake memo
          </h2>
          <div className="row no-print">
            <button className="btn sm" onClick={() => void copyMemo()}>
              {copied ? 'Copied' : 'Copy memo'}
            </button>
            <button className="btn sm" onClick={() => downloadText(`${brief.caseId}-memo.md`, fullMemo(brief))}>
              Download .md
            </button>
          </div>
        </header>
        <pre className="memo" tabIndex={0}>{fullMemo(brief)}</pre>
      </section>

      {/* 7 */}
      <section className="glass" aria-labelledby="s7">
        <header>
          <h2 id="s7">
            <span className="sec-num">7</span>Tenant-provided documents
          </h2>
          <span className="row">
            <Badge tone="indigo">
              <span className="num">{brief.documents?.length ?? 0}</span> attached
            </Badge>
            <Info label="About tenant documents" align="right">
              Supplied by the tenant and not independently verified. Unlike the 311 records above, these may be specific to the tenant’s own unit. Content is text extracted from the file, or a description typed by the counselor; each document says which. Add or edit documents on the intake page.
            </Info>
          </span>
        </header>
        {!brief.documents?.length ? (
          <p className="muted">No documents attached.</p>
        ) : (
          <div className="stack">
            {brief.documents.map((d, i) => (
              <article key={d.id} className="glass tight sunken">
                <div className="row between">
                  <h3 style={{ overflowWrap: 'anywhere' }}>
                    <span className="num">{i + 1}.</span> {d.name}
                  </h3>
                  <span className="row" style={{ gap: 4 }}>
                    <Badge tone="indigo">{DOC_KINDS[d.kind]}</Badge>
                    <Badge tone={d.contentSource === 'none' ? 'amber' : 'neutral'}>
                      {d.contentSource === 'extracted' ? 'Text extracted from file' : d.contentSource === 'edited' ? 'Extracted, edited by counselor' : d.contentSource === 'typed' ? 'Described by counselor' : 'No content recorded'}
                    </Badge>
                  </span>
                </div>
                <div className="small muted num" style={{ margin: '2px 0 8px' }}>
                  {d.mime || 'unknown type'} · {fileSize(d.size)}
                  {d.pages ? ` · ${d.pages} page(s)` : ''}
                </div>
                {d.dataUrl ? (
                  <img src={d.dataUrl} alt={d.content ? `Photo: ${d.content.slice(0, 120)}` : `Photo ${d.name}`} className="doc-figure" style={{ marginBottom: 8 }} />
                ) : (
                  /^image\//.test(d.mime) && <p className="small muted">Photo preview is not kept after the page reloads. Re-attach the file on the intake page to include the image.</p>
                )}
                {d.content.trim() ? <div className="doc-content">{d.content}</div> : <p className="small" style={{ color: 'var(--amber)' }}>No content recorded for this document.</p>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ComplaintTable({ rows }: { rows: ScoredComplaint[] }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>request_id</th>
            <th>block_address</th>
            <th>raw_complaint_type</th>
            <th>inspection_status</th>
            <th className="num">Match score</th>
            <th>Verification</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.request_id}>
              <td className="mono">{r.request_id}</td>
              <td>{r.block_address}</td>
              <td>
                {r.raw_complaint_type}
                <div className="small muted">{r.description}</div>
              </td>
              <td>{r.inspection_status}</td>
              <td className="num">{sim(r.similarity)}</td>
              <td>
                <VerdictBadges c={r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
