/**
 * PDF draft of the Tenant Stabilization Brief for attorney review.
 * Text-based (selectable, searchable), US Letter, with a DRAFT watermark and a
 * review banner on every page. jsPDF is loaded on demand so it stays out of the
 * main bundle.
 */
import { SOURCE_LABEL } from '../api/complaintSource';
import { HAZARD_LABELS, METROS, TRACKS } from '../data/metros';
import type { Brief, EquityAudit } from '../types';
import { DOC_KINDS, fileSize } from './documents';
import { CARE_NOTES, EMOTION_LABELS } from './emotion';
import { hearingLabel, num, pct, signed, sim } from './format';
import { BOUNDARY_LINES } from './memo';

/** jsPDF's built-in fonts cover Windows-1252 only. */
function clean(s: string): string {
  return s
    .replace(/→/g, '->')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/`/g, '')
    .replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF–—•]/g, '');
}

export async function downloadBriefPdf(brief: Brief, audit: EquityAudit | null): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 54;
  const TOP = 78;
  const BOTTOM = H - 58;
  const width = W - M * 2;
  let y = TOP;

  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      y = TOP;
    }
  };
  const text = (s: string, opts: { size?: number; bold?: boolean; color?: number; indent?: number; gap?: number; mono?: boolean } = {}) => {
    const { size = 10, bold = false, color = 30, indent = 0, gap = 4, mono = false } = opts;
    doc.setFont(mono ? 'courier' : 'helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color);
    const lines = doc.splitTextToSize(clean(s), width - indent) as string[];
    const lh = size * 1.35;
    for (const line of lines) {
      ensure(lh);
      doc.text(line, M + indent, y);
      y += lh;
    }
    y += gap;
  };
  const heading = (n: number, s: string) => {
    y += 8;
    ensure(34);
    doc.setDrawColor(42, 111, 104);
    doc.setLineWidth(1);
    doc.line(M, y - 10, W - M, y - 10);
    text(`${n}. ${s}`, { size: 12.5, bold: true, color: 20, gap: 6 });
  };
  const bullet = (s: string, indent = 10) => text(`• ${s}`, { indent, gap: 2 });
  const kv = (k: string, v: string) => text(`${k}: ${v}`, { gap: 1 });

  const metro = METROS[brief.metro];
  const primary = brief.programs[0];

  /* ---- Title block ---- */
  text('NY Bridgeway', { size: 10, bold: true, color: 90, gap: 2 });
  text('Tenant Stabilization Brief', { size: 18, bold: true, color: 15, gap: 2 });
  text(brief.caseId, { size: 11, mono: true, color: 60, gap: 2 });
  text(`${metro.name} · ${TRACKS[brief.track].label} · drafted ${new Date(brief.createdAt).toLocaleString('en-US')}`, { color: 90, gap: 10 });

  kv('Reported location', brief.signals.block || 'not provided');
  kv('Reported conditions', brief.signals.hazards.map((h) => HAZARD_LABELS[h]).join(', ') || 'none reported');
  kv('Rent arrears reported', brief.signals.arrears ? 'yes' : 'no');
  kv('Deadline', `${hearingLabel(brief.signals.hearingDays)}${brief.signals.hearingText ? ` (tenant said: "${brief.signals.hearingText}")` : ''}`);
  if (brief.signals.language) kv('Preferred language', brief.signals.language);
  if (brief.signals.notes) kv('Counselor notes', brief.signals.notes);
  if (brief.tenantState?.label) kv('Counselor-confirmed tenant state', `${EMOTION_LABELS[brief.tenantState.label]}. ${CARE_NOTES[brief.tenantState.label]} (Communication note only.)`);
  if (brief.tenantState?.safetyPhrase) text(`SAFETY LANGUAGE FLAGGED: tenant said "${brief.tenantState.safetyPhrase}". Confirm a counselor has checked in directly.`, { bold: true, color: 150 });
  y += 4;
  text(brief.summary, { gap: 2 });

  /* ---- 1 ---- */
  heading(1, 'Corroborating 100-block 311 records');
  if (brief.source311) text(`Source: ${SOURCE_LABEL[brief.source311]}${brief.totals ? `. ${brief.totals.corroborated} corroborating and ${brief.totals.excluded} excluded in total; top matches listed.` : ''}`, { color: 90, size: 9 });
  if (brief.corroborated.length === 0) text('No open residential 311 record was found for the reported block or tract. See the fallback path in section 5.');
  for (const c of brief.corroborated) {
    text(`${c.request_id}  ·  ${c.block_address}`, { bold: true, gap: 1 });
    text(`${c.raw_complaint_type} · ${c.inspection_status} · opened ${c.opened_date} · match score ${sim(c.similarity)} · open, residential${c.same_block ? ', same block' : ''}`, { indent: 10, gap: 1 });
    if (c.description) text(c.description, { indent: 10, color: 90, size: 9 });
  }
  if (brief.excluded.length) {
    text('Excluded near-matches (not relied on)', { bold: true, gap: 3 });
    for (const c of brief.excluded) {
      bullet(`${c.request_id} · ${c.raw_complaint_type} · ${c.property_type} · ${c.inspection_status} · score ${sim(c.similarity)}${c.is_planted_decoy ? ' · planted decoy' : ''}. Excluded: ${c.exclusion_reasons.map((r) => r.label.toLowerCase()).join('; ')}.`);
    }
  }

  /* ---- 2 ---- */
  heading(2, 'Applicable statute citation');
  for (const s of brief.statutes) {
    text(`${s.code_citation}: ${s.ordinance_title}${s.applies ? '' : '  (for reference)'}`, { bold: true, gap: 1 });
    text(s.summary, { indent: 10, gap: 1 });
    text(`Here: ${s.applicability}`, { indent: 10, color: 70 });
  }

  /* ---- 3 ---- */
  heading(3, 'Matched emergency relief program');
  if (primary) {
    text(`${primary.program_name}  (${primary.administering_agency})`, { bold: true, gap: 1 });
    text(primary.rationale, { gap: 2 });
    for (const k of primary.checks) bullet(`${k.pass ? 'PASS' : 'NOT MET'}  ${k.label}: ${k.detail}`);
    text(`Intake: ${primary.intake_url}`, { gap: 4, color: 70 });
    const others = brief.programs.slice(1).filter((p) => p.eligible);
    if (others.length) text(`Also eligible: ${others.map((p) => p.program_name).join('; ')}.`, { color: 70 });
  }

  /* ---- 4 ---- */
  heading(4, 'Tract context and equity audit note');
  const t = brief.tract;
  if (!t) text('No tract could be resolved from the reported location.');
  else {
    kv('Census tract GEOID', t.census_tract_geoid);
    kv('Severe rent burden (50%+)', `${pct(t.severe_burden_pct)} (metro ${pct(metro.baselineSevereBurdenPct)}); ${num(t.renter_hh_rent_50_pct_plus_count)} of ${num(t.renter_households)} renter households`);
    kv('Modeled eviction filings, annual', `${num(t.annual_modeled_filings)} (quarters ${t.quarterly_modeled_filings.join(' + ')}, summed once per tract; modeled, not a court docket)`);
    kv('Open residential 311 in loaded records', num(t.open_residential_311));
  }
  if (audit && audit.rows.length) {
    y += 4;
    text('Post-output equity audit (audit columns read only after output; not used in search, ranking or triage)', { bold: true, gap: 3 });
    for (const r of audit.rows) bullet(`${r.label}: tract ${pct(r.selected)} vs metro ${pct(r.baseline)} (${signed(r.delta)} pts)`);
    for (const c of audit.commentary) text(c, { indent: 10, color: 70, size: 9, gap: 2 });
  }

  /* ---- 5 ---- */
  heading(5, 'Explicit evidentiary boundary');
  for (const l of BOUNDARY_LINES) bullet(l);
  if (brief.fallback) {
    y += 4;
    text(brief.fallback.title, { bold: true, gap: 3 });
    brief.fallback.steps.forEach((s, i) => text(`${i + 1}. ${s}`, { indent: 10, gap: 2 }));
    text('Draft 311 inspection request', { bold: true, gap: 2 });
    text(brief.fallback.draft311Request, { indent: 10 });
    text('Photo checklist', { bold: true, gap: 2 });
    for (const s of brief.fallback.photoChecklist) bullet(s);
  }

  /* ---- 6 ---- */
  heading(6, 'Tenant statement (edited transcript)');
  text(brief.transcript || '(no transcript)', { mono: true, size: 9, color: 40 });

  /* ---- 7 ---- */
  if (brief.documents?.length) {
    heading(7, 'Tenant-provided documents');
    text('Supplied by the tenant and not independently verified. Unlike 311 records, these may be specific to the tenant\'s own unit.', { color: 90, size: 9 });
    brief.documents.forEach((d, i) => {
      text(`${i + 1}. ${DOC_KINDS[d.kind]}: ${d.name}`, { bold: true, gap: 1 });
      const how = d.contentSource === 'extracted' ? 'text extracted from the file' : d.contentSource === 'edited' ? 'extracted, then edited by the counselor' : d.contentSource === 'typed' ? 'described by the counselor' : 'no content recorded';
      text(`${d.mime || 'unknown type'} · ${fileSize(d.size)}${d.pages ? ` · ${d.pages} page(s)` : ''} · content: ${how}`, { indent: 10, color: 90, size: 9 });
      if (d.dataUrl) {
        try {
          const p = doc.getImageProperties(d.dataUrl);
          const w = Math.min(width - 10, 300, p.width);
          const h = (p.height / p.width) * w;
          ensure(h + 8);
          doc.addImage(d.dataUrl, 'JPEG', M + 10, y, w, h);
          y += h + 10;
        } catch {
          text('[Image could not be embedded]', { indent: 10, color: 120, size: 9 });
        }
      }
      text(d.content.trim() || 'No content recorded for this document.', { indent: 10, size: 9.5, gap: 8 });
    });
  }

  y += 10;
  ensure(60);
  text('Attorney review', { bold: true, gap: 6 });
  text('Reviewed by: ______________________________     Date: ______________', { gap: 8 });
  text('Notes: ___________________________________________________________________', { gap: 2 });

  /* ---- Per-page chrome: banner, watermark, footer ---- */
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(183, 121, 43);
    doc.rect(0, 0, W, 30, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255);
    doc.text('DRAFT FOR ATTORNEY REVIEW  ·  NOT LEGAL ADVICE  ·  NOT FOR FILING', M, 19);
    doc.setFont('courier', 'normal');
    doc.text(brief.caseId, W - M, 19, { align: 'right' });

    doc.saveGraphicsState();
    doc.setGState(doc.GState({ opacity: 0.07 }));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(110);
    doc.setTextColor(40);
    doc.text('DRAFT', W / 2, H / 2 + 40, { align: 'center', angle: 35 });
    doc.restoreGraphicsState();

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text('311 records are block-level, not unit-level. Eviction filings are modeled baselines, not court dockets.', M, H - 30);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 30, { align: 'right' });
  }

  doc.save(`${brief.caseId}-attorney-review-DRAFT.pdf`);
}
