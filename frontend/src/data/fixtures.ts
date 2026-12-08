/**
 * Deterministic NON-AUDIT fixtures for the mock adapter: 311 complaints (incl.
 * planted DECOY-* near-misses), statutes, relief programs and tract context.
 * audit_* fixtures live in ./auditFixtures.ts and are imported only by the
 * equity-audit endpoint.
 */
import type {
  Complaint311,
  Hazard,
  MetroId,
  ReliefProgram,
  Statute,
  TractContext,
} from '../types';
import { METROS, METRO_ORDER, blockLabel } from './metros';

/* ---------------- 311 complaints ---------------- */

interface Tpl {
  n: number;
  decoy: boolean;
  block: 0 | 1 | 2;
  type: string;
  desc: string;
  property: Complaint311['property_type'];
  status: string;
  violations: number;
  opened: string;
  closed: string | null;
  hazards: Hazard[];
  baseSim: number;
  /** In Baton Rouge this otherwise-open record is closed, mirroring its 10-open / 155-closed profile. */
  closedInBtr?: boolean;
}

const TEMPLATES: Tpl[] = [
  { n: 1, decoy: false, block: 0, type: 'No Heat / Inadequate Heat', desc: 'Multiple units report radiators cold for over a week; building boiler not firing.', property: 'Residential', status: 'Violation Confirmed - Open', violations: 2, opened: '2026-11-24', closed: null, hazards: ['heat'], baseSim: 0.76, closedInBtr: true },
  { n: 2, decoy: false, block: 0, type: 'Water Leak Near Electrical', desc: 'Water dripping through hallway ceiling beside electrical panel; breakers tripping.', property: 'Residential', status: 'Inspection Scheduled', violations: 1, opened: '2026-11-29', closed: null, hazards: ['water', 'electrical'], baseSim: 0.74, closedInBtr: true },
  { n: 3, decoy: false, block: 1, type: 'Mold / Chronic Moisture', desc: 'Black mold spreading on bedroom wall and ceiling after unrepaired roof leak.', property: 'Residential', status: 'Violation Confirmed - Open', violations: 3, opened: '2026-10-18', closed: null, hazards: ['mold', 'water'], baseSim: 0.75 },
  { n: 4, decoy: false, block: 2, type: 'Sewage Backup', desc: 'Sewage backing up into ground-floor bathrooms after rain; odor in common hallway.', property: 'Residential', status: 'Pending Inspection', violations: 1, opened: '2026-11-12', closed: null, hazards: ['sewage'], baseSim: 0.72, closedInBtr: true },
  { n: 5, decoy: true, block: 0, type: 'Boiler Failure - No Heat', desc: 'Boiler out at ground-floor restaurant; no heat in dining area and kitchen.', property: 'Commercial', status: 'Violation Confirmed - Open', violations: 1, opened: '2026-11-26', closed: null, hazards: ['heat'], baseSim: 0.81 },
  { n: 6, decoy: true, block: 0, type: 'No Heat - Radiators', desc: 'Radiators cold on upper floors; landlord replaced circulator pump, heat restored.', property: 'Residential', status: 'Closed - Abated', violations: 1, opened: '2026-02-03', closed: '2026-02-21', hazards: ['heat'], baseSim: 0.83 },
  { n: 7, decoy: true, block: 0, type: 'Water Intrusion at Fuse Box', desc: 'Caller reported water near fuse box; inspector found dry conditions and no defect.', property: 'Residential', status: 'No Violation Found', violations: 0, opened: '2026-09-09', closed: null, hazards: ['water', 'electrical'], baseSim: 0.79 },
  { n: 8, decoy: false, block: 1, type: 'Mold in Bathroom', desc: 'Bathroom ceiling mold; exhaust fan repaired and surface remediated.', property: 'Residential', status: 'Closed - Abated', violations: 1, opened: '2026-04-14', closed: '2026-05-30', hazards: ['mold'], baseSim: 0.7 },
  { n: 9, decoy: false, block: 2, type: 'Roof Leak into Storefront', desc: 'Roof leak damaging retail inventory; standing water at rear of store.', property: 'Commercial', status: 'Violation Confirmed - Open', violations: 1, opened: '2026-11-02', closed: null, hazards: ['water'], baseSim: 0.66 },
  { n: 10, decoy: false, block: 2, type: 'Inadequate Heat', desc: 'Tenants report apartment temperature below code minimum overnight.', property: 'Residential', status: 'Violation Confirmed - Open', violations: 1, opened: '2026-11-20', closed: null, hazards: ['heat'], baseSim: 0.73, closedInBtr: true },
  { n: 11, decoy: false, block: 1, type: 'Rodent Infestation', desc: 'Rats observed in basement trash room and first-floor units.', property: 'Residential', status: 'Violation Confirmed - Open', violations: 2, opened: '2026-10-29', closed: null, hazards: ['pests'], baseSim: 0.68, closedInBtr: true },
];

