## Event board auto-generation + reminder auto-posting (2026-12-31 JST)
- Preparation boards are auto-generated/updated from the official Analytics snapshot (fresh + complete only, next 60 days, max 30) during the daily run, watchdog, event list, and ops digest. Checklist progress is preserved, legacy manual boards with the same date+title are adopted instead of duplicated, and cancelled source events are marked and excluded from reminder digests (never deleted).
- One pre-event reminder per event is auto-posted within 36 hours of start to the operator-configured, re-verified #イベント情報 channel only. No DMs, no mentions (allowed_mentions parse=[]), durable claim + enforce_nonce deduplication, bounded retries via daily/watchdog runs (max 6 attempts), failure notice to the private operations channel, and the reminder checklist step is marked done after a confirmed post. A step already marked done by an operator is never posted.
- No new secrets, permissions, paid services, or participant data. Verification: 282 tests / typecheck / build / Wrangler dry-run / cloud smoke.

## Reliability hardening: deploy gate, retries, timeouts, observability (2026-12-30 JST・PR pending)
- Deploy workflow now runs `npm test` + `npm run typecheck` after `npm ci`; a failing suite blocks the Worker deploy (timeout raised 8→15 min).
- `wrangler.jsonc` observability enabled so cron failures/exceptions leave logs; code still logs no tokens, instruction bodies, or raw exceptions (fixed error codes only).
- New `src/discord-delivery.ts`: Discord fetch with 10s AbortController timeout, bounded retries (429/5xx/transport), Discord `retry_after` honored (capped 15s). Applied to weekly announcement, weekly report, daily operations alert, and /ask follow-up. Message posts keep enforce_nonce so retries cannot double-post.
- Weekly announcement/report failures now post a fixed-text notice to the private #bot・障害通知 channel (deduplicated per job/JST day); announcement also gets a Tuesday 07:40 JST retry integrated into the existing daily cron that reclaims a failed week and no-ops when already sent.
- Unknown cron expressions fail closed (`unknown_cron_schedule`) instead of running the daily job.
- No new secrets, permissions, paid services, participant data, or external writes beyond existing Discord channels. Verification: focused tests + full suite/typecheck (see PR).

## Operations command center and task queue (2026-12-28 JST・PR #93 merged / Worker deployed)
- Adds an above-the-fold action center with open, overdue, human-review, and failed task counts, plus direct navigation to task, approval, diagnostics, and integration views.
- Surfaces up to three fixed-text attention items; shortcuts navigate only and do not execute operations.
- Adds task keyword / ID search and status filters while preserving the latest-50 display limit and existing task actions.
- No new APIs, state fields, personal data, external writes, permissions, or paid services.
- GitHub Actions verification passed; Worker deploy run #52189375261 succeeded, including readiness checks.

## Operations command center and task queue (2026-12-28 JST・実装中)
- Adds an above-the-fold action center with open, overdue, human-review, and failed counts, plus direct navigation to task, approval, diagnostics, and integration views.
- Adds a prioritized attention list using existing fixed-text guidance; shortcuts only navigate and do not execute operations.
- Adds task keyword / ID search and status filters while preserving the existing latest-50 display limit and all task actions.
- No new APIs, state fields, personal data, external writes, permissions, or paid services. Verification pending.

## Operations workspace visual redesign (2026-12-28 JST・PR #92 merged / Worker deployed)
- Replaces the plain top-header + horizontal tab strip with a workspace shell: grouped navigation, contextual page heading, persistent runtime status, and a focused content canvas.
- Establishes a warm ivory / deep forest / muted sage / champagne palette with restrained borders, editorial type hierarchy, and responsive desktop-sidebar / iPhone horizontal navigation.
- Keeps all existing routes, API calls, permissions, state model, and operational controls intact. This phase changes presentation and navigation only.
- Verification status: full GitHub Actions suite passed (tests, typecheck, build, Cloudflare dry-run, and local Worker smoke). PR #92 merged; Worker deploy run #52189012454 succeeded, including `/api/health` and `/api/discord/health` readiness checks. Live 390px/1280px browser inspection remains pending.
- Extends native Discord Components V2 containers with the supported Unity forest-green accent and a separator before action rows; preserves existing custom IDs, permissions, and native controls. Do not promise custom fonts or CSS inside Discord.

## Discord participant onboarding UX phase 2 (2026-12-27 JST・実装)
- Adds a dedicated 「参加の流れ」 button and concise four-step guide from event discovery to official signup and attendance.
- Makes the official signup boundary explicit: Discord messages do not create applications or confirm attendance; event-specific conditions remain on the official page.
- Keeps self-introduction optional, low-pressure, private, and within the Unity guild. Adds regression coverage for navigation and signup wording.
- No new commands, member data, DMs, role changes, public posts, storage, permissions, secrets, paid services, or external integrations.

## Discord operations command discovery (2026-12-27 JST・実装)
- Promote `/ops-panel` as the first recommended entry point in both `/help` and manager-only `/ops-help`; describe its button navigation so operators do not need to memorize individual commands.
- Add the previously omitted `/event-ops-digest` and `/event-reminder-draft` entries to both help surfaces.
- Add regression coverage for command discoverability and manager-only access. No command registration changes, permissions, secrets, storage, external messages, or paid services.

## Discord participant start navigation (2026-12-26 JST・実装中)
- Turns /start into a private button-driven guide for upcoming official events, channel guide, FAQ, and optional self-introduction template.
- Buttons update the ephemeral guide in place; each subpage has a return-to-start button.
- Event data is shown only from a fresh, complete Analytics snapshot; the official signup link remains the single source of truth.
- Participant navigation is permitted to ordinary Unity guild members, but is rejected outside the exact Unity application/guild.
- No member data, DMs, role changes, public posts, new commands, secrets, paid services, or persistent storage.

## Discord event checklist status controls (2026-12-26 JST・実装中)
- Event detail buttons now expose the next valid status transitions with explicit Japanese labels: 未着手→進行中/完了、進行中→完了/未着手、完了→進行中/未着手.
- Keeps two controls per step so the existing Discord component-row limit remains respected alongside dashboard navigation.
- The detail view explicitly warns that an item should be marked complete only after it has actually been checked or handled.
- No storage/schema changes, new permissions, participant messages, public posts, or external integrations.
- Focused test covers transition controls and persisted service calls; full verification is pending.

## GitHub Worker timeout compatibility fix (2026-12-26 JST・PR pending)\n- Replaces `AbortSignal.timeout()` with an explicit `AbortController` + 10-second timer in the GitHub read-only client. Cloudflare documents that `AbortSignal.timeout()` requires an active request context; the explicit timer avoids relying on that context while preserving request cancellation.\n- Keeps the fixed repository, maximum 3 GETs, 5-minute cooldown, redirect rejection, and no-write policy unchanged.\n- Adds a focused fake-timer test proving transport cancellation still classifies as a timeout.\n\n## Discord operations dashboard (2026-12-26 JST・PR pending)\n- Adds manager-only `/ops-panel`, an ephemeral Discord dashboard with button navigation for overview, event plans, anonymized inquiries, aggregate Analytics, and system status.\n- Every component interaction re-checks the Unity guild/application and administrator/manage-guild permissions; unauthorized clicks do not call operation services.\n- Dashboard is read-only and reuses existing operations APIs. No message/DM reading, member lists, participant PII, auto-posting, role changes, new secrets, Gateway, or paid services.\n\n## Weekly announcement operations visibility (2026-12-26 JST・PR pending)
- Adds manager-only /announcement-status to show whether the verified #イベント情報 destination is configured, the current Tokyo weekend key, and the most recent attempt state (sent/failed/sending/stalled).
- The command is ephemeral and read-only. It never retries, posts, changes settings, or exposes Discord message IDs, channel IDs, member data, or message content.
- A sending record older than 15 minutes is shown as potentially stalled; this is a diagnostic hint, not an automatic retry.
- Adds focused tests for status projection, message-ID minimization, stale in-progress detection, and manager-only access.

## Scheduled autonomous operations planner (2026-12-25 JST・PR #54)
- Runs after the 07:40 JST daily Analytics workflow and during the 08:15 JST watchdog.
- Reuses deterministic system diagnostics and bounded incident history to add actionable P0/P1/P2 recommendations to the internal improvement roadmap.
- Roadmap items are deduplicated by source key; existing tasks are not duplicated on watchdog reruns.
- No AI inference/API calls, task execution, service repair, settings changes, role changes, participant messaging, or external writes. The planner only records aggregate incident metadata and internal roadmap entries.
- Human operators still decide whether to execute, publish, deploy, pay, or change permissions.

## Missed daily run watchdog (2026-12-25 JST・CI verified; PR #54 Draft)
- Adds a second scheduled check at 08:15 JST, separate from the 07:40 JST Analytics run, so a missed daily invocation can be detected even when the primary Cron does not execute.
- The watchdog reads the existing daily record only; it does not rerun Analytics, AI, task creation, or queue execution.
- A missing or previous-day daily record after 08:00 JST is elevated to a warning and passed through the existing private-channel alert gate. Existing per-JST-day deduplication and channel privacy checks remain in force.
- UTC Cron expressions: `40 22 * * *` (07:40 JST), `15 23 * * *` (08:15 JST), and `30 23 * * SUN` (08:30 JST weekly report).
- Uses the existing `DISCORD_BOT_TOKEN` Worker Secret for staff-only channel delivery; if absent, delivery remains disabled. No new secret value was created, no paid service, Gateway, privileged intent, participant data, automatic repair, public announcement, or production deployment.

## Daily autonomous operations alert (2026-12-25 JST・CI verified; PR #54 Draft)
- Adds a bounded daily diagnostic alert after the scheduled Analytics run. Only warning/critical system metadata is eligible.
- Sends at most one message per JST day to the exact private `#bot・障害通知` channel after verifying that `@everyone` is denied View Channel. Missing, duplicate, or public channels fail closed.
- Uses Discord nonce deduplication and disables mentions. No participant messages, IDs, application data, personal data, automatic repair, role changes, public posts, or member broadcasts.
- No new permissions, paid services, or changes to Unity MIX/Analytics/Supabase data.

