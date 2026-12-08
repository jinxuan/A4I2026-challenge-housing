# Local run (no Cloud Run). The agent queries BigQuery directly with your gcloud ADC
# (bq_local.py runs the same SQL as mcp/tools.yaml) unless TOOLBOX_URL is set.
ORIGINS ?= http://127.0.0.1:5173

serve:
	uv run adk api_server --host 127.0.0.1 --port 8000 --allow_origins $(ORIGINS) apps

web:
	uv run adk web --host 127.0.0.1 --port 8000 apps

test:
	uv run pytest tests/test_brief_contract.py -q

scenarios:
	uv run pytest tests/test_scenarios.py -q

fixtures:
	PYTHONPATH=. uv run python fixtures/make_fixtures.py

.PHONY: serve web test scenarios fixtures
