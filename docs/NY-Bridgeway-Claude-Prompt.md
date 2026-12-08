# Build prompt: NY Bridgeway

You are building **NY Bridgeway**, a multi-page web frontend for the Affordable Housing Stability & Eviction Prevention Navigator (Agents for Impact 2026). Build the whole application described below in a `frontend/` folder, working and runnable, not a sketch. Where this prompt gives a position, order, label, or number, follow it exactly. Where it is silent, choose the calmest, simplest option consistent with the rest.

## 1. Who uses it and why that shapes the design

The users are legal-aid paralegals, housing attorneys, municipal rental-relief coordinators, and housing-navigation leads. They are usually on the phone with a tenant in crisis (no heat, water near an electrical panel, a nonpayment hearing in 72 hours) and working against a court or relief-cycle deadline.

Three consequences follow, and they explain most of the rules in this prompt:

1. **The screen must be quiet.** The interface shows data, labels, status, and actions. Explanations are one tap away behind an "i" button, never in the way.
2. **Nothing may overstate the evidence.** Public 311 records describe a city block, not the tenant's apartment. Eviction counts are modeled estimates, not a court docket. A paralegal who repeats an overstatement to a judge harms the tenant. The interface must keep these limits visible.
3. **Nothing may quietly bias who gets help.** Demographic columns are for auditing outcomes after the fact and must be structurally unable to reach search, ranking, or eligibility.

## 2. Stack and project shape

- Vite + React 18 + TypeScript (strict), React Router v6 (`BrowserRouter`). No UI framework and no CSS framework: one hand-written `styles.css` with design tokens.
- Dependencies: `react`, `react-dom`, `react-router-dom`, `jspdf` (PDF export), `pdfjs-dist` (PDF text extraction), `mammoth` (Word text extraction), `leaflet` + `@types/leaflet` (map), `@vitejs/plugin-basic-ssl` (HTTPS for network sharing). Load `jspdf`, `pdfjs-dist`, and `mammoth` with dynamic `import()` so they stay out of the main bundle.
- Scripts: `dev` (localhost:5173), `dev:share` (see section 16), `build` (`tsc --noEmit && vite build`), `typecheck`, `preview`, `data:nyc-history` (see section 13).
- The product name **NY Bridgeway** appears in the navigation rail, the browser tab title, exported memos, and PDF drafts.

```
frontend/
  scripts/build-nyc-history.mjs
  public/data/nyc-311-history.json        (generated)
  src/
    api/         client.ts · mockAdapter.ts · liveAdapter.ts · nycOpenData.ts · complaintSource.ts · index.ts
    data/        metros.ts · fixtures.ts · auditFixtures.ts · presets.ts
    lib/         signals.ts · emotion.ts · documents.ts · memo.ts · pdf.ts · format.ts
    state/       CaseContext.tsx
    voice/       useVoiceCapture.ts · Waveform.tsx · VoicePanel.tsx
    intake/      DocumentsPanel.tsx
    components/  Shell.tsx · ui.tsx
    pages/       Intake.tsx · Brief.tsx · Evidence.tsx · Equity.tsx · HistoryMap.tsx · Settings.tsx
    types.ts · App.tsx · main.tsx · styles.css
```

## 3. Visual system: calm Spatial Material / Glass

### Tokens (CSS custom properties on `:root`, dark values on `:root[data-theme='dark']`)

| Role | Light | Dark |
|---|---|---|
| Canvas gradient (160deg) | `#F4F7F6` → `#EEF3F5` → `#E8EFEA` | `#0E1518` → `#141E22` → `#111B1A` |
| Glass surface | `rgba(255,255,255,0.62)` | `rgba(30,44,49,0.62)` |
| Glass strong (controls, popovers) | `rgba(255,255,255,0.82)` | `rgba(30,44,49,0.88)` |
| Glass sunken (wells, table backgrounds) | `rgba(255,255,255,0.40)` | `rgba(12,20,23,0.45)` |
| Hairline border | `rgba(255,255,255,0.45)` | `rgba(255,255,255,0.12)` |
| Ink / ink-2 / ink-3 | `#18282C` / `#3F5257` / `#5B6D72` | `#E9F0EF` / `#BCCBCA` / `#94A6A6` |
| Sage (verified, primary actions) | `#2A6F68`, hover `#3D8B82` | `#7FC4BA` |
| Amber (urgent deadlines, caveats) | text `#8A5A1C`, line/fill `#B7792B` | text `#E0B070` |
| Rose (excluded, blockers, safety) | `#A84A4A` | `#E39A9A` |
| Indigo (modeled / census context, info) | `#4E648D` | `#A9BBDF` |

Each accent also has a `-soft` tint at roughly 11–14% alpha for badge and callout backgrounds.

- Depth scale: `--z-base: 0`, `--z-elevated: 10` (rail, top bar), `--z-floating: 30` (popovers, bottom bar), `--z-modal: 60` (drawer, scrim), `--z-toast: 80`.
- Glass: `backdrop-filter: blur(20px) saturate(130%)`, 1px hairline border, soft diffused shadows only (no hard drop shadows). Radii 8 / 14 / 22px. Card padding 20px (14px 16px for "tight" cards).
- Ambient wash: a fixed pseudo-element behind everything with three large radial gradients (sage, indigo, faint amber) drifting over 70 seconds, alternate. No strobing or fast motion.
- Type: humanist sans stack (`'Avenir Next', 'Segoe UI Variable Text', 'Segoe UI', system-ui`), 15px base. `font-variant-numeric: tabular-nums` on every count, percentage, GEOID, score, dollar amount, and timer. Monospace only for technical identifiers (`request_id`, `DECOY-*`, GEOIDs, `code_citation`, column names).
- Motion: `cubic-bezier(0.22, 1, 0.36, 1)`, 180ms for presses and hovers, 320ms for entrances. Buttons scale to 0.97 on press. Honour `prefers-reduced-motion` by collapsing all animation and transition durations.
- Contrast: body text and accent text at least 4.5:1 on glass in both themes.
- Theme: light and dark, defaulting to the OS preference, toggled from the top bar, stored in `localStorage`.

### Shared components (`components/ui.tsx`)