## Incident response outcome tracking (2026-12-25 JST・production deployed)
- PR #38 merged as `0486114c5b15c16172e8c75ad5d020628fad4212`. Verification run `51685141557` passed tests, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke. A first typecheck caught missing initialization for new records; fixed and verified on the passing run.
- Extends the separate `system-incidents-v1` records with up to 10 structured response events per incident. Each event records timestamp, action category, and outcome category only.
- Supported action categories: checked logs, checked connection, changed setting, restarted service, contacted provider, other. Supported outcomes: resolved, improved, unchanged, recurred, false positive, monitoring.
- Authenticated, CSRF-protected dashboard API records the selected event; the dashboard displays the response timeline. No free-text notes are accepted or persisted.
- Production deployment run `51685214090` succeeded, including existing secret synchronization and Worker readiness checks. Live `/api/health` returned `cloud_ready`, `/api/discord/health` returned `discord_ready`, and production `/app.js` contains the response form and API call.
- Existing incident records remain readable because the response event list defaults to empty. No task/Analytics/Discord data changes, no external action, notifications, auto-remediation, or paid services.
- Added tests for structured-only storage, per-incident limits, and authenticated/CSRF-protected API access.

## Diagnostic incident history and recurrence tracking (2026-12-25 JST・production deployed)
- Adds a separate `system-incidents-v1` Durable Object record; existing task state, task schema, Analytics snapshots, and audit records are unchanged.
- Authenticated dashboard state reads record diagnostic metadata only: diagnostic key, severity/status, first/last observed time, recurrence count, bounded status transitions, and automatic resolution time when the same diagnostic returns healthy.
- Repeated page loads are deduplicated; recurrence count advances only after a one-hour observation interval or an immediate severity/status transition. A recovered issue that returns later creates a new incident.
- History is capped at 100 incidents and 20 transitions per incident. Old records are never automatically pruned; at capacity, new incidents are held and the UI reports the limit.
- Diagnostic summaries, task instructions, participant data, integration payloads, credentials, and free-text recovery notes are not stored. No manual close action, external probes, notifications, automatic repair, paid services, or existing-system writes.
- Added tests for deduplication, recurrence, severity transitions, recovery, metadata-only storage, and full-capacity behavior.
- The history is observational and starts accumulating after this version is deployed and authenticated dashboard state is read. Historical incidents are not backfilled.
- PR #37 merged as `5d4a9fc02043fd999e819c8ae5f6b851b9871f45`. Verification run `51682279037` passed tests, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke. Production deployment run `51682353769` succeeded, including existing secret synchronization and Worker readiness checks.
- Live `/api/health` returned `cloud_ready`; `/api/discord/health` returned `discord_ready`; production `/app.js` contains the incident-history UI.

## Actionable system diagnostics (2026-12-25 JST・production deployed)
- PR #36 merged as `0068d93fd85a6bdf24e117d045f0e6d0e152d329`. CI run `51622342728` passed: tests, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke.
- Fixed the diagnostics refresh control so it reloads authenticated state instead of doing nothing.
- Added a clipboard-ready, sanitized incident summary and explicit per-system next actions: GET-only Worker/Discord readiness checks, navigation to Analytics/GitHub integration detail, bounded read-only GitHub rescan, and navigation to automation/task records.
- Analytics sync is intentionally not launched from diagnostics because its existing workflow can create up to three review tasks. The UI explains this boundary.
- No schema/storage changes, secret/configuration/permission changes, automatic retry, task mutation, notifications, or paid services.
- Production deployment run `51622474743` succeeded. Existing secret synchronization succeeded; Worker deploy and readiness checks passed. Live `/api/health` returned `cloud_ready`, `/api/discord/health` returned `discord_ready`, and production `/app.js` contains the new controls.

## Read-only system diagnostics and recovery guidance (2026-12-25 JST・production deployed)
- Adds a new dashboard tab that summarizes Worker reachability, Discord configuration readiness, Analytics/GitHub saved-read freshness and read errors, scheduled automation/Workers AI records, and failed/stalled tasks.
- Each diagnostic shows severity, a likely cause, and safe manual next steps. Unknown or never-observed integrations are not reported as healthy.
- Uses the existing authenticated `/api/state` request and saved records only. It does not perform active external probes, mutate task or integration data, change configuration/permissions/secrets, retry work, send notifications, or invoke paid services.
- Error details are sanitized; raw integration responses, task instructions, credentials, and participant information are not displayed.
- Focused tests cover unknown states, error sanitization, emergency stop, failed tasks, and read-only behavior. Verification run `51621520831` passed: 142 tests across 25 files, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke.
- PR #35 merged as `bde6a85394e2cfe6ec76b25f1080af6c2e636c9f`. Verification run `51621520831` passed; final PR-head verification run `51621630892` also passed. Production deployment run `51621661196` succeeded, including existing secret synchronization and Worker readiness checks. Live `/api/health` returned `cloud_ready`, `/api/discord/health` returned `discord_ready`, and `/app.js` serves the new diagnostics tab. The authenticated dashboard view itself has not been manually exercised in a browser.

## Discord admin status bridge (2026-12-25 JST・production deployed / command registered)
- Adds `/agent-status`, restricted to the Unity guild and invoking members with Discord Administrator or Manage Server permissions. Responses are ephemeral.
- The command calls a Worker-internal endpoint protected by the existing `UNITY_ADMIN_TOKEN`; the endpoint returns aggregate counts only (open/failed/overdue/stalled tasks, improvement experiment states, daily run status, and integration readiness).
- No task titles/instructions, member identifiers, questions, or participant data are returned. No task mutations, role changes, public-channel posts, DMs, or external writes.
- The slash command is registered by the existing post-deploy workflow; no bot permission expansion is required.
- PR #34 merged as `b993f379c2f7489b0be6161756ca73ab004c1eed`. Verification run `51618697613` passed tests, typecheck, build, Cloudflare dry-run and workerd smoke.
- Production deployment run `51618815524` succeeded. Command registration run `51618905289` succeeded and confirmed all 12 Unity commands, including `/agent-status`. Live `/api/health` returned `cloud_ready`; `/api/discord/health` returned `discord_ready`.
- The command's live invocation in Discord has not yet been manually exercised; automated signature, permission, privacy, and summary tests passed.

## Improvement effect tracking (2026-12-25 JST・production verified)
- Added a separate bounded `experiments-v1` Durable Object record; existing task-state JSON/schema and task records are unchanged.
- Each experiment links to an existing task and stores its hypothesis, metric/unit, improvement direction, baseline value/source/time, explicit implementation timestamp, and up to 20 follow-up readings.
- The summary compares the baseline with the latest reading using absolute and percentage change (percentage is undefined for a zero baseline). It does not claim causality; source and observation window are manually recorded.
- Authenticated APIs and a dashboard tab support baseline creation, implementation recording, and follow-up measurements. Credential-like strings are rejected on write. No automatic action, external write, AI call, notification, or paid service.
- PR #33 merged as `55f0972113e118079d55e5433d2c26cf3fa85cc9`. Verification run `51617717320` passed: tests, typecheck, build, Cloudflare dry-run and workerd smoke.
- Production deployment run `51617908101` succeeded. `/api/health` returned `cloud_ready`, `/api/discord/health` returned `discord_ready`, and the live `/app.js` includes the Effect Measurement tab.

## AI proposal-to-task linkage (2026-12-25 JST・production verified)
- PR #30 adds a review-task action to each stored daily AI proposal. The task idempotency key is based on proposal UTC day and index; repeated clicks reuse the same task.
- The proposal, rationale, unverified expected effect, effort, risk, and verification condition are copied into the task. The dashboard shows linked task status and a shortcut.
- Creating a task is a review request only. Existing handoff/approval boundaries remain; no publishing, participant messaging, booking, payment, or external operation is performed.
- GitHub Actions run 51615781791 passed tests, typecheck, build, Cloudflare dry-run and smoke. PR #30 merged as `325233b4d003867feceebe1fd31a45d153e4c7bd`.
- PR #31 adds `public/**` to the Worker deployment path filters, preventing dashboard-only changes from being silently omitted. Its verification passed and it merged as `47e25126d9a60952f50f98da7d76af0458fce512`.
- Production deploy workflow `51616155545` succeeded. `/api/health` returned `cloud_ready`, `/api/discord/health` returned `discord_ready`, and the live `/app.js` response contains the due-date and AI proposal-to-task UI.

## Optional task deadlines (2026-12-25 JST・検証済み・本番反映待ち)
- PR #29 adds an optional ISO dueAt field to task creation. Existing records without dueAt remain valid and are not backfilled.
- The task dashboard derives overdue alerts for unfinished tasks only; completed tasks and tasks without explicit deadlines are excluded. Overdue alerts do not change task status or trigger notifications.
- Due date is included in the idempotency fingerprint so changing a deadline creates a distinct request identity.
- GitHub Actions run 51615457901 passed: tests, typecheck, build, Cloudflare dry-run and smoke all succeeded. PR #29 merged as `692a485c059d1588239e10dc56e50f794fa42361`.
- Production deployment workflow is pending. Do not report production availability until it succeeds and health endpoints are checked.

## Task stagnation detection (2026-12-25 JST・production verified)
- Added a read-only derived alert list to the task portfolio dashboard. Thresholds: queued 24h, running 2h, human handoff/approval 48h, blocked 24h, paused 7d; failed tasks are surfaced immediately.
- Uses existing task.updatedAt only; future/invalid timestamps are not treated as stale. Results are capped at 20 and sorted by age. No task schema/storage mutation, new API, cron, AI call, notification, or automatic task action.
- Due-date overdue detection is not included because current Task schema has no dueAt field; adding due dates requires a separately reviewed schema migration and UI workflow.
- Focused tests cover thresholds, fresh/future tasks, and failed tasks. Pending: CI verification, PR review, merge, and production deployment.
- Additional cost: ¥0. Existing task records and external Unity systems remain untouched.

## Task portfolio overview (2026-12-25 JST・本番反映済み)
- PR #27 merged to main as `b479565`. Added a read-only dashboard portfolio: open/completed/failed counts, human handoff/approval waiting, status breakdown, priority distribution, and oldest actionable task age.
- Failed and approval-waiting tasks remain actionable; only succeeded tasks count as completed. Future-dated records are excluded from oldest-age calculation. No state schema, storage, permissions, network calls, AI calls, or task execution changes.
- Verification run 51610466895 passed: 126 tests across 23 files, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke.
- Production deployment run 51610581308 succeeded. Existing Worker deployed as version `04da151f-b8d5-4189-ac04-86d022c1526d`; Analytics/Discord secret sync succeeded and both `/api/health` and `/api/discord/health` readiness checks passed. Existing daily and weekly Cron triggers were retained.

