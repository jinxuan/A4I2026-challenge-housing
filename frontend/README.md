# frontend (before-monday-web)

Static site, no build step.

```bash
python3 -m http.server 5173 --bind 127.0.0.1 -d frontend
```

- Pages: `index.html` (simple: story → brief → follow-ups), `test-cases.html` (manual cases, claim/report via GitHub issues), `chain.html` (tool trace + checks), `full.html` (step UI for the video).
- Offline demo: http://127.0.0.1:5173/?agent=fixtures
- Live agent: start `adk api_server --port 8000 --allow_origins=http://127.0.0.1:5173` from the folder above the agent package, then open http://127.0.0.1:5173/ (default agent URL `http://127.0.0.1:8000`). Override with `?agent=<url>&app=<name>&user=<id>` or `config.js`.

Files
- `adapter/brief-adapter.js`: maps the single `brief` session-state key onto the pages. All page data goes through it.
- `agent-client.js`: config, fixtures mode, ADK `api_server` calls (`/list-apps`, sessions, `/run_sse`).
- `app.js`, `index.html`, `styles.css`: the pages (caseload / demo picker, 6 case steps, Equity Audit, Agent connection).
- `fixtures/`: `<A-F>.json` from `agent/fixtures/` win when copied in; `brief-<A-F>.json` are our mocks (`npm run fixtures`).
- `equity-summary.js`: static copy of `scratch_data.equity_summary`. `data/tracts.geojson`: data lane's map layer.

Checks
- `cd frontend && npm test` (Node ≥ 20, no dependencies)
- Acceptance check #7 (PLAN.md) must find no match of the equity-audit column prefix in `frontend/`.

Nothing is persisted in the browser. Uploads are read into memory, sent once, and dropped; file names are never sent.

## Deploy the V2 desk to Cloud Run

A static nginx image; Cloud Build builds it remotely, so no local Docker is needed. `/` redirects to `/v2/`. Serving over https lets the voice mode use the microphone.

```bash
gcloud run deploy before-monday-v2-ui --source frontend --region us-central1 --allow-unauthenticated --port 8080
```

Live: https://before-monday-v2-ui-678632483372.us-central1.run.app
