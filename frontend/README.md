# NY Bridgeway: frontend

NY Bridgeway is the multi-page web frontend for the Affordable Housing Stability & Eviction Prevention Navigator (Agents for Impact 2026). New York is the default city, and its 311 evidence is read live from NYC Open Data. Vite + React + TypeScript, no UI framework. Runs fully on a deterministic mock out of the box and switches to the deployed ADK agent with one environment variable.

## Quickstart (mock data)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

No backend, keys or `.env` needed. The top bar shows **Mock agent** and which 311 source is in use (**311: NYC Open Data** for New York, **311: fixture** elsewhere) so fixture output is never mistaken for live data.

Other scripts: `npm run build` (typecheck + production build), `npm run typecheck`, `npm run preview`, `npm run data:nyc-history` (rebuild the map snapshot).

## Share on your local network

```bash
npm run dev:share   # https://<your-ip>:5174
```

Binds to every network interface so people on the same network can open the app. It is served over HTTPS with a self-signed certificate (browsers only allow the microphone on secure origins), so each person sees a certificate warning once and chooses to proceed. Windows may ask to allow Node.js through the firewall the first time. `npm run dev` stays on `localhost` only. This is a development server: use it on a network you trust, not the public internet.

## Test the voice-to-brief flow

1. Open `/`. Click a **Sample intake** chip (start with "Cold radiators + water by fuse box"), or press the microphone and speak.
   - Chrome and Edge stream text live through the Web Speech API. Other browsers record with `MediaRecorder` and transcribe on stop through `api.transcribeAudio` (the mock returns a clearly labelled placeholder line because it cannot transcribe audio).
   - Mic denied or missing: a notice explains it; typing, upload and samples still work.
2. Fix anything misheard directly in the transcript lines, star lines for the attorney, append notes. **Intake signals** (block, hazards, hearing window, language) update as you edit; any signal you change by hand is no longer overwritten.
3. Under **Tenant documents**, drop in photos, PDFs, Word or text files. Text is extracted from PDFs with a text layer and from `.docx`; for photos and scans, type what the document shows. Each document and its content goes into the brief, the memo export and the PDF.
4. **Send transcript to agent.** The thread shows the tool steps (embed → vector search → hard filters → statute → relief → tract → memo) and an evidentiary-boundary callout. Try the follow-up chips.
5. **Open full brief** from the bottom bar: six sections, excluded-records accordion, **PDF draft for attorney review** (watermarked, with a review sign-off block), Markdown export, print view.
6. Switch the metro to **Baton Rouge** (fixture data) and load the same sample: no open residential 311 exists, so the brief takes the fallback path (draft 311 request, photo checklist, non-habitability relief).
7. `/history-map` shows HPD 311 complaints by ZIP code and year (2020 to present) from the NYC Open Data snapshot. `/equity-and-tracts` runs the post-output equity audit; `/evidence-and-relief` lets you inspect every excluded row.

## NYC Open Data (New York 311)

With New York selected, 311 rows come live from NYC Open Data, dataset **311 Service Requests** (`erm2-nwe9`), filtered to HPD complaints from the last 12 months on the reported 100-block. No key is needed; set `VITE_NYC_OPEN_DATA_APP_TOKEN` in `.env.local` to raise the anonymous rate limit.

- Only a street name and a house-number pattern (for example `15__ GRAND CONCOURSE`) are sent. Returned addresses are masked to the 100-block.
- The dataset has no census tract or violation count: tracts resolve only for the app's known blocks, and violation counts show as n/a.
- Match scores on live rows are keyword overlap, not vector similarity (embeddings need the backend).
- Live data has no planted `DECOY-*` rows. On the Provenance page, switch New York to **Fixture rows with planted decoys** to demonstrate the decoy filter.
- If the API cannot be reached, fixture rows are used and the top-bar pill turns amber.
- Tract metrics, equity audit shares, statute summaries and relief programs are still fixtures.

Code: `src/api/nycOpenData.ts` (query + mapping) and `src/api/complaintSource.ts` (source selection, cache, status).

