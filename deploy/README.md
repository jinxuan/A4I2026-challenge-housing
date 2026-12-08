# Deploying NY Bridgeway from Google Cloud Shell

One command builds and deploys everything as a single Cloud Run service with one URL:

- the frontend;
- the ADK agents: `bridgeway_agent` (drafts the brief) and `live_transcriber` (Gemini Live captions);
- the data MCP server (MCP Toolbox), running inside the same container.

## Before you start

- Use the Google Cloud project that holds the `a4i_housing` BigQuery dataset.
- Your account needs to be Owner or Editor on it (to enable APIs, create a service account and deploy).
- Decide whether the app may be public. By default anyone with the URL can open it.

## Steps

**1. Open Cloud Shell** at <https://shell.cloud.google.com> and select the project:

```
gcloud config set project <your-project-id>
```

**2. Get the code:**

```
git clone -b lane/frontend https://github.com/NeuralShard27/A4I2026-challenge-housing.git
cd A4I2026-challenge-housing
```

**3. (Optional) Check first.** This changes nothing; it reports what is missing:

```
bash deploy/preflight.sh
```

**4. Deploy.** Takes roughly 5 to 10 minutes; the first build is the slowest.

```
bash deploy/deploy.sh
```

Gemini Live captions use `gemini-3.8-live` by default. To use a different Live
model, override it:

```
LIVE_TRANSCRIBE_MODEL=<live-model-id> bash deploy/deploy.sh
```

To use browser captions instead, switch the engine on the app's Settings page.

The last lines print the app URL.

**5. Verify:**

```
bash deploy/smoke-test.sh
```

It checks that the page loads, both agents are listed, the brief agent can call its model, and the agent can reach BigQuery through the MCP server.

**6. See it in action.** Open the URL in Chrome:

1. On **Intake & voice triage**, press the play icon next to a sample intake to watch live captions, or press the microphone and speak.
2. Press **Send transcript to agent**. The thread shows the tools being called, then the brief.
3. Press **Open full brief**.
4. **Settings → Agent connection** should show "Live agent".

**7. Remove it when you are done:**

```
bash deploy/teardown.sh
```

## Settings

Set these as environment variables in front of the command, for example `REGION=us-east4 bash deploy/deploy.sh`.

| Variable | Default | Meaning |
|---|---|---|
| `PROJECT` | current gcloud project | Project to deploy into |
| `REGION` | `us-central1` | Cloud Run region |
| `SERVICE` | `ny-bridgeway` | Cloud Run service name |
| `BRIDGEWAY_MODEL` | `gemini-2.5-flash` | Model for the brief agent |
| `LIVE_TRANSCRIBE_MODEL` | `gemini-3.8-live` | Live-capable model for captions. If it is unavailable, the app falls back to browser captions |
| `MODEL_LOCATION` | same as `REGION` | Vertex AI location for the models |
| `PUBLIC` | `true` | `false` deploys a private service (see below) |
| `DATASET` | `a4i_housing` | Dataset checked by preflight |

Re-running `deploy.sh` updates the same service. Use the same settings with `smoke-test.sh`, `logs.sh` and `teardown.sh`.

## Scripts

| Script | What it does |
|---|---|
| `deploy/preflight.sh` | Read-only checks: project access, repository files, BigQuery objects, model settings |
| `deploy/deploy.sh` | Runs preflight, enables APIs, creates the service account and its roles, builds and deploys |
| `deploy/smoke-test.sh [url]` | Tests the deployed service end to end |
| `deploy/logs.sh [lines]` | Recent service logs |
| `deploy/teardown.sh` | Deletes the service and the service account (asks you to type the service name) |

## What the deploy script creates

- Cloud Run service `ny-bridgeway`: one always-on instance, 1 GiB memory, 60-minute request timeout.
- Service account `ny-bridgeway-run` with: Vertex AI User, BigQuery Job User, BigQuery Data Viewer, BigQuery Connection User (project level).
- A container image in Artifact Registry (repository `cloud-run-source-deploy`), built by Cloud Build.
- Enabled APIs: Cloud Run, Cloud Build, Artifact Registry, Vertex AI, BigQuery, IAM.

## Private deployment

```
PUBLIC=false bash deploy/deploy.sh
gcloud run services proxy ny-bridgeway --region us-central1 --port 8080
```

Then use Cloud Shell's **Web Preview → Preview on port 8080**. In a second Cloud Shell tab you can run `bash deploy/smoke-test.sh http://localhost:8080`.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Deploy fails setting public access (`allUsers` / org policy) | The organisation blocks public services. Use the private deployment above. |
| Smoke test: "could not call its model" | Wrong model id or location, or Vertex AI not available to the service account. Try `MODEL_LOCATION=us-central1` or another `BRIDGEWAY_MODEL`, then redeploy. |
| Smoke test: agent did not call `list_blocks` | Run `bash deploy/logs.sh`. Look for "data MCP server did not start" (Toolbox problem) or a BigQuery error (missing object or permission). |
| Brief opens but evidence is empty and the thread shows an error about `search_complaints` | The table function is missing or its columns differ from `mcp/tools.yaml`. Compare with `bq show --routine a4i_housing.search_complaints`. |
| Recorder shows "Gemini Live is not reachable" | `LIVE_TRANSCRIBE_MODEL` (default `gemini-3.8-live`) is not a Live model available in that project and location. The recording continues with browser captions. |
| Top bar shows "Mock fallback" | The live agent call failed and the app used its built-in mock. Hover the pill for the error; check the logs. |
| A case's follow-up fails after a redeploy | Sessions are in memory and were lost. Send the transcript again. |
| Build fails downloading `toolbox` | The pinned Toolbox version moved. Set a current version in the `Dockerfile` (`TOOLBOX_VERSION`). |

## Limits of this deployment

- **Demo agent.** `bridgeway_agent` lets the model fill in the brief. Rule-based screening, fund status and evidence strength are not implemented.
- **Public by default**, with no login: anyone with the URL can spend model and BigQuery quota.
- **In-memory sessions**, single instance: not built for more than a demo's worth of users.
- **Google Maps** needs a key pasted under Settings → Google Maps; otherwise the map uses OpenStreetMap.

## What has been tested

Tested locally without Google credentials: the combined server starts with the real ADK package, lists both agents, creates sessions, serves the frontend and its routes, and accepts the live WebSocket up to the model call. The smoke test script was run against that local server.

Not tested: the container build, Cloud Run, any model call, the Toolbox binary, the BigQuery tools, and the IAM steps. Expect to adjust something on the first real deployment; the troubleshooting table covers the likely places.
