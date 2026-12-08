#!/usr/bin/env bash
# Story-lane guard. Greps the video script and deck for things that must not
# appear, and for things that must. Exit 0 = pass, 1 = fail.
#
#   story/check.sh                      # checks story/script.md and story/deck.md
#   story/check.sh story/script.md      # checks one file
#   story/check.sh --selftest           # proves the checks catch known-bad text
#
# Rules come from CLAUDE.md (invariants) and PLAN.md (story lane).
set -u

VERIFY_TAG='(to verify against `sql/05_equity_summary.sql`|verified against `sql/05_equity_summary.sql`)'

fail=0
err() { echo "FAIL [$1] $2"; fail=1; }

check_file() {
  local f="$1"
  [ -f "$f" ] || { err "$f" "file missing"; return; }

  # --- must NOT appear ------------------------------------------------------
  # Tenant names (the mock's names, and honorific + capitalised name).
  grep -nE '\b(Marisol|Kwame)\b|\b(Mr|Mrs|Ms|Miss)\.? [A-Z][a-z]+' "$f" \
    && err "$f" "tenant name"
  # Unit numbers.
  grep -nEi '\b(apt|apartment|unit) ?#? ?[0-9]+[A-Z]?\b' "$f" \
    && err "$f" "unit number"
  # Legal conclusions (UPL).
  grep -nEi 'you (have|don.t have) (a|no) case|you have no case|you.ll win|you will win' "$f" \
    && err "$f" "legal conclusion"
  # Addressed to the tenant.
  grep -nEi 'dear tenant|your (landlord|hearing|rent|apartment|unit|eviction|lease|building)|tenant version' "$f" \
    && err "$f" "addressed to the tenant"
  # Causal claim next to a demographic word (same line).
  grep -nEi '(because|caused by|due to|leads? to).*(asian|black|hispanic|latino|white|indigenous|immigrant|race|racial|ethnic|language)|(asian|black|hispanic|latino|white|indigenous|immigrant|race|racial|ethnic|language).*(because|caused by|due to|leads? to)' "$f" \
    && err "$f" "causal claim next to a demographic"
  # Mock-only artefacts that PLAN.md says to remove.
  grep -nE 'NYC-24117|RPAPL|prefers Spanish' "$f" \
    && err "$f" "synthetic mock artefact"

  # --- IDs must be ones the live data returned ------------------------------
  local bad_ids
  bad_ids=$(grep -oE '\b(NYC-[0-9]+|DECOY-NEWY-[0-9]+|STAT-NY-[0-9]+|BUL-NY-[0-9]+)\b' "$f" \
    | sort -u | grep -vxE 'NYC-19350315|NYC-19346146|NYC-19346147|DECOY-NEWY-0[1-9]|STAT-NY-0[1-3]|BUL-NY-0[1-4]')
  [ -n "$bad_ids" ] && err "$f" "unknown IDs: $(echo $bad_ids)"
  local bad_geoids
  bad_geoids=$(grep -oE '\b36[0-9]{9}\b' "$f" | sort -u | grep -vxE '36005040502|36081086500|36061026100')
  [ -n "$bad_geoids" ] && err "$f" "unknown GEOIDs: $(echo $bad_geoids)"

  # --- only PLAN.md percentages ---------------------------------------------
  local bad_pct
  bad_pct=$(grep -oE '[0-9]+(\.[0-9]+)?%' "$f" | sort -u | grep -vxE '23%|34\.9%|28\.3%|41\.5%|15\.8%|5\.2%|200%')
  [ -n "$bad_pct" ] && err "$f" "percentages not in PLAN.md: $(echo $bad_pct)"

  # --- every equity number carries the verify tag on the same line ---------
  grep -nE '\b45 silent|100k|~100k|23%|34\.9%|28\.3%|41\.5%|3 of 20|15\.8%|5\.2%|0 open residential' "$f" \
    | grep -vE "$VERIFY_TAG" \
    | sed 's/^/  untagged: /' | grep . && err "$f" "equity number without verify tag"

  # --- must appear ----------------------------------------------------------
  head -n 40 "$f" | grep -q 'Today at intake' || err "$f" "track not in opening"
  head -n 40 "$f" | grep -q 'New York'        || err "$f" "metro not in opening"
  for need in 'consistent with' 'modeled' 'block-level' 'cannot prove' 'paralegal' 'DECOY-' 'Equity Audit'; do
    grep -qi -- "$need" "$f" || err "$f" "missing required phrase: $need"
  done
}

check_script_timing() {
  local f="$1"
  [ -f "$f" ] || return
  # Timed sections are headed like: ## 0:00–0:20 · Title
  local last
  last=$(grep -oE '^## [0-9]:[0-9]{2}[–-][0-9]:[0-9]{2}' "$f" | tail -1 | grep -oE '[0-9]:[0-9]{2}$')
  [ -n "$last" ] || { err "$f" "no timed sections (## m:ss–m:ss)"; return; }
  local secs=$(( 10#${last%%:*} * 60 + 10#${last##*:} ))
  [ "$secs" -le 180 ] || err "$f" "runs $last, over 3:00"
  grep -qi 'read and check' "$f" || err "$f" "UI justification (read and check the evidence) missing"
}

check_deck_rigor() {
  local f="$1"
  [ -f "$f" ] || return
  for need in '4x' '0/9' '11-character' 'audit_' 'real' 'modeled'; do
    grep -qi -- "$need" "$f" || err "$f" "rigor slide missing: $need"
  done
}

selftest() {
  local d; d=$(mktemp -d)
  cat > "$d/bad.md" <<'EOF'
## 0:00–3:30 · Too long
Marisol in apt 4B, you have a case. Your landlord must fix it.
Silent tracts are Asian because of language barriers.
45 silent-distress tracts, 61.2% burden, NYC-99999999.
EOF
  if (fail=0; check_file "$d/bad.md" >/dev/null; check_script_timing "$d/bad.md" >/dev/null; exit $fail); then
    echo "SELFTEST FAIL: bad text passed"; rm -rf "$d"; exit 1
  fi
  local n; n=$( (check_file "$d/bad.md"; check_script_timing "$d/bad.md") | grep -c '^FAIL')
  rm -rf "$d"
  [ "$n" -ge 9 ] || { echo "SELFTEST FAIL: only $n failures caught, expected >= 9"; exit 1; }
  echo "SELFTEST PASS ($n failures caught)"; exit 0
}

[ "${1:-}" = "--selftest" ] && selftest

here=$(cd "$(dirname "$0")" && pwd)
files=("$@")
[ ${#files[@]} -eq 0 ] && files=("$here/script.md" "$here/deck.md")
for f in "${files[@]}"; do
  check_file "$f"
  case "$f" in *script*) check_script_timing "$f" ;; *deck*) check_deck_rigor "$f" ;; esac
done
[ $fail -eq 0 ] && echo "PASS: ${files[*]}"
exit $fail
