"""Live transcriber: a minimal ADK agent whose only job is to keep a Gemini Live
session open so NY Bridgeway can read the *input* transcription of the room audio.

Run from the folder that contains this folder (and your main agent folder):

    adk api_server

NY Bridgeway connects to  ws://<server>/run_live?app_name=live_transcriber ...
and streams 16 kHz PCM. ADK's RunConfig enables input audio transcription by
default, so each event carries `inputTranscription`. The model's own reply is
ignored by the app: nothing is addressed to the tenant.

Set LIVE_TRANSCRIBE_MODEL to a Live-capable model ID that exists in your project
(check the Vertex AI / Gemini API model list). The default below is the ID the
team named; it has not been verified against a model list.
"""
import os

from google.adk.agents import Agent

root_agent = Agent(
    name="live_transcriber",
    model=os.environ.get("LIVE_TRANSCRIBE_MODEL", "gemini-3.8-live"),
    description="Keeps a live audio session open for speech-to-text only.",
    instruction=(
        "You are a silent listener in a legal-aid intake room. Do not answer, "
        "advise, comment or ask questions. If you must produce output, reply "
        "with the single word: noted."
    ),
)
