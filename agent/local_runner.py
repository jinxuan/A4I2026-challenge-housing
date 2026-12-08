"""Run the Monday Navigator agent in process (scenario tests, check #4)."""
from __future__ import annotations

import asyncio
import uuid

from google.adk.runners import InMemoryRunner
from google.genai import types

from monday_navigator.agent import root_agent  # noqa: E402

APP = "monday_navigator"


async def _run(messages: list[str]) -> dict:
    runner = InMemoryRunner(agent=root_agent, app_name=APP)
    user, sid = "local", f"s-{uuid.uuid4().hex[:12]}"
    await runner.session_service.create_session(app_name=APP, user_id=user, session_id=sid)
    texts = []
    for m in messages:
        last = ""
        async for ev in runner.run_async(user_id=user, session_id=sid,
                                         new_message=types.Content(role="user", parts=[types.Part(text=m)])):
            if ev.content and ev.content.parts:
                t = "".join(p.text or "" for p in ev.content.parts if getattr(p, "text", None))
                if t:
                    last = t
        texts.append(last)
    s = await runner.session_service.get_session(app_name=APP, user_id=user, session_id=sid)
    return {"texts": texts, "brief": s.state.get("brief")}


def run_conversation(messages: list[str]) -> dict:
    return asyncio.run(_run(messages))


if __name__ == "__main__":
    import json
    import sys
    import time
    t0 = time.time()
    r = run_conversation(sys.argv[1:])
    print("\n---\n".join(r["texts"]))
    b = r["brief"]
    print(f"\n[{time.time() - t0:.1f}s] brief:", None if not b else json.dumps(
        {"strength": b["evidence_strength"]["level"], "evidence": [e["request_id"] for e in b["evidence"]],
         "funds": [(f["bulletin_id"], f["status"]) for f in b["funds"]],
         "statutes": [s["statute_section_id"] for s in b["statutes"]], "trace": b["trace"]}, indent=1))
