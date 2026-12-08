/**
 * audit_* FIXTURES. Import this file ONLY from the equity-audit endpoint
 * (api/mockAdapter.ts → getEquityAudit). It must never be imported by search,
 * ranking, triage, statute or relief-matching code.
 *
 * Values are illustrative fixtures, not ACS query results.
 */
import type { MetroId, TractAuditShares } from '../types';
import { METROS, METRO_ORDER } from './metros';

type Shares = Omit<TractAuditShares, 'census_tract_geoid'>;

export const AUDIT_BASELINE: Record<MetroId, Shares> = {
  sf: { audit_black_share: 5.0, audit_hispanic_share: 15.0, audit_asian_share: 34.0, audit_indigenous_share: 0.4, audit_white_share: 39.0 },
  chi: { audit_black_share: 29.0, audit_hispanic_share: 29.0, audit_asian_share: 7.0, audit_indigenous_share: 0.3, audit_white_share: 33.0 },
  nyc: { audit_black_share: 21.0, audit_hispanic_share: 29.0, audit_asian_share: 14.0, audit_indigenous_share: 0.4, audit_white_share: 31.0 },
  aus: { audit_black_share: 7.0, audit_hispanic_share: 32.0, audit_asian_share: 8.0, audit_indigenous_share: 0.4, audit_white_share: 48.0 },
  btr: { audit_black_share: 53.0, audit_hispanic_share: 4.0, audit_asian_share: 3.5, audit_indigenous_share: 0.2, audit_white_share: 37.0 },
  cin: { audit_black_share: 40.0, audit_hispanic_share: 5.0, audit_asian_share: 2.5, audit_indigenous_share: 0.1, audit_white_share: 48.0 },
};

const WHITE_FACTOR = [0.6, 0.8, 0.7, 0.45];
const r1 = (n: number) => Math.round(n * 10) / 10;

function build(): TractAuditShares[] {
  const out: TractAuditShares[] = [];
  for (const id of METRO_ORDER) {
    const base = AUDIT_BASELINE[id];
    METROS[id].tractGeoids.forEach((geoid, i) => {
      const white = base.audit_white_share * WHITE_FACTOR[i];
      const freed = base.audit_white_share - white;
      const others = base.audit_black_share + base.audit_hispanic_share + base.audit_asian_share + base.audit_indigenous_share;
      const scale = 1 + freed / others;
      out.push({
        census_tract_geoid: geoid,
        audit_black_share: r1(base.audit_black_share * scale),
        audit_hispanic_share: r1(base.audit_hispanic_share * scale),
        audit_asian_share: r1(base.audit_asian_share * scale),
        audit_indigenous_share: r1(base.audit_indigenous_share * scale),
        audit_white_share: r1(white),
      });
    });
  }
  return out;
}

export const AUDIT_BY_TRACT: TractAuditShares[] = build();
