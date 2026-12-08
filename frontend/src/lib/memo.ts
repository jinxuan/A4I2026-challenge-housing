import type { Brief, EquityAudit } from '../types';
import { METROS, TRACKS, HAZARD_LABELS } from '../data/metros';
import { hearingLabel, pct, signed, sim } from './format';
import { CARE_NOTES, EMOTION_LABELS } from './emotion';
import { documentsMarkdown } from './documents';

export const BOUNDARY_LINES: string[] = [
  'A 100-block 311 complaint (`block_address`) corroborates conditions on the block or in the neighborhood. It is not a record about this tenant’s unit, lease, or a unit-level inspection.',
  'Eviction filing counts are modeled neighborhood baselines calibrated to county and ACS data. They are not a live court docket and say nothing about this tenant’s case.',
  'Statute summaries are plain-language orientation. An attorney must confirm current text and how it applies before anything is filed.',
];

type MemoInput = Omit<Brief, 'memoMarkdown'>;

export function buildMemo(b: MemoInput): string {
  const metro = METROS[b.metro];
  const hazards = b.signals.hazards.map((h) => HAZARD_LABELS[h]).join(', ') || 'none reported';
  const primary = b.programs[0];
  const lines: string[] = [];

  lines.push(`# Legal-Aid Intake Memo: ${b.caseId}`);
  lines.push('');
  lines.push(`**Prepared:** ${new Date(b.createdAt).toLocaleString('en-US')}  `);
  lines.push(`**Metro:** ${metro.name} · **Track:** ${TRACKS[b.track].label}  `);
  lines.push(`**Status:** DRAFT for attorney review. Not legal advice. Prepared with NY Bridgeway.`);
  lines.push('');
  lines.push('## 1. Presenting issue');
  lines.push(`- Reported location: ${b.signals.block || 'not provided'}`);
  lines.push(`- Reported conditions: ${hazards}`);
  lines.push(`- Rent arrears reported: ${b.signals.arrears ? 'yes' : 'no'}`);
  lines.push(`- Deadline: ${hearingLabel(b.signals.hearingDays)}${b.signals.hearingText ? ` (tenant said: "${b.signals.hearingText}")` : ''}`);
  if (b.signals.language) lines.push(`- Preferred language: ${b.signals.language}`);
  if (b.signals.notes) lines.push(`- Counselor notes: ${b.signals.notes}`);
  if (b.tenantState?.label) {
    lines.push(`- Counselor-confirmed tenant state: ${EMOTION_LABELS[b.tenantState.label]}. ${CARE_NOTES[b.tenantState.label]} (Communication note only; not used in corroboration, eligibility or ranking.)`);
  }
  if (b.tenantState?.safetyPhrase) {
    lines.push(`- **Safety language flagged:** tenant said "${b.tenantState.safetyPhrase}". Counselor to check in directly before the file moves on.`);
  }
  lines.push('');
  lines.push('## 2. Corroborating 100-block 311 records');
  if (b.source311 === 'nyc-open-data') lines.push(`Source: NYC Open Data, 311 Service Requests (HPD), retrieved ${new Date(b.createdAt).toLocaleString('en-US')}. Addresses masked to the 100-block.${b.totals ? ` ${b.totals.corroborated} corroborating and ${b.totals.excluded} excluded in total; top matches listed.` : ''}`);
  else if (b.source311) lines.push('Source: fixture 311 rows (demo data, not live records).');
  if (b.corroborated.length === 0) {
    lines.push('No open residential 311 record with a confirmed or pending violation was found for the reported block or tract.');
  } else {
    for (const c of b.corroborated) {
      lines.push(`- \`${c.request_id}\` · ${c.block_address} · ${c.raw_complaint_type} · ${c.inspection_status} · similarity ${sim(c.similarity)}${c.same_block ? ' · same block' : ' · same tract'}`);
    }
  }
  if (b.excluded.length) {
    lines.push('');
    lines.push('Excluded near-matches (not relied on):');
    for (const c of b.excluded) {
      lines.push(`- \`${c.request_id}\` · ${c.raw_complaint_type} · ${c.exclusion_reasons.map((r) => r.label).join('; ')}`);
    }
  }
  lines.push('');
  lines.push('## 3. Statutes to review');
  for (const s of b.statutes) {
    lines.push(`- **${s.code_citation}**, ${s.ordinance_title}. ${s.applicability}`);
  }
  lines.push('');
  lines.push('## 4. Relief program');
  if (primary) {
    lines.push(`- **${primary.program_name}** (${primary.administering_agency}): ${primary.rationale}`);
    lines.push(`- Intake: ${primary.intake_url}`);
  }
  lines.push('');
  lines.push('## 5. Tract context');
  if (b.tract) {
    lines.push(`- Tract \`${b.tract.census_tract_geoid}\`: ${pct(b.tract.severe_burden_pct)} of renter households pay 50%+ of income on rent (metro ${pct(metro.baselineSevereBurdenPct)}).`);
    lines.push(`- Modeled eviction filings, annual total: ${b.tract.annual_modeled_filings} (sum of four modeled quarters; not a court docket).`);
  } else {
    lines.push('- No tract resolved from the reported location.');
  }
  lines.push('');
  lines.push('## 6. Evidentiary boundary');
  for (const l of BOUNDARY_LINES) lines.push(`- ${l.replace(/`/g, '')}`);
  if (b.fallback) {
    lines.push('');
    lines.push(`## 7. Next steps: ${b.fallback.title}`);
    b.fallback.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  }
  lines.push('');
  lines.push('## Tenant statement (edited transcript)');
  lines.push('```');
  lines.push(b.transcript || '(no transcript)');
  lines.push('```');
  return lines.join('\n');
}

/** The drafted memo plus the tenant-documents appendix (documents can change after triage). */
export function fullMemo(b: Brief): string {
  return b.memoMarkdown + documentsMarkdown(b.documents);
}

/** Full brief export, including the post-output equity audit when it has been loaded. */
export function briefToMarkdown(b: Brief, audit: EquityAudit | null): string {
  const out = [fullMemo(b)];
  if (audit) {
    out.push('');
    out.push('## Post-output Equity Audit');
    out.push('_audit_* columns were read only after the brief was produced. They were not used in search, ranking or triage._');
    out.push('');
    out.push('| Measure | Selected tract(s) | Metro baseline | Difference (pts) |');
    out.push('|---|---:|---:|---:|');
    for (const r of audit.rows) out.push(`| ${r.label} | ${pct(r.selected)} | ${pct(r.baseline)} | ${signed(r.delta)} |`);
    out.push('');
    for (const c of audit.commentary) out.push(`- ${c}`);
  }
  return out.join('\n');
}
