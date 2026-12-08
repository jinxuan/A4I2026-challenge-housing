// Deployment config. Precedence: ?agent= / ?app= / ?user= query params,
// then these values, then the built-in defaults in agent-client.js.
// agentUrl: an ADK api_server base URL, or "fixtures" for the offline demo.
window.MN_CONFIG = {
  agentUrl: "http://127.0.0.1:8000",
  appName: "",   // empty: pick the first app that GET /list-apps returns
  userId: "paralegal-01",
};