## Weekly Discord report production rollout (2026-12-24 JST)
- PR #25 merged (`b8766f9`): weekly report implementation and tests. Final verification on the implementation branch passed: 123 tests across 22 files, typecheck, build, Wrangler dry-run, and Worker/SQLite smoke.
- First production deployment uploaded both `UNITY_ANALYTICS_READ_TOKEN` and `DISCORD_BOT_TOKEN` successfully and deployed Worker code, but Cloudflare rejected weekday `0`. PR #26 corrected the expression to `30 23 * * SUN` and updated the exact scheduled-event dispatch match.
- PR #26 merged (`bb4a65f`). Production deployment run 51609084680 succeeded. Wrangler confirmed both schedules are installed: `40 22 * * *` (daily 07:40 JST) and `30 23 * * SUN` (Monday 08:30 JST). `/api/health` and `/api/discord/health` both returned ready.
- Weekly delivery is scheduled to start Monday 2026-12-28 08:30 JST. The first live Discord post has not yet occurred/been verified. Runtime delivery fails closed unless exactly one `モデレーション記録` text channel exists in the fixed Unity guild and its @everyone role is denied VIEW_CHANNEL.

## Weekly staff report implementation (2026-12-24 JST・CI待ち)
- Added a Monday 08:30 JST cron (Sunday 23:30 UTC) alongside the existing daily 07:40 JST Analytics job.
- Weekly report reads only the latest successful, complete daily aggregate snapshot for the previous Monday–Sunday week from the existing 90-day OperationsHistory. It compares with the prior week's latest complete snapshot only when metric scope hashes match; no event names, IDs, member data, or free text are included.
- Uses the existing Workers AI Free binding/model once per week for a bounded Japanese summary and up to two unverified operational checks. Deterministic numeric report remains available if AI is unavailable. No paid fallback.
- Posts only to the unique exact text channel `モデレーション記録` in the fixed Unity guild, resolved through Discord's guild-channel API at runtime; fails closed on zero/multiple matches and requires an @everyone VIEW_CHANNEL deny on the channel or inherited category before posting. No mentions. Uses a stable weekly nonce and durable per-week state to avoid duplicate posts.
- Emergency stop blocks delivery. Report is held if the current week's complete snapshot is missing/stale; null values remain unavailable, and revenue/repeat/satisfaction are never inferred. Discord bot token is synchronized from the existing GitHub Actions secret to the existing Worker secret without printing it.
- Added focused delivery/idempotency/stop tests. Pending: CI, code review, merge, production Worker deployment, and first live scheduled/manual delivery check. Do not call this live until those checks pass.

## Discord rollout final checkpoint (2026-12-24 JST)
- PR #22 merged: deploy workflow now runs for any `src/**` change and checks both `/api/health` and `/api/discord/health` after deployment. Missing cloud settings, Discord public key, Workers AI binding, or Free confirmation fail readiness without exposing values.
- Added read-only `GET /api/discord/health`; it returns only ready/not-ready and requires a valid Discord public key, AI binding, Free confirmation, admin secret length, and matching HTTPS origin.
- Corrected `/channels` to match audited live channel names (`#ルール・ガイド`, `#参加者交流`); added tests for exact labels, wrong guild/app, and 1001-character /ask input.
- Verification run 51593797636 succeeded: 121 tests across 21 files, typecheck, build, Cloudflare dry-run, and local Worker/SQLite smoke all passed.
- Deployment run 51593911744 succeeded. Worker version `02c8d579-863a-4d26-9060-2438a4856f21`; both cloud and Discord readiness probes passed.
- Command-registration run 51593975340 succeeded and Discord confirmed all 11 managed commands. Unrelated global commands were preserved.
- Remaining live check: invoke `/ask` in Discord and confirm the model returns an ephemeral answer. CI and readiness probes do not prove a successful live model inference/webhook response.
- No Gateway, message-content intent, DM monitoring, role assignment, moderation, paid fallback, or Unity MIX/Analytics/Supabase changes.

## Discord AI and helper rollout checkpoint (2026-12-24 JST)
- PR #18 merged: /about, /faq, /channels, /contact; 114 tests, typecheck, build, Cloudflare dry-run, and Worker smoke passed. Command registration run 51585831044 confirmed 10 commands.
- PR #20 merged: opt-in /ask using existing Workers AI Free binding; two requests/day server-wide, 256 output tokens, 1000-character input, no stored/logged questions or answers, and no automated side effects. Verification run 51586664061 passed 118 tests across 21 files, typecheck, build, Cloudflare dry-run, and Worker smoke.
- Added guarded deploy workflow. Deployment run 51586694019 failed closed because repository secrets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are not configured. No Worker deployment occurred.
- The command-registration workflow is gated on successful deployment; run 51586725086 was skipped. /ask is not registered, and the new helper handlers must not be treated as live until deployment and command registration succeed.
- Required owner action: add the two Cloudflare repository secrets, then run Deploy Unity Discord Worker. A successful deploy automatically triggers registration of all 11 commands. Do not paste the API token into ChatGPT or source code.
- No paid service, new Worker, DO migration, additional Discord permissions, message monitoring, or Unity MIX/Analytics/Supabase changes.

## Unity Discord AI concierge (2026-12-24 JST・検証中)
- Added opt-in /ask question handler using the existing Workers AI binding and fixed Free model. It defers the interaction and edits the ephemeral response after inference.
- Added a durable, server-wide two-questions-per-UTC-day quota and interaction-ID replay protection in the existing Durable Object storage. No question or answer text is persisted.
- Only the configured Unity guild/application is accepted; 1000-character input cap; 256-token output cap; approved community guidance only; no event facts are invented; no actions, DMs, role changes, or moderation.
- Added command registration and tests. No new paid provider, binding, Durable Object migration, or Unity MIX/Analytics/Supabase changes.
- Pending: CI and review. After merge, command registration should update automatically. Worker deployment remains blocked until repository secrets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are configured. Do not report /ask live before deploy and Discord smoke check.

## Unity Discord helper commands and deployment automation (2026-12-24 JST)
- PR #18 merged as `aad2d03909a9142e241ee92f4d3887b562981db4`.
- Verification run 51585751690 succeeded: 114 tests across 21 files, typecheck, build, Cloudflare dry-run, and Worker smoke test.
- Discord command registration run 51585831044 succeeded. Discord API confirmed all 10 managed commands registered; unrelated global commands were preserved.
- Added a guarded Worker deployment workflow on branch `ci/deploy-unity-discord-worker`. It requires repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; if missing it skips, never prints values, and does not create or replace another Worker.
- The helper command handler is merged but not yet confirmed deployed to Cloudflare. A live Discord invocation must not be assumed until the deployment workflow succeeds and a user verifies a command response.

## Unity Discord helper commands (2026-12-24 JST)
- Added ephemeral read-only `/about`, `/faq`, `/channels`, and `/contact` to the HTTP Interactions handler.
- Added signed-request tests for all four commands. Updated the registration workflow to manage 10 Unity commands while preserving unrelated global commands.
- FAQ directs users to official event listings and avoids inventing event dates, prices, capacity, or booking status. Contact command points to #質問・お問い合わせ; no DM collection.
- No AI inference, new data storage, message monitoring, permission changes, Gateway migration, or changes to Unity MIX/Analytics/Supabase.
- Pending: CI, command-registration workflow after merge, Worker deployment, and live Discord verification. Cloudflare deployment tool is not available in this execution path; CI success alone will not be reported as production deployment.

## Discord first-visit onboarding rollout (2026-12-24 JST)
- PR #9 merged: `/help` now lists all six registered commands. Verification run 51573325508 passed tests, typecheck, build, Cloudflare dry-run, and smoke test.
- PR #10 added a read-only Discord server audit. Its first run exposed a double-escaped guild-ID regex; PR #11 fixed it. Audit run 51574703400 succeeded.
- Audit confirmed all 10 planned roles and 23 planned channels exist. STAFF category denies @everyone visibility and grants view to 運営/モデレーター. Bot has Manage Channels, Manage Roles, View Channels, and Send Messages; it does not have Manage Messages. All created roles have zero permissions. Custom bot-driven role assignment remains deferred until role hierarchy is verified.
- PR #12 merged the first-visit guide workflow and native Onboarding configuration plan. Publish run 51575092243 succeeded: a welcome guide was posted to the empty #はじめに channel and the seven rules to the empty #ルール・ガイド channel. Existing non-empty channels are skipped; no history was read, and no existing messages were edited, deleted, or pinned.
- Remaining manual configuration: Discord native Community Onboarding questions/default channels in server settings. No Gateway migration, privileged intents, new paid service, automatic DM, or Unity MIX/Analytics/Supabase change.
- Live Discord `/help` response was provided by the user and confirms the post-PR #9 help handler is running in production; Cloudflare version metadata itself remains unverified.

## Discord help command completeness (2026-12-24 JST)
- Updated `/help` to list all six registered commands, including `/help` itself and `/serverid`; the previous live reply omitted two registered commands.
- Expanded the signed-interaction test to assert every supported command is present. No permission, data collection, Gateway, or external-service changes.
- First CI run caught a malformed escaped newline in the new test assertion; corrected the test source. Awaiting rerun of CI, then merge, Cloudflare production deployment, and a Discord live check.

## Discord help/rules commands (2026-12-24 JST)
- Added ephemeral `/help` and `/rules` handlers. `/rules` clearly states Unity is a casual cafe/hobby community (not dating), prohibits unsolicited DMs and solicitation, protects member privacy, and avoids pressuring participation.
- Added signed-interaction tests for both commands. Updated command registration workflow to preserve unrelated global commands while registering /help and /rules.
- These source changes do not alter the live Worker until a Cloudflare Worker deployment is performed. Registration workflow will run after the workflow file is merged to main; slash commands should not be considered live until the Worker code is deployed and tested.
- No Gateway migration, privileged intents, Bot token exposure, paid services, or Unity MIX/Analytics/Supabase changes.

