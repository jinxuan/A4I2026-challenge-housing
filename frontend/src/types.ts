/**
 * Domain types for NY Bridgeway (housing stability & eviction prevention navigator).
 *
 * Two rules are encoded structurally here:
 *  1. `Geoid` is always an 11-character STRING (leading zeros matter: "06075010800").
 *  2. `audit_*` columns exist ONLY on `TractAuditShares` / `EquityAudit`. No search,
 *     ranking, triage or brief type carries them, so they cannot leak into scoring.
 */

export type MetroId = 'sf' | 'chi' | 'nyc' | 'aus' | 'btr' | 'cin';
export type TrackId = 'intake' | 'relief' | 'outreach' | 'hybrid';
export type Hazard = 'heat' | 'electrical' | 'water' | 'mold' | 'sewage' | 'pests';

/** 11-character census tract GEOID. Never cast to a number. */
export type Geoid = string;

export interface MetroBlock {
  number: number; // 100-block street number, e.g. 1400
  street: string;
  geoid: Geoid;
}

export interface Metro {
  id: MetroId;
  name: string;
  stateFips: string; // 2-char string, e.g. "06"
  countyLabel: string;
  blocks: MetroBlock[];
  tractGeoids: Geoid[];
  /** Metro baselines that are safe for context (non-audit). */
  baselineSevereBurdenPct: number;
  baselineNoVehicleRate: number;
  structureNote: string;
  /** Published metro-wide residential 311 counts, when stated by the dataset brief. */
  published311?: { open: number; closed: number };
}

/* ---------- Voice & intake ---------- */

export interface Segment {
  id: string;
  t: number; // seconds from recording start
  text: string;
  confidence: number | null;
  speaker: 'Tenant' | 'Counselor';
  highlighted: boolean;
  source: 'speech' | 'upload' | 'preset' | 'typed';
}

export interface IntakeSignals {
  block: string; // "1400 block of Mission St"
  hazards: Hazard[];
  hearingDays: number | null;
  hearingText: string;
  language: string;
  arrears: boolean;
  notes: string;
}

export type DocKind = 'photo' | 'court' | 'lease' | 'rent' | 'correspondence' | 'other';

/** A tenant-provided file. Kept in the browser; attached to the brief client-side. */
export interface TenantDocument {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: DocKind;
  /** Text shown in the brief: extracted from the file and/or written by the counselor. */
  content: string;
  contentSource: 'extracted' | 'edited' | 'typed' | 'none';
  /** How the content was obtained, or why it could not be. */
  note: string;
  pages?: number;
  /** Downscaled JPEG preview, images only. Dropped when briefs are saved to localStorage. */
  dataUrl?: string;
  addedAt: string;
}

export type EmotionLabel = 'fear' | 'distress' | 'frustration' | 'exhaustion' | 'calm';

/**
 * Tenant state as carried into a brief. `label` is set ONLY when the counselor
 * confirmed it; an unconfirmed estimate never leaves the intake screen.
 * Communication guidance only: never an input to search, eligibility or ranking.
 */
export interface TenantStateNote {
  label: EmotionLabel | null;
  safetyPhrase: string | null;
}

export interface VoiceNote {
  id: string;
  caseId: string;
  savedAt: string;
  transcript: string;
  durationSec: number;
}

/* ---------- 311 ---------- */

export interface Complaint311 {
  request_id: string;
  metro: MetroId;
  block_address: string;
  census_tract_geoid: Geoid;
  raw_complaint_type: string;
  description: string;
  property_type: 'Residential' | 'Commercial' | 'Mixed Use';
  inspection_status: string;
  /** null when the source does not publish it (NYC Open Data 311). */
  violation_count: number | null;
  opened_date: string;
  closed_date: string | null;
}

export type ExclusionCode =
  | 'not_residential'
  | 'closed'
  | 'zero_violation'
  | 'low_similarity'
  | 'different_area';

export interface ExclusionReason {
  code: ExclusionCode;
  label: string;
  detail: string;
}

export interface ScoredComplaint extends Complaint311 {
  similarity: number; // 0..1 cosine similarity from VECTOR_SEARCH (mocked deterministically)
  verdict: 'corroborated' | 'excluded';
  same_block: boolean;
  is_planted_decoy: boolean; // request_id starts with DECOY-
  exclusion_reasons: ExclusionReason[];
}

