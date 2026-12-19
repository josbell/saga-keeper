import { describe, it, expect, vi } from 'vitest'
import type {
  CompletionRequest,
  GameContext,
  MoveRollContext,
  SessionEvent,
} from '@saga-keeper/domain'
import { SkaldApiGateway } from './SkaldApiGateway'

// ── Helpers ──────────────────────────────────────────────────────────────────

function context(recentEvents: SessionEvent[] = []): GameContext {
  return {
    rulesetId: 'ironsworn',
    characters: [],
    world: { entities: [], totalEntityCount: 0 },
    recentEvents,
    oracleHistory: [],
  }
}

function playerInput(userText: string | undefined, timestamp: string): SessionEvent {
  return {
    id: crypto.randomUUID(),
    campaignId: 'c1',
    turnId: crypto.randomUUID(),
    type: 'player.input',
    playerId: 'local',
    payload: { action: userText ? { type: 'free', userText } : { type: 'move', moveId: 'heal' } },
    timestamp,
  }
}

const faceDanger: MoveRollContext = {
  moveId: 'face-danger',
  moveName: 'Face Danger',
  statKey: 'edge',
  stat: 2,
  actionDie: 4,
  challengeDice: [5, 9],
  result: 'weak-hit',
  match: false,
}

function moveRequest(overrides: Partial<CompletionRequest> = {}): CompletionRequest {
  return { intent: 'skald.move', context: context(), move: faceDanger, ...overrides }
}

function apiResponse(tier: string, match = false, take = 'You wade into the river.') {
  return new Response(
    JSON.stringify({
      roll_id: 'r1',
      move: 'Face Danger',
      outcome: {
        tier,
        match,
        kind: tier,
        action_score: 6,
        action_die: 4,
        challenge_dice: [5, 9],
        effect: '',
      },
      take,
      takes_shown: 1,
    }),
    { status: 201, headers: { 'content-type': 'application/json' } }
  )
}

function setup(response: Response = apiResponse('weak-hit')) {
  const fetchFn = vi
    .fn<Parameters<typeof fetch>, ReturnType<typeof fetch>>()
    .mockResolvedValue(response)
  const gateway = new SkaldApiGateway({ baseUrl: 'http://skald.test/', fetch: fetchFn })
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  const sentBody = () => JSON.parse(fetchFn.mock.calls[0]![1]!.body as string)
  return { gateway, fetchFn, sentBody }
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('SkaldApiGateway', () => {
  it('is a non-offline tier so NarrativeDomain calls it', () => {
    const { gateway } = setup()
    expect(gateway.getTier()).not.toBe('offline')
    expect(gateway.getCapabilities().localOnly).toBe(true)
  })

  it('posts saga-keeper dice, move and stat to /v1/rolls and returns the take', async () => {
    const { gateway, fetchFn, sentBody } = setup()

    const response = await gateway.complete(
      moveRequest({ userMessage: 'I ford the river at dusk.' })
    )

    expect(fetchFn).toHaveBeenCalledOnce()
    expect(fetchFn.mock.calls[0]![0]).toBe('http://skald.test/v1/rolls')
    expect(fetchFn.mock.calls[0]![1]!.method).toBe('POST')
    expect(sentBody()).toEqual({
      action: 'I ford the river at dusk.',
      move_id: 'face-danger',
      stat: 2,
      adds: 0,
      dice: { action_die: 4, challenge_dice: [5, 9] },
    })
    expect(response).toEqual({
      text: 'You wade into the river.',
      intent: 'skald.move',
      tokensUsed: 0,
    })
  })

  it("maps saga-keeper's secure-advantage id to the API's secure-an-advantage", async () => {
    const { gateway, sentBody } = setup()
    await gateway.complete(moveRequest({ move: { ...faceDanger, moveId: 'secure-advantage' } }))
    expect(sentBody().move_id).toBe('secure-an-advantage')
  })

  it('uses the latest free-text player input as the action when the move has none', async () => {
    const { gateway, sentBody } = setup()
    const events = [
      playerInput('I hear wolves.', '2026-12-18T10:00:00.000Z'),
      playerInput('I ford the river at dusk.', '2026-12-18T10:05:00.000Z'),
    ]
    await gateway.complete(moveRequest({ context: context(events) }))
    expect(sentBody().action).toBe('I ford the river at dusk.')
  })

  it('does not reuse free text that an earlier move already used', async () => {
    const { gateway, sentBody } = setup()
    const events = [
      playerInput('I ford the river at dusk.', '2026-12-18T10:00:00.000Z'),
      playerInput(undefined, '2026-12-18T10:05:00.000Z'),
    ]
    await gateway.complete(moveRequest({ context: context(events) }))
    expect(sentBody().action).toBe('I make the move Face Danger.')
  })

  it('keeps the stat inside the API range of 0-5', async () => {
    const { gateway, sentBody } = setup()
    await gateway.complete(moveRequest({ move: { ...faceDanger, stat: 7 } }))
    expect(sentBody().stat).toBe(5)
  })

  it('throws when the API resolves a different outcome than saga-keeper', async () => {
    const { gateway } = setup(apiResponse('strong-hit'))
    await expect(gateway.complete(moveRequest())).rejects.toThrow(/strong-hit.*weak-hit/)
  })

  it('throws with the API status and detail on an error response', async () => {
    const { gateway } = setup(
      new Response(JSON.stringify({ detail: 'model server down' }), { status: 502 })
    )
    await expect(gateway.complete(moveRequest())).rejects.toThrow(/502.*model server down/)
  })

  it('returns no narration, without calling the API, for moves the API does not support', async () => {
    const { gateway, fetchFn } = setup()
    const response = await gateway.complete(
      moveRequest({ move: { ...faceDanger, moveId: 'strike' } })
    )
    expect(fetchFn).not.toHaveBeenCalled()
    expect(response.text).toBe('')
  })

  it('returns no narration for non-move intents', async () => {
    const { gateway, fetchFn } = setup()
    const response = await gateway.complete({
      intent: 'skald.narrate',
      context: context(),
      userMessage: 'Hi',
    })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(response.text).toBe('')
  })

  it('streams the take as one chunk', async () => {
    const { gateway } = setup()
    const chunks = []
    for await (const chunk of gateway.stream(moveRequest())) chunks.push(chunk)
    expect(chunks).toEqual([{ delta: 'You wade into the river.', done: true }])
  })
})
