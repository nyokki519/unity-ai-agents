# Unity Discord Integration

## Purpose

Extend the existing `unity-ai-agents` Cloudflare Worker into the secure Discord entry point for Unity's community. Keep Discord as the community interface while preserving Unity MIX, Unity Analytics, and Supabase as separate existing systems.

## Goals

- Start with Discord HTTP Interactions; do not add a permanently connected Gateway process for the first release.
- Verify every incoming interaction using Discord's Ed25519 signature and a bounded timestamp window.
- Keep the endpoint disabled until `DISCORD_PUBLIC_KEY` is configured.
- Support Discord's PING/PONG verification handshake and a minimal ephemeral `/ping` response.
- Keep the existing Unity AI Agents Worker routes, Durable Object namespace, admin authentication, AI budget, and scheduled jobs unchanged.
- Keep future integrations behind explicit adapters and least-privilege credentials.

## Non-goals for the foundation phase

- No Discord server creation or channel/role setup.
- No Bot token, outbound messages, DMs, Gateway intents, or member/message scraping.
- No AI analysis of Discord messages or passive profiling.
- No Supabase schema changes or writes to Unity Analytics.
- No changes to Unity MIX authentication, rooms, game logic, or production deployment.
- No automatic role assignment, moderation action, event booking, or external side effect.

## Architecture

`/api/discord/interactions` is intercepted by the Cloudflare Worker before the existing admin-only Durable Object API route. The handler verifies the signature over the exact timestamp + raw request body, rejects stale or oversized requests, parses only supported interaction shapes, and returns a Discord callback response. It does not need a Discord Bot token or a Gateway connection.

The endpoint is disabled by default. Configure the Discord application's public key as the Worker variable `DISCORD_PUBLIC_KEY` only after the Discord application is created. The public key is not a secret, but it must still be configured through the deployment settings rather than hard-coded.

## Foundation behavior

- `POST /api/discord/interactions`: accepts only JSON requests.
- Maximum request body: 64,000 bytes.
- Signature: 128 hexadecimal characters, verified as Ed25519.
- Timestamp: numeric Unix seconds, within ±300 seconds of server time.
- Discord PING (type 1): responds with PONG (type 1).
- Application command `ping` (type 2): returns a short ephemeral response.
- Unsupported interaction types: rejected with HTTP 400.
- Missing/invalid configuration: HTTP 503.
- Invalid signatures or stale timestamps: HTTP 401.
- All responses are non-cacheable and avoid returning raw exceptions.

The `/ping` handler is implemented but the slash command is not registered yet. Registering commands later requires the Discord Application ID and a Bot token; neither is stored in this repository.

## Next phases

1. Discord application setup and endpoint handshake.
2. Register minimal slash commands and secure command permissions.
3. Add opt-in member linking using a short-lived, single-use linking code; do not assume Discord ID equals Unity member ID.
4. Add event read-only cards using an existing public/read-only Unity event API, after verifying its contract.
5. Add opt-in AI concierge using approved Unity knowledge only.
6. Add Unity MIX launch links / Activity feasibility spike; keep existing room/game behavior intact.
7. Add analytics only from consented, aggregated activity data and only after confirming the existing Analytics API contract.

## Privacy and safety

- Do not read or store message content or presence by default.
- Do not infer personality, health, politics, religion, or other sensitive attributes.
- Use only profile fields the member explicitly submits for matching, with a clear purpose and opt-out.
- Do not send private member data to an LLM.
- Any action that posts, DMs, changes roles, deletes content, or mutates events must require a separately authorized capability and explicit policy.
- Add interaction-ID idempotency before any future side-effecting command.
- Keep Discord secrets out of source, commits, logs, and chat.

## Deployment checklist

- Create the Discord application in the Discord Developer Portal.
- Configure `DISCORD_PUBLIC_KEY` in the existing Cloudflare Worker settings.
- Set the Interactions Endpoint URL to `https://unity-ai-agents.kukki519.workers.dev/api/discord/interactions`.
- Confirm Discord's endpoint verification handshake succeeds.
- Register slash commands only after application ID and Bot token are configured securely.
- Deploy only after reviewing the branch and verifying the full repository test/build suite.
