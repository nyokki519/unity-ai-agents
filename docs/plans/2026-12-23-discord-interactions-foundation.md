# Discord Interactions Foundation Implementation Plan

> **For agentic workers:** Use the project's existing test/build workflow. Keep all work on `feat/discord-interactions-foundation`; do not deploy or change other Unity repositories.

**Goal:** Add a disabled-by-default, signature-verified Discord HTTP Interactions endpoint to the existing Unity AI Agents Worker.

**Architecture:** Intercept one exact Worker route before the existing admin-only Durable Object API. Verify Discord Ed25519 signatures over the exact timestamp and raw body, enforce a five-minute timestamp window and a 64 KB body limit, then answer PING/PONG and a minimal ephemeral `/ping` interaction.

**Tech Stack:** Existing TypeScript, Cloudflare Workers Web Crypto, Vitest. No new runtime dependencies.

**Spec:** `docs/DISCORD-INTEGRATION.md`

## Global Constraints

- Do not modify Unity MIX, Unity Analytics, Supabase schema, or existing production data.
- Do not add a Gateway connection, Bot token, message-content intent, or outbound Discord action in this phase.
- Keep the endpoint disabled unless `DISCORD_PUBLIC_KEY` is configured.
- Preserve existing Worker bindings, Durable Object namespace, secrets, AI budget, and cron configuration.
- No new paid services or dependencies.

## Review Focus

- Stale and future timestamps must be rejected before command handling.
- Malformed hex, wrong-length signatures, and invalid public keys must fail closed.
- Oversized and invalid UTF-8 request bodies must not be parsed or verified.
- A request with an invalid signature must never reach command handling.
- Existing admin API and scheduled Worker paths must remain unchanged.

---

### Task 1: Discord interaction verifier

**Files:**
- Create: `tests/discord-interactions.test.ts`
- Create: `src/discord-interactions.ts`

**Interfaces:**
- Produces: `handleDiscordInteraction(request: Request, publicKeyHex: string | undefined, nowSeconds?: number): Promise<Response>`

- [x] Write tests for missing configuration, PING/PONG, ephemeral ping command, invalid signatures, stale timestamps, oversized bodies, malformed JSON, and unsupported interaction types.
- [x] Verify the cases with an isolated Node test harness before implementation.
- [x] Implement bounded raw-body reading, Ed25519 verification, timestamp validation, strict payload parsing, and safe callback responses.
- [x] Run the isolated behavior tests and strict TypeScript check.

### Task 2: Worker route

**Files:**
- Modify: `src/worker.ts`

**Interfaces:**
- Consumes: `handleDiscordInteraction` from `src/discord-interactions.ts`.
- Produces: exact route `POST /api/discord/interactions` before the existing Durable Object API route.

- [x] Add the optional `DISCORD_PUBLIC_KEY` Worker binding.
- [x] Route only the exact Discord interaction path to the new handler.
- [ ] Run the full repository tests, typecheck, build, Worker dry-run, and native Worker smoke test.

### Task 3: Operations documentation

**Files:**
- Create: `docs/DISCORD-INTEGRATION.md`
- Modify: `docs/STATUS.md`

- [x] Document the initial endpoint, configuration requirements, non-goals, privacy rules, and next phases.
- [ ] Complete full repository verification before requesting merge or deployment.

## Deployment boundary

No Cloudflare deployment, Discord application registration, public endpoint configuration, Bot token creation, database migration, or external message delivery is part of this branch-only foundation task.
