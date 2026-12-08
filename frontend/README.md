# frontend (before-monday-web)

- `adapter/brief-adapter.js`: maps the single `brief` session-state key onto the six step pages (triage, 311 corroboration, statute & relief, tract, Grounding check, brief) and the A–F demo picker.
- `fixtures/brief-A..F.json`: mock Briefs for scenarios A–F. Regenerate with `npm run fixtures`. Replace with `agent/fixtures/` from `lane/agent` when published.
- Tests: `cd frontend && npm test` (Node ≥ 20, no dependencies).
- Check #7: `grep -rn "audit_" frontend/` must print nothing.

The UI itself (Dhwani's artifact) is not here yet.
