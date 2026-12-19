// ── AI Gateway domain types ───────────────────────────────────────────────────

import type { CharacterSnapshot } from './character'
import type { WorldSnapshot } from './world'
import type { SessionEvent } from './session'
import type { OracleRoll } from './oracle'

export type AITier = 'offline' | 'assisted' | 'full-skald'

export type NarrativeTone = 'grim' | 'heroic' | 'mythic'

export type AIIntent =
  | 'skald.narrate'
  | 'skald.move'
  | 'oracle.narrate'
  | 'oracle.extract'
  | 'npc.generate'
  | 'world.generate'
  | 'world.expand'
  | 'event.generate'
  | 'forge.counsel'
  | 'hall.reminder'

export interface GameContext {
  rulesetId: string
  characters: CharacterSnapshot[]
  world: WorldSnapshot
  /** Last N turns, trimmed to token budget */
  recentEvents: SessionEvent[]
  oracleHistory: OracleRoll[]
  narrativeTone?: NarrativeTone
}

export interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
}

/** Narrative context accepted by the `event.generate` intent. */
export interface EventGenerationContext {
  /** Current scene description. */
  scene: string
  /** Active vow or quest driving the narrative. */
  vow?: string
}

/** Narrative context accepted by the `npc.generate` intent. */
export interface NPCGenerationContext {
  /** Current scene description. */
  scene: string
  /** Active vow or quest driving the narrative. */
  vow?: string
  /** Optional encounter or situation prompting the NPC introduction. */
  encounter?: string
}

export interface CompletionOptions {
  maxTokens?: number
  temperature?: number
  stream?: boolean
}

/**
 * The move roll already rolled and resolved by L3 for this turn.
 * Lets a gateway narrate the actual dice and outcome rather than guessing them.
 */
export interface MoveRollContext {
  moveId: string
  moveName: string
  statKey?: string
  /** The stat value added to the action die */
  stat: number
  actionDie: number
  challengeDice: [number, number]
  result: 'strong-hit' | 'weak-hit' | 'miss'
  match: boolean
}

export interface CompletionRequest {
  intent: AIIntent
  context: GameContext
  userMessage?: string
  history?: Message[]
  options?: CompletionOptions
  /** Present for `skald.move` turns */
  move?: MoveRollContext
}

export interface CompletionResponse {
  text: string
  intent: AIIntent
  tokensUsed: number
}

export interface StreamChunk {
  delta: string
  done: boolean
}

export interface ProviderCapabilities {
  streaming: boolean
  maxContextTokens: number
  supportsSystemPrompt: boolean
  /** true for local models (Ollama) — disables remote co-op */
  localOnly: boolean
}

export interface AIGateway {
  complete(request: CompletionRequest): Promise<CompletionResponse>
  stream(request: CompletionRequest): AsyncIterable<StreamChunk>
  getCapabilities(): ProviderCapabilities
  getTier(): AITier
}

export interface ProviderAdapter {
  id: string
  displayName: string
  complete(systemPrompt: string, messages: Message[], options: CompletionOptions): Promise<string>
  stream(
    systemPrompt: string,
    messages: Message[],
    options: CompletionOptions
  ): AsyncIterable<string>
  getCapabilities(): ProviderCapabilities
}
