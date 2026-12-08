/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AGENT_API_URL?: string;
  readonly VITE_ADK_API_URL?: string;
  readonly VITE_ADK_APP_NAME?: string;
  readonly VITE_ADK_USER_ID?: string;
  readonly VITE_TRANSCRIPTION_ENGINE?: string;
  readonly VITE_ADK_LIVE_APP_NAME?: string;
  readonly VITE_ADK_LIVE_MODALITY?: string;
  readonly VITE_NYC_OPEN_DATA_APP_TOKEN?: string;
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
}
declare module 'mammoth/mammoth.browser' {
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string }>;
}
declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const url: string;
  export default url;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
