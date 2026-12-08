# NY Bridgeway data MCP server

`tools.yaml` configures [MCP Toolbox for Databases](https://mcp-toolbox.dev) (a Google-managed MCP server) to expose the project's data as tools. Nothing here is a hand-written MCP server: Toolbox is the server, this file is its configuration.

## Tools

| Tool | Source | What it returns |
|---|---|---|
| `search_block_evidence(query, block_address, census_tract_geoid)` | BigQuery `a4i_housing.search_complaints` | Top 20 semantic matches over 311 complaint narratives, each with `eligible`, `exclusion_reason`, `similarity`, `same_block`, `same_tract`. Excluded rows are returned, not hidden. |
| `get_tract_context(census_tract_geoid)` | BigQuery `a4i_housing.tract_context` | One row: severe rent burden, percentile, modeled annual filings, open residential 311 count, silent-distress flag. |
| `list_blocks()` | BigQuery `municipal_311_housing_complaints` | 100-blocks with an open residential complaint, with tract GEOID. |
| `list_statutes()` | BigQuery `municipal_housing_ordinance_statutes` | All statute rows for the loaded metro. |
| `list_relief_bulletins()` | BigQuery `rental_relief_program_bulletins` | All relief bulletins for the loaded metro. |
| `nyc_311_zip_history(incident_zip)` | NYC Open Data `erm2-nwe9` | Yearly HPD complaint counts by type for one ZIP. Aggregates only. Can take up to a minute. |
| `nyc_311_recent_by_street(street_name, incident_zip)` | NYC Open Data `erm2-nwe9` | 100 most recent HPD complaints on a street. No house numbers. |

Toolsets: `bridgeway` (the five BigQuery tools) and `nyc-open-data` (the two HTTP tools).

## Run it

1. Install the Toolbox binary for your platform from the [releases page](https://github.com/googleapis/genai-toolbox/releases).
2. Authenticate and name the project that holds `a4i_housing`:

   ```
   gcloud auth application-default login
   export BIGQUERY_PROJECT=<your-gcp-project-id>
   ```
3. Start the server from the repository root:

   ```
   ./toolbox --config mcp/tools.yaml
   ```

It serves MCP at `http://127.0.0.1:5000/mcp` (one toolset: `http://127.0.0.1:5000/mcp/bridgeway`). Add `--ui` for the Toolbox test console.

## Use it from the ADK agent

```
pip install "google-adk[toolbox]"
```

```python
from google.adk.agents import Agent
from google.adk.tools.toolbox_toolset import ToolboxToolset

root_agent = Agent(..., tools=[ToolboxToolset(server_url="http://127.0.0.1:5000")])
```

A complete example is in `agent-samples/bridgeway_agent/`.

## Use it from another MCP client

Any MCP client that speaks streamable HTTP can connect to the `/mcp` URL, for example:

```json
{ "mcpServers": { "bridgeway-data": { "type": "http", "url": "http://127.0.0.1:5000/mcp" } } }
```

## Rules this configuration enforces

- Vector search nominates candidates; `eligible` decides. Every excluded row comes back with its reason. Nothing keys on the `DECOY-` prefix.
- Census tract GEOIDs are string parameters.
- Tract figures come from the pre-aggregated `tract_context` view, so the four modeled quarters are never joined row by row.
- No tool reads the demographic columns reserved for the post-output equity review.
- The BigQuery source is read-only and limited to the `a4i_housing` dataset.
- NYC Open Data tools never select the house-number address field.

## What has and has not been tested

- The YAML parses, and every tool and toolset reference resolves.
- Both NYC Open Data queries were run directly against the API and return rows.
- The BigQuery tools have **not** been run: they depend on the team's live `search_complaints` function and `tract_context` view. Check the SQL against `bq show --schema` before relying on it. `search_block_evidence` assumes `search_complaints` returns `block_address`, `census_tract_geoid` and `similarity`.
- The file has not been loaded by a Toolbox binary on this machine.