## Discord onboarding commands（2026-12-24 JST・検証待ち）
- `feat/discord-onboarding-commands` で `/intro` と `/guide` を追加。両コマンドはephemeral応答で、自己紹介テンプレート/基本案内を表示するだけ。回答内容の収集・保存なし。
- GitHub Actionsの手動登録workflowを `/ping`・`/intro`・`/guide` の3コマンド管理へ拡張。既存の無関係なglobal commandsは保持する設計。Bot tokenは既存の `DISCORD_BOT_TOKEN` repository secretのみ参照し、ログへ出さない。
- 署名検証・timestamp・body上限・既存Worker routeは維持。handlerテスト2件を追加。welcome join eventとrole assignmentはHTTP Interactionsだけでは実現できないため未実装。Gatewayイベント連携とrole IDs/permission reviewが必要。Discord標準のwelcome settingsを暫定利用する。
- PR #3のCI run 51559042670でVitest・typecheck・build・Cloudflare dry-run・native smokeが全step成功。コードはPRでレビュー済み（自動Codex reviewは利用上限で未完了）。本番Worker反映・Discord command registrationは未実施。Unity MIX/Analytics/Supabaseは未変更。
- 次: PRをmainへ統合後、既存Cloudflare Workerへの通常更新としてデプロイ。続いてActionsから3コマンドを再登録し、Discordで `/intro`・`/guide` を実機確認。role設計とGateway join eventは別段階。

## Discord HTTP Interactions foundation（2026-12-23 JST・作業ブランチ）
- 作業ブランチ `feat/discord-interactions-foundation` にDiscord HTTP Interactionsの基盤を追加。新規 `src/discord-interactions.ts` はEd25519署名検証、±300秒のtimestamp検証、64,000 byte上限、JSON検証、Discord PING/PONG、ephemeral `/ping` 応答を実装。Bot token/Gateway/新規依存なし。
- `src/worker.ts` で `POST /api/discord/interactions` のみを新handlerへ分岐。既存CloudConsole/Durable Object API、cron、既存Worker bindingsは変更していない。公開鍵未設定時は503でfail closed。
- Discord handlerテスト9ケース＋Worker route統合テスト4ケース（計13ケース）を追加。隔離Node 22実行ハーネスでhandler同等9ケースが9/9成功、handler単体のstrict TypeScript check成功は前回作業記録。今回追加したWorker統合4ケースとリポジトリ全体のVitest/typecheck/build/Worker dry-run/native smokeは未実行。
- 公開Worker URLのGET疎通を確認したところHTTP 401。これは現行公開Workerが新しいDiscord routeをまだ含まず、既存の管理APIへ流れている状態と整合する。新しいhandlerの本番稼働やDiscord接続は未確認。
- Cloudflare DashboardとGitHubのサインイン接続待ち。Discord Application、公開鍵設定、Slash Command登録、Cloudflare本番デプロイは未実施。Unity MIX/Analytics/Supabaseのコード・DB・本番環境は未変更。次はCI検証→Cloudflare設定/デプロイ→Discord endpoint handshake。

## 表示改善・運用履歴・月次レポート（2026-10-22 JST・最新）
- 公開確認: Worker version376cbedc-3dc2-447e-a5df-e4d5837a2b84が100% active。既存secret binding metadata/AI/同一DO namespace/Origin/Free変数/Cron40 22 * * *をAPIで保持確認。実画面のログイン後状態/実AI生成結果はこの環境から未確認。
- 日次サマリーを状態/主要数値/次の確認/参照日時に整理。事実とAI提案を分離し、詳細を折りたたみ、390pxのスマホ表示・大きい数値・未取得と0を確認。表示方針をAGENTS.md/docs/DESIGN.mdへ記録。
- 1日1件の運用履歴を最大90日保存。未記録日を失敗や0にせず、同日重複を防止。容量余裕1.8MB/90日の上限で追記だけを停止し、過去記録は自動削除しない。月次は処理状態/対象記録日の完了率/AI状態/記録上のタスク作成数。月選択・Markdown保存。業務snapshotを期間合計として加算しない。
- reviewで遅延runningが確定記録を戻す問題を発見し、回帰テスト失敗を確認して修正。AI状態の関連付けは取得源時刻で行い、後続Analytics更新によって対応記録を失わない。再review blockerなし。
- 検証: 全Vitest92成功、型検査/build/Worker dry-run成功。native workerdの認証/CSRF/日次重複/SQLite再起動/模擬AI/停止fence/月次記録を検証。ローカル模擬データの390pxブラウザで月選択/0と欠損/Markdown保存、390px/1280pxの画面を確認。実データ/実モデル成功は未確認。
- 新しい外部取得/AI呼び出し/DB/契約/対外通知なし。既存Unityシステム変更なし。導入前の未知の履歴は復元しない。利用者の追加設定不要。

# 作業記録 — 2026-10-18 JST

## 日次運営サマリー（2026-10-22 JST・最優先）
- 作業中断前に実装/検証/公開したサマリーを仕上げ。表示時に保存集計・比較・確認候補・タスク状態をまとめ、事実/固定ルールの確認事項/未検証AI要約を分離。古い/部分/失敗値を数値欄に使わず、開催済み予約候補は除外。AI要約は成功・鮮度・参照取得日時一致の場合だけ表示する。
- Markdownの端末保存を追加。事実と固定確認事項だけで、モデル文章/元ID/候補自由文を含めない。ブラウザのローカルダウンロードのみで、外部通知/公開/日次履歴の保存ではない。新規API/AI呼出し/状態変更/既存Unity変更なし。
- 検証: 新規5テスト失敗確認→実装、全Vitest81成功、型検査/build/dry-run/native workerd smoke成功。390pxで表示/Markdown download内容/ファイル名/既存診断回帰、JSエラー/はみ出しなし。独立review blockerなし。再開後は対象5テストと型検査を再確認、同じ全検証を繰り返していない。
- 既存のデプロイprocess出力は再開時に消失していたが、Cloudflare deployment APIでversion370293b6-4710-478c-b327-5860de837e58（2026-10-21T13:47:16Z）が100% activeを確認。既存secret/AI binding metadata・同一DO namespace・Origin・Freeフラグ・Cron40 22 * * *保持を再確認。追加再デプロイなし。実URL画面はegress制限で未確認。/contentによる追加照合は405で実施不可（応答本文/秘密値は非出力）。
- 制約: 日次履歴を蓄積する機能ではなく、表示時の再構成。最新本番の自動取得/実AI生成の成否は認証済みstateを取得できず未確認。次は実運用結果の確認を優先し、模擬試験を本番成功と扱わない。

## 自動運転の実行診断（2026-10-21 JST・最優先）
- 保存済み定期/AI記録から初回待ち・実行中・2分超未完了・36h超遅延・失敗/部分完了/設定不足/見送りを診断。意図した緊急停止は停止として扱い、正常完了と初回待機を区別。未来/逆転時刻/不整合な完了記録も確認対象。AI後のデータ更新は次の分析待ち。
- 認証済みstate APIとダッシュボード先頭へ固定文の確認手順を追加。AI形式不正/timeout/provider_errorを分け、原因特定や全サービス正常を断言しない。read-only派生表示のみで、追加API/AI/状態変更/retry/外部通知なし。
- 検証: 新規6テスト失敗確認→実装、全Vitest76成功、typecheck/build/dry-run/native workerd smoke成功。native AI成功でrecorded、停止中の応答破棄でai_held診断を確認。390px模擬stateで初回待ち→完了→失敗診断/確認手順、JSエラー/はみ出しなし。独立review blockerなし。
- Worker version61bc528d-2f7e-4109-ba2c-e608f45d4010が100% active。secret/AI binding metadata・同一DO namespace・Origin・Freeフラグ・Cron保持をAPI確認。既存Unityシステム変更/追加課金なし。実URL画面と実AI生成成功は未確認のまま。
- 制約: 初回記録なしは待機。予定開始日を保存していないため初回取りこぼし時刻は判定しない。診断は画面取得時の表示でpush通知ではない。アカウント全体の残枠/モデル実成功を模擬試験から推測しない。

## 前回集計との条件付き比較（2026-10-21 JST・最優先）
- 同じ対象/既知イベント群の予約・実参加・PV時点値を比較する機能を追加。readerは指標定義＋正規化した対象/既知有無からSHA照合値のみ保持し、生ID/名前は保存しない。観測順・完全性・鮮度（前回は観測時）・7日以内の比較元を確認し、条件不一致は差分null/比較不可。
- 成功時だけ前回の集計を1回保持（findings=[]）、取得失敗/停止で上書きしない。旧状態はoptional fieldsで互換。対象/欠損メンバーが同数でも異なれば比較拒否。0/マイナス訂正をそのまま扱う。期間流入/施策因果ではなく同じイベント群の時点合計差。
- ダッシュボードに観測日時と比較理由を表示。比較可能な差分だけ無料AI投影へ追加し、不一致の前回値はnull、照合hash/IDはAIへ送らない。API/AI回数・上限・権限・既存Unityシステムは変更なし。
- 検証: 新規4テスト失敗確認→実装、全Vitest70成功。対象10テスト再確認、型検査（fixtureのnullable型を修正）/build/dry-run成功。native workerd既存日次/模擬AI/再起動/停止fence回帰成功。390px模擬stateで正の差分と比較不可の表示確認。独立review blockerなし。
- Worker version824e3092-2450-4321-8d71-5cec3f209698が100% active。secret/AI binding metadata・同一DO namespace・Origin・Freeフラグ・Cron保持をAPI確認。実URL画面/実データ比較/実AI初回生成は未確認。通常は更新後2回の成功取得で照合情報がそろう。利用者の操作/設定不要。

