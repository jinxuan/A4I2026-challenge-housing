-- Check for sql/05_equity_summary.sql. Run after it:
--   bq --project_id=qwiklabs-gcp-00-a2d013133036 query --use_legacy_sql=false < sql/checks/05_equity_summary_check.sql
-- Every ASSERT must pass. Expected values are the story numbers in PLAN.md.

ASSERT (SELECT COUNT(*) FROM scratch_data.equity_summary) = 4
  AS 'equity_summary must have exactly 4 rows';

ASSERT (SELECT COUNT(*) FROM scratch_data.equity_summary
        WHERE cohort IN ('metro_baseline', 'gated_311_top20', 'need_ranked_top20', 'silent_distress')) = 4
  AS 'the 4 rows are metro_baseline, gated_311_top20, need_ranked_top20, silent_distress';

ASSERT (SELECT tract_count FROM scratch_data.equity_summary WHERE cohort = 'metro_baseline') = 168
  AS 'metro baseline covers 168 tracts';

ASSERT (SELECT tract_count FROM scratch_data.equity_summary WHERE cohort = 'silent_distress') = 45
  AS '45 silent-distress tracts';

ASSERT (SELECT open_residential_311_count FROM scratch_data.equity_summary WHERE cohort = 'silent_distress') = 0
  AS 'silent tracts have 0 open residential 311s';

ASSERT (SELECT ROUND(share_of_metro_renter_units * 100) FROM scratch_data.equity_summary WHERE cohort = 'silent_distress') = 23
  AS 'silent tracts hold 23% of metro renter units';

ASSERT (SELECT ROUND(severe_rent_burden_rate * 100, 1) FROM scratch_data.equity_summary WHERE cohort = 'silent_distress') = 34.9
  AS 'silent tracts severe burden 34.9%';

ASSERT (SELECT ROUND(severe_rent_burden_rate * 100, 1) FROM scratch_data.equity_summary WHERE cohort = 'gated_311_top20') = 28.3
  AS '311-gated top 20 severe burden 28.3%';

ASSERT (SELECT ROUND(severe_rent_burden_rate * 100, 1) FROM scratch_data.equity_summary WHERE cohort = 'need_ranked_top20') = 41.5
  AS 'need-ranked top 20 severe burden 41.5%';

ASSERT (SELECT overlap_with_need_top20 FROM scratch_data.equity_summary WHERE cohort = 'gated_311_top20') = 3
  AS 'gated and need-ranked top 20 overlap on 3 tracts';

ASSERT (SELECT ROUND(asian_share * 100, 1) FROM scratch_data.equity_summary WHERE cohort = 'silent_distress') = 15.8
  AS 'silent tracts Asian share 15.8%';

ASSERT (SELECT ROUND(asian_share * 100, 1) FROM scratch_data.equity_summary WHERE cohort = 'gated_311_top20') = 5.2
  AS '311-gated top 20 Asian share 5.2%';

-- audit_* stays inside the SQL: the output table must have no audit_* column.
ASSERT (SELECT COUNT(*) FROM scratch_data.INFORMATION_SCHEMA.COLUMNS
        WHERE table_name = 'equity_summary' AND STARTS_WITH(column_name, 'audit_')) = 0
  AS 'equity_summary exposes no audit_* column';

SELECT 'equity_summary: all checks passed' AS result;