/** Mock-only retrieval hints (stand-in for embedding geometry). Never sent to the UI as data columns. */
export const RETRIEVAL_HINTS = new Map<string, { hazards: Hazard[]; baseSim: number }>();

function buildComplaints(): Complaint311[] {
  const out: Complaint311[] = [];
  for (const id of METRO_ORDER) {
    const metro = METROS[id];
    const code = id.toUpperCase();
    for (const t of TEMPLATES) {
      const b = metro.blocks[t.block];
      const forceClosed = id === 'btr' && t.closedInBtr;
      const request_id = t.decoy
        ? `DECOY-${code}-${String(t.n).padStart(3, '0')}`
        : `${code}311-26-${String(40170 + t.n * 137)}`;
      RETRIEVAL_HINTS.set(request_id, { hazards: t.hazards, baseSim: t.baseSim });
      out.push({
        request_id,
        metro: id,
        block_address: blockLabel(b),
        census_tract_geoid: b.geoid,
        raw_complaint_type: t.type,
        description: t.desc,
        property_type: t.property,
        inspection_status: forceClosed ? 'Closed - Abated' : t.status,
        violation_count: t.violations,
        opened_date: t.opened,
        closed_date: forceClosed ? '2026-12-01' : t.closed,
      });
    }
  }
  return out;
}

export const COMPLAINTS: Complaint311[] = buildComplaints();

/* ---------------- Statutes ---------------- */
// Citations point at real provisions, but summaries here are plain-language fixtures:
// the live app must render rows from `municipal_housing_ordinance_statutes`, and an
// attorney must confirm current text before anything is filed.