## Connecting the deployed agent

```bash
cp .env.example .env.local
# .env.local
VITE_AGENT_API_URL=https://your-agent-service.run.app
```

Restart `npm run dev`. The top bar switches to **Live agent**. If a call fails, that call falls back to the mock and the pill turns amber (**Mock fallback**) with the error in its tooltip and on the Provenance page.

The live adapter (`src/api/liveAdapter.ts`) expects this JSON contract. Types are in `src/types.ts`.

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/triage` | `TriageRequest` | `Brief` |
| POST | `/api/followup` | `{ brief, question, metro }` | `AgentTurn` |
| POST | `/api/complaints/search` | `SearchRequest` | `ScoredComplaint[]` |
| GET | `/api/statutes?metro=sf` | | `Statute[]` |
| GET | `/api/programs` | | `ReliefProgram[]` |
| GET | `/api/tracts?metro=sf` | | `TractContext[]` |
| POST | `/api/equity-audit` | `{ metro, geoids: string[] }` | `EquityAudit` |
| POST | `/api/transcribe` | multipart, field `audio` | `{ t, text, confidence }[]` |

If your service only exposes the stock ADK `/run` endpoint, map requests and responses inside `liveAdapter.ts`. Pages import `api` from `src/api` and do not change. The service must allow CORS from the frontend origin.

## Connecting the ADK agent from the challenge repo

The agent in [A4I2026-challenge-housing](https://github.com/jinxuan/A4I2026-challenge-housing) (`agent/`) is a Python ADK agent. Serve it with the stock API server from the folder above the agent folder:

```
adk api_server
```

Then open **Settings → Agent connection**, choose **ADK agent (api_server)**, leave Base URL as `/adk` (the dev server proxies it to `http://localhost:8000`; set `ADK_PROXY_TARGET` in `.env.local` for another host or a Cloud Run URL), set **App name** to the agent's folder name, press **Test connection**, then **Save**. Or preset it with `VITE_ADK_API_URL`, `VITE_ADK_APP_NAME`, `VITE_ADK_USER_ID`.

What the app does: one ADK session per case; the intake goes to `POST /run_sse`; the agent's single session-state key `brief` (the Brief JSON contract in the repo's `PLAN.md`) is mapped onto the pages by `src/api/adkBrief.ts`. Follow-up questions go to the same session. Using a full URL instead of the proxy requires `adk api_server --allow_origins=<this app's origin>`.

## Real-time transcription

In Chrome, Edge and Safari the recorder shows live captions word by word, in the selected spoken language, with hazard and deadline words marked; finished sentences become editable transcript lines. The play icon next to a sample intake streams it the same way without a microphone. Other browsers transcribe on stop through the connected agent.

## Gemini Live transcription (default)

Live captions use Gemini Live by default, through the ADK server's `/run_live` WebSocket. To turn it on:

1. Copy `agent-samples/live_transcriber/` next to your main agent folder.
2. Set `LIVE_TRANSCRIBE_MODEL` to a Live-capable model ID available in your project, then run `adk api_server` from the parent folder.
3. In **Settings → Live transcription**, press **Test connection**.

If the live app is not reachable, each recording falls back to browser captions on its own and says so. Switch the engine, the live app name or the response modality in the same card, or preset them with `VITE_TRANSCRIPTION_ENGINE=browser`, `VITE_ADK_LIVE_APP_NAME`, `VITE_ADK_LIVE_MODALITY`. Microphone audio is streamed to your ADK server for transcription only; this app does not store it.

## Google Maps

The complaint history map uses Google Maps when a Maps JavaScript API key is set: put `VITE_GOOGLE_MAPS_API_KEY=...` in `.env.local`, or paste the key under **Settings → Google Maps**. Enable the Maps JavaScript API for the key and restrict it by HTTP referrer (include your shared `https://<ip>:5174` origin if you use `dev:share`). Without a key, or if Google rejects it, the map falls back to OpenStreetMap tiles and says so.

## Data MCP server