## 無料AIの日次改善提案（2026-10-21 JST・最優先）
- 次段階の利用者承認に従い、日次取得後の全体集計だけを固定Workers AIモデル@cf/meta/llama-3.1-8b-instruct-fp8-fastへ渡す経路を実装。入力6000文字、出力1024token、UTC日次1試行（失敗含む）。データは数値/日時/母数だけの投影、任意タスク文/候補自由文/名前/ID/秘密値は送らない。
- 厳格JSON/Zodで最大3案を検証し、未検証の提案としてダッシュボード表示。タスク自動完了/外部送付/コード変更なし。paidApiCalls=0固定は維持、usage.aiCallsは予約済み無料試行数へ拡張（旧0状態互換）。State.freeAIはdefault nullで旧データ維持。
- UTC日次claim、25s結果待ちtimeout、当日再試行なし。完全かつ36h内のみ、停止/源データ変更/stopCountを保存時にもfence。定期経路だけ全リクエストmutexを保持せず、待機中の停止APIが処理可能。原子的State transactionは維持。失敗/データ不足は安全な理由コードだけで記録。
- 検証: 新規テスト失敗確認→実装、全Vitest66成功、型検査/build/dry-run成功。追加の保留状態変更後は対象6テスト/型検査/buildを再確認。native workerdで模擬AI binding/RPC→日次提案保存→再起動日次重複0、AI待機中の公開停止→再開→応答破棄を確認。390px模擬stateで初回待ち/提案/未確認事項の表示、はみ出し/JSエラーなし。独立review blockerなし。
- Worker versiondad664d3-0d5a-412e-bbeb-4bda92595c48が100% active。AI binding追加、既存secret binding metadata/同一DO namespace/Origin/Freeフラグ/Cron40 22 * * *保持をAPI確認。Paid切替/新規契約/既存Unity変更なし。
- 実モデル成功は未確認。無害な64tokenの公式REST probeは現在のAPI tokenで401（応答本文は出さず、秘密値の抽出/再設定なし）。Worker AI bindingは別認証経路で設定済み。次の日次実行結果で確認する必要がある。模擬試験や設定成功を本番生成成功と報告しない。docs/FREE-AI.md参照。

## 無人の日次取得・内部判定（2026-10-21 JST・最優先）
- 完全自律化を望む利用者の指示に対し、まずルール処理の無人化を実装。Workers Cron毎日07:40 JSTで既存Analytics GET→判定→最大3内部確認タスク。人の画面操作/常時端末は不要。既存無料設定/キー利用、停止/重複/容量/推論境界を維持。
- JST日次claimと最新結果をDOへ保存。再配信/再起動でも同日重複なし。キー未設定/停止は通信0、失敗日ループなし、次日へ。中断はrunningを残し完了としない。最新1回の状態/作成件数をダッシュボード「自動監視」に表示。過去日の一覧保存やAI実行/対外操作は未実装。
- 起動はWorker→同一DOの内部パス。公開gatewayは404、DO側も固定Origin/Free設定/管理者Bearerを検証し、session APIには変更なし。管理者secretを外部へ送付しない。
- 検証: 新規4テスト失敗確認→実装、全Vitest60成功、typecheck/build/dry-run成功。native workerd scheduledイベントで取得/タスク作成→SQLite再起動→同日再配信でGET追加0、公開内部パス拒否を確認。390pxの模擬stateで初回待ち/成功表示、JSエラー/はみ出しなし。独立review blockerなし。
- Worker versionb222ee28-2557-46d7-8662-00825717c82aが100% active。Cron40 22 * * *登録と既存secret binding metadata/同一namespace/Origin/Freeフラグ保持をAPI確認。実本番cron初回は未確認、次予定2026-10-22 07:40 JST（遅延あり得る）。実URL画面は環境egress制限で未確認。追加設定/有料契約/既存Unityコード変更なし。既存Analyticsへ1日最大1GET追加。
- 次段階: 公式Workers AI pricingでFree1日10,000 Neurons・上限超過停止を確認。無料推論候補はあるが未接続/未実行。非個人集計限定・モデル固定・日次上限・出力検証・停止fenceを備えた無人AI分析が次の課題。完全自律AI/コード自己改修の完成とは報告しない。COST_POLICY/ROADMAP参照。

## Analytics参照情報の自動引継ぎ（2026-10-21 JST・最優先）
- 利用者の手入力/設定を増やさない指示に従い、取得済みデータを再利用。新規の予約確認タスクには参照情報と最大3案の集客検討依頼を追加。既存のMarketing/キー一致した予約候補の引継ぎ待ちタスクにはviewで補足し、元の依頼/計画/状態は保持。
- 全体予約/実参加/PVと既知母数・対象期間・取得/観測/元更新日時を明示。個別根拠はbooking_gapの完全key一致のみ、同日時でも別候補を混同しない。未特定は全体集計だけ。失敗/partial/36h超/不明/未来時刻は判断保留、未取得の告知/導線/比較/収益等は補完しない。
- 既存バッチ上限3/重複防止/停止fenceを維持。追加外部API/有料AI/既存Unityシステム変更なし。AI推論は手動引継ぎのまま。
- 検証: 新規4テストの失敗確認→実装、全Vitest56成功、typecheck/build/dry-run/native workerd smoke成功。390pxのテンプレート登録/自動添付と結果保存/再ログイン回帰成功。独立review blockerなし。キー不一致/同日時2候補/欠損/古さ/失敗/partial/未来/非破壊表示を検証。
- Worker versione886a3db-bd6f-45ed-b2be-7a6022e1696eが100% active。secret binding metadata・同一DO namespace・Origin・Freeフラグ保持をAPI確認。実URL新画面は環境egress制限で未確認。追加設定は不要。

## 集客確認テンプレート（2026-10-21 JST・最優先）
- 利用者の集客改善案の実装指示を、既存Agents内の確認/依頼ひな形として実装。タスク登録へ入力ボタンを追加。イベント情報・予約数・告知履歴・申込導線・同じ開催前日数の比較・次回確認を未確認初期値で整理。既存入力を上書きせず、通常のMarketing手動引継ぎを利用。
- 依頼は最大3案/期待効果/難易度/費用/リスク/実現可能性/運営負荷/完了条件を求める。外部操作・自動データ補完・告知変更・有料推論は行わない。既存API/schema/権限は変更なし。
- 検証: 新規2テストの失敗確認→実装、全Vitest52成功、typecheck/build/dry-run/native workerd smoke成功。390px Chromiumで入力保護→ひな形編集→登録→Marketing引継ぎ、AI/外部API呼出し0・JSエラー/はみ出しなし。独立review blockerなし。scripts/marketing-template-smoke.py参照。
- Worker versionb77632ce-4d01-4b6f-9c9d-7d09f30405f1が100% active。secret binding metadata・同一DO namespace・Origin・Freeフラグ保持をAPI確認。既存Unityシステム未変更。実URL新画面は環境egress制限で未確認。

## 確認結果の日本語フォーム（2026-10-21 JST・最優先）
- 引継ぎ待ちの結果取り込みに、要約・根拠・反論/注意点・未確認事項・次回確認予定のフォームを追加。JSON詳細入力も保持。保存済みstep結果をタスク内へtextContentで表示。長い箇条書きの折返しを改善。
- 既存handoff API/Result schemaをそのまま利用。次回確認は未確認事項の予定メモとして保存し、自動予約・通知・完了判定はしない。保存後は既存の次工程待ち。各項目/件数制限、空白要約拒否、エラー時入力保持。状態移行/権限/外部API追加なし。
- 検証: フォームなしの失敗を先に確認。390px Chromiumで9件拒否→入力保持→有効な保存→再ログイン表示→次工程待ち/AI呼出し0、はみ出し/JSエラーなし。scripts/result-form-smoke.pyを保存。Vitest50、typecheck/build/dry-run/native workerd smoke成功。独立review blockerなし。
- Worker versioneea7af13-b1ee-4e9c-b085-e893f8a17ed4が100% active。secret binding metadata・同一DO namespace・Origin・Freeフラグ保持をAPI確認。実URL新画面はegress制限で未確認。追加課金/他Unityシステム変更なし。
- 制約: 次回確認は自由記述メモで通知日時ではない。結果は自己申告で、施策効果の事実検証は別。次候補は分類/比較に必要な定義と母数の確認。

## 自律改善の方針と次の確認表示（2026-10-21 JST・最優先）
- ユーザーが当repoの改良点選定・実装・検証・通常反映を包括承認。AGENTSに再承認不要の範囲と例外を記録。無人AIコード改修/有料推論は未実装のまま。ROADMAPの古い公開待ち記述を更新し、結果記録→分類比較→定期取得の順で改善候補を整理。
- ダッシュボードへ「次に確認すること」を追加。停止→Analyticsエラー/未取得/品質→GitHubエラー→承認/失敗/引継ぎ/保留/中断を固定文と件数で表示し、対応タブへ誘導。元データ/観測/取得時刻の36h超・不明・未来、partialを区別。外部API追加0、状態変更なし、生エラー/指示本文は表示に取り込まない。
- 検証: Vitest50成功、typecheck/build/dry-run/native workerd smoke成功。390px Chromiumで未取得表示→連携状況への移動、横はみ出し/JSエラーなし。独立review blockerなし。初回dry-runは標準ログ先が書込不可で失敗し、既存の/tmp設定先で成功。
- Worker version38fe70df-7af0-41b4-8ada-466a104a04a0が100% active。secret binding metadata・同一DO namespace・Origin・Freeフラグ保持をAPI確認。実公開URLの画面操作は環境egress制限で未確認。既存Unityシステム/他Worker変更なし。

## 確認タスクの具体化（2026-10-21 JST・最優先）
- 予約・実参加・データ鮮度の確認タスクへ、種別ごとの4手順・完了条件・未確認事項の記録方法を追加。有料AI/外部操作/権限変更なし。新規タスクは依頼本文にも記載。
- タスク画面の「確認手順・完了条件」で展開。現在のsnapshot候補と一致する既存タスクにも非破壊で表示し、旧依頼本文/状態を変更しない。候補から外れた旧タスクは追加表示なし。完了条件の自動検証ではない。
- 検証: Vitest46成功、typecheck/build/dry-run、native workerd/SQLite再起動smoke成功。390pxブラウザで4手順・完了条件の展開、横はみ出し/JSエラーなし。独立review blockerなし。
- Worker version0e589c39-9249-47d3-a509-5ccab0ef76e5が100% active。secret binding metadata・同一SQLite namespace・Origin・Freeフラグ保持をAPI確認。既存Analytics/他Workerは未変更。実URLの新画面は環境egress制限により未確認（ローカル実ブラウザで確認済み）。

