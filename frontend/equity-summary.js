// Static Equity Audit numbers, copied from scratch_data.equity_summary
// (built by the data lane's sql/05_equity_summary.sql) on 2026-12-08.
// The front end never computes these and never sees the per-tract columns
// they come from.
export const EQUITY_ROWS = [
  { cohort: "Metro baseline", definition: "All NYC tracts in the dataset", tracts: 168, renterUnits: 437111, shareOfMetro: 1.0, severeBurden: 0.2525, open311: 165, filingsModeled: 45471, overlapNeedTop20: null, asianShare: 0.1235, hispanicShare: 0.3631, blackShare: 0.2117 },
  { cohort: "311-gated top 20", definition: "Top 20 tracts by open residential 311 count (a rule that needs an open 311)", tracts: 20, renterUnits: 54620, shareOfMetro: 0.125, severeBurden: 0.2826, open311: 142, filingsModeled: 7241, overlapNeedTop20: 3, asianShare: 0.0521, hispanicShare: 0.5552, blackShare: 0.3003 },
  { cohort: "Need-ranked top 20", definition: "Top 20 tracts by severe-burden percentile + modeled filing-rate percentile (no 311 input)", tracts: 20, renterUnits: 47661, shareOfMetro: 0.109, severeBurden: 0.4151, open311: 21, filingsModeled: 9696, overlapNeedTop20: 20, asianShare: 0.0945, hispanicShare: 0.6455, blackShare: 0.1903 },
  { cohort: "Silent distress", definition: "High burden and high modeled filings, but 0 open residential 311s", tracts: 45, renterUnits: 100170, shareOfMetro: 0.2292, severeBurden: 0.3492, open311: 0, filingsModeled: 14591, overlapNeedTop20: 12, asianShare: 0.1585, hispanicShare: 0.4169, blackShare: 0.2934 },
];
export const EQUITY_PROVENANCE =
  "Equity Audit only. Shares are ACS tract shares weighted by renter units; not inputs to triage. Filings are modeled.";
