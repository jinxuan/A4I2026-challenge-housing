"""One Cloud Run service for NY Bridgeway: the ADK agents API, the live
transcription WebSocket, and the built frontend, all on the same origin.

Same origin means the browser needs no CORS setup and the ADK server's
WebSocket origin check passes without an allow-list.
"""
import os
from pathlib import Path

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from google.adk.cli.fast_api import get_fast_api_app

AGENTS_DIR = os.environ.get("AGENTS_DIR", "/app/agents")
STATIC_DIR = Path(os.environ.get("STATIC_DIR", "/app/static"))
origins = [o for o in os.environ.get("ALLOW_ORIGINS", "").split(",") if o]

# web=False: API only. The paralegal UI below replaces the ADK dev UI.
app = get_fast_api_app(agents_dir=AGENTS_DIR, web=False, allow_origins=origins or None)

if STATIC_DIR.is_dir():
    index = STATIC_DIR / "index.html"

    def spa() -> FileResponse:
        return FileResponse(index)

    # The single-page app's client-side routes all serve index.html.
    for route in (
        "/",
        "/brief",
        "/brief/{case_id}",
        "/evidence-and-relief",
        "/equity-and-tracts",
        "/history-map",
        "/settings",
        "/provenance",
        "/settings-and-provenance",
    ):
        app.add_api_route(route, spa, methods=["GET"], include_in_schema=False)

    for folder in ("assets", "data"):
        if (STATIC_DIR / folder).is_dir():
            app.mount(f"/{folder}", StaticFiles(directory=STATIC_DIR / folder), name=folder)