## 根拠付き候補と内部タスク化（2026-10-20 JST・最優先）
- 利用者が実データの取得成功を報告。その後、細分類は後回しにして次の改善へ進む指示を受けた。
- 新Agents repoだけ変更。readAnalyticsの検証済み一時データから、募集中/7日以内/予約率50%未満、2日以上過ぎた実参加未取得、完全性/鮮度不足を判定。予約不足にはcomplete＋36h以内を要求し、不完全なデータから断定しない。開催有無や欠損原因も断定しない。
- 元ID/名前/個票は保持せず、SHA確認キー・日時・数値根拠を最大20件保存。snapshot.findings=[]とtasksProcessedAt optionalで旧状態を保持し、次の新しい取得から判定。
- 成功取得後に未登録候補から最大3タスクを生成し、既存Engineで手動引継ぎまで進める。atomicバッチ予約・固定idempotency key・stopCount/snapshot fence・容量上限を維持。登録済み/完了済みは再作成しない。残り候補は次回取得。AI呼出し/対外操作/常駐処理の追加なし。
- 検証: Vitest44成功、typecheck/build/dry-run成功。実workerdのnative取得→候補→1タスク作成→再起動保持/元ID非保存を確認。390px実ブラウザで候補/根拠表示→タスク→引継ぎ、横はみ出し/JSエラー0。並行予約、後続scan、stop-resume、容量時のsnapshot保持も回帰テスト。独立review blockerなし。
- Worker version612a7b9d-c60a-4fdf-ba74-89138df76c82が100% active。既存secretとSQLite namespaceを保持。既存Analytics側のコード/DB/設定は変更なし。
- 実利用者の新候補/タスクは次の取得後に確認する。成功後1h/失敗後5分の取得間隔は維持。仮の確認基準と細分類/AI分析未実装をUI/docsに明記。docs/ANALYTICS-TASKS.md参照。

## Workers通信オプションの修正（2026-10-20 JST・最優先）
- 利用者からanalytics_connection_failed報告。Cloudflare workerdの小さなnative fetch probeでredirect:errorがTypeError（manual/followのみ対応）になることを再現。キー不一致とは断定せず、キーは変更していない。
- Analyticsと同じ欠陥を持つGitHub readerをredirect:manualへ修正。既存の全非2xx拒否でリダイレクトを追跡せず、認証値の別host転送なし。
- 実workerd＋ローカル模擬upstreamでAnalytics HTTP取得を実行する回帰テストを追加。修正前は同じconnection_failed、修正後はsuccess。302は単一リクエストで拒否し、移動先へ送らないことを検証。外部ネットワーク迂回ではなく模擬応答のみ。
- 失敗後のcooldownは5分へ、成功後は1時間を維持。残り秒数をAPI/UIへ表示。自動retry/常駐処理は追加しない。
- Vitest37成功、typecheck/build/dry-run/native-fetchを含むworkerd smoke成功。独立reviewでblockerなし。
- Worker version848ac58d-6a19-4652-802b-fddfa91cec6cが100% active。管理者/Analyticsのsecret binding、Origin、Freeフラグ、同一SQLite namespace保持を確認。既存Analytics本番への変更なし。
- 実データの再取得は当環境の直接egress制限と管理者session不所持により利用者の画面操作待ち。再読み込み→連携状況→Unity Analytics→集計データを読み取る。キー再登録は不要。待機中なら画面の残秒後に再試行する。

## 読取りキー設定後（2026-10-20 JST・最優先）
- 所有者がVercel AGENT_READ_TOKENとWorker UNITY_ANALYTICS_READ_TOKENを登録。Workerは最初plain_textだったため設定変更を依頼し、変更後settings APIでsecret_textを確認した。秘密値は読出し/ログ出力なし。
- Vercelへの設定反映用にGitHub APIの認証済みdefault identityで同一tree commit0666e086を作成。既存コードの変更なし・force-pushなし。Vercel Deployment has completed（success）を確認。
- 実URLへのHTTP確認は当環境のCONNECT403が継続。キー値の一致や実DB集計成功は未確認。利用者が管理画面の連携状況→Unity Analytics→集計データを読み取るで確認する。成功するまで実データ連携完了とは報告しない。

## Analytics API反映（2026-10-20 JST・最優先）
- ユーザーが既存Analyticsの専用API2実装ファイル＋テストの追加・公開を明示承認。既存Analyticsをorigin/mainへfast-forwardし、承認された3ファイルだけをcommit43cd81fでpush。画面/DB/他コードの変更なし。以前からのuntracked docs/agent-summary.mdとpackage-lock.jsonはそのまま残した。
- 検証: 専用API6テスト、全333テスト、型検査、本番Next buildすべて成功。独立レビューblockerなし。
- ローカルgitのauthorメールがGitHub accountに結び付いておらず、Vercelの最初の自動deployは拒否。GitHub APIへauthor/committerを指定せず、認証済みnyokki519として同一treeの再デプロイcommit b5fce4aを作成。author/committer.login一致、Vercel status=success・Deployment has completedを確認。identityの偽装やforce-pushなし。
- 公開したAPIはAGENT_READ_TOKEN未設定/不一致では401、DB未設定では503。実応答はこの環境のegress制限で未検証。Vercel API認証VERCEL_TOKENは未提供のため、既存の環境変数一覧/設定値は読んでいない。
- 残作業: 利用者がAnalytics側ProductionのAGENT_READ_TOKENと新WorkerのUNITY_ANALYTICS_READ_TOKENへ同じ専用キーをSecretとして設定する。値をチャット/Gitに送らない。Vercel設定保存後は認証済みGitHubの同一tree再デプロイで反映可能。
- 環境設定: 既存proxy-secretの送信先追加はツールから拒否され、元bindingは未変更。新しいnetwork許可unity-analytics.vercel.appとunity-ai-agents.kukki519.workers.devだけ既存hostsを保持してdraftへ保存済み、requires_publish=true。保存/公開後の実HTTP検証が必要。既存tokenを未許可hostへ転送しない。
- まだ接続成功・実データ取得・数値一致とは報告しない。追加契約/課金API/DB変更なし。

## Analytics読取り準備（2026-10-20 JST・最優先）
- 利用者が現URL https://unity-analytics.vercel.app を確認。旧previewへの匿名/専用tokenのGETはいずれもCONNECT403。現URLへの通信許可/既存proxy-secret送信先は未設定で、認証を未許可hostへ転送していない。
- Analytics GitHub package.jsonは読めるがapp/api/agent/summary/route.tsは404。ローカルのroute/lib/testは以前のuntrackedファイルで、既存repoには今回書き込んでいない。本番に手動公開されているかは未確認。
- 新Agents側: 固定endpointのGET/redirect拒否、1MB/12秒、source/期間/日時/重複ID/数値検証、集計だけの保存と連携画面を追加。予約残数/実参加/PVを分離し欠損母数を表示。収益/リピート率/満足度はnull。イベント名/参加者情報/元payloadは保存しない。
- 1時間cooldown、試行数、失敗/最終成功、停止/再開のstopCount fence。Worker専用UNITY_ANALYTICS_READ_TOKENは未設定なので外部呼出し0の設定待ち状態。既存のproxy secretを抽出してWorkerに転用していない。
- 検証: 新Agents Vitest37成功、typecheck/build/dry-run/workerd smoke成功。独立review指摘のstop-resume遅延結果を再現して修正、再review blockerなし。既存Analyticsの追加予定専用APIテスト6件もread-only実行して成功、既存コードの変更なし。
- 新Workerのみversion743f4eea-7b04-4d57-b90f-42d34e5586a7へ更新、100% active。既存secret/変数/同じSQLite namespace保持確認。実データ取得・実URLでの新機能確認は未完了。
- 次の承認対象: Analytics側の専用API2実装ファイル＋テスト追加をGitへ反映し公開。元の「既存Unity関連システムは変更しない」指定のため未実行。DB/既存画面変更不要。詳細docs/ANALYTICS.md。その後に専用キーと現ドメインの送信先設定、実HTTPと集計検証が必要。

## 登録時の自動実行（2026-10-19 JST・最優先）
- 所有者から管理画面ログイン/手動タスク完了の報告あり。続いて登録時の安全な自動実行を依頼された。
- Engine.createAndAdvanceを追加。登録タスクだけ最大3工程、runNextのtaskId制約で別タスクを選ばない。既存idempotency/依存/緊急停止/retry/承認/推論の境界を再利用。APIの新規指示とGitHub確認タスクを対象とする。CLI/手動キューは維持。
- report/auditは登録時に完了。引継ぎ/承認待ち/失敗/停止では停止。retryAtがあるタスクの自動連打をしない。常駐/新しい定期実行/有料AIはなし。
- 検証: 先に追加テスト2件を失敗確認→実装。最終Vitest32成功、typecheck/build/dry-run成功、実workerd＋SQLiteで手動runを押さず完了/再起動保持を確認。独立コードレビューでblockerなし。
- 自分たちが作成したunity-ai-agents Workerだけ更新済み。version19e21280-e451-49d7-9823-290bab9340b8が100% activeをAPIで確認。管理者secretのbinding、固定Origin、Freeフラグ、同一DO namespaceの保持を確認。秘密値/ユーザーstateは読出しも再登録もしていない。
- 実URLへの直接アクセスは当環境のegress制限が残るため、更新後の実端末操作は未確認。利用者は画面再読込後に新規指示を登録すればよく、管理者キー再設定は不要。

## Workers公開済み（2026-10-19 JST・最優先）
- 所有者がWorkers Freeを明示確認。既存同名Workerなし確認後、新規unity-ai-agentsだけをwrangler deployで公開。既存DROP/QR/その他Workerは未変更。
- URL: https://unity-ai-agents.kukki519.workers.dev 。version25b087d2-361d-42c9-a84d-180dca5d7f40、deployment dd1da11d-77b4-4421-a44c-bd11019c8600をAPIで確認（100%）。workers.dev enabled、preview disabled。
- ASSETS/SQLite DO binding、固定HTTPS Origin、UNITY_FREE_CLOUD_CONFIRMED=trueをsettings APIで確認。UNITY_ADMIN_TOKEN bindingはまだないためアプリAPIは実装上fail closed。
- 残作業: 所有者がWorker Settings → Variables and SecretsでUNITY_ADMIN_TOKENをSecretとして32文字以上のランダム値で登録・Deployし、その値でログインする。チャット/公開repoに値を送らない。
- この実行環境から実URLへのHTTPSはegress proxyのTunnel403で未検証。iPhoneの実URLログイン/タスク保存を利用者が確認するか、そのドメインの環境ネットワーク許可後に確認する。デプロイAPI成功をエンドユーザー動作成功とは報告しない。
- サブスクリプション閲覧403は継続。Free契約は所有者の回答に基づく。Paid変更/支払い/既存repo変更なし。

