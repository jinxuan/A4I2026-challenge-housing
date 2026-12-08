#!/bin/sh
# Container entrypoint: starts the data MCP server (MCP Toolbox) on localhost, then
# the ADK agents + frontend app. If Toolbox cannot start, the app still comes up and
# the brief agent runs without data tools (it says so) instead of the whole service failing.
if [ -n "$BIGQUERY_PROJECT" ]; then
  toolbox --config /app/mcp/tools.yaml --address 127.0.0.1 --port 5000 &
  i=0
  while [ "$i" -lt 30 ]; do
    if curl -s -o /dev/null http://127.0.0.1:5000/; then
      export TOOLBOX_URL="http://127.0.0.1:5000"
      echo "start.sh: data MCP server is up on 127.0.0.1:5000"
      break
    fi
    i=$((i + 1))
    sleep 1
  done
  if [ -z "$TOOLBOX_URL" ]; then
    echo "start.sh: WARNING data MCP server did not start; continuing without data tools" >&2
  fi
else
  echo "start.sh: BIGQUERY_PROJECT is not set; continuing without data tools" >&2
fi
exec uvicorn main:app --app-dir /app --host 0.0.0.0 --port "${PORT:-8080}"
