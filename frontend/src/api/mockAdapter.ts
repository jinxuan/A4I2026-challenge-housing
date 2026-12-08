/**
 * Deterministic mock of the deployed ADK agent + BigQuery tools.
 * Same inputs → same outputs, so demos and tests are repeatable.
 *
 * Pipeline mirrored from the real agent:
 *   AI.EMBED(transcript) → VECTOR_SEARCH(top-k) → hard relational filters
 *   → statute lookup → relief eligibility → tract context → memo.
 * The equity audit is a SEPARATE endpoint called after output.
 */
import type {
  AgentTurn,
  Brief,
  Complaint311,
  EquityAudit,
  EquityAuditRow,
  ExclusionReason,
  FallbackPlan,
  Geoid,
  IntakeSignals,
  MetroId,
  ProgramMatch,
  ScoredComplaint,
  StatuteMatch,
  ToolStep,
  TractContext,
  TriageRequest,
} from '../types';
import { PROGRAMS, RETRIEVAL_HINTS, STATUTES, TRACTS } from '../data/fixtures';
import { AUDIT_BASELINE, AUDIT_BY_TRACT } from '../data/auditFixtures';
import { HAZARD_LABELS, METROS } from '../data/metros';
import { blockKey, detectHazards } from '../lib/signals';
import { loadComplaints } from './complaintSource';
import { BOUNDARY_LINES, buildMemo } from '../lib/memo';
import { hearingLabel, pct, sim, uid } from '../lib/format';
import { CARE_NOTES, EMOTION_LABELS } from '../lib/emotion';
import type { NavigatorApi, SearchRequest } from './client';

const RETRIEVAL_THRESHOLD = 0.6;
const BRIEF_LIST_CAP = 8;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

/* ---------- Stage 1: semantic similarity (mocked) ---------- */
function similarity(c: Complaint311, signals: IntakeSignals, sameBlock: boolean): number {
  // Fixture rows carry a stand-in for embedding geometry. Live rows (NYC Open Data) have
  // none, so their score is keyword overlap between the complaint text and the intake.
  const hint = RETRIEVAL_HINTS.get(c.request_id) ?? { hazards: detectHazards(`${c.raw_complaint_type} ${c.description}`), baseSim: 0.72 };
  if (signals.hazards.length === 0) return r2(Math.max(0.2, hint.baseSim - 0.3));
  const overlap = hint.hazards.filter((h) => signals.hazards.includes(h)).length;
  let s = hint.baseSim + 0.05 * overlap + (sameBlock ? 0.04 : 0);
  if (overlap === 0) s -= 0.25;
  return r2(Math.min(0.97, Math.max(0.2, s)));
}

/* ---------- Stage 2: hard relational filters ---------- */
// Mirrors: WHERE property_type = 'Residential' AND closed_date IS NULL
//          AND NOT (violation_count = 0 AND inspection_status = 'No Violation Found')
// Note the filter never looks at the request_id: DECOY-* rows fall out because of what
// they ARE (commercial, closed, zero-violation), not because of how they are named.
function hardFilter(c: Complaint311): ExclusionReason[] {
  const reasons: ExclusionReason[] = [];
  if (c.property_type !== 'Residential') {
    reasons.push({ code: 'not_residential', label: `${c.property_type} property`, detail: `property_type = '${c.property_type}'. Fails property_type = 'Residential', so it cannot corroborate a residential tenancy or satisfy a residential-only relief program.` });
  }
  if (c.closed_date !== null) {
    reasons.push({ code: 'closed', label: 'Closed / abated case', detail: `closed_date = ${c.closed_date}. Fails closed_date IS NULL: the condition was recorded as resolved, so it is history, not an open case.` });
  }
  if (c.violation_count === 0 && /no violation/i.test(c.inspection_status)) {
    reasons.push({ code: 'zero_violation', label: 'Zero-violation inspection', detail: `inspection_status = '${c.inspection_status}', violation_count = 0. An inspector looked and found nothing, which cuts against corroboration.` });
  }
  return reasons;
}

