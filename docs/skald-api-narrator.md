# Skald API narrator (opt-in)

The Skald screen can narrate move rolls through the **Ironsworn Skald API**: a Llama 3.2 3B
LoRA, fine-tuned to narrate solo Ironsworn rolls, served by llama.cpp behind a FastAPI service
(`POST /v1/rolls`, `POST /v1/rolls/{roll_id}/reroll`, `GET /health`). It is off by default;
without the env var below, saga-keeper behaves exactly as before (offline tier, no narration).

![The Skald screen narrating a Face Danger miss through the Skald API](images/skald-api-narrator.png)

## Run it

1. Have the Skald API running on `http://127.0.0.1:8000` (see that project's README,
   "Deployment"). Check it: `curl -s 127.0.0.1:8000/health` should report `"model_server": "up"`.
2. Start saga-keeper's web app with the narrator switched on:

   ```bash
   VITE_NARRATOR=skald-api pnpm --filter @saga-keeper/web dev
   ```

3. Create a character in The Forge, open **Skald**, type what you do (for example
   "I ford the black river at dusk") and press **Speak**, then pick a move such as
   **Attempt something risky** (Face Danger). The outcome card shows saga-keeper's roll; the
   narration under it comes from the model.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_NARRATOR` | unset (offline) | `skald-api` turns the Skald API narrator on |
| `VITE_SKALD_API_URL` | `/skald-api` | API base URL the browser calls |
| `SKALD_API_PROXY_TARGET` | `http://127.0.0.1:8000` | Where the Vite dev proxy forwards `/skald-api` |

The API sends no CORS headers, so in dev the browser calls it same-origin through a Vite proxy
(`/skald-api/*` → the API), set up in `apps/web/vite.config.ts` only when
`VITE_NARRATOR=skald-api`. A production build would need either CORS on the API (allowing the
app's origin) or a reverse proxy serving both under one origin.

## How it fits

saga-keeper stays the rules authority. `NarrativeDomain` rolls the dice and resolves the move
with the Ironsworn plugin as usual (stat deltas, oracle on a miss, session log), then passes the
rolled dice and resolved outcome to the AI gateway as `CompletionRequest.move`.
`SkaldApiGateway` (`packages/ai-gateway/src/skald-api/`) sends those same dice to
`POST /v1/rolls` (`dice: {action_die, challenge_dice}`, `stat`, `move_id`, `action`). The API
applies the rules to the given dice without rolling, and returns a take, which becomes the
turn's narration.

Why not let the API roll: saga-keeper's move resolution, momentum/health changes, oracle
triggers and replayable seeded dice all depend on its own roll. Sending its dice keeps one roll
and one outcome; the gateway checks that the API resolved the same tier and match, and fails the
turn rather than showing narration for a different outcome.

Details:

- **Moves:** the API narrates Face Danger, Secure an Advantage (saga-keeper id
  `secure-advantage` → API `secure-an-advantage`), Gather Information, Heal and Resupply. Other
  moves, free text and oracle turns get no narration, as on the offline tier.
- **Action text:** the take narrates what the player last typed, if no move has been made since
  (the Skald screen's move buttons carry no text of their own); otherwise
  "I make the move Face Danger.".
- **Stat:** the stat value saga-keeper added to the action die, clamped to the API's 0-5.
  `adds` is always 0 (saga-keeper does not model adds yet).
- **Errors:** a non-2xx response (502 model failed, 503 not configured, 422 invalid) shows in
  the feed as a system message; nothing is saved for that turn. The request times out after
  180 s, matching the API's own Python client.
- **Reroll** (`/v1/rolls/{id}/reroll`) is not used yet; it would need a "another take" control
  on the narration message.
