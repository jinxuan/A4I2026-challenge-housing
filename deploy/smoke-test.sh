#!/usr/bin/env bash
# Checks a deployed NY Bridgeway service end to end.
#   bash deploy/smoke-test.sh            (uses the deployed service's URL)
#   bash deploy/smoke-test.sh <url>      (any URL, e.g. http://localhost:8080 behind the proxy)
source "$(dirname "$0")/common.sh"

URL="${1:-$(service_url)}"
if [ -z "$URL" ]; then echo "No URL: deploy first, or pass a URL." >&2; exit 1; fi
URL="${URL%/}"
failed=0
SID="smoke-$(date +%s)"

say "Testing $URL"

code="$(curl -s -o /dev/null -w '%{http_code}' "$URL/")"
if [ "$code" = "200" ]; then ok "frontend page loads"; else fail "frontend returned HTTP $code"; failed=1; fi

apps="$(curl -s "$URL/list-apps" || true)"
for a in bridgeway_agent live_transcriber; do
  if printf '%s' "$apps" | grep -q "\"$a\""; then ok "agent available: $a"; else fail "agent missing: $a (got: $apps)"; failed=1; fi
done

code="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' \
  "$URL/apps/bridgeway_agent/users/smoke/sessions/$SID")"
if [ "$code" = "200" ]; then ok "session created"; else fail "session create returned HTTP $code"; failed=1; fi

ask() { # $1 = question; prints the agent's text reply and the tools it called
  curl -s -m 180 -X POST -H 'Content-Type: application/json' "$URL/run" -d "$(python3 -c '
import json, sys
print(json.dumps({"app_name": "bridgeway_agent", "user_id": "smoke", "session_id": sys.argv[1],
                  "new_message": {"role": "user", "parts": [{"text": sys.argv[2]}]}}))' "$SID" "$1")" |
  python3 -c '
import json, sys
raw = sys.stdin.read()
try:
    events = json.loads(raw)
except Exception:
    print("ERROR " + raw[:400]); sys.exit(0)
if not isinstance(events, list):
    print("ERROR " + json.dumps(events)[:400]); sys.exit(0)
tools, text = [], ""
for e in events:
    err = e.get("errorMessage") or e.get("error_message")
    if err: print("ERROR " + str(err)[:400]); sys.exit(0)
    for p in (e.get("content") or {}).get("parts") or []:
        call = p.get("functionCall") or p.get("function_call")
        if call: tools.append(call.get("name"))
        if p.get("text"): text += p["text"]
print("TOOLS " + ",".join(t for t in tools if t))
print("TEXT " + " ".join(text.split())[:300])'
}

say "Model call (Vertex AI)"
out="$(ask 'Reply with the single word: ready')"
echo "$out" | sed 's/^/    /'
if echo "$out" | grep -q '^ERROR'; then fail "the brief agent could not call its model"; failed=1
elif echo "$out" | grep -q '^TEXT .'; then ok "the brief agent answered"
else fail "the brief agent returned no text"; failed=1; fi

say "Data MCP server (MCP Toolbox to BigQuery)"
out="$(ask 'Call the list_blocks tool once and tell me how many blocks it returned.')"
echo "$out" | sed 's/^/    /'
if echo "$out" | grep -q '^TOOLS .*list_blocks'; then ok "the agent called list_blocks through the MCP server"
else warn "the agent did not call list_blocks: check 'bash deploy/logs.sh' for Toolbox or BigQuery errors"; fi

echo
if [ "$failed" -ne 0 ]; then echo "Smoke test FAILED. See 'bash deploy/logs.sh'." >&2; exit 1; fi
echo "Smoke test passed. Open $URL and try: Play demo on a sample intake, then Send transcript to agent."
