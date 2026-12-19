import type { AIGateway } from '@saga-keeper/domain'
import { SkaldApiGateway } from '@saga-keeper/ai-gateway/skald-api'
import { OfflineAIGateway } from './OfflineAIGateway'

/** Same-origin path that vite.config.ts proxies to the Skald API in dev. */
export const SKALD_API_PROXY_PATH = '/skald-api'

interface NarratorEnv {
  VITE_NARRATOR?: string
  VITE_SKALD_API_URL?: string
}

/**
 * Picks the AI gateway from build-time env. Offline unless explicitly opted in:
 * VITE_NARRATOR=skald-api narrates move rolls through the Ironsworn Skald API
 * (VITE_SKALD_API_URL, default the dev proxy). See docs/skald-api-narrator.md.
 */
export function createAIGateway(env: NarratorEnv): AIGateway {
  if (env.VITE_NARRATOR === 'skald-api') {
    return new SkaldApiGateway({ baseUrl: env.VITE_SKALD_API_URL || SKALD_API_PROXY_PATH })
  }
  return new OfflineAIGateway()
}