function scoreAll(req: SearchRequest, rows: Complaint311[]): ScoredComplaint[] {
  const metro = METROS[req.metro];
  const wantKey = req.signals.block ? blockKey(req.signals.block) : null;
  const wantBlock = wantKey ? metro.blocks.find((b) => blockKey(`${b.number} ${b.street}`) === wantKey) : undefined;

  return rows
    .map((c): ScoredComplaint => {
      const sameBlock = !!wantKey && blockKey(c.block_address) === wantKey;
      const sameTract = !!wantBlock && c.census_tract_geoid === wantBlock.geoid;
      const s = similarity(c, req.signals, sameBlock);
      const reasons = hardFilter(c);
      if (wantKey && !sameBlock && !sameTract) {
        reasons.push({ code: 'different_area', label: 'Outside reported block and tract', detail: `${c.block_address} is not the reported block (${req.signals.block}) or its tract. Similar wording elsewhere in the metro does not corroborate this location.` });
      }
      if (s < RETRIEVAL_THRESHOLD) {
        reasons.push({ code: 'low_similarity', label: 'Below retrieval threshold', detail: `Similarity ${sim(s)} is under the ${sim(RETRIEVAL_THRESHOLD)} cutoff: the complaint describes a different kind of problem.` });
      }
      return {
        ...c,
        similarity: s,
        same_block: sameBlock,
        is_planted_decoy: c.request_id.startsWith('DECOY-'),
        verdict: reasons.length === 0 ? 'corroborated' : 'excluded',
        exclusion_reasons: reasons,
      };
    })
    .sort((a, b) => Number(b.same_block) - Number(a.same_block) || b.similarity - a.similarity);
}

/* ---------- Statutes ---------- */
function matchStatutes(metro: MetroId, signals: IntakeSignals): StatuteMatch[] {
  const hasHazard = signals.hazards.length > 0;
  const hz = signals.hazards.map((h) => HAZARD_LABELS[h].toLowerCase()).join(', ');
  const urgent = signals.hearingDays !== null && signals.hearingDays <= 3;
  return STATUTES.filter((s) => s.metro === metro).map((s): StatuteMatch => {
    if (s.category === 'habitability') {
      return { ...s, applies: hasHazard, applicability: hasHazard ? `Reported conditions (${hz}) fall within the landlord's maintenance duties.` : 'No habitability condition reported in this intake.' };
    }
    if (s.category === 'remedy') {
      const base = hasHazard ? (signals.arrears ? 'Tenant reports unpaid or withheld rent alongside defects: check notice given, amounts, and whether this remedy was followed.' : 'Available remedy if written notice was given and the cure period ran.') : 'Not triggered without a reported defect.';
      return { ...s, applies: hasHazard, applicability: urgent ? `${base} Hearing is inside 72 hours: confirm notice dates today.` : base };
    }
    const trigger = hasHazard && (signals.arrears || signals.hearingDays !== null);
    return { ...s, applies: trigger, applicability: trigger ? 'An eviction case followed reported defects: ask when the tenant first complained and to whom.' : 'Relevant only if landlord action followed a complaint.' };
  });
}

/* ---------- Relief ---------- */
function matchPrograms(signals: IntakeSignals, openCases: number): ProgramMatch[] {
  const hasHazard = signals.hazards.length > 0;
  const matches = PROGRAMS.map((p): ProgramMatch => {
    const checks = [
      { label: 'residential_tenants_only', pass: true, detail: p.residential_tenants_only ? 'Requires a residential tenant: intake describes a residential tenancy.' : 'Open to commercial and mixed-use tenants; not designed for households.' },
      { label: 'requires_open_habitability_case', pass: !p.requires_open_habitability_case || openCases > 0, detail: p.requires_open_habitability_case ? (openCases > 0 ? `Requires an open case: ${openCases} open residential 311 record(s) on the block or tract.` : 'Requires an open case: none found. A new 311 inspection request could open one.') : 'No open habitability case required.' },
    ];
    let fit = 0;
    let rationale = '';
    if (p.program_id === 'RP-01') {
      fit = hasHazard ? 3 : 0;
      rationale = hasHazard ? (openCases > 0 ? 'Habitability conditions reported and an open residential 311 case exists on the block or tract.' : 'Habitability conditions reported, but no open 311 case exists yet, so the open-case requirement is not met.') : 'No habitability condition reported.';
    } else if (p.program_id === 'RP-02') {
      fit = signals.arrears || signals.hearingDays !== null ? 2.5 : 1;
      rationale = signals.arrears ? 'Tenant reports rent arrears and a pending case. No open 311 case is required.' : 'Available if arrears exist. No open 311 case is required.';
    } else if (p.program_id === 'RP-03') {
      fit = signals.hazards.includes('heat') ? 2 : 0.5;
      rationale = signals.hazards.includes('heat') ? 'Heat loss reported: bridge help with heating does not depend on an open case.' : 'Not targeted to the reported conditions.';
    } else {
      fit = 0;
      rationale = 'For commercial and mixed-use tenants. Not a fit for a residential household.';
    }
    const eligible = checks.every((c) => c.pass) && fit >= 2;
    return { ...p, checks, rationale, eligible, ...{ _fit: fit } } as ProgramMatch & { _fit: number };
  }) as (ProgramMatch & { _fit: number })[];
  return matches
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b._fit - a._fit)
    .map(({ _fit: _omit, ...m }) => m);
}

