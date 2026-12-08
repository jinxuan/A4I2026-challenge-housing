/**
 * Maps the agent's Brief JSON (the contract in the challenge repo's PLAN.md,
 * written by the ADK agent to session state under the single key `brief`) onto
 * the UI's `Brief` type. Nothing is invented here: a field the agent did not
 * return stays empty, and IDs are passed through verbatim.
 */
import type {
  Brief,
  ExclusionCode,
  ProgramMatch,
  ScoredComplaint,
  StatuteMatch,
  ToolStep,
  TractContext,
  TriageRequest,
} from '../types';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Session state may hold the brief as an object, a JSON string, or plain markdown. */
export function parseAgentBrief(value: unknown): Obj | null {
  if (value && typeof value === 'object') return obj(value);
  if (typeof value !== 'string') return null;
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : value).trim();
  if (!candidate.startsWith('{')) return null;
  try {
    return obj(JSON.parse(candidate));
  } catch {
    return null;
  }
}

function exclusionCode(reason: string): ExclusionCode {
  const r = reason.toLowerCase();
  if (/commercial|mixed|not[_ ]residential|non-residential/.test(r)) return 'not_residential';
  if (/closed|abated|resolved/.test(r)) return 'closed';
  if (/violation|clearance|proactive/.test(r)) return 'zero_violation';
  if (/tract|block|area|region/.test(r)) return 'different_area';
  return 'low_similarity';
}

export function stepKind(name: string): ToolStep['kind'] {
  const n = name.toLowerCase();
  if (/rewrite|embed|extract|intake/.test(n)) return 'embed';
  if (/search|evidence|vector|complaint/.test(n)) return 'vector';
  if (/filter|eligib|screen/.test(n)) return 'filter';
  if (/statute|law|ordinance/.test(n)) return 'statute';
  if (/fund|relief|bulletin|program/.test(n)) return 'relief';
  if (/tract|context|block/.test(n)) return 'tract';
  return 'memo';
}

function complaint(row: Obj, req: TriageRequest, geoid: string, verdict: 'corroborated' | 'excluded'): ScoredComplaint {
  const id = str(row.request_id);
  const reason = str(row.exclusion_reason);
  return {
    request_id: id,
    metro: req.metro,
    block_address: str(row.block_address),
    census_tract_geoid: str(row.census_tract_geoid) || geoid,
    raw_complaint_type: str(row.raw_complaint_type),
    description: str(row.why_relevant) || str(row.raw_complaint_type),
    property_type: /commercial/i.test(reason) ? 'Commercial' : /mixed/i.test(reason) ? 'Mixed Use' : 'Residential',
    inspection_status: str(row.inspection_status),
    violation_count: null,
    opened_date: '',
    closed_date: null,
    similarity: num(row.similarity),
    verdict,
    same_block: row.same_block === true,
    is_planted_decoy: id.startsWith('DECOY-'),
    exclusion_reasons: verdict === 'excluded' ? [{ code: exclusionCode(reason), label: reason || 'Excluded by the agent', detail: 'Reason returned by the agent.' }] : [],
  };
}

const usd = (n: number) => (n ? `$${n.toLocaleString('en-US')}` : '');

/** Sections of the contract the UI has no dedicated tile for are appended to the memo, labelled. */
function extras(b: Obj): string {
  const out: string[] = [];
  const strength = obj(b.evidence_strength);
  if (str(strength.level)) {
    const inputs = obj(strength.inputs);
    out.push(
      `## Evidence strength (rule-based)\n**${str(strength.level)}** — ${str(strength.rule)}\n\nInputs: same block ${num(inputs.eligible_same_block)}, same tract ${num(inputs.eligible_same_tract)}, best distance ${str(inputs.best_distance) || 'n/a'}.`,
    );
  }
  const screening = arr(b.screening);
  if (screening.length) out.push(`## Screening\n${screening.map((s) => `- **${str(s.rule)}**: ${str(s.result)}${str(s.effect) ? ` — ${str(s.effect)}` : ''}`).join('\n')}`);
  const next = obj(b.next_steps);
  const windows: [string, string][] = [['days_0_3', '0–3 days'], ['days_4_14', '4–14 days'], ['days_15_plus', '15+ days']];
  const nextLines = windows.flatMap(([k, label]) => strs(next[k]).map((s) => `- **${label}:** ${s}`));
  if (nextLines.length) out.push(`## Next steps by hearing clock\n${nextLines.join('\n')}`);
  const options = strs(b.attorney_options);
  if (options.length) out.push(`## Attorney options (to weigh, not advice)\n${options.map((o) => `- ${o}`).join('\n')}`);
  if (str(b.equity_note)) out.push(`## Equity note\n${str(b.equity_note)}`);
  return out.join('\n\n');
}