## Cloudflare接続再開（2026-10-19 JST）
- 環境公開後にCLOUDFLARE_API_TOKENの存在と公式/user/tokens/verifyのactive、accounts API成功を確認。秘密値は未出力。
- 対象accountのWorker一覧を確認し、unity-ai-agentsは未存在。既存3 Workerは変更しない。workers.dev subdomainはkukki519。
- Workers契約の/subscriptions取得は403。account-settingsのstandardは料金プランの証拠とせず、所有者へWorkers Freeかを確認中。Free回答前はデプロイしない。
- Wrangler dry-run成功。予定URLのHTTPS確認はegress proxyのTunnel403で遮断。実URL検証にはそのドメインのネットワーク許可または利用者の確認が必要。
- 新Workerの実アップロード、管理者secret登録、実認証操作はまだ未実施。

## iPhone管理画面の最新状態（2026-10-18・過去記録より優先）
- GitHub Actions run39133697640（commit486b1fd）はsuccess。依存導入/test/typecheck/build/cloud:check/cloud:smokeの各step成功をAPIで確認。実Cloudflare公開ではなくGitHub標準runner内のローカル検証。
- ユーザー指示に基づきWorkers Free＋SQLite DO版を追加。既存Engine/UIを再利用し、StateStore境界だけ抽象化。既存Unity repo/本番は無変更。
- CloudConsole: 固定HTTPS Origin、Secure/HttpOnly/SameSite cookie、1時間の永続セッション、CSRF、secret変更時の失効、永続rate limit。匿名アクセスで管理者の操作枠を消費しない。認証＋CSRFの緊急停止/ログアウトはアプリ内制限時も可能。重要操作は承認記録のみ。
- CloudStore: transaction＋Zod、32KB以下の片、既存2MB/500タスク/履歴1000上限。ローカル状態は自動移行しない。GitHub Actionsの日次結果はWorkerに同期しない。
- 最新検証: Vitest30成功、失敗/skip0。typecheck/build、Wrangler dry-run成功。実workerd＋SQLiteで静的UI、認証、タスク実行、ランタイム再作成後のstate/session保持、緊急停止、ログアウトを確認。390pxタッチブラウザ8画面/ログイン/ログアウト、横はみ出し0、JSエラー0（iPhone実機ではない）。
- 独立レビューで匿名のquota消費問題を検出→回帰テストで再現→修正→再レビューでblockerなし。Miniflare v5の永続先指定をresourcePersistencePathに修正し、再起動を含む実storage確認を通した。
- 無料条件: 公式Cloudflare docsをGitHub APIで確認。SQLite DOはFree対応、Free上限超過は停止。Paidは禁止。アプリflagは実契約の自動証明ではない。ユーザーはCloudflare無料アカウントを持っていると回答。
- 設定draftへCLOUDFLARE_API_TOKEN入力要件とapi.cloudflare.com、独立repoのinstall/start手順を保存済み。既存設定保持。requires_publish=true。値は未登録/未検証で実Worker/URLはまだない。
- 次回: token存在と通信反映を確認→対象アカウント/Free契約/同名Worker有無を確認→新規Workerのみ公開→管理者secret/固定Origin/Free確認設定→実HTTPSの未認証拒否/認証操作/永続化→iPhone実接続を確認する。proxy secretの値を抽出・記録しない。
- セットアップはdocs/CLOUDFLARE.md。実URL公開とiPhone実機確認は未完了。今回の実装・当repoへのpushは既存承認内。

## 最新状態（以下の過去記録より優先）
- 所有者が無料条件フラグを登録後、2026-10-18に両workflowを手動実行。verify run39132222063は依存導入/test/typecheck/buildの全step成功。read-only run39132225720は導入と実GitHub読取りstep成功。ともにskippedではない。日次cronは設定済みで、定期起動そのものは次回予定待ち。
- Actions変数の直接取得は連携権限403のままだが、guardを通過した実jobで反映を確認。ログzip取得はネットワークForbiddenのため未取得。GitHub APIのjob/step完了結果で成功を検証した（今回runnerのテスト件数や監視件数は未取得）。
- 以後の設定待ち/未実行の記述は過去の経緯。今回の登録に関するユーザーの残作業はない。
- ユーザーが空のpublic repoを作成。公開状態・空のmainを確認し、origin追加、mainを通常push。ローカル/remoteの567b5c50e7bcf9423a7f71fdad5bd74cc7d01f32一致を確認。
- 実接続: `node --use-env-proxy dist/cli.js github-scan --summary` はsuccess、API3回、Issue0、finding0。秘密値/ローカルstateはpushしていない。
- GitHub Actions変数設定はHTTP403 `Resource not accessible by integration`。現在のGitHub連携には変数変更権限がない。権限を迂回せず、所有者のVariables設定待ち。
- 手動dispatch自体は成功。verify run39131817364とread-only run39131822941はともにskipped（jobのstep実行なし）。Actions上のテスト/監視成功とは報告しない。無料条件フラグのガードは維持。
- 所有者の残作業: Settings → Secrets and variables → Actions → VariablesでUNITY_FREE_ACTIONS_CONFIRMED=trueを登録。登録後に両workflowを実行して実runner検証する。iPhone遠隔管理・自動AI推論・既存Unityデータ連携は引き続き未対応。
- 今回は文書のみ更新。既存の22テスト/typecheck/build成功を再利用し、実APIとremote/Actions状態を追加確認。

## 対象と完了範囲
- 新規独立ローカルrepo `/workspace/unity-ai-agents` のPhase 0〜1。
- 既存Unityリポジトリ・DB・本番・LINE・Vercel・Cloudflareは変更なし。
- 6役、ルール計画、優先度・依存・idempotency（別keyで同一active依頼の再受付も追跡）、永続JSON、最大初回+2retry、timeout、lease、停止/再開。
- 手動ChatGPT/Codex引継ぎとstrictな結果JSON取込。AI実行回数0。根拠/反論/未検証事項と複数視点のprompt。
- 承認primitiveは対象/操作固定・15分・単回token hash。UIでは承認記録のみ。危険操作の実行器なし。
- 認証UI8画面、CLI、未接続integration契約、費用/安全/構成/ロードマップ/セットアップ文書。
- 容量: 500タスク、2000request keys、1000実行、1000監査、2MB。履歴の自動削除はしない。上限で停止し、緊急停止は監査満杯でも独立した停止記録で永続化する。

## 検証結果
- Node 24.19.0 / npm 11.9.0。
- Vitest 17成功、失敗/skip 0。
- typecheck（TSとpublic/app.js構文検査）成功。build成功。
- HTTP: tokenなし起動、未認証401、Origin/CSRF拒否、認証/ログアウト、no-store、ソース/.env非公開。
- 実ブラウザ390px/1280px: ログイン、local report/audit、手動handoff、承認記録、緊急停止、ログアウト、8画面、横はみ出し0、JSエラー0。
- CLI init→task→run 2工程→statusでsucceededと永続履歴を確認。stateはignored .runtimeのみ。
- テストで発見したUI構文エラーを修正し、typecheckにJS構文確認を加えた。
- 認識可能なcredential拒否、JSON破損/symlink拒否、同時claim、遅延結果棄却、停止のfencing、最大3試行、tokenの単回/期限/対象変更を検証。

## Phase 0根拠
COST_POLICY.md参照。公式GitHub Actions課金資料とCodex READMEをHTTPSで確認。未確認の無料推論・Cloudflareは不採用。Actionsは初期OFF/手動/public限定、cache/artifactなし。

## 未実施・外部設定待ち
GitHub remote作成/push/公開、GitHub Actions実行、GitHub Issue/PR通信、定期実行、Webhook、公開URL、iPhone実機からの遠隔接続、クラウド保存、実モデル推論・議論、外部通知は未実施。ローカル管理者tokenのみ利用者が設定する。新しいクラウドタスクでの復元は未検証。

## 次回の入口
このファイルとROADMAP.mdを読み、Phase 2〜3のGitHub読み取り/schedulerを検討する。既存Unityコードを読む必要はない。公開repoの承認・無料条件・private dataの保管先・最小権限の接続を決めてから有効化する。推論や対外操作を勝手に接続しない。

## GitHub公開承認後の作業（2026-10-18 JST）
- ユーザーはnyokki519/unity-ai-agentsの公開作成・push・読み取り連携を明示承認済み。既存repoの変更は未承認のまま。
- 実装: 最大3 GETの固定repo reader、open Issue/停滞/最新completed CI失敗、5分cooldown/lease/中断/実試行カウンター、private repo/redirect/不正schema拒否、認証付き読み取りUI、source keyによる重複しないローカルタスク化。外部タイトルを指示として採用しない。
- 日次readonly workflowを準備。public + UNITY_FREE_ACTIONS_CONFIRMED=trueだけで標準runnerを使用。APIの権限はcontents/issues/actions readのみ。cache/artifactなし、公開Job Summaryは件数のみ。
- 検証: Vitest22成功、typecheck/build成功、既存browser smoke成功。実GitHub API/実workflowは未検証。state/env/ビルド出力の追跡なしを確認。
- 接続上のblocker: gh api userはapi.github.comへの通信許可不足でForbidden。GH_TOKENは存在するので新規tokenを要求していない。Gitのreadは使えるが、対象repoのls-remoteはRepository not found（非存在/未許可を区別できない）。
- 環境設定draftへapi.github.comだけを追加保存済み。既存api.vercel.comとAnalyticsのdomain・presetを保持。requires_publish=true、現在の実行環境には未反映。ユーザーの環境設定保存・再公開が必要。
- その後の順序: gh api userでowner確認→対象repoの存在/公開状態確認→未存在ならgh repo create nyokki519/unity-ai-agents --public --source=. --remote=origin --push→公開状態再確認→無料条件フラグを新repoだけに設定→手動verify/readonly workflowを起動→実データと実行履歴を確認する。既存remoteがあれば勝手に上書き/force-pushしない。
- 公開、GitHub remote追加、実workflow有効化・起動はまだ行っていない。新しい承認の取り直しは不要で、通信反映後に既存認証を再試行する。