- **Badge** (pill, tones: neutral, sage, amber, rose, indigo).
- **Callout** (tinted box with a 3px left border and icon; tones indigo, amber, rose, sage). Used only for alerts and action-needed content.
- **Info**: the "i" control. A 20px circle containing an italic serif "i", placed immediately after the heading or element it explains. Click toggles a glass popover (max 360px wide) that opens below, left-aligned by default with a `right` alignment option for controls near the right edge. The popover shows the label as a small uppercase title, then the content. `aria-label`, `aria-expanded`; closes on Escape and outside click. Hidden in print.
- **BoundaryInfo**: an indigo badge reading "Block-level evidence, not unit-level" followed by an Info whose content is the full evidentiary boundary (section 5, rule 7).
- **BoundaryCallout**: the full boundary as a visible two-bullet callout (used only in the brief's section 5 and on the Provenance page).
- **StepBadges**: a row of badges showing agent tool step labels only, followed by an Info "How this answer was produced" listing each step's label and detail.
- **VerdictBadges**: "Open · Residential" (sage) or "Excluded" (rose), plus "Planted decoy" (rose) and "Same block" (neutral) when applicable.
- **Icon**: inline SVG stroke icons (mic, stop, pause, play, doc, search, scale, map, gear, info, check, x, star, sun, moon, upload, send).

### The "i" rule

Any verbiage or explanation (how something works, methodology, caveats, data-source notes, disclaimers, helper text, page descriptions) goes inside an Info popover next to what it explains. It is not rendered as a visible paragraph.

These stay visible: alerts that need action (safety concern, microphone blocked, data source unreachable, failed export, hearing-urgency guidance), one-line empty states, the brief's Evidentiary Boundary section, generated analysis (agent replies, equity commentary, suggested approach), and the whole Provenance page, because explaining is its job.

## 4. App shell (every page)

Two-column grid: a **216px navigation rail on the left**, content on the right.

**Navigation rail** (glass, sticky, full viewport height), top to bottom:
1. Brand block: **NY Bridgeway** in bold, and beneath it in small muted text "Housing stability & eviction prevention · Agents for Impact 2026".
2. Six links, each icon + label, active link tinted sage: **Intake & Voice** (`/`, mic), **Stabilization Brief** (`/brief`, doc), **Evidence & Relief** (`/evidence-and-relief`, search), **Equity & Tracts** (`/equity-and-tracts`, scale), **History Map** (`/history-map`, map), **Provenance** (`/settings-and-provenance`, gear).
3. Pinned to the bottom: "Drafts for attorney review. Not legal advice."

**Top bar** (glass, sticky at the top of the content column), left to right:
1. "ACTIVE CASE" eyebrow, the case id in monospace (or "no intake yet"), and a hearing badge when a hearing is known (amber if within 3 days).
2. Flexible spacer.
3. Metro select. Options in this order with state FIPS in brackets: New York (36), San Francisco (06), Chicago (17), Austin (48), Baton Rouge (22), Cincinnati (39). **New York is the default.** Changing metro clears the current intake.
4. Track select: "Today at intake" (default), "This relief cycle", "Next quarter outreach", "Hybrid: intake + outreach".
5. Provenance pill: sage dot "Real", indigo dot "Modeled", then "· {metro name}". Opens the provenance drawer.
6. 311 source pill: "311: NYC Open Data" (sage dot), "311: fixture" (indigo dot), or "311: fixture fallback" (amber dot). It reflects the metro currently selected, not just the last query. Tooltip gives row count and retrieval time, or the error.
7. Agent pill: "Live agent" (sage), "Mock agent" (indigo), or "Mock fallback" (amber). Tooltip explains.
8. Theme toggle icon button (moon in light theme, sun in dark).

**Page area**: padding 22px 24px 96px, max width 1480px, centered. Each page starts with an `h1` followed by its Info button.

**Provenance drawer** (slides in from the right, max 460px wide, over a dimmed scrim, `role="dialog"`, closes on Escape, scrim click, or the X): heading "Provenance · {metro}"; an amber callout "You are viewing fixture data" whenever the agent is not live; three sunken cards titled "Real public data" (sage dot), "Modeled data" (indigo dot), "Planted decoys" (rose dot); a "Metro structure" block (county label, state FIPS, example GEOID, structure note, and for Baton Rouge its published 311 counts); a button linking to the Provenance page.

**Responsive**: below 1100px, two-column page grids stack. Below 860px, the rail becomes a horizontally scrolling strip across the top and the top bar stops being sticky.

**Print**: hide rail, top bar, bottom bar, Info buttons, and anything marked no-print; white background; glass cards become plain bordered boxes; scrolling regions expand.

## 5. Domain rules (non-negotiable)

1. **One metro, one track.** Everything is scoped to the selected metro and track.
2. **GEOIDs are strings.** `census_tract_geoid` is an 11-character string in every type, request body, table, and chart. Never parse it to a number (San Francisco's `06075010800` would lose its leading zero).
3. **No 4x join inflation.** `court_eviction_filings` has four quarterly rows per tract. Sum them to one annual figure per tract before joining to 311 counts. Show the four quarters and the annual total; never multiply 311 rows by four.
4. **Search plus hard filters.** Semantic matching only nominates candidates. A 311 record corroborates only if `property_type = 'Residential' AND closed_date IS NULL` and it is not a zero-violation inspection (`violation_count = 0` with a "No Violation Found" status). The filter must not look at the `DECOY-` prefix: decoys fall out because of what they are.
5. **Excluded records are always shown with reasons.** Exclusion reasons: not residential, closed or abated, zero-violation inspection, outside the reported block and tract, below the retrieval threshold (0.60).
6. **`audit_*` separation.** `audit_black_share`, `audit_hispanic_share`, `audit_asian_share`, `audit_indigenous_share`, `audit_white_share` exist only on the equity-audit types, live in their own fixture file, and are returned only by `getEquityAudit`, which is called after output exists. No search, triage, or brief type may carry them.
7. **Evidentiary boundary**, stated the same way everywhere: "A 100-block 311 complaint corroborates conditions on the block or in the neighborhood. It is not a record about an individual unit, a lease, or a unit-level inspection. Eviction filing counts are modeled neighborhood baselines calibrated to county and ACS data: they are not a live court docket and say nothing about one tenant's case." Every surface showing 311 or filing data carries the BoundaryInfo label.
8. **Provenance honesty.** Real: `acs_tract_housing_tenure`, 100-block `municipal_311_housing_complaints`. Modeled: `court_eviction_filings`. Planted: `DECOY-*`. Fixture output must always be labelled as fixture, and live and fixture rows are never mixed in one result.
9. **Tenant privacy.** Transcripts, documents, and briefs stay in the browser unless a backend is explicitly configured. Outbound queries to public APIs carry only a street name and a 100-block pattern.

## 6. Route `/`: Intake & voice triage

Heading "Intake & voice triage" + Info ("About this workspace": the track blurb, the metro, and a one-line description of the flow).

Two-column grid, **left column about 1.15fr, right column 1fr**, 18px gap.

### Left column: five glass cards stacked in this order

**Card 1: "Tenant voice intake"** + Info ("Recording and transcription").
- Header right: status dot and text (Ready, Waiting for microphone permission, Recording, Paused, Transcribing, Microphone blocked, No microphone, Recording error), then a badge "Live transcription" (sage) or "Transcribe on stop" (neutral).
- Full-width waveform canvas, 72px tall: a mirrored amplitude ribbon that scrolls left with live microphone level while recording, breathes gently while transcribing, and rests flat when idle.
- Control row. Left: a 52px round record button (sage with mic icon; while recording it turns rose with a stop icon and a slow breathing halo), then a large tabular timer `mm:ss` with a small caption beneath. Right, in order: **Pause** (while recording), **Resume** (while paused), **Stop & transcribe** (primary, while active), **Clear** (rose text; resets the recorder and the whole intake).
- An amber alert appears below the controls when the microphone is denied or missing, or an upload fails.
- Divider, then eyebrow "SAMPLE INTAKES" and three chips: "Cold radiators + water by fuse box · Monday 9am hearing", "Mold and roof leak · hearing in 30 days", "Relief only · rent arrears, no repair issues". Samples are localised to the selected metro's three default blocks and include a line or two of emotional language.

**Card 2: "Transcript"** + Info ("Editing the transcript"). Header right: segment count.
- A scrolling list (max 320px) of segment rows. Each row, left to right: monospace timestamp `[00:12]`; an auto-growing editable text area, with a small line beneath showing a speaker toggle button (Tenant / Counselor), confidence percentage when known, the source (speech, upload, preset, typed), and an indigo badge with the emotion detected in that line, if any; then a star button (highlights the row amber for the attorney) and a delete button.
- While recording, a dashed "interim" box below the list shows in-progress speech.
- Bottom: a text input "Type or append a line…" and an **Append** button (adds a Counselor line).
- Empty state: "Nothing captured yet."

**Card 3: "Tenant state cues"** + Info ("About tenant state cues"). Header right: indigo badge "Estimate · from words" / "from words + voice" / "no cues yet". See section 9.
- Rose safety alert at the top when safety language is detected.
- One row per detected cue: label (bold if primary), a horizontal evidence-strength bar, and the quoted trigger phrases.
- "Voice cues from this recording: …" line when present.
- Divider, then a "Counselor assessment" select (Not assessed, Worried or fearful, Distressed, Frustrated, Exhausted, Calm) on the left and an "Agree with estimate: …" button on the right.
- A sage "Suggested approach" callout appears once the counselor selects a non-calm state.

**Card 4: "Tenant documents"** + Info ("About tenant documents"). Header right: "{n} of 12". See section 10.
- A dashed drop zone: upload icon, "**Drop files here** or", a "Choose files" button.
- Below it, one card per document: an 88px square thumbnail on the left (photo preview, or a document icon), and on the right the numbered file name with a remove button, a line with size, page count, a content-status badge, and a per-file Info; a "Type" select; and a "Content for the brief" text area.

**Card 5: "Intake signals"** + Info ("About intake signals").
- Eyebrow "HAZARDS" and a row of toggle chips: Heat, Electrical, Water intrusion, Mold, Sewage, Pests, Rent arrears.
- A responsive field grid: "Reported 100-block" (text with a datalist of the metro's default blocks), "Days until hearing" (number), "Hearing as stated" (text), "Preferred language" (text).
- "Counselor notes" full-width text input.
- Action row: **Send transcript to agent** (primary, send icon; "Agent working…" while busy), **Save voice note to case**, and a sage badge counting notes saved to this case.

### Right column: one sticky glass card (top offset 76px)

**"Bridgeway thread"** with an Info on the right of the header ("How the agent works").
- A scrolling turn list (max 560px). User turns align right with a sage tint; agent turns ("Bridgeway") align left. Each turn shows who and when, then the text. Agent turns add StepBadges, a BoundaryInfo when the reply relies on 311 or filing data, and an "Open stabilization brief" button when a brief was produced.
- While the agent works: a turn reading "Bridgeway is working" with a small breathing waveform.
- Empty state: "Send a transcript to start."
- Divider, then follow-up chips: "Why did you exclude that boiler complaint?", "Which statute covers withholding rent here?", "Does the relief fund require an open 311 case?", "How should I approach this conversation?", "Draft the intake memo for tonight."
- A text input "Ask a follow-up" with an **Ask** button.

### Bottom: brief preview bar

Once a brief exists, a floating glass bar is fixed 16px above the bottom of the viewport, spanning the content column (left edge clear of the rail). Left to right: "BRIEF READY" eyebrow over the case id; sage badge "{n} corroborating"; rose badge "{n} excluded"; hearing badge; the matched program name (plus "· fallback path drafted" when applicable); primary button **Open full brief**.

## 7. Voice capture and transcription

- `useVoiceCapture` runs two paths in parallel: `MediaRecorder` always records a blob, and the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`, continuous, interim results) streams text where supported. An `AnalyserNode` feeds the waveform.
- Speech recognition stops itself after silences: restart it automatically while recording.
- Pause pauses the recorder, the recognizer, and the timer. Stop finalises; if no live text was produced, send the blob to `api.transcribeAudio`.
- Sample RMS level every 250ms during recording and summarise on stop into pause ratio and volume variability (for section 9). Compute the pause threshold relative to that recording's own 90th-percentile level so microphone gain does not matter.
- Permission denied, no device, or unsupported browser each set a distinct status and message. Typing, upload, and samples always remain available.

### Real-time transcription

Real-time transcription (recorder card, "Tenant voice intake"):
- **Live captions box** directly under the waveform and above the record button row: min-height 84px, max-height 132px, auto-scrolls. It shows the last three finished transcript lines in normal ink followed by the in-progress (interim) words in muted ink and a blinking caret. Text arrives word by word from the Web Speech API (`continuous`, `interimResults`); each final result becomes an editable transcript segment immediately, and recognition restarts itself after silences while recording.
- **Keyword marking as heard:** hazard words (heat, radiator, boiler, mold, leak, water, fuse box, breaker, sewage, pests, asthma, ceiling) get a rose-tinted mark; deadline and money words (hearing, court, eviction, notice, rent, arrears, weekday names, "N days/hours") get an amber-tinted mark.
- **Spoken-language picker** in the card header next to the "Live transcription" badge (English, Español, 中文, 粵語, Русский, বাংলা, Kreyòl ayisyen, 한국어, العربية, Français); it sets the recognition language and is disabled while recording.
- **Play demo** (small play icon button beside each sample-intake chip): streams that sample word by word into the captions box (about 85 ms per word) and commits each line to the transcript, so live transcription can be shown without a microphone. The record button turns into a stop button labelled "Demo playback".
- Browsers without a speech engine show "Transcribe on stop": the recording is sent to `transcribeAudio` when stopped (the connected ADK agent transcribes it; the mock returns a labelled placeholder).
- All explanation of this lives in the card's "i" popover.

### Gemini Live transcription

Gemini Live transcription (default engine, configurable):
- Two caption engines, chosen on the Provenance page: **Gemini Live** (default) and **Browser speech recognition** (Web Speech API). Stored in the agent config as `transcription: 'gemini-live' | 'browser'`, `liveAppName` (default `live_transcriber`), `liveModality` (`AUDIO` default, or `TEXT`); env defaults `VITE_TRANSCRIPTION_ENGINE`, `VITE_ADK_LIVE_APP_NAME`, `VITE_ADK_LIVE_MODALITY`.
- `voice/liveTranscriber.ts`: creates an ADK session for the live app, opens `WS {base}/run_live?app_name=&user_id=&session_id=&modalities=`, captures the microphone in a 16 kHz AudioContext and sends text frames `{"blob":{"mime_type":"audio/pcm;rate=16000","data":"<base64 16-bit PCM>"}}`. It reads `inputTranscription {text, finished}` from the returned events: partial pieces accumulate into the interim caption, a finished event (which carries the whole utterance) becomes a transcript segment, and 2.5 s without a final commits what was heard. On stop it sends `{"audio_stream_end":true}`, waits briefly for the last final, then `{"close":true}`. The model's own reply (text or audio) is ignored: nothing is addressed to the tenant. The API key stays on the ADK server.
- **Automatic fallback:** if the session or socket cannot be opened within 5 s, or the socket drops mid-recording, that recording switches to browser captions (or transcribe-on-stop where the browser has no speech engine) and an amber notice in the recorder says so. Recording itself never waits on the connection.
- Recorder header badge shows the engine: "Live · Gemini Live", "Live · browser captions" or "Transcribe on stop" (the engine in use while recording; the preferred one when idle). The language picker applies to browser captions; Gemini Live detects the language.
- Provenance page, **"Live transcription" card** (second card, directly under Agent connection): segmented control Gemini Live | Browser speech recognition; for Gemini Live a row of three fields (Live app name (agent folder), Response modality, read-only ADK server) and a Test connection button with result callout; status badge at the card's top right. The Agent connection card shows Base URL / App name / User ID in Mock mode too, because Gemini Live uses the same server. Explanation behind the card's "i".
- The dev proxy for `/adk` forwards WebSockets (`ws: true`) and sets the Origin header to the target so the ADK server's origin check passes.
- Ship a sample agent at `agent-samples/live_transcriber/` (`__init__.py`, `agent.py`): an ADK `Agent` named `live_transcriber` whose model comes from `LIVE_TRANSCRIBE_MODEL` and whose instruction is to stay silent. Copy it next to the main agent folder so one `adk api_server` serves both.

## 8. Intake signals (`lib/signals.ts`)

Extract from the tenant's words only, deterministically, and re-run whenever the transcript changes:
- **Block**: a street address or "N block of Street" pattern, floored to the hundred: "1525 Grand Concourse" → "1500 block of Grand Concourse".
- **Hazards**: heat, electrical, water, mold, sewage, pests, by keyword patterns.
- **Hearing**: "N hours / days / weeks" near "hearing / court / trial" converted to days; otherwise a weekday, "tomorrow", or "today" resolved to days from now. Keep the phrase as stated.
- **Language**: a named language.
- **Arrears**: phrases such as "behind on rent", "nonpayment".

A field the user edits by hand is marked touched and never overwritten by extraction. The raw transcript is kept intact. Provide a canonical block key (lowercase, suffixes abbreviated, ordinals stripped so "E 116th St" matches "EAST 116 STREET") for matching.

The case id is deterministic: `CASE-{METRO}-{6-hex hash of metro + transcript}`.

## 9. Emotion recognition (`lib/emotion.ts`)

- Estimate from the tenant's lines with a phrase lexicon for five states: worried or fearful, distressed, frustrated, exhausted, calm. Each cue reports a strength score and the exact phrases that triggered it. The primary state is the strongest non-calm cue above threshold; otherwise none.
- Voice cues from live recordings only: fast pace (over 175 words per minute), slow pace (under 95), long pauses (over 45% of the recording), uneven volume. Voice cues are descriptive. They may strengthen a fear or distress cue the words already support; they never create an emotion alone.
- Tag individual transcript lines with their detected state.
- **Safety language** (self-harm, or violence by the landlord) raises a rose alert telling staff to pause and check in directly, naming the 988 Suicide & Crisis Lifeline, and sets a flag carried into the brief.
- **Advisory only.** The estimate stays on the intake screen. Only the counselor's selected assessment is sent with the transcript, appearing in the brief, memo, and PDF as a communication note with a suggested approach. Emotion must never be read by corroboration, relief eligibility, ranking, or triage.
- The Info states that it is an estimate, can be wrong across languages, accents, and speech differences, and that no cues is not evidence the tenant is fine.

## 10. Tenant-provided documents (`lib/documents.ts`, `intake/DocumentsPanel.tsx`)

- Accept images, PDF, `.docx`, `.doc`, `.txt`, `.md`, `.csv`, `.rtf` by drag-and-drop or picker, multiple at once. Limits: 15 MB per file, 12 documents per case.
- Content per document:
  - PDF with a text layer → extract text with pdf.js (up to 40 pages, prefix `[Page n]`).
  - `.docx` → extract raw text with mammoth.
  - Text files → read directly.
  - Photos, scanned PDFs, legacy `.doc`, oversize files → no automatic text; ask the counselor to type what it shows.
  - Truncate to 20,000 characters and say so.
- Photos are downscaled to a JPEG preview (longest edge 1280px) for display and PDF embedding.
- Guess the document type from the file name; the user can change it: Photo of conditions, Court papers / notice, Lease or rental agreement, Rent receipt or ledger, Landlord correspondence, Other.
- Content is always editable. Track its source: extracted, extracted then edited, typed by counselor, or none ("Needs a description", amber).
- Documents are attached to the brief in the browser after triage returns, and edits made later flow into the active brief. They are not sent to the agent or to NYC Open Data.
- When briefs are saved to `localStorage`, drop photo previews (they exceed quota); text content and metadata persist.

## 11. Route `/brief` and `/brief/:caseId`: Tenant Stabilization Brief

A single centered column, max 980px, laid out as a document.

**Header row.** Left: eyebrow "TENANT STABILIZATION BRIEF", the case id as a monospace heading, and a metadata line (metro · track · drafted date-time). Right, in order: **PDF draft for attorney review** (primary), **Export Markdown**, **Print view**.

**Summary card** (tight): a badge row (hearing, block, each hazard, "Rent arrears", "Language: …", "Counselor noted: …"), the agent's summary sentence, a rose safety callout when flagged, and the communication note when a state was confirmed.

Then seven numbered glass sections, each with a circled number before its title:

1. **Corroborating 100-block 311 records.** Header right: source badge ("Live · NYC Open Data" or "Fixture rows"), a sage count badge, and an Info. A table with columns `request_id`, `block_address`, `raw_complaint_type` (with description beneath), `inspection_status`, Match score, Verification. List the top 8 and report the full totals. Below it, an accordion "Excluded records and decoys (DECOY-*) · {n}" containing one card per excluded record with its id, type, block, property type, status, score, a "Planted decoy" badge where relevant, and its exclusion reasons. If nothing corroborates, show an amber callout pointing to section 5.
2. **Applicable statute citation.** Header right: amber "Hearing inside 72 hours" badge when urgent. One card per statute: `code_citation` (monospace, bold), an "Applies to this intake" or "For reference" badge, `ordinance_title`, a plain-language summary, and a "Here:" line explaining applicability to this intake. An amber "Hearing urgency" callout when the hearing is within 3 days.
3. **Matched emergency relief program.** Header right: "Eligibility checks pass" (sage) or "Checks not met" (amber). Program name, agency, rationale, a check line for `residential_tenants_only` and `requires_open_habitability_case` with pass/fail icons, an "Open program intake" button with the `intake_url`, and an accordion "Other programs considered".
4. **Tract context and equity audit note.** Header right: the GEOID and an Info. A four-figure row: severe rent burden (50%+) with the metro baseline beneath; renter households at 50%+ of total; modeled annual filings with the four quarters beneath; open residential 311 count. Divider, then "Post-output equity audit" with a "Full audit" link, a table (Measure, This tract, Metro baseline, Difference in points), and the audit commentary. The audit is fetched by a separate call after the brief renders.
5. **Explicit evidentiary boundary.** The full BoundaryCallout, always visible. When no open 311 record exists, add the fallback path: an amber callout with numbered steps, then two side-by-side cards, "Draft 311 inspection request" and "Photo checklist".
6. **Drafted legal-aid intake memo.** Header right: **Copy memo**, **Download .md**. The memo in a monospace scrolling block. It includes the tenant-documents appendix.
7. **Tenant-provided documents.** Header right: count badge and an Info. One card per document: numbered name, type badge, content-source badge, file details, the photo where applicable, and the content.

**Empty state** (no brief): a card "No brief yet" with a "Go to intake" button, and beneath it a list of briefs saved on this device linking to `/brief/:caseId`.

### PDF draft (`lib/pdf.ts`)

A text-based (selectable, searchable) US Letter PDF built with jsPDF, named `{caseId}-attorney-review-DRAFT.pdf`:
- Title block (NY Bridgeway, "Tenant Stabilization Brief", case id, metro, track, date), the intake facts, and the summary.
- Sections 1 to 7 as above, including excluded records with reasons, the equity audit when loaded, the fallback path, the edited transcript, and each tenant document with its content and embedded photo.
- A closing "Attorney review" block: reviewed by, date, notes.
- On every page: an amber banner "DRAFT FOR ATTORNEY REVIEW · NOT LEGAL ADVICE · NOT FOR FILING" with the case id at the right, a faint diagonal "DRAFT" watermark drawn at low opacity so it never obscures text, the evidentiary boundary in the footer, and "Page x of y".
- Restrict text to characters the built-in fonts support (replace arrows and curly quotes).

## 12. Routes `/evidence-and-relief` and `/equity-and-tracts`

### Evidence & relief explorer

Header row: heading + Info on the left; on the right a three-way segmented control: **311 & decoy audit** (default), **Housing statutes**, **Relief programs**.

- **311 & decoy audit** (one glass card): top row has a segmented control on the left, "Corroborated open residential (n)", "Filtered out / decoys (n)", "All loaded (n)", and a filter text input on the right. Second row: a source badge, the BoundaryInfo, and an Info "How records are scored and filtered". Then a table: `request_id`, `block_address` (GEOID beneath, or "tract not resolved"), `raw_complaint_type` (description beneath), `property_type`, `inspection_status` (violation count beneath, or "violations: n/a"), `closed_date` (or `NULL`), Match score, "Verdict and reason" (VerdictBadges plus each exclusion reason). Rows are scored against the current intake.
- **Housing statutes**: a responsive card grid, one card per statute for the metro: category badge (Habitability duty, Tenant remedy, Retaliation / other defense), an applicability badge when a brief exists, citation, title, summary, a bulleted protections list, and the "Current intake" line. A "Fixture summaries" badge with Info sits beneath the grid.
- **Relief programs**: a side-by-side comparison table of the four programs: `program_name` with agency, `requires_open_habitability_case` (badge), `residential_tenants_only` (badge), target use, fit for the current intake, `intake_url`.

### Neighborhood context & equity audit

Heading + Info, then two stacked glass cards.

- **"Tract metrics"** + Info. A table, ordered by severe rent burden then modeled filings (non-audit columns only): an "Audit" checkbox, `census_tract_geoid` (with a "Current case" badge on the brief's tract), renter households, rent 50%+ count, severe burden %, `no_vehicle_rate`, modeled filings by quarter (four mini bars plus the numbers), annual modeled total (bold), open residential 311, and a flag ("Silent distress risk" in amber when severe burden is at least 1.25x the metro baseline and there are zero open residential 311s). A one-line metro baseline beneath.
- **"Post-output equity audit"** + Info; a legend on the right (sage = selected tracts, indigo = metro baseline). Inside, a two-column grid. Left: one row per measure, with the label and column name, a pair of horizontal bars (selected above baseline) with values, and the difference in points (amber when 5 points or more). Measures: the five `audit_*` shares, severe rent burden, and no-vehicle rate, with selected tracts weighted by renter households. Right: "What this means" + Info ("Silent distress") and the generated commentary list.
- Selection defaults to the brief's tract when one exists, otherwise the top two tracts.

## 13. Route `/history-map`: Complaint history map

Header row: heading "Complaint history map" + Info ("About this map") on the left; on the right a sage badge "NYC Open Data · historical" + Info ("Source and freshness", right-aligned).

Two-column grid, **map column about 1.7fr on the left, side column (min 280px) on the right**.

- **Left card**: a control row with a five-way segmented control on the left (All housing, Heat / hot water [default], Leaks / plumbing, Electrical, Unsanitary) and on the right a "YEAR" range slider, the year in bold, and an amber "Partial year" badge when applicable. Below it the map (Google Maps when a key is set, otherwise Leaflet with OpenStreetMap tiles; see "Google Maps on the history map") (about 62vh, 380 to 620px), centered on New York (40.73, -73.94), zoom 11, OpenStreetMap tiles with attribution, scroll-wheel zoom off. One circle per ZIP code, radius proportional to the square root of the count, on a single scale shared across all years so years are comparable. Circle colour follows the category (amber for heat, indigo for leaks, rose for electrical, sage otherwise). Hover shows "ZIP 10458 · 9,365 complaints · 2025"; click selects. In dark theme, filter the tiles to a muted dark appearance. Beneath the map: total complaints, ZIP count, and year.
- **Right column, top card**: "Select a ZIP code" or "ZIP {zip}" with a Clear button. When selected: a year-by-year bar trend for the chosen category (current year highlighted, partial year starred), then the selected year's counts by category.
- **Right column, bottom card**: "Most complaints, {year}", a ranked top-10 list (rank, ZIP, bar, count). Clicking a row selects and pans to that ZIP.
- Default year: the last complete year.

**Data.** `scripts/build-nyc-history.mjs` queries NYC Open Data dataset `erm2-nwe9` once per year from 2020 to the current year, `agency = 'HPD'`, grouped by `incident_zip` and `complaint_type` with `count(*)`, `avg(latitude)`, `avg(longitude)`. It merges complaint types case-insensitively into five categories (heat: HEAT/HOT WATER, HEATING; water: WATER LEAK, PLUMBING; electric: ELECTRIC; unsanitary: UNSANITARY CONDITION; other), computes a count-weighted centroid per ZIP, drops ZIPs with fewer than 25 complaints, and writes `public/data/nyc-311-history.json` with the retrieval timestamp. Use a prebuilt snapshot because each citywide yearly aggregate takes about a minute on the public API. If the snapshot is missing, show an amber callout with the rebuild command.

No individual addresses are plotted. The Info states that counts are reporting volume, not a measure of conditions, and that a small circle in a high-rent-burden area can mean silent distress.

### Google Maps

Google Maps on the history map:
- The complaint history map renders on the **Google Maps JavaScript API** when a key is available (`VITE_GOOGLE_MAPS_API_KEY`, or entered in the Provenance page's **"Google Maps" card**, stored in localStorage `hsn.maps.v1`). `lib/googleMaps.ts` holds the key store and a one-time script loader (`loading=async`, callback), and listens for `gm_authFailure`.
- Map options: centred on New York (40.73, -73.94), zoom 11 (min 10, max 16), `colorScheme` DARK or LIGHT following the app theme, cooperative gestures, no map-type / street-view / fullscreen controls, POI icons not clickable.
- Each ZIP is a `google.maps.Marker` with a `SymbolPath.CIRCLE` icon: pixel radius `3 + sqrt(n / max) * 26`, fill and stroke from the category's design token (heat amber, leaks indigo, electrical rose, others sage), fill opacity 0.38 (0.78 and a thicker stroke when selected), title "ZIP · count · year", click selects the ZIP. Clicking a ranking row pans the map.
- **Fallback:** with no key, a rejected key, or a script load failure, the same page renders on Leaflet with OpenStreetMap tiles and an amber callout explains why. A badge in the page header shows "Google Maps" or "OpenStreetMap".
- Provenance page, **"Google Maps" card** (third card, under Live transcription): a password-type "Maps JavaScript API key" field with Save and Remove, and a status badge ("Key set", "No key · OpenStreetMap", "Key rejected · OpenStreetMap"). The "i" explains referrer restriction and that only ZIP-level counts are drawn: no address is sent to Google.
- Dev dependency `@types/google.maps`.

Audio clip upload is removed: the recorder has no "Upload audio clip" button. Intake is by live recording, typing, or sample intakes (tenant documents are still uploaded in the documents card).

### Settings page

Settings page (separate from Provenance):
- Configuration lives on its own route **`/settings`**, opened by a **gear icon button in the top bar** (immediately left of the theme toggle; tinted sage while that page is open). It is not in the left navigation.
- The Settings page has four glass cards in this order: **Agent connection**, **Live transcription**, **Google Maps**, **New York 311 source** (live NYC Open Data vs fixture rows; its notes sit behind the card's "i"). Choices are saved in the browser.
- **`/provenance`** (left navigation, info icon) is reference only: Data provenance, Metro scope, Agent architecture, Guardrails, UI route rationale, Bring-your-own-data rules. It has no controls. The old `/settings-and-provenance` URL redirects to `/provenance`.
- Wherever this prompt says a control is on the Provenance page ("Provenance → Agent connection", "Provenance → Live transcription", "Provenance → Google Maps", the NYC Open Data toggle), it is on the Settings page instead.

## 14. Route `/settings-and-provenance`: Provenance

Explanations are shown in full here. Stacked glass cards in this order:

1. **Agent connection**: status badge and connection details or the fallback error.
2. **NYC Open Data**: status badge; a two-way toggle "NYC Open Data (live)" / "Fixture rows with planted decoys"; a bullet list of what is sent, how addresses are masked, the dataset's gaps, and what remains fixture; an amber callout if unreachable.
3. **Data provenance**: a table of the five tables plus `DECOY-*` with a Real / Modeled / Reference / Planted badge and a description, followed by the BoundaryCallout.
4. **Metro scope**: a table of the six metros with state FIPS, counties, and a structure note (for example leading-zero GEOIDs in San Francisco; Baton Rouge's 27.2% severe rent burden with only 10 open versus 155 closed residential 311s).
5. **Agent architecture**: numbered list: ADK agent → BigQuery `AI.EMBED` (`gemini-embedding-2`) → `VECTOR_SEARCH` → custom hard-filter tool → MCP statute and relief lookups → tract tool → post-output equity audit tool.
6. **Guardrails enforced in this frontend**: a card grid, one per rule in section 5 plus the emotion and "i" rules, each naming the file that enforces it.
7. **UI route rationale**.
8. **Bring-your-own-data rules**: right to use and licence recorded, no tenant-identifying data in shared datasets, synthetic data marked as such, added demographic columns follow the `audit_*` rule.

## 15. Data, API seam, and the mock

### API interface (`api/client.ts`)

Pages import a single `api` object and never know which adapter is behind it.

```ts
interface NavigatorApi {
  triage(req: TriageRequest): Promise<Brief>;
  followUp(brief: Brief | null, question: string, metro: MetroId): Promise<AgentTurn>;
  searchComplaints(req: SearchRequest): Promise<ScoredComplaint[]>;
  listStatutes(metro: MetroId): Promise<Statute[]>;
  listPrograms(): Promise<ReliefProgram[]>;
  listTracts(metro: MetroId): Promise<TractContext[]>;
  getEquityAudit(metro: MetroId, geoids: string[]): Promise<EquityAudit>;  // post-output only
  transcribeAudio(audio: Blob, filename: string): Promise<{ t: number; text: string; confidence: number | null }[]>;
}
```

### Live adapter

Enabled when `VITE_AGENT_API_URL` is set. JSON contract: `POST /api/triage`, `POST /api/followup`, `POST /api/complaints/search`, `GET /api/statutes?metro=`, `GET /api/programs`, `GET /api/tracts?metro=`, `POST /api/equity-audit` (GEOIDs as JSON strings in the body), `POST /api/transcribe` (multipart field `audio`). If a call fails, fall back to the mock for that call and switch the agent pill to "Mock fallback" with the error.

### ADK agent adapter

ADK agent integration (the agent defined in https://github.com/jinxuan/A4I2026-challenge-housing, `agent/`): a Python ADK agent served by the stock `adk api_server`, locally or on Cloud Run / Agent Runtime.
- `api/agentConfig.ts`: runtime config store (localStorage `hsn.agent.v1`): `mode` (`mock` | `adk` | `rest`), `adkBaseUrl` (default `/adk`), `appName` (the agent folder name, default `agent`), `userId` (default `paralegal-01`), `restBaseUrl`. Defaults come from `VITE_ADK_API_URL`, `VITE_ADK_APP_NAME`, `VITE_ADK_USER_ID`, `VITE_AGENT_API_URL`. `api/index.ts` exports an `api` object that delegates to the adapter for the current config, so the backend can be switched at runtime.
- `api/adkAdapter.ts`: `GET /list-apps` (test connection); `POST /apps/{app}/users/{user}/sessions/{session}` (one session per case ID, so follow-ups stay in the same conversation); `POST /run_sse` with `{app_name, user_id, session_id, new_message:{role:'user', parts:[{text}]}, streaming:false}`, parsing the SSE events; then `GET` the session and read the single state key **`brief`**. Tool calls seen in the stream update a live activity line ("Bridgeway is working · Calling search_block_evidence") in the thread. The intake message carries the case ID, reported 100-block, hazards, hearing, arrears flag, paralegal notes, the corrected transcript and the extracted text of tenant documents. It never carries the tenant-state estimate or any `audit_*` value. Audio for transcribe-on-stop is sent as an `inlineData` part in a throwaway session. Statutes/programs/tract lists, the explorer search and the equity audit stay on the local adapter.
- `api/adkBrief.ts`: maps the repo's Brief JSON contract (`intake`, `screening`, `evidence`, `excluded`, `evidence_strength`, `statutes`, `funds`, `next_steps`, `attorney_options`, `tract`, `equity_note`, `fallback`, `evidence_boundary`, `memo_markdown`, `trace`) onto the UI `Brief`: evidence → corroborating records, excluded → excluded records with the agent's `exclusion_reason`, funds → programs ordered by `rank` with status and reason, `trace` → step badges, fallback → fallback plan; evidence strength, screening, next steps by hearing clock, attorney options and the equity note are appended to the memo as labelled sections. IDs pass through verbatim; nothing is invented; values the agent did not return show as "n/a". If no `brief` key was written, the agent's reply text is shown and the thread says so.
- Any failed live call falls back to the mock for that call and the status pill shows "Mock fallback".
- Dev-server proxy: `/adk/*` → `ADK_PROXY_TARGET` (default `http://localhost:8000`), so no CORS flag is needed and people on the shared HTTPS link reach the agent running on the host machine.
- Provenance page, "Agent connection" card (first card): segmented control Mock agent | ADK agent (api_server) | Custom REST; for ADK three fields in a row (Base URL, App name (agent folder), User ID); then Save and Test connection buttons and a result callout. Explanation behind the card's "i".

### Mock adapter (deterministic)

Pipeline: embed (simulated) → score all loaded 311 rows → hard filters → statutes → relief eligibility → tract context → memo. It returns tool steps for the thread. Follow-up answers are keyword-routed (exclusions, statutes, relief, memo, tract, how to approach the conversation).

- **Fixture 311 rows**: eleven per metro across three default blocks, including open residential matches, three `DECOY-*` near-misses (commercial boiler outage, closed and abated heat case, zero-violation water inspection), and other closed or commercial rows. In Baton Rouge most otherwise-open rows are closed, so the no-open-case fallback path is demonstrated there.
- **Statutes**: three per metro (habitability duty, tenant remedy, retaliation or other defense) with real citations and plain-language summaries marked as needing attorney confirmation.
- **Relief programs** (four): habitability repair fund (requires an open habitability case, residential only), eviction-diversion arrears grant, utility and heat bridge assistance, small-business and mixed-use stabilization (not residential only).
- **Relief matching**: habitability conditions with an open case → the habitability fund; conditions with no open case → a program that does not need one, plus the fallback plan (new 311 inspection request draft and photo checklist); arrears only → the arrears grant.
- **Tracts**: four per metro; the fourth is a high-burden, zero-open-311 "silent distress" tract.
- Label every fixture value as fixture. The mock cannot transcribe audio and must return a clearly labelled placeholder line.

### NYC Open Data, live 311 (`api/nycOpenData.ts`, `api/complaintSource.ts`)

- For New York, load 311 rows live from `https://data.cityofnewyork.us/resource/erm2-nwe9.json`: `agency = 'HPD'`, `street_name` equal to the normalised street, `incident_address like '{hundreds}__ %'`, last 12 months, newest first, limit 200. Optional header `X-App-Token` from `VITE_NYC_OPEN_DATA_APP_TOKEN`.
- Normalise streets to the dataset's form ("E 116th St" → "EAST 116 STREET").
- Query the reported block, or the three default New York blocks when none is given. Cache per block for 5 minutes.
- Map each row to the app's complaint type: `unique_key` → `request_id`; address masked to "1500 Block of Grand Concourse"; residential when the location type is an apartment or building; `closed_date` carried through; `violation_count` null unless the resolution text says no violation was issued; tract GEOID filled only for known blocks.
- Live rows are scored by keyword overlap between the complaint text and the intake's hazards. Label the column "Match score" and do not claim an embedding or vector-search step for live rows.
- On failure, use fixture rows and set the source to "fixture fallback". Record the source on each brief.

### State (`state/CaseContext.tsx`)

One provider holds metro, track, theme, transcript segments, signals (with touched tracking), emotion estimate and counselor assessment, documents, the thread, briefs keyed by case id, saved voice notes, and agent status. Persist preferences, briefs (without photo previews), and voice notes to `localStorage`.

### Data MCP server

Data MCP server (`mcp/` at the repository root):
- The data layer is exposed through **MCP Toolbox for Databases** (the Google-managed MCP server), configured by `mcp/tools.yaml` in the multi-document format (`kind: source | tool | toolset`, `name`, `type`). Do not hand-write an MCP server. Run with `./toolbox --config mcp/tools.yaml`; MCP endpoint `http://127.0.0.1:5000/mcp`.
- Sources: `a4i-bigquery` (type `bigquery`, project `${BIGQUERY_PROJECT}`, location US, `writeMode: blocked`, `allowedDatasets: [a4i_housing]`) and `nyc-open-data` (type `http`, base URL `https://data.cityofnewyork.us`, timeout 120s).
- BigQuery tools (type `bigquery-sql`, named `@params`, all strings): `search_block_evidence(query, block_address, census_tract_geoid)` selects everything from the `a4i_housing.search_complaints(@query)` table function plus `same_block` / `same_tract` flags and returns all top-20 candidates including excluded ones (empty string means "unknown" for the two optional filters); `get_tract_context(census_tract_geoid)` reads one row of the `tract_context` view; `list_blocks()` lists 100-blocks with an open residential complaint; `list_statutes()`; `list_relief_bulletins()`.
- NYC Open Data tools (type `http`, GET on `/resource/erm2-nwe9.json`, HPD only): `nyc_311_zip_history(incident_zip)` returns yearly counts by complaint type (aggregates only); `nyc_311_recent_by_street(street_name, incident_zip)` returns the 100 most recent complaints without house numbers.
- Toolsets: `bridgeway` (the BigQuery tools) and `nyc-open-data`.
- Rules: excluded rows are always returned with their reason; nothing keys on the `DECOY-` prefix; GEOIDs are string parameters; tract figures come only from the pre-aggregated view; no tool reads the demographic audit columns; the address field with house numbers is never selected.
- `mcp/README.md` documents the tools, how to run the server, how an ADK agent consumes it (`google-adk[toolbox]`, `ToolboxToolset(server_url=...)`), and what was and was not tested. `agent-samples/bridgeway_agent/` is a sample ADK agent wired to it.

## 16. Running and sharing

- `npm run dev`: `http://localhost:5173`, localhost only. Runs entirely on the mock with no keys or `.env`.
- `npm run dev:share`: binds to every network interface on port 5174 over HTTPS with a self-signed certificate, so a group on the same network can open `https://<machine-ip>:5174`. HTTPS is required because browsers only allow microphone access on secure origins. Give this mode its own Vite dependency cache directory so both servers can run side by side.
- Provide `.env.example` documenting `VITE_AGENT_API_URL` and `VITE_NYC_OPEN_DATA_APP_TOKEN`, and a `README.md` covering quickstart, the voice-to-brief walkthrough, network sharing, the NYC Open Data integration and its limits, the live-agent contract, the architecture, and where each domain rule is enforced.

### Cloud deployment

Deployment (`Dockerfile`, `deploy/` at the repository root):
- One Cloud Run service serves everything on one origin: `deploy/main.py` builds the ADK FastAPI app with `get_fast_api_app(agents_dir=..., web=False)`, adds GET routes that return the frontend's `index.html` for `/`, `/brief`, `/brief/{case_id}`, `/evidence-and-relief`, `/equity-and-tracts`, `/history-map`, `/settings-and-provenance`, and mounts `/assets` and `/data`. `deploy/start.sh` starts MCP Toolbox on `127.0.0.1:5000` (when `BIGQUERY_PROJECT` is set) and then uvicorn on `$PORT`.
- Multi-stage `Dockerfile`: a Node stage builds the frontend with `VITE_ADK_API_URL=/` and `VITE_ADK_APP_NAME=bridgeway_agent`; a Python 3.12 stage installs `google-adk[toolbox]`, downloads the Toolbox binary, and copies `agent-samples/`, `mcp/tools.yaml` and the built frontend.
- `deploy/deploy.sh`: enables the needed APIs and runs `gcloud run deploy --source .` with `--allow-unauthenticated`, one always-on instance (in-memory sessions), a 3600 s timeout (live WebSocket), and env vars for Vertex AI, `BIGQUERY_PROJECT`, `BRIDGEWAY_MODEL` and `LIVE_TRANSCRIBE_MODEL` (default `gemini-3.8-live`, overridable). `deploy/README.md` documents usage, caveats and what was tested.
- `agent-samples/bridgeway_agent` uses `output_key="brief"` and is instructed to reply to an intake with the Brief JSON object, so the frontend can render it. Demo only: rule-based screening and fund status are not implemented.

## 17. Quality bar

- Clear TypeScript types for every domain object; no `any` outside the speech-recognition shim.
- Keyboard-operable throughout; visible focus rings; ARIA labels on icon buttons, live regions for recording status, interim transcript, and the thread; chart-like elements carry text alternatives.
- Works on desktop and on tablet or clinic screens.
- `grep -rn "audit_" src` must hit only the types, the audit fixture file, the `getEquityAudit` implementation, and display code.

## 18. How to proceed

First outline the architecture, the design tokens, and the voice-to-brief data flow in a few lines. Then build the application completely: every page, component, adapter, and script above. Then run the type check and production build, start the dev server, and walk the main flow in a browser: load the first sample intake for New York, attach a document, send it to the agent, open the brief, generate the PDF, and open the history map. Report what you verified and what you could not (for example live microphone capture), and state plainly which data on screen is live and which is fixture.
