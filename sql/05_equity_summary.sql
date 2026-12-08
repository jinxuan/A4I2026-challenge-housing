-- Equity Audit summary: four cohorts of NYC tracts, compared on structural need
-- and on renter-weighted demographic shares.
--
-- This is the ONLY place audit_* columns are read. The output table exposes
-- aggregate shares under plain names (asian_share, ...) and no audit_* column,
-- so the agent and front end can read the summary without touching audit_*.
--
-- Run:
--   bq --project_id=qwiklabs-gcp-00-a2d013133036 mk --dataset --location=US scratch_data   # once
--   bq --project_id=qwiklabs-gcp-00-a2d013133036 query --use_legacy_sql=false < sql/05_equity_summary.sql
-- Check:
--   bq --project_id=qwiklabs-gcp-00-a2d013133036 query --use_legacy_sql=false < sql/checks/05_equity_summary_check.sql
--
-- Cohorts
--   metro_baseline     all 168 tracts
--   gated_311_top20    a triage rule that needs an open 311: top 20 by open
--                      residential 311 count (ties: filing rate, then GEOID)
--   need_ranked_top20  top 20 by rent_burden_pctile + filing_rate_pctile
--                      (ties: severe burden, then GEOID). No 311 input.
--   silent_distress    tract_context.silent_distress_flag = TRUE
--
-- All rates and shares are weighted by renter-occupied units, so a cohort's
-- rate is SUM(numerator) / SUM(renter units), not an average of tract rates.

CREATE OR REPLACE TABLE scratch_data.equity_summary AS
WITH tracts AS (
  SELECT
    c.census_tract_geoid,
    c.renter_occupied_units,
    c.renter_hh_rent_50_pct_plus_count,
    c.open_residential_311_count,
    c.annual_filings_modeled,
    c.filings_per_100_renter_units_modeled,
    c.rent_burden_pctile_in_metro,
    c.filing_rate_pctile_in_metro,
    c.severe_rent_burden_rate,
    c.silent_distress_flag,
    a.no_vehicle_rate,
    a.audit_black_share,
    a.audit_hispanic_share,
    a.audit_asian_share,
    a.audit_indigenous_share,
    a.audit_white_share
  FROM a4i_housing.tract_context AS c
  JOIN a4i_housing.acs_tract_housing_tenure AS a USING (census_tract_geoid)
),
gated AS (
  SELECT census_tract_geoid FROM tracts
  ORDER BY open_residential_311_count DESC,
           filings_per_100_renter_units_modeled DESC,
           census_tract_geoid
  LIMIT 20
),
need AS (
  SELECT census_tract_geoid FROM tracts
  ORDER BY rent_burden_pctile_in_metro + filing_rate_pctile_in_metro DESC,
           severe_rent_burden_rate DESC,
           census_tract_geoid
  LIMIT 20
),
members AS (
  SELECT 1 AS cohort_order, 'metro_baseline' AS cohort, census_tract_geoid FROM tracts
  UNION ALL SELECT 2, 'gated_311_top20', census_tract_geoid FROM gated
  UNION ALL SELECT 3, 'need_ranked_top20', census_tract_geoid FROM need
  UNION ALL SELECT 4, 'silent_distress', census_tract_geoid FROM tracts WHERE silent_distress_flag
),
metro AS (SELECT SUM(renter_occupied_units) AS metro_renter_units FROM tracts)
SELECT
  m.cohort_order,
  m.cohort,
  CASE m.cohort
    WHEN 'metro_baseline' THEN 'All NYC tracts in the dataset'
    WHEN 'gated_311_top20' THEN 'Top 20 tracts by open residential 311 count (a rule that needs an open 311)'
    WHEN 'need_ranked_top20' THEN 'Top 20 tracts by severe-burden percentile + modeled filing-rate percentile (no 311 input)'
    WHEN 'silent_distress' THEN 'High burden and high modeled filings, but 0 open residential 311s'
  END AS definition,
  COUNT(*) AS tract_count,
  SUM(t.renter_occupied_units) AS renter_units,
  ROUND(SAFE_DIVIDE(SUM(t.renter_occupied_units), ANY_VALUE(metro.metro_renter_units)), 4) AS share_of_metro_renter_units,
  ROUND(SAFE_DIVIDE(SUM(t.renter_hh_rent_50_pct_plus_count), SUM(t.renter_occupied_units)), 4) AS severe_rent_burden_rate,
  SUM(t.open_residential_311_count) AS open_residential_311_count,
  SUM(t.annual_filings_modeled) AS annual_filings_modeled,
  COUNTIF(t.census_tract_geoid IN (SELECT census_tract_geoid FROM need)) AS overlap_with_need_top20,
  ROUND(SAFE_DIVIDE(SUM(t.no_vehicle_rate * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS no_vehicle_rate,
  ROUND(SAFE_DIVIDE(SUM(t.audit_black_share * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS black_share,
  ROUND(SAFE_DIVIDE(SUM(t.audit_hispanic_share * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS hispanic_share,
  ROUND(SAFE_DIVIDE(SUM(t.audit_asian_share * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS asian_share,
  ROUND(SAFE_DIVIDE(SUM(t.audit_indigenous_share * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS indigenous_share,
  ROUND(SAFE_DIVIDE(SUM(t.audit_white_share * t.renter_occupied_units), SUM(t.renter_occupied_units)), 4) AS white_share,
  'Equity Audit only. Shares are ACS tract shares weighted by renter units; not inputs to triage. Filings are modeled.' AS provenance_note
FROM members AS m
JOIN tracts AS t USING (census_tract_geoid)
CROSS JOIN metro
GROUP BY m.cohort_order, m.cohort
ORDER BY m.cohort_order;
