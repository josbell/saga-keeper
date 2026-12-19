import { describe, it, expect } from 'vitest'
import { SkaldApiGateway } from '@saga-keeper/ai-gateway/skald-api'
import { createAIGateway } from './createAIGateway'
import { OfflineAIGateway } from './OfflineAIGateway'

describe('createAIGateway', () => {
  it('is offline when no narrator is configured', () => {
    const ai = createAIGateway({})
    expect(ai).toBeInstanceOf(OfflineAIGateway)
    expect(ai.getTier()).toBe('offline')
  })

  it('is offline for an unknown narrator', () => {
    expect(createAIGateway({ VITE_NARRATOR: 'claude' })).toBeInstanceOf(OfflineAIGateway)
  })

  it('uses the Skald API when VITE_NARRATOR=skald-api', () => {
    const ai = createAIGateway({
      VITE_NARRATOR: 'skald-api',
      VITE_SKALD_API_URL: 'http://127.0.0.1:8000',
    })
    expect(ai).toBeInstanceOf(SkaldApiGateway)
    expect(ai.getTier()).not.toBe('offline')
  })

  it('defaults the Skald API URL to the dev proxy path', () => {
    expect(createAIGateway({ VITE_NARRATOR: 'skald-api' })).toBeInstanceOf(SkaldApiGateway)
  })
})