function fallbackPlan(signals: IntakeSignals, metro: MetroId): FallbackPlan {
  const hz = signals.hazards.map((h) => HAZARD_LABELS[h].toLowerCase()).join(', ');
  return {
    title: 'No open 311 record: open one and route to non-habitability relief',
    steps: [
      'File a new 311 inspection request for the building today (draft below) and note the request number in the case file.',
      'Collect tenant photos and written notices using the checklist, with dates.',
      'Route the relief application to a program that does not require an open habitability case.',
      'Re-run corroboration after the inspection is logged; the habitability fund may open up then.',
    ],
    photoChecklist: [
      'Each affected room, wide shot then close-up',
      'Thermometer reading with a timestamp (for heat complaints)',
      'Water source and anything electrical near it',
      'Any written notice sent to or received from the landlord',
      'Building entrance showing the street number',
    ],
    draft311Request: `Requesting a housing inspection at ${signals.block || '[block address]'}, ${METROS[metro].name}. Residential tenant reports: ${hz || '[conditions]'}. Conditions are ongoing. Tenant has a court date (${hearingLabel(signals.hearingDays).toLowerCase()}); please schedule the earliest available inspection.`,
  };
}

function resolveTract(metro: MetroId, signals: IntakeSignals, corroborated: ScoredComplaint[]): TractContext | null {
  const key = signals.block ? blockKey(signals.block) : null;
  const block = key ? METROS[metro].blocks.find((b) => blockKey(`${b.number} ${b.street}`) === key) : undefined;
  const geoid: Geoid | undefined = block?.geoid ?? corroborated[0]?.census_tract_geoid;
  return TRACTS.find((t) => t.census_tract_geoid === geoid) ?? null;
}

