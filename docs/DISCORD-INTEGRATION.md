# Unity Discord Integration

## Purpose
Extend the existing \`unity-ai-agents\` Cloudflare Worker into the secure Discord entry point for Unity's community. Keep Discord as the community interface while preserving Unity MIX, Unity Analytics, and Supabase as separate existing systems.

## Current implementation
- \`POST /api/discord/interactions\` verifies Ed25519 signatures over the raw body and timestamp.
- Rejects bodies over 64,000 bytes, stale timestamps (±300 seconds), invalid JSON, and unsupported interaction types.
- PING returns PONG; \`/ping\` returns an ephemeral connection check.
- \`/intro\` privately shows a self-introduction template; it does not collect or store the member's answers.
- \`/guide\` privately shows basic server guidance.
- Missing/invalid \`DISCORD_PUBLIC_KEY\` fails closed with HTTP 503.
- The handler does not need a Bot token or Gateway connection. Command registration requires a Bot token.

## Slash-command registration
The manual GitHub Actions workflow at \`.github/workflows/register-discord-commands.yml\` registers or updates \`/ping\`, \`/intro\`, and \`/guide\`. It preserves unrelated existing global commands.

Required setup:
1. Add \`DISCORD_BOT_TOKEN\` as a GitHub Actions repository secret.
2. Run Actions → Register Unity Discord commands → Run workflow.
3. Test each command in the Unity server after Discord command propagation.

Never paste the Bot token into ChatGPT, source code, an issue, or workflow logs.

## Welcome messages and roles
Discord HTTP Interactions do not receive member-join events. Therefore this Worker cannot send an automatic join message or assign roles at the moment someone joins without a separate Gateway/event integration. For the first release, use Discord's built-in system welcome message or Community Onboarding settings. Do not claim automated join messages or role assignment are active yet.

Self-service role assignment is a later phase. It requires the server's role IDs, a deliberate role policy, and a bot permission review. Do not grant Administrator permission. Never assign roles based on message content or inferred personal attributes.

## Next phases
1. Add a Gateway/event component for verified member-join welcome events, only if the operational and cost model is acceptable.
2. Add explicit self-service role selection after the server roles and IDs are confirmed.
3. Add opt-in member linking using short-lived, single-use codes; never assume Discord ID equals Unity member ID.
4. Add read-only event cards only after verifying an existing public/read-only Unity event API.
5. Add opt-in AI concierge using approved Unity knowledge only.
6. Explore Unity MIX launch links / Activity without changing existing room/game behavior.
7. Add analytics only from consented, aggregated activity data and after confirming the existing Analytics API contract.

## Privacy and safety
- Do not read/store message content or presence by default.
- Do not infer sensitive attributes or send private member data to an LLM.
- Add interaction-ID idempotency before future side-effecting commands.
- Keep all Discord secrets out of source, commits, logs, and chat.
