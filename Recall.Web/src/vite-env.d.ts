/// <reference types="vite/client" />
// Stays a .d.ts: it only adds to Vite's own global types, there is no module behind it.

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
