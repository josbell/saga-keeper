/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `skald-api` opts into the Ironsworn Skald API narrator; unset = offline */
  readonly VITE_NARRATOR?: string
  /** Skald API base URL; defaults to the `/skald-api` dev proxy */
  readonly VITE_SKALD_API_URL?: string
}
