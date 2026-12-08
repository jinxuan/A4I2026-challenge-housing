// Deployment config. Precedence: ?agent= / ?app= / ?user= query params,
// then these values, then the built-in defaults in agent-client.js.
// agentUrl: an ADK api_server base URL, or "fixtures" for the offline demo.
window.MN_CONFIG = {
  agentUrl: "https://before-monday-agent-ftebm5hpdq-uc.a.run.app",
  appName: "monday_navigator",   // empty: pick the first app from GET /list-apps
  userId: "paralegal-01",
};