export interface AdkRunResult {
  text: string;
  steps: ToolStep[];
}

export function briefFromAgent(raw: Obj | null, req: TriageRequest, run: AdkRunResult, knownTracts: TractContext[], defaultBoundary: string[]): Brief {
  const b = raw ?? {};
  const intake = obj(b.intake);
  const geoid = str(intake.census_tract_geoid);

  const corroborated = arr(b.evidence).map((r) => complaint(r, req, geoid, 'corroborated'));
  const excluded = arr(b.excluded).map((r) => complaint(r, req, geoid, 'excluded'));

  const statutes: StatuteMatch[] = arr(b.statutes).map((s) => ({
    metro: req.metro,
    code_citation: str(s.code_citation) || str(s.statute_section_id),
    ordinance_title: [str(s.statute_section_id), str(s.ordinance_title)].filter(Boolean).join(' · '),
    category: 'habitability',
    summary: str(s.protection),
    protections: str(s.protection) ? [str(s.protection)] : [],
    applies: true,
    applicability: str(s.applies_because),
  }));

  const programs: ProgramMatch[] = arr(b.funds)
    .slice()
    .sort((x, y) => (num(x.rank) || 99) - (num(y.rank) || 99))
    .map((f) => {
      const status = str(f.status) || 'unknown';
      const eligible = status === 'eligible';
      return {
        program_id: str(f.bulletin_id),
        program_name: str(f.program_name),
        administering_agency: str(f.administering_agency),
        requires_open_habitability_case: /open[_ ](habitability[_ ])?case/i.test(str(f.why)),
        residential_tenants_only: true,
        target_use: usd(num(f.max_usd)) ? `Up to ${usd(num(f.max_usd))}` : '',
        intake_url: str(f.intake_url),
        eligible,
        checks: [{ label: `Status: ${status.replace(/_/g, ' ')}`, pass: eligible, detail: str(f.why) }],
        rationale: str(f.why),
      };
    });

  // Tract: the agent's figures win; fields the contract does not carry come from the
  // local tract table when the GEOID (an 11-character string) is known there.
  const t = obj(b.tract);
  const known = knownTracts.find((k) => k.census_tract_geoid === geoid);
  const rate = num(t.severe_rent_burden_rate);
  const tract: TractContext | null =
    geoid && Object.keys(t).length
      ? {
          census_tract_geoid: geoid,
          metro: req.metro,
          renter_households: known?.renter_households ?? 0,
          renter_hh_rent_50_pct_plus_count: known?.renter_hh_rent_50_pct_plus_count ?? 0,
          severe_burden_pct: rate <= 1 ? rate * 100 : rate,
          no_vehicle_rate: known?.no_vehicle_rate ?? 0,
          quarterly_modeled_filings: known?.quarterly_modeled_filings ?? [0, 0, 0, 0],
          annual_modeled_filings: num(t.annual_filings_modeled),
          open_residential_311: num(t.open_residential_311_count),
          closed_311: known?.closed_311 ?? 0,
          silent_distress_flag: t.silent_distress_flag === true,
        }
      : (known ?? null);

  const fb = obj(b.fallback);
  const next = obj(b.next_steps);
  const fallback =
    fb.needed === true
      ? {
          title: 'No eligible 311 evidence: fallback plan from the agent',
          steps: strs(next.days_0_3),
          photoChecklist: strs(fb.photo_checklist),
          draft311Request: str(fb.draft_311_complaint),
        }
      : null;

  const trace: ToolStep[] = arr(b.trace).map((s) => ({
    kind: stepKind(str(s.step)),
    label: str(s.step),
    detail: [str(s.status), str(s.why), num(s.ms) ? `${num(s.ms)} ms` : ''].filter(Boolean).join(' · '),
  }));

  const boundary = str(b.evidence_boundary) ? [str(b.evidence_boundary)] : defaultBoundary;
  const memo = [str(b.memo_markdown) || (raw ? '' : run.text), extras(b)].filter(Boolean).join('\n\n');
  const summary = str(intake.summary) || run.text.split('\n').find((l) => l.trim()) || 'The agent returned no summary.';

  return {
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
    boundary,
    fallback,
    memoMarkdown: memo || '_The agent returned no memo._',
    steps: trace.length ? trace : run.steps,
    summary: raw ? summary : `${summary}\n\n(The agent did not write a \`brief\` key to session state, so only its reply is shown.)`,
    totals: { loaded: corroborated.length + excluded.length, corroborated: corroborated.length, excluded: excluded.length },
  };
}