The project's data tools (BigQuery challenge tables and NYC Open Data) are exposed through MCP Toolbox for Databases. See [`../mcp/README.md`](../mcp/README.md).

## Deploying

See [`../deploy/README.md`](../deploy/README.md) for the one-command Cloud Run deployment.

## Architecture

```
src/
  api/        client.ts (NavigatorApi interface) · mockAdapter.ts · liveAdapter.ts · nycOpenData.ts · complaintSource.ts · index.ts
  data/       metros.ts · fixtures.ts (311, statutes, programs, tracts) · auditFixtures.ts · presets.ts
  lib/        signals.ts (transcript → intake signals) · emotion.ts · memo.ts · pdf.ts · format.ts
  state/      CaseContext.tsx (metro, track, transcript, signals, thread, briefs)
  voice/      useVoiceCapture.ts · Waveform.tsx · VoicePanel.tsx
  components/ Shell.tsx (rail, top bar, provenance drawer) · ui.tsx (badges, callouts, icons)
  pages/      Intake · Brief · Evidence · Equity · Settings
  styles.css  design tokens + glass components
```

Routes: `/`, `/brief`, `/brief/:caseId`, `/evidence-and-relief`, `/equity-and-tracts`, `/history-map`, `/settings-and-provenance`.

Voice-to-brief data flow:

```
mic / upload / sample → Segment[] (editable) → extractSignals() → IntakeSignals (editable)
   → api.triage({ transcript, signals, metro, track }) → Brief → /brief/:caseId
                                         (after output) → api.getEquityAudit(metro, [geoid])
```

## Domain rules and where they are enforced

- **String GEOIDs.** `Geoid = string` in `types.ts`; never parsed. Sent in JSON bodies, not numeric params.
- **No 4x inflation.** `buildTracts` in `data/fixtures.ts` sums the four quarters to one annual row per tract before 311 counts are attached.
- **Decoy transparency.** `hardFilter` in `api/mockAdapter.ts` applies `property_type = 'Residential' AND closed_date IS NULL` plus a zero-violation check. Excluded rows are returned with reasons and always displayed. The filter does not look at the `DECOY-` prefix.
- **`audit_*` separation.** `audit_*` fields exist only on `TractAuditShares` / `EquityAudit`, live in `data/auditFixtures.ts`, and are returned only by `getEquityAudit`. No search or triage type can carry them. Quick check: `grep -rn "audit_" src` should only hit `types.ts`, `auditFixtures.ts`, the `getEquityAudit` block of `mockAdapter.ts`, and display code in `pages/` and `components/`.
- **Emotion cues are advisory.** `lib/emotion.ts` estimates tenant state from the tenant's wording (phrase lexicon, evidence shown) plus coarse voice cues from live recordings (pace, pauses, volume swings). Only the counselor's own assessment is sent with the transcript, and the adapter passes it through without reading it in search, eligibility or ranking. Safety language raises a check-in alert. Audio is analysed in the browser only.
- **Explanations behind "i".** Explanatory wording sits behind the `Info` button (`components/ui.tsx`) next to what it explains. Action-needed alerts, the brief's boundary section and the Provenance page stay visible.
- **Tenant documents stay local.** `lib/documents.ts` reads files in the browser (pdf.js, mammoth) and they are attached to the brief client-side, not sent to the agent or NYC Open Data. Photo previews are kept in memory only, so they are not restored after a page reload.
- **Evidentiary boundary.** `BoundaryCallout` appears in the thread, the brief, the explorer and the provenance page.

## About the fixture data

Apart from live New York 311 rows, everything the mock returns is a stand-in shaped like the real tables: fixture 311 rows, tract GEOIDs and metrics, audit shares, relief programs (with `example.org` intake URLs) and agency names are invented. Only the Baton Rouge figures (27.2% severe burden, 10 open / 155 closed residential 311s) and the San Francisco example GEOID come from the challenge brief. Statute citations point at real provisions, but the summaries are plain-language placeholders: replace them with rows from `municipal_housing_ordinance_statutes` and have an attorney confirm them.

Briefs, saved voice notes and preferences persist in the browser's `localStorage` only.
