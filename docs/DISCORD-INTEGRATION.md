# Unity Discord Integration

## Purpose
Extend the existing `unity-ai-agents` Cloudflare Worker into the secure Discord entry point for Unity's community. Keep Discord as the community interface while preserving Unity MIX, Unity Analytics, and Supabase as separate existing systems.

## Goals
- Use Discord HTTP Interactions; no permanently connected Gateway process for the first release.
- Verify every incoming interaction using Discord's Ed25519 signature and a bounded timestamp window.
- Support Discord's PING/PONG handshake and a minimal ephemeral `/ping` response.
- Preserve existing Worker routes, Durable Object namespace, admin authentication, AI budget, and scheduled jobs.

## Current implementation
- `POST /api/discord/interactions` verifies Ed25519 signatures over the raw body and timestamp.
- Rejects bodies over 64,000 bytes, stale timestamps (±300 seconds), invalid JSON, and unsupported interaction types.
- PING (type 1) returns PONG; `/ping` returns an ephemeral response.
- Missing/invalid `DISCORD_PUBLIC_KEY` fails closed with HTTP 503.
- The handler does not need a Bot token or Gateway connection. Command registration does require a Bot token.

## Slash-command registration
A manual GitHub Actions workflow at `.github/workflows/register-discord-commands.yml` registers or updates only the global `/ping` command. It first reads existing global commands and preserves them, replacing only a command named `ping`.

Required one-time setup:
1. In Discord Developer Portal → your Unity application → Bot, create/reset the Bot Token.
2. In GitHub repository Settings → Secrets and variables → Actions → New repository secret, add the name `DISCORD_BOT_TOKEN` and paste the token directly into GitHub. Never paste it into ChatGPT, source code, an issue, or workflow logs.
3. Run Actions → Register Discord slash commands → Run workflow. The workflow reports only success/failure and never prints the token.

The workflow is manual-only, has read-only repository permissions, uses GitHub-hosted Ubuntu, and does not change Worker code or deploy anything. Global command propagation may take a short time.

## Next phases
1. Confirm Discord endpoint verification handshake in Developer Portal.
2. Register and test `/ping`.
3. Add opt-in member linking using a short-lived, single-use linking code; never assume Discord ID equals Unity member ID.
4. Add read-only event cards only after verifying an existing public/read-only Unity event API.
5. Add opt-in AI concierge using approved Unity knowledge only.
6. Explore Unity MIX launch links / Activity without changing existing room/game behavior.
7. Add analytics only from consented, aggregated activity data and after confirming the existing Analytics API contract.

## Privacy and safety
- Do not read/store message content or presence by default.
- Do not infer sensitive attributes or send private member data to an LLM.
- Do not add role assignment, moderation, event booking, DMs, or external side effects without a separately authorized capability and explicit policy.
- Add interaction-ID idempotency before any future side-effecting command.
- Keep all Discord secrets out of source, commits, logs, and chat.

## Deployment checklist
- Configure `DISCORD_PUBLIC_KEY` as a Worker Secret/variable in Cloudflare.
- Set Interactions Endpoint URL to `https://unity-ai-agents.kukki519.workers.dev/api/discord/interactions`.
- Confirm Discord's endpoint verification handshake succeeds.
- Add `DISCORD_BOT_TOKEN` as a GitHub Actions repository secret, then run the manual registration workflow.
- Test `/ping` in the Discord server after global command propagation.