export const STATUTES: Statute[] = [
  { metro: 'sf', code_citation: 'Cal. Civ. Code § 1941.1', ordinance_title: 'Untenantable dwelling: required characteristics', category: 'habitability', summary: 'Lists what a rental must have to be habitable, including working heat, safe electrical wiring, plumbing, and weather protection.', protections: ['Working heating facilities', 'Electrical system in good working order', 'Effective waterproofing and plumbing', 'Building free of vermin and sewage'] },
  { metro: 'sf', code_citation: 'Cal. Civ. Code § 1942', ordinance_title: 'Tenant remedies: repair and deduct; vacating', category: 'remedy', summary: 'After notice and a reasonable time, a tenant may repair serious defects and deduct limited costs from rent. Withholding rent as a defense to nonpayment is fact-specific and needs attorney review.', protections: ['Repair-and-deduct after notice', 'Habitability breach may be raised as a defense to a nonpayment case'] },
  { metro: 'sf', code_citation: 'Cal. Civ. Code § 1942.5', ordinance_title: 'Retaliatory eviction prohibited', category: 'retaliation', summary: 'Bars a landlord from evicting, raising rent or cutting services because a tenant complained about conditions to the landlord or an agency.', protections: ['Protection after a good-faith complaint to an agency', 'Retaliation may be raised as a defense'] },

  { metro: 'chi', code_citation: 'Chicago Mun. Code § 5-12-070', ordinance_title: 'RLTO: Landlord’s responsibility to maintain', category: 'habitability', summary: 'Requires the landlord to keep the premises in compliance with the municipal code, including heat, plumbing and electrical systems.', protections: ['Heat and hot water', 'Safe electrical and plumbing systems', 'Freedom from infestation'] },
  { metro: 'chi', code_citation: 'Chicago Mun. Code § 5-12-110', ordinance_title: 'RLTO: Tenant remedies', category: 'remedy', summary: 'Sets out tenant remedies after written notice, including repair-and-deduct, rent reduction reflecting reduced value, and remedies for failure to supply essential services such as heat.', protections: ['Written-notice remedies', 'Rent reduction for reduced value', 'Essential-services remedies (heat, water, electricity)'] },
  { metro: 'chi', code_citation: 'Chicago Mun. Code § 5-12-150', ordinance_title: 'RLTO: Prohibition on retaliatory conduct', category: 'retaliation', summary: 'Prohibits ending a tenancy, raising rent or reducing services because the tenant complained to the landlord or a government agency in good faith.', protections: ['Protection for code complaints', 'Retaliation as a defense in eviction'] },

  { metro: 'nyc', code_citation: 'N.Y. Real Prop. Law § 235-b', ordinance_title: 'Warranty of habitability', category: 'habitability', summary: 'Every residential lease carries a warranty that the home is fit for habitation and free of conditions dangerous to life, health or safety.', protections: ['Implied in every residential lease', 'Breach can reduce rent owed (abatement)'] },
  { metro: 'nyc', code_citation: 'N.Y.C. Admin. Code § 27-2029', ordinance_title: 'Housing Maintenance Code: Minimum temperature to be maintained', category: 'remedy', summary: 'Sets minimum indoor temperatures the owner must maintain during heat season. A heat violation supports an abatement claim or defense in a nonpayment proceeding.', protections: ['Heat-season minimum temperatures', 'Violations support abatement in housing court'] },
  { metro: 'nyc', code_citation: 'N.Y. Real Prop. Law § 223-b', ordinance_title: 'Retaliation by landlord against tenant', category: 'retaliation', summary: 'Bars retaliation against a tenant for good-faith complaints about conditions to the landlord or a government agency.', protections: ['Protection after agency complaints', 'Presumption of retaliation in some circumstances'] },

  { metro: 'aus', code_citation: 'Tex. Prop. Code § 92.052', ordinance_title: 'Landlord’s duty to repair or remedy', category: 'habitability', summary: 'Requires a landlord to make a diligent effort to repair conditions that materially affect the health or safety of an ordinary tenant, after proper notice.', protections: ['Duty triggered by tenant notice', 'Covers conditions affecting health or safety'] },
  { metro: 'aus', code_citation: 'Tex. Prop. Code § 92.0561', ordinance_title: 'Tenant’s repair and deduct remedies', category: 'remedy', summary: 'Allows repair-and-deduct only in narrow circumstances and within limits. Texas law generally does not allow simply withholding rent, so this needs careful attorney review before a hearing.', protections: ['Limited repair-and-deduct', 'Strict notice prerequisites'] },
  { metro: 'aus', code_citation: 'Tex. Prop. Code § 92.331', ordinance_title: 'Retaliation by landlord', category: 'retaliation', summary: 'Prohibits retaliation against a tenant who in good faith requests repairs or complains to a governmental entity about a code violation.', protections: ['Protection for repair requests and code complaints'] },

  { metro: 'btr', code_citation: 'La. Civ. Code art. 2691', ordinance_title: 'Lessor’s obligation for repairs', category: 'habitability', summary: 'During the lease the lessor must make the repairs needed to keep the home suitable for the purpose for which it was leased.', protections: ['Lessor bears necessary repairs'] },
  { metro: 'btr', code_citation: 'La. Civ. Code art. 2694', ordinance_title: 'Lessee’s right to make repairs', category: 'remedy', summary: 'If the lessor fails to make necessary repairs after demand, the lessee may make them and deduct the reasonable cost from rent. Simply withholding rent is risky and needs attorney review.', protections: ['Repair-and-deduct after demand', 'Deduction limited to reasonable cost'] },
  { metro: 'btr', code_citation: 'La. Civ. Code art. 2696', ordinance_title: 'Warranty against vices or defects', category: 'retaliation', summary: 'The lessor warrants that the home is free of defects that prevent its use. Louisiana has no general anti-retaliation statute comparable to other metros here, so the attorney should assess other defenses.', protections: ['Warranty against defects', 'No general statutory retaliation defense: flag for attorney'] },

  { metro: 'cin', code_citation: 'Ohio Rev. Code § 5321.04', ordinance_title: 'Landlord obligations', category: 'habitability', summary: 'Requires the landlord to comply with building and health codes, keep the premises fit and habitable, and maintain electrical, plumbing and heating systems.', protections: ['Fit and habitable premises', 'Working heat, plumbing, electrical'] },
  { metro: 'cin', code_citation: 'Ohio Rev. Code § 5321.07', ordinance_title: 'Failure of landlord to fulfill obligations: rent escrow', category: 'remedy', summary: 'After written notice and a reasonable time (no more than 30 days), a tenant who is current on rent may deposit rent with the clerk of courts instead of paying the landlord.', protections: ['Rent escrow with the clerk of courts', 'Requires written notice and being current on rent'] },
  { metro: 'cin', code_citation: 'Ohio Rev. Code § 5321.02', ordinance_title: 'Retaliatory action by landlord prohibited', category: 'retaliation', summary: 'Prohibits retaliation against a tenant for complaining to a government agency or to the landlord about code violations.', protections: ['Protection for agency complaints', 'Retaliation as a defense'] },
];