## 環境公開後の接続確認
api.github.comの許可は反映され、gh api userでnyokki519を確認した。通信blockerは解消。新repoはAPIで404。承認に基づきgh repo createを試したが、GitHubから `Resource not accessible by integration (createRepository)` と拒否された。現在の連携にはrepo作成権限がない。repo/remote/pushはまだ作成していない。
ユーザーがGitHub画面でpublicなnyokki519/unity-ai-agentsを空で作成した後、対象/公開状態/空の状態を確認し、既存認証でremote追加・pushを進める。GitHub作成権限を回避したり、他の秘密を抽出して認証を代用しない。公開承認の取り直しは不要。


## Discord live command verification (2026-12-24 JST)
- User tested /help in the live Unity Discord server and provided the complete ephemeral response. It lists /help, /intro, /guide, /rules, /ping, and /serverid, and includes the expected Unity cafe/hobby community welcome copy.
- This confirms the deployed Worker is serving the post-PR #9 help handler in production. The prior uncertainty about whether the latest help handler reached the live Worker is resolved by this live response. This is a functional smoke check of /help; it does not independently verify every command handler or Cloudflare deployment metadata/version ID.
- Native Discord Community Onboarding UI remains the only known user-side configuration task. Prepared values are in docs/UNITY-DISCORD-FIRST-VISIT-SETUP.md. Do not elevate bot permissions or enable Gateway/privileged intents for this.


## Native Discord Onboarding API audit (2026-12-24 JST)
- PR #15 added a read-only GET of the native guild onboarding configuration and explicit MANAGE_GUILD permission reporting to the existing audit workflow. PR merged as 3c596f8817688addb720d4d66bf08697cca45df2; audit run 51581707324 completed successfully.
- Live audit result: native onboarding is currently disabled (`enabled=false`), with no default channel IDs and no prompts configured. The configuration was readable via GET. The bot has MANAGE_ROLES but not MANAGE_GUILD; it cannot safely write onboarding configuration through the Discord API. No permission escalation or write request was attempted.
- The only remaining server setup task is to configure Discord native Community Onboarding as the server owner/admin in Discord desktop settings. Prepared configuration is in docs/UNITY-DISCORD-FIRST-VISIT-SETUP.md. Keep bot permissions least-privilege.


## Discord AI concierge implementation notes (2026-12-24 JST)
- The /ask command is an explicit, ephemeral AI concierge; no channel/DM monitoring. It is limited to the Unity guild/application and 2 questions/day via the existing Durable Object's atomic storage. The question and answer are not persisted or logged.
- The initial response is deferred, and the result is delivered via the interaction webhook. Discord's HTTP interaction model requires a fast initial acknowledgement; the current implementation uses a deferred response for inference.
- Model is the existing fixed Workers AI Free model, 256 output tokens. Daily Analytics AI remains at 1 attempt/day; no paid fallback. Account-wide remaining Neurons are unknown.
- Slash command registration is triggered only after successful Worker deployment; the Cloudflare secrets are currently missing, so neither the new command handler nor /ask should be treated as live.
 
## Phase ⑨ インシデント傾向分析（2026-12-25 JST）
- `src/incident-insights.ts` を追加。既存 `system-incidents-v1` の最大100件から、直近30日のインシデント件数・未解決/解決・再発観測・診断領域別件数・対応カテゴリ別の結果件数を純粋関数で集計。
- 認証済み `/api/state` に派生値 `incidentInsights` を追加。新しい保存キー/DB変更/バックフィル/外部通信/AI呼出し/通知/自動修復はなし。履歴そのものは読み取りのみ。
- 管理画面「システム診断」に30日傾向カードを追加。少数サンプルは参考値と表示し、対応と結果の集計は因果効果を意味しない旨を明記。
- テスト: 30日境界・未来日時除外・空履歴・再発/未解決/重大度・対応結果の集計・少数サンプルの扱い。
- 補足: 30日分析の対象選定は「直近30日以内に最終確認された記録」。再発観測回数自体は各記録の保存期間全体の累計で、30日内だけの回数ではないことをUIと免責文に明示。
 
## Phase ⑩ 改善優先順位と次アクション提案（2026-12-25 JST）
- `buildIncidentRecommendations` を追加。現在の診断状態と既存インシデント履歴から、P0〜P3の優先順位を固定ルールで算出。
- P0=重大状態、P1=要確認かつ再発/未解決の蓄積、P2=その他の要確認・未確認または正常復帰後の再発防止レビュー、P3=通常監視。
- 提案には理由・安全な次アクション・根拠件数を表示。自由記述のタスク内容や外部レスポンスは使用しない。
- 認証済み `/api/state` に `incidentRecommendations` を追加し、システム診断画面に優先順位リストを表示。
- 固定ルールのみ。AI呼出し、タスク自動作成/実行、設定変更、通知、外部通信、新規保存領域、追加課金はなし。
- テスト: 重大優先、再発/未解決の昇格、正常復帰後の再発レビュー、通常監視、機密自由記述を含めないこと。
- PR #41 merged as `89edce2004ce0f1320ed219a1d09d427638defc9`. Free-only verification run `51687603023` passed (tests, TypeScript, build, Wrangler dry-run, Worker/SQLite smoke). Production deployment run `51687686777` succeeded, including existing secret sync and readiness checks. Live `/api/health`=`cloud_ready`, `/api/discord/health`=`discord_ready`; production `/app.js` confirmed the prioritized recommendations panel, P0–P3 labels, next-action text, and `incidentRecommendations` binding.


## Prioritized improvement roadmap (2026-12-25 JST・実装・検証中)
- Adds a separate bounded Durable Object record `improvement-roadmap-v1`; the existing task-state schema and task records are unchanged.
- An administrator explicitly adds a currently generated diagnostic recommendation to the roadmap. The server derives the recommendation from current diagnostics and validated incident history rather than trusting client-supplied title or instructions.
- Each item stores only recommendation key, priority, title/reason/next step, status (planned/in progress/completed/deferred), optional ISO date, and timestamps. No free-text notes are accepted.
- Duplicate adds are idempotent. Maximum 100 items; capacity fails closed without pruning. Status and due-date changes require authenticated, CSRF-protected requests.
- The dashboard shows add controls, progress selectors, optional due dates, and completion timestamps. It does not create tasks, execute recommendations, send notifications, or write to Analytics/Discord/other Unity services.
- No new paid service, AI call, external write, permission or secret change.
- Pending: CI verification, review, merge, production deploy and readiness checks.


## Prioritized improvement roadmap (2026-12-25 JST・production deployed)
- PR #42 merged as `a3dd14e86e1f700bc853b6d615710abce035a056`.
- Free-only verification run `51688291772` passed: 160 tests across 28 files, TypeScript typecheck, build, Wrangler dry-run, and Worker/SQLite smoke.
- Production deployment run `51688419782` succeeded, including existing read-only Analytics check, synchronization of the two existing Worker secrets, Worker deployment, and readiness checks. Live `/api/health` returned `cloud_ready`; `/api/discord/health` returned `discord_ready`.
- Production `/app.js` confirms the Improvement Roadmap panel and `/api/roadmap` controls are served.
- Stores selected diagnostic recommendations separately under `improvement-roadmap-v1`; existing task state/schema and task records are unchanged. The server derives recommendation content from current diagnostics and validated incident history.
- Tracks priority, title/reason/next step, status (planned/in progress/completed/deferred), optional date, and completion timestamp. Duplicate adds are idempotent; 100-item cap fails closed without pruning; no free-text notes.
- Authenticated and CSRF-protected API; no task creation/execution, notifications, Analytics/Discord writes, external writes, AI calls, paid services, secret or permission changes.
- Dashboard location: reload the admin page, open **システム診断**, then use **改善ロードマップ**.

## Analyticsタスク条件付き自動解消（2027-01-01 JST）
- 自動生成Analytics確認タスク（`analytics-finding-*` かつ指示文の確認番号一致）のみ対象。手動タスク、paused／承認待ち／実行中／失敗は触らない。一括削除はしない。
- 予約確認: 開催日時経過、中止／完了、または鮮度基準内の詳細で予約率50%以上に回復したら解消。
- 実参加確認: 実参加データ取得で解消。未取得でも開催から14日の猶予経過で解消し、実参加数は未確認として記録（0人扱いしない）。
- データ鮮度確認: 完全同期かつ取得・元データ更新とも36時間以内で、鮮度findingが消えたら解消。
- 同一findingキーの重複は最新1件へ集約。30日超の同種タスクが3件以上ある場合は最新1件へ集約。
- Analytics同期成功後のタスク生成前に実行し、backlog_held判定より前に滞留を解消する。解消理由はタスク結果と監査 `task_auto_resolved` に記録。

## Unity MIX Discord連携（2027-01-01 JST）
- `/mix` コマンド: Unityサーバー内で実行すると、共有シークレット認証付きで Unity MIX（Unity-Web）の `POST /api/discord/rooms` を呼び、空の待合室を作成してルームコードと参加リンクをチャンネルへ投稿する。最初に入った人がホストになる。
- 結果投稿: Discord経由で作られた部屋が終了（FINAL）すると、Unity MIX側がグループ集計のみ（個人の回答・名前なし、メンションなし）を `DISCORD_RESULT_WEBHOOK_URL` のチャンネルへ1回だけ投稿する。
- 有効化に必要な運営設定（未実施）: ①同じ32文字以上のシークレットを Render の `DISCORD_BRIDGE_SECRET` と Worker Secret `UNITY_MIX_BRIDGE_SECRET` に設定、②結果投稿先チャンネルのWebhookを作成し Render の `DISCORD_RESULT_WEBHOOK_URL` に設定、③コマンド登録ワークフロー（`.github/workflows/register-discord-commands.yml`）の managed 一覧へ `{ name: 'mix', description: 'Unity MIXの部屋を作って招待を投稿する', type: 1 }` を追加して実行。
- シークレット未設定の間は `/mix` は「準備中」と案内し、結果投稿も行われない（fail-closed）。
