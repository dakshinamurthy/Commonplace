/// <reference types="vite/client" />

// Set only by the demo build (vite.demo.config.ts); unset in the served build.
interface ImportMetaEnv {
  readonly VITE_DEMO_RULES?: string
  readonly VITE_DB_NAME?: string
}