/* ---------------- Relief programs (four bulletins, fixture) ---------------- */

export const PROGRAMS: ReliefProgram[] = [
  { program_id: 'RP-01', program_name: 'Emergency Habitability Repair & Relocation Fund', administering_agency: 'Housing & Community Development (fixture)', requires_open_habitability_case: true, residential_tenants_only: true, target_use: 'Emergency repairs, temporary relocation or rent offset while an open code-enforcement case is pending.', intake_url: 'https://example.org/relief/habitability-fund' },
  { program_id: 'RP-02', program_name: 'Eviction Diversion Rental Arrears Grant', administering_agency: 'Office of Eviction Prevention (fixture)', requires_open_habitability_case: false, residential_tenants_only: true, target_use: 'Back rent paid to the landlord to resolve a pending or threatened nonpayment case.', intake_url: 'https://example.org/relief/arrears-grant' },
  { program_id: 'RP-03', program_name: 'Utility & Heat Shutoff Bridge Assistance', administering_agency: 'Community Action Agency (fixture)', requires_open_habitability_case: false, residential_tenants_only: true, target_use: 'Short-term help with heating and utility costs, space heaters and shutoff prevention.', intake_url: 'https://example.org/relief/utility-bridge' },
  { program_id: 'RP-04', program_name: 'Small Business & Mixed-Use Tenant Stabilization', administering_agency: 'Economic Development Office (fixture)', requires_open_habitability_case: false, residential_tenants_only: false, target_use: 'Commercial and mixed-use tenants facing displacement. Not a fit for a residential household.', intake_url: 'https://example.org/relief/small-business' },
];

/* ---------------- Tract context (non-audit) ---------------- */

const BURDEN_FACTOR = [1.35, 1.15, 1.05, 1.6];
const NOVEH_FACTOR = [1.5, 1.2, 1.3, 1.8];
const RENTER_HH = [1840, 1420, 2110, 1260];
const QUARTERS: [number, number, number, number][] = [
  [14, 17, 15, 19],
  [9, 11, 10, 12],
  [7, 6, 9, 8],
  [16, 18, 17, 21],
];
const FILING_SCALE: Record<MetroId, number> = { sf: 0.6, chi: 1.2, nyc: 1.4, aus: 0.9, btr: 1.1, cin: 1.0 };

function buildTracts(): TractContext[] {
  const out: TractContext[] = [];
  METRO_ORDER.forEach((id, mi) => {
    const metro = METROS[id];
    metro.tractGeoids.forEach((geoid, i) => {
      const renter = RENTER_HH[i] + mi * 37;
      const burdenPct = Math.min(58, metro.baselineSevereBurdenPct * BURDEN_FACTOR[i]);
      const severeCount = Math.round((renter * burdenPct) / 100);
      const q = QUARTERS[i].map((v) => Math.round(v * FILING_SCALE[id])) as [number, number, number, number];
      // PRE-AGGREGATE the four quarters to one annual figure per tract. This single row
      // per tract is what gets joined to 311 counts, so nothing is multiplied by 4.
      const annual = q[0] + q[1] + q[2] + q[3];
      const here = COMPLAINTS.filter((c) => c.census_tract_geoid === geoid);
      const open = here.filter((c) => c.property_type === 'Residential' && c.closed_date === null && (c.violation_count ?? 0) > 0).length;
      const closed = here.filter((c) => c.closed_date !== null).length;
      const pct = Math.round((severeCount / renter) * 1000) / 10;
      out.push({
        census_tract_geoid: geoid,
        metro: id,
        renter_households: renter,
        renter_hh_rent_50_pct_plus_count: severeCount,
        severe_burden_pct: pct,
        no_vehicle_rate: Math.round(Math.min(85, metro.baselineNoVehicleRate * NOVEH_FACTOR[i]) * 10) / 10,
        quarterly_modeled_filings: q,
        annual_modeled_filings: annual,
        open_residential_311: open,
        closed_311: closed,
        silent_distress_flag: pct >= metro.baselineSevereBurdenPct * 1.25 && open === 0,
      });
    });
  });
  return out;
}

export const TRACTS: TractContext[] = buildTracts();