/* ---------- Statutes & relief ---------- */

export interface Statute {
  metro: MetroId;
  code_citation: string;
  ordinance_title: string;
  category: 'habitability' | 'remedy' | 'retaliation';
  summary: string;
  protections: string[];
}

export interface StatuteMatch extends Statute {
  applies: boolean;
  applicability: string;
}

export interface ReliefProgram {
  program_id: string;
  program_name: string;
  administering_agency: string;
  requires_open_habitability_case: boolean;
  residential_tenants_only: boolean;
  target_use: string;
  intake_url: string;
}

export interface EligibilityCheck {
  label: string;
  pass: boolean;
  detail: string;
}

export interface ProgramMatch extends ReliefProgram {
  eligible: boolean;
  checks: EligibilityCheck[];
  rationale: string;
}

/* ---------- Tracts (non-audit) ---------- */

export interface TractContext {
  census_tract_geoid: Geoid;
  metro: MetroId;
  renter_households: number;
  renter_hh_rent_50_pct_plus_count: number;
  severe_burden_pct: number;
  no_vehicle_rate: number;
  /** Four modeled quarters. Summed per tract BEFORE any join with 311 rows. */
  quarterly_modeled_filings: [number, number, number, number];
  annual_modeled_filings: number;
  open_residential_311: number;
  closed_311: number;
  /** High burden with zero open residential 311s. Derived from non-audit columns only. */
  silent_distress_flag: boolean;
}

/* ---------- Post-output equity audit (the ONLY place audit_* lives) ---------- */

export interface TractAuditShares {
  census_tract_geoid: Geoid;
  audit_black_share: number;
  audit_hispanic_share: number;
  audit_asian_share: number;
  audit_indigenous_share: number;
  audit_white_share: number;
}

export interface EquityAuditRow {
  key: string;
  label: string;
  kind: 'audit' | 'context';
  selected: number;
  baseline: number;
  delta: number;
}

export interface EquityAudit {
  metro: MetroId;
  selected: Geoid[];
  rows: EquityAuditRow[];
  perTract: TractAuditShares[];
  commentary: string[];
}

/* ---------- Agent ---------- */

export interface ToolStep {
  kind: 'embed' | 'vector' | 'filter' | 'statute' | 'relief' | 'tract' | 'memo';
  label: string;
  detail: string;
}

export interface AgentTurn {
  id: string;
  role: 'user' | 'agent';
  text: string;
  at: string;
  steps?: ToolStep[];
  boundary?: string;
  briefCaseId?: string;
}

export interface FallbackPlan {
  title: string;
  steps: string[];
  photoChecklist: string[];
  draft311Request: string;
}

export interface TriageRequest {
  caseId: string;
  metro: MetroId;
  track: TrackId;
  transcript: string;
  signals: IntakeSignals;
  tenantState?: TenantStateNote | null;
  /** Extracted text of tenant papers. Read only by the ADK agent adapter (its intake accepts papers); the mock ignores it. */
  documents?: Pick<TenantDocument, 'name' | 'kind' | 'content'>[];
}

export interface Brief {
  caseId: string;
  createdAt: string;
  metro: MetroId;
  track: TrackId;
  transcript: string;
  signals: IntakeSignals;
  corroborated: ScoredComplaint[];
  excluded: ScoredComplaint[];
  statutes: StatuteMatch[];
  programs: ProgramMatch[]; // ordered; programs[0] is the primary match
  tract: TractContext | null;
  boundary: string[];
  fallback: FallbackPlan | null;
  memoMarkdown: string;
  steps: ToolStep[];
  summary: string;
  tenantState?: TenantStateNote | null;
  /** Tenant-provided files with their content. Attached in the browser, not by the agent. */
  documents?: TenantDocument[];
  /** Where the 311 rows came from. */
  source311?: 'fixture' | 'nyc-open-data' | 'fixture-fallback';
  /** Full counts; the lists above are capped to the top matches. */
  totals?: { loaded: number; corroborated: number; excluded: number };
}

export type AgentSource = 'mock' | 'live' | 'mock-fallback';