/* ---------- Follow-ups ---------- */
function answer(brief: Brief | null, q: string, metro: MetroId): Pick<AgentTurn, 'text' | 'steps' | 'boundary' | 'briefCaseId'> {
  const m = METROS[metro];
  if (!brief) {
    return { text: `I don't have an intake for this case yet. Record or paste the tenant's statement and choose "Send transcript to agent", and I'll corroborate against open residential 311 records in ${m.name}, cite the statute, match relief and draft the memo.` };
  }
  const lq = q.toLowerCase();
  if (/exclu|decoy|boiler|filter|why (did|not)/.test(lq)) {
    if (brief.excluded.length === 0) return { text: 'Nothing was excluded for this intake: every retrieved record passed the residential, open-case and violation filters.' };
    const list = brief.excluded.map((c) => `• ${c.request_id} (${c.raw_complaint_type}, similarity ${sim(c.similarity)}): ${c.exclusion_reasons.map((r) => r.label.toLowerCase()).join('; ')}.`).join('\n');
    return {
      text: `These records read like the tenant's complaint, which is why vector search surfaced them, but each fails a hard filter:\n${list}\nHigh similarity alone is never enough: a commercial boiler outage or an abated case doesn't show an open residential problem.`,
      steps: [{ kind: 'filter', label: 'Hard post-filters', detail: "property_type = 'Residential' AND closed_date IS NULL AND violation confirmed or pending" }],
    };
  }
  if (/statute|withhold|escrow|law|ordinance|retaliat/.test(lq)) {
    const remedy = brief.statutes.find((s) => s.category === 'remedy');
    const hab = brief.statutes.find((s) => s.category === 'habitability');
    return {
      text: `${remedy ? `${remedy.code_citation} (${remedy.ordinance_title}): ${remedy.summary}` : 'No remedy statute is loaded for this metro.'}${hab ? `\n\nThe underlying duty is ${hab.code_citation}.` : ''}\n\nWhether withholding protects this tenant turns on notice, timing and amounts, which the attorney needs to confirm from the tenant's own documents.`,
      steps: [{ kind: 'statute', label: 'Statute lookup', detail: 'municipal_housing_ordinance_statutes (MCP)' }],
      boundary: 'Statute summaries are orientation, not legal advice. Confirm current text before filing.',
    };
  }
  if (/relief|fund|program|311 case|eligib|grant/.test(lq)) {
    const p = brief.programs[0];
    const hab = brief.programs.find((x) => x.requires_open_habitability_case);
    return {
      text: `${hab ? `${hab.program_name} requires an open habitability case (requires_open_habitability_case = true). ${brief.corroborated.length > 0 ? `That is met here: ${brief.corroborated.length} open residential 311 record(s).` : 'That is not met here: no open residential record was found.'}` : ''}\n\nBest current match: ${p.program_name}. ${p.rationale}`,
      steps: [{ kind: 'relief', label: 'Relief eligibility', detail: 'rental_relief_program_bulletins: open-case and residential-only checks' }],
    };
  }
  if (/memo|draft|tonight|brief/.test(lq)) {
    return { text: `The intake memo for ${brief.caseId} is drafted and ready for attorney review. It lists ${brief.corroborated.length} corroborating record(s), ${brief.excluded.length} excluded near-match(es), ${brief.statutes.filter((s) => s.applies).length} statute(s) to review and the relief route. Open the full brief to copy, export or print it.`, briefCaseId: brief.caseId, steps: [{ kind: 'memo', label: 'Memo drafted', detail: 'Markdown, print-clean' }] };
  }
  if (/approach|talk to|conversation|emotion|feeling|state|upset|scared|distress/.test(lq)) {
    const ts = brief.tenantState;
    const safety = ts?.safetyPhrase ? `

The tenant used language that suggests a safety concern ("${ts.safetyPhrase}"). Check in with them directly before anything else; in the US the 988 Suicide & Crisis Lifeline is reachable by call or text at 988.` : '';
    return {
      text: ts?.label
        ? `The counselor noted the tenant as ${EMOTION_LABELS[ts.label].toLowerCase()}. ${CARE_NOTES[ts.label]}${safety}

This shapes how we communicate. It did not change corroboration, eligibility or the relief match.`
        : `No tenant state was confirmed by the counselor for ${brief.caseId}, so I have nothing reliable to go on. If you observed something, set it under "Tenant state cues" on the intake page and resend.${safety}`,
    };
  }
  if (/tract|burden|neighbou?rhood|evict|filing|equity/.test(lq)) {
    const t = brief.tract;
    return {
      text: t ? `Tract ${t.census_tract_geoid}: ${pct(t.severe_burden_pct)} of renter households are severely rent-burdened (metro ${pct(m.baselineSevereBurdenPct)}), with ${t.annual_modeled_filings} modeled filings for the year (four quarters summed once per tract). The Equity Audit runs separately, after output, on the Equity & Tracts page.` : 'No tract could be resolved from the reported location. Add a block address to the intake.',
      steps: [{ kind: 'tract', label: 'Tract context', detail: 'acs_tract_housing_tenure + pre-aggregated modeled filings' }],
      boundary: 'Modeled filings are a neighborhood baseline, not a court docket.',
    };
  }
  return { text: `I can explain why a record was excluded, which statute applies, what the relief fund requires, the tract context, or draft the memo. One reminder for ${brief.caseId}: 311 records here are block-level, so they support the tenant's account without proving conditions inside the unit.` };
}

