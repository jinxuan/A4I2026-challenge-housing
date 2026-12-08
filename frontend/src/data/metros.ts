import type { Metro, MetroId, TrackId } from '../types';

/**
 * Metro scaffolding. Block addresses, tract GEOIDs and baselines below are
 * FIXTURE values for the mock adapter (well-formed, but not queried from BigQuery).
 * The only figures taken from the challenge brief are Baton Rouge's 27.2% severe
 * rent burden and its 10 open / 155 closed residential 311 counts, and the
 * San Francisco example GEOID 06075010800.
 */
export const METROS: Record<MetroId, Metro> = {
  sf: {
    id: 'sf',
    name: 'San Francisco',
    stateFips: '06',
    countyLabel: 'San Francisco County (06075)',
    blocks: [
      { number: 1400, street: 'Mission St', geoid: '06075017601' },
      { number: 300, street: 'Eddy St', geoid: '06075012402' },
      { number: 500, street: 'Turk St', geoid: '06075010800' },
    ],
    tractGeoids: ['06075017601', '06075012402', '06075010800', '06075023102'],
    baselineSevereBurdenPct: 19.8,
    baselineNoVehicleRate: 29.5,
    structureNote:
      'GEOIDs carry a leading zero (e.g. 06075010800). They are handled as 11-character strings end to end; a numeric cast would silently drop the zero and break every join.',
  },
  chi: {
    id: 'chi',
    name: 'Chicago',
    stateFips: '17',
    countyLabel: 'Cook County (17031)',
    blocks: [
      { number: 3900, street: 'W Madison St', geoid: '17031261000' },
      { number: 6300, street: 'S Halsted St', geoid: '17031681100' },
      { number: 1200, street: 'N Pulaski Rd', geoid: '17031230400' },
    ],
    tractGeoids: ['17031261000', '17031681100', '17031230400', '17031670200'],
    baselineSevereBurdenPct: 24.1,
    baselineNoVehicleRate: 26.8,
    structureNote:
      'Single-county metro scope (Cook, 17031). Modeled filings are calibrated to county and ACS baselines, not pulled from the circuit court docket.',
  },
  nyc: {
    id: 'nyc',
    name: 'New York',
    stateFips: '36',
    countyLabel: 'Bronx / Kings / New York Counties (36005, 36047, 36061)',
    blocks: [
      { number: 1500, street: 'Grand Concourse', geoid: '36005022701' },
      { number: 700, street: 'Nostrand Ave', geoid: '36047032500' },
      { number: 200, street: 'E 116th St', geoid: '36061018200' },
    ],
    tractGeoids: ['36005022701', '36047032500', '36061018200', '36005006900'],
    baselineSevereBurdenPct: 26.3,
    baselineNoVehicleRate: 54.5,
    structureNote:
      'Tracts span several county FIPS codes (boroughs). The county is part of the GEOID string, so tract numbers repeat across boroughs and must never be compared without the full 11 characters.',
  },
  aus: {
    id: 'aus',
    name: 'Austin',
    stateFips: '48',
    countyLabel: 'Travis County (48453)',
    blocks: [
      { number: 1900, street: 'E Riverside Dr', geoid: '48453002319' },
      { number: 800, street: 'Rundberg Ln', geoid: '48453001806' },
      { number: 5600, street: 'Manor Rd', geoid: '48453002108' },
    ],
    tractGeoids: ['48453002319', '48453001806', '48453002108', '48453002422'],
    baselineSevereBurdenPct: 22.4,
    baselineNoVehicleRate: 6.9,
    structureNote:
      'Low no-vehicle rates metro-wide make that column a sharper signal here: a tract well above baseline is likely transit-dependent and harder to reach with in-person intake.',
  },
  btr: {
    id: 'btr',
    name: 'Baton Rouge',
    stateFips: '22',
    countyLabel: 'East Baton Rouge Parish (22033)',
    blocks: [
      { number: 4200, street: 'Plank Rd', geoid: '22033001100' },
      { number: 7100, street: 'Florida Blvd', geoid: '22033002602' },
      { number: 2800, street: 'Scenic Hwy', geoid: '22033000500' },
    ],
    tractGeoids: ['22033001100', '22033002602', '22033000500', '22033000902'],
    baselineSevereBurdenPct: 27.2,
    baselineNoVehicleRate: 10.8,
    structureNote:
      'High severe rent burden (27.2%) with very few open residential 311s (10 open vs 155 closed). A missing open complaint here is weak evidence of good conditions: expect the no-open-case fallback path often, and read the Equity Audit for silent distress.',
    published311: { open: 10, closed: 155 },
  },
  cin: {
    id: 'cin',
    name: 'Cincinnati',
    stateFips: '39',
    countyLabel: 'Hamilton County (39061)',
    blocks: [
      { number: 3400, street: 'Reading Rd', geoid: '39061006600' },
      { number: 3100, street: 'Warsaw Ave', geoid: '39061009700' },
      { number: 1700, street: 'Vine St', geoid: '39061001700' },
    ],
    tractGeoids: ['39061006600', '39061009700', '39061001700', '39061008502'],
    baselineSevereBurdenPct: 23.5,
    baselineNoVehicleRate: 19.6,
    structureNote:
      'Single-county metro scope (Hamilton, 39061). Ohio rent escrow runs through the clerk of courts, so hearing timing and escrow deposits interact closely.',
  },
};

/** New York is the primary city: default selection, and the one wired to live NYC Open Data. */
export const DEFAULT_METRO: MetroId = 'nyc';
export const METRO_ORDER: MetroId[] = ['nyc', 'sf', 'chi', 'aus', 'btr', 'cin'];

export const TRACKS: Record<TrackId, { label: string; blurb: string }> = {
  intake: {
    label: 'Today at intake',
    blurb: 'One tenant, one deadline: corroborate, cite, match relief, draft the memo.',
  },
  relief: {
    label: 'This relief cycle',
    blurb: 'Allocate scarce stabilization funds across eligible cases this cycle.',
  },
  outreach: {
    label: 'Next quarter outreach',
    blurb: 'Find high-burden, low-reporting tracts for proactive outreach.',
  },
  hybrid: {
    label: 'Hybrid: intake + outreach',
    blurb: 'Handle the case in front of you and log the tract for next-quarter outreach.',
  },
};

export const HAZARD_LABELS = {
  heat: 'Heat',
  electrical: 'Electrical',
  water: 'Water intrusion',
  mold: 'Mold',
  sewage: 'Sewage',
  pests: 'Pests',
} as const;

export function blockLabel(b: { number: number; street: string }): string {
  return `${b.number} Block of ${b.street}`;
}
