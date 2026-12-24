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
- `/intro` privately shows a self-introduction template; it does not collect or store the member's answers.
- `/guide` privately shows basic server guidance.
- Missing/invalid `DISCORD_PUBLIC_KEY` fails closed with HTTP 503.
- The handler does not need a Bot token or Gateway connection. Command registration does require a Bot token.

## Slash-command registration
A manual GitHub Actions workflow at `.github/workflows/register-discord-commands.yml` registers or updates `/ping`, `/intro`, and `/guide`. It first reads existing global commands and preserves unrelated commands.

Required one-time setup:
1. In Discord Developer Portal → your Unity application → Bot, create/reset the Bot Token.
2. In GitHub repository Settings → Secrets and variables → Actions → New repository secret, add the name `DISCORD_BOT_TOKEN` and paste the token directly into GitHub. Never paste it into ChatGPT, source code, an issue, or workflow logs.
3. Run Actions → Register Discord slash commands → Run workflow. The workflow reports only success/failure and never prints the token.

The workflow is manual-only, has read-only repository permissions, uses GitHub-hosted Ubuntu, and does not change Worker code or deploy anything. Global command propagation may take a short time.

## Welcome messages and roles
Discord HTTP Interactions do not receive member-join events. Automatic join messages and join-time role assignment require a separate Gateway/event integration. Until then, use Discord's built-in system welcome message or Community Onboarding settings.

Self-service role assignment requires the server's role IDs, a deliberate role policy, and a bot permission review. Do not grant Administrator permission or infer roles from message content or personal attributes.

## Next phases
1. Add a Gateway/event component for verified member-join welcome events, only if the operational and cost model is acceptable.
2. Add explicit self-service role selection after the server roles and IDs are confirmed.
3. Confirm Discord endpoint verification handshake in Developer Portal.
4. Register and test `/ping`, `/intro`, and `/guide`.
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


## Helper commands (2026-12-24)
- Added read-only ephemeral `/about`, `/faq`, `/channels`, and `/contact` commands.
- `/faq` points members to the official event application page and channel for current details; it does not invent dates, prices, capacity, or booking status.
- `/contact` routes support to #質問・お問い合わせ and does not collect DMs.
- `/channels` uses the planned public channel names; confirm the live server labels before further copy changes.
- Registration workflow preserves unrelated global commands and manages these four additions alongside the existing six.
- No AI call, member-data storage, message monitoring, permissions, Gateway, or external Unity system changes.


## Worker deployment automation
- Added a guarded GitHub Actions deployment workflow for the existing `unity-ai-agents` Worker.
- It runs only on main pushes that touch Worker source/config/dependencies or by manual dispatch.
- It uses repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. If either is absent, deployment fails closed with a clear setup message; it does not request or expose secret values.
- It deploys the existing Worker using the locked Wrangler dependency and existing `wrangler.jsonc` (including `keep_vars: true`); no new Worker, Durable Object migration, or paid service is created.
- After a successful Worker deployment, the command-registration workflow runs automatically and registers the full managed command set. A failed/blocked deployment does not register commands ahead of the code.
- GitHub CI success is not deployment proof; verify the deployment workflow result and then a Discord live command.


## AI concierge
- /ask question uses the existing Workers AI binding only after explicit invocation in the Unity guild. It is ephemeral and does not read channel history or DMs.
- The existing Free model is fixed, output is capped at 256 tokens, and a Durable Object counter limits the server to 2 AI questions per UTC day. Existing daily analysis retains its separate 1/day cap.
- No user question/answer text is persisted or logged. The quota stores only day/count/interaction IDs.
- Current event data is not part of the model context; users are directed to #イベント情報 and the official registration page for dates, fees, capacity, cancellations, and participation status.
- No automatic moderation, role assignment, DMs, booking, payments, or other side effects.
