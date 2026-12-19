// SkaldApiGateway — narrates move rolls through the Ironsworn Skald HTTP API
// (a fine-tuned Llama 3.2 3B served locally; see docs/skald-api-narrator.md).
//
// saga-keeper stays the rules authority: NarrativeDomain rolls the dice and resolves
// the move, then this gateway sends those same dice to POST /v1/rolls. The API
// re-applies the rules to them (it never rolls when given dice) and returns a take.
// If the API's outcome ever disagrees with saga-keeper's, the turn fails loudly
// rather than showing narration for the wrong outcome.
import type {
  AIGateway,
  AITier,
  CompletionRequest,
  CompletionResponse,
  MoveRollContext,
  ProviderCapabilities,
  SessionEvent,
  StreamChunk,
} from '@saga-keeper/domain'

/** saga-keeper move id → Skald API move id, for the moves the API supports. */
const API_MOVE_IDS: Record<string, string> = {
  'face-danger': 'face-danger',
  'secure-advantage': 'secure-an-advantage',
  'gather-information': 'gather-information',
  heal: 'heal',
  resupply: 'resupply',
}

const ACTION_MIN = 3
const ACTION_MAX = 300
// The API retries a take up to 3 times at 40 s each; its own Python client waits 180 s.
const DEFAULT_TIMEOUT_MS = 180_000

export interface SkaldApiGatewayOptions {
  /** e.g. `http://127.0.0.1:8000`, or `/skald-api` behind the Vite dev proxy */
  baseUrl: string
  fetch?: typeof fetch
  timeoutMs?: number
}

interface RollResponse {
  roll_id: string
  outcome: { tier: string; match: boolean }
  take: string
}

export class SkaldApiGateway implements AIGateway {
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch
  private readonly timeoutMs: number

  constructor(options: SkaldApiGatewayOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  }

  getTier(): AITier {
    return 'assisted'
  }

  getCapabilities(): ProviderCapabilities {
    return { streaming: false, maxContextTokens: 0, supportsSystemPrompt: false, localOnly: true }
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const move = request.move
    const apiMoveId = move ? API_MOVE_IDS[move.moveId] : undefined
    // The API only narrates its five supported moves; everything else gets no
    // narration, exactly as on the offline tier.
    if (request.intent !== 'skald.move' || !move || !apiMoveId) {
      return { text: '', intent: request.intent, tokensUsed: 0 }
    }

    const response = await this.fetchFn(`${this.baseUrl}/v1/rolls`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: actionText(request, move),
        move_id: apiMoveId,
        stat: Math.max(0, Math.min(5, move.stat)),
        adds: 0,
        dice: { action_die: move.actionDie, challenge_dice: move.challengeDice },
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (!response.ok) {
      throw new Error(`Skald API error ${response.status}: ${await errorDetail(response)}`)
    }

    const roll = (await response.json()) as RollResponse
    if (roll.outcome.tier !== move.result || roll.outcome.match !== move.match) {
      throw new Error(
        `Skald API resolved ${roll.outcome.tier}${roll.outcome.match ? ' (match)' : ''} ` +
          `but saga-keeper resolved ${move.result}${move.match ? ' (match)' : ''}`
      )
    }
    return { text: roll.take, intent: request.intent, tokensUsed: 0 }
  }

  async *stream(request: CompletionRequest): AsyncGenerator<StreamChunk> {
    const { text } = await this.complete(request)
    yield { delta: text, done: true }
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * The fiction the take narrates: the move's own text if any, else what the player
 * last typed (if no move has been made since), else the move's name.
 */
function actionText(request: CompletionRequest, move: MoveRollContext): string {
  const text = request.userMessage?.trim() || latestFreeText(request.context.recentEvents)
  const action = text && text.length >= ACTION_MIN ? text : `I make the move ${move.moveName}.`
  return action.slice(0, ACTION_MAX)
}

function latestFreeText(events: SessionEvent[]): string | undefined {
  const latest = events
    .filter((e) => e.type === 'player.input')
    .reduce<
      SessionEvent | undefined
    >((a, e) => (!a || e.timestamp > a.timestamp ? e : a), undefined)
  const action = latest?.payload['action'] as { type?: string; userText?: string } | undefined
  return action?.type === 'free' ? action.userText?.trim() : undefined
}

async function errorDetail(response: Response): Promise<string> {
  const body = await response.text()
  try {
    const detail = (JSON.parse(body) as { detail?: unknown }).detail
    return typeof detail === 'string' ? detail : JSON.stringify(detail ?? body)
  } catch {
    return body || response.statusText
  }
}
