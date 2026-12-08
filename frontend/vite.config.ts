import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev`        → localhost only, http://localhost:5173
// `npm run dev:share`  → bound to every network interface over HTTPS (self-signed) on
//                        port 5174, so people on the same network can open it. HTTPS is
//                        required: browsers only allow the microphone on secure origins.
//
// `/adk/*` is proxied to the ADK `api_server` (ADK_PROXY_TARGET, default
// http://localhost:8000). The browser then talks to the agent same-origin: no CORS
// flag needed (the WebSocket /run_live used by Gemini Live transcription included), and people on the shared HTTPS URL reach the agent on this machine.
export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, '.', 'ADK_').ADK_PROXY_TARGET || 'http://localhost:8000';
  const proxy = { '/adk': { target, changeOrigin: true, ws: true, headers: { origin: target }, rewrite: (p: string) => p.replace(/^\/adk/, '') } };
  return {
  plugins: [react(), ...(mode === 'share' ? [basicSsl()] : [])],
  // Separate dependency caches so the two servers can run side by side.
  cacheDir: mode === 'share' ? 'node_modules/.vite-share' : 'node_modules/.vite',
  server: mode === 'share' ? { host: true, port: 5174, strictPort: true, proxy } : { port: 5173, proxy },
  };
});