/* ---------- Adapter ---------- */
export const mockApi: NavigatorApi = {
  async triage(req: TriageRequest): Promise<Brief> {
    await sleep(650);
    const { rows, source } = await loadComplaints(req.metro, req.signals);
    const live = source === 'nyc-open-data';
    const scored = scoreAll(req, rows);
    const retrieved = scored.filter((c) => c.similarity >= RETRIEVAL_THRESHOLD);
    const allCorroborated = retrieved.filter((c) => c.verdict === 'corroborated');
    const allExcluded = retrieved.filter((c) => c.verdict === 'excluded');
    // Live blocks can return dozens of rows: the brief lists the top matches and reports totals.
    const corroborated = allCorroborated.slice(0, BRIEF_LIST_CAP);
    const excluded = allExcluded.slice(0, BRIEF_LIST_CAP);
    const nC = allCorroborated.length;
    const nX = allExcluded.length;
    const statutes = matchStatutes(req.metro, req.signals);
    const programs = matchPrograms(req.signals, nC);
    let tract = resolveTract(req.metro, req.signals, corroborated);
    if (tract && live) {
      // Tract metrics stay fixture, but the 311 counts shown beside them come from the live rows.
      const here = rows.filter((c) => c.census_tract_geoid === tract!.census_tract_geoid);
      const open = here.filter((c) => c.property_type === 'Residential' && c.closed_date === null).length;
      tract = { ...tract, open_residential_311: open, closed_311: here.length - open, silent_distress_flag: tract.silent_distress_flag && open === 0 };
    }
    const fallback = nC === 0 && req.signals.hazards.length > 0 ? fallbackPlan(req.signals, req.metro) : null;

    const steps: ToolStep[] = [
      // No embedding happens for live Open Data rows, so the step is not claimed.
      ...(live ? [] : [{ kind: 'embed' as const, label: 'AI.EMBED', detail: 'gemini-embedding-2 over the edited transcript' }]),
      live
        ? { kind: 'vector', label: 'NYC Open Data 311', detail: `${scored.length} live HPD rows for the block; ${retrieved.length} match the reported conditions by keyword (vector search needs the backend)` }
        : { kind: 'vector', label: 'VECTOR_SEARCH', detail: `${retrieved.length} of ${scored.length} loaded 311 rows at or above ${sim(RETRIEVAL_THRESHOLD)}` },
      { kind: 'filter', label: 'Hard post-filters', detail: `Residential · closed_date IS NULL · violation check → ${nC} kept, ${nX} excluded` },
      { kind: 'statute', label: 'Statute lookup', detail: `${statutes.filter((s) => s.applies).length} applicable` },
      { kind: 'relief', label: 'Relief eligibility', detail: programs[0]?.program_name ?? 'none' },
      { kind: 'tract', label: 'Tract context', detail: tract ? `GEOID ${tract.census_tract_geoid}` : 'unresolved' },
      { kind: 'memo', label: 'Memo drafted', detail: 'attorney-review draft' },
    ];

    const decoys = allExcluded.filter((c) => c.is_planted_decoy).length;
    const src = live ? ' in NYC Open Data' : '';
    const summary =
      nC > 0
        ? `Found ${nC} open residential 311 record(s)${src} that corroborate conditions on ${req.signals.block || 'the matched blocks'}, and set aside ${nX} near-match(es)${decoys ? ` (${decoys} planted decoys)` : ''} that failed hard filters. Best relief route: ${programs[0].program_name}. ${hearingLabel(req.signals.hearingDays)}.`
        : req.signals.hazards.length > 0
          ? `No open residential 311 record${src} corroborates this block${nX ? `; ${nX} similar record(s) were excluded` : ''}. I've drafted a new 311 inspection request and photo checklist, and routed relief to ${programs[0].program_name}, which does not need an open case. ${hearingLabel(req.signals.hearingDays)}.`
          : `No habitability conditions reported, so 311 corroboration is not needed. Relief route: ${programs[0].program_name}. ${hearingLabel(req.signals.hearingDays)}.`;

    const base = {
      caseId: req.caseId,
      createdAt: new Date().toISOString(),
      metro: req.metro,
      track: req.track,
      transcript: req.transcript,
      signals: req.signals,
      corroborated,
      excluded,
      statutes,
      programs,
      tract,
      boundary: BOUNDARY_LINES,
      fallback,
      steps,
      summary,
      // Passed through untouched. Deliberately NOT read by scoreAll, hardFilter,
      // matchStatutes or matchPrograms: tenant state never changes the case outcome.
      tenantState: req.tenantState ?? null,
      source311: source,
      totals: { loaded: scored.length, corroborated: nC, excluded: nX },
    };
    return { ...base, memoMarkdown: buildMemo(base) };
  },

  async followUp(brief, question, metro) {
    await sleep(380);
    return { id: uid('turn'), role: 'agent', at: new Date().toISOString(), ...answer(brief, question, metro) };
  },

  async searchComplaints(req) {
    const { rows } = await loadComplaints(req.metro, req.signals);
    return scoreAll(req, rows);
  },

  async listStatutes(metro) {
    return STATUTES.filter((s) => s.metro === metro);
  },

  async listPrograms() {
    return PROGRAMS;
  },

  async listTracts(metro) {
    return TRACTS.filter((t) => t.metro === metro);
  },

  async getEquityAudit(metro, geoids): Promise<EquityAudit> {
    await sleep(150);
    const m = METROS[metro];
    const tracts = TRACTS.filter((t) => t.metro === metro && geoids.includes(t.census_tract_geoid));
    const shares = AUDIT_BY_TRACT.filter((a) => geoids.includes(a.census_tract_geoid));
    const base = AUDIT_BASELINE[metro];
    const hh = tracts.reduce((s, t) => s + t.renter_households, 0) || 1;
    const wavg = (f: (g: Geoid) => number) => r1(tracts.reduce((s, t) => s + f(t.census_tract_geoid) * t.renter_households, 0) / hh);
    const share = (k: keyof typeof base) => wavg((g) => shares.find((a) => a.census_tract_geoid === g)?.[k] ?? 0);

    const row = (key: string, label: string, kind: 'audit' | 'context', selected: number, baseline: number): EquityAuditRow => ({ key, label, kind, selected, baseline, delta: r1(selected - baseline) });
    const rows: EquityAuditRow[] = tracts.length
      ? [
          row('audit_black_share', 'Black residents', 'audit', share('audit_black_share'), base.audit_black_share),
          row('audit_hispanic_share', 'Hispanic residents', 'audit', share('audit_hispanic_share'), base.audit_hispanic_share),
          row('audit_asian_share', 'Asian residents', 'audit', share('audit_asian_share'), base.audit_asian_share),
          row('audit_indigenous_share', 'Indigenous residents', 'audit', share('audit_indigenous_share'), base.audit_indigenous_share),
          row('audit_white_share', 'White residents', 'audit', share('audit_white_share'), base.audit_white_share),
          row('severe_burden', 'Severe rent burden (50%+)', 'context', r1((tracts.reduce((s, t) => s + t.renter_hh_rent_50_pct_plus_count, 0) / hh) * 100), m.baselineSevereBurdenPct),
          row('no_vehicle_rate', 'Households with no vehicle', 'context', wavg((g) => tracts.find((t) => t.census_tract_geoid === g)!.no_vehicle_rate), m.baselineNoVehicleRate),
        ]
      : [];

    const commentary: string[] = [];
    if (tracts.length) {
      const burden = rows.find((r) => r.key === 'severe_burden')!;
      if (burden.delta >= 3) commentary.push(`Selected tracts carry more severe rent burden than the metro (${pct(burden.selected)} vs ${pct(burden.baseline)}).`);
      for (const t of tracts.filter((x) => x.silent_distress_flag)) {
        commentary.push(`Silent distress risk in tract ${t.census_tract_geoid}: ${pct(t.severe_burden_pct)} severe burden and ${t.annual_modeled_filings} modeled filings, yet no open residential 311 record. Few complaints here more likely reflects under-reporting than good conditions.`);
      }
      for (const r of rows.filter((x) => x.kind === 'audit' && Math.abs(x.delta) >= 5)) {
        commentary.push(r.delta > 0 ? `${r.label} are over-represented in the selection by ${r.delta.toFixed(1)} pts against the metro baseline. If these tracts also show low 311 volume, complaint-driven prioritization will under-serve them.` : `${r.label} are under-represented in the selection by ${Math.abs(r.delta).toFixed(1)} pts. Check whether 311-driven selection is missing tracts where this group lives.`);
      }
      const nv = rows.find((r) => r.key === 'no_vehicle_rate')!;
      if (nv.delta >= 5) commentary.push(`No-vehicle households are ${nv.delta.toFixed(1)} pts above baseline: in-person intake sites and inspections scheduled far from transit will be harder to reach.`);
      if (m.published311) commentary.push(`${m.name} has only ${m.published311.open} open residential 311s against ${m.published311.closed} closed, alongside ${pct(m.baselineSevereBurdenPct)} severe burden. Do not treat an open 311 case as a gate for help here.`);
    }
    commentary.push('audit_* columns were read only for this comparison, after output. They were not inputs to search, ranking, eligibility or triage.');
    return { metro, selected: geoids, rows, perTract: shares, commentary };
  },

  async transcribeAudio(audio, filename) {
    await sleep(500);
    const kb = (audio.size / 1024).toFixed(1);
    return [
      {
        t: 0,
        confidence: null,
        text: `[Mock adapter: received "${filename}" (${kb} KB) but cannot transcribe audio. Set VITE_AGENT_API_URL to use the backend transcription endpoint, or type the tenant's statement over this line.]`,
      },
    ];
  },
};
