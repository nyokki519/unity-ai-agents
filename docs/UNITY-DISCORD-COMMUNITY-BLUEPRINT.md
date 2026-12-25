# Unity Discord Community Blueprint

Status: proposal / implementation baseline  
Scope: Unity's existing Discord server and `unity-ai-agents` integration  
Principle: official Discord community features first; custom automation only where it adds clear value.

## 1. Community purpose and tone

Unity is a casual cafe/community circle, not a dating or matchmaking server. The promise is "一生ものの仲間と成長する。" Keep the atmosphere welcoming, low-pressure, friendly to first-timers and solo participants, and centered on long-lasting connections. Avoid salesy/self-help framing and avoid making every interaction feel like an obligation.

Primary activities: cafe meetups,交流会, board games, darts, reading groups, latte art, futsal, and special seasonal events. Audience is primarily people in their 20s.

## 2. Target member journey

1. Discover the invite and preview the purpose.
2. Join and see a concise welcome / rules / how-to-start path.
3. Complete Discord Community Onboarding by selecting interests and optional notification roles.
4. Find the correct activity channels without seeing an overwhelming channel list.
5. Introduce themselves if comfortable; never require public disclosure of personal details.
6. Join an event using the official event/application route; Discord is not the source of truth for bookings or attendance.
7. Continue conversations and discover future activities at their own pace.

No forced DM, public personal-data collection, or automatic role inference.

## 3. Server layout proposal

Keep the first visible channel list small and useful. Add channels only when there is a real recurring use case.

### START HERE
- #はじめに — welcome, purpose, navigation links; read-only for members.
- #ルール・ガイド — concise conduct, privacy, event and moderation rules; read-only.
- #お知らせ — official announcements; read-only.
- #自己紹介 — optional introductions with a pinned template; members can post.
- #質問・お問い合わせ — member questions and support route.

### COMMUNITY
- #雑談 — everyday conversation.
- #カフェ・グルメ — cafes, food, recommendations.
- #趣味・おすすめ — hobbies and recommendations.
- #写真・思い出 — optional event photos; explicit consent and no reposting without permission.

### ACTIVITIES
- #イベント情報 — official event announcements and links.
- #参加者交流 — event-related conversation; avoid publishing private attendee data.
- #ボードゲーム
- #ダーツ
- #読書会
- #ラテアート
- #フットサル

Activity channels may be hidden from default view and revealed by onboarding selections. Do not create every activity channel until it has an owner and expected recurring activity.

### VOICE
- 🔊 交流ラウンジ
- 🔊 作業・ゆる雑談
- 🔊 イベント当日

### STAFF (private)
- #運営連絡
- #モデレーション記録
- #イベント準備
- #bot・障害通知

Use Forum channels or Announcement channels only after Community is enabled and there is a clear operational need. Server Templates do not transfer all Community-specific channel types.

## 4. Role model

Keep roles simple and least-privilege. Proposed roles:
- 運営 — trusted staff only; explicit permissions.
- モデレーター — moderation permissions only, no Administrator by default.
- メンバー — normal member role, no elevated permissions.
- Interests (self-selected): カフェ, ボードゲーム, ダーツ, 読書, ラテアート, フットサル.
- Notification opt-ins: イベント通知, 運営からのお知らせ (only if genuinely needed).

Interest roles must not grant permissions. Notification roles are opt-in and easy to remove. Never use role colors/hierarchy as a substitute for permissions review. Keep the bot role below staff roles and above only the roles it must manage.

## 5. Community Onboarding

Use Discord's native Server Settings > Enable Community > Onboarding / Channels & Roles.

Recommended question sequence:
1. "Unityで気になる活動は？" — allow multiple optional choices; map to activity channels/interest roles.
2. "イベントのお知らせは受け取りたい？" — opt-in notification role, with a clear no-notifications choice.
3. "Discordの使い方で知りたいことは？" — optional guide channel / beginner help route.

Do not ask age, gender, address, employer, relationship status, health, or other sensitive information. Do not require a self-introduction to unlock the server.

Onboarding configuration must meet the current Discord UI requirements at setup time. Discord's Japanese FAQ currently states at least 7 default channels, with at least 5 allowing @everyone to view and send messages. Verify the current UI because Discord can change these thresholds. Keep the default channels genuinely useful; do not expose staff-only channels.

## 6. Rules and safety baseline

- Respect members; no harassment, discrimination, unwanted solicitation, or pressure to attend.
- Unity is a casual community, not a dating/matching service or sales channel.
- No unsolicited DMs, recruiting, affiliate links, or repeated promotion.
- Do not share another person's name, face, contact details, or photos outside the server without consent.
- Event registration, payment, cancellation and attendance follow the official Unity event/LINE instructions, not informal Discord messages.
- Report concerns to staff privately; do not publicly pile on.
- Moderation should be consistent, documented, proportionate, and appealable.

Enable Discord AutoMod / spam and raid protections conservatively. Test false positives. Staff should have a private incident log with limited access and a retention policy. Never expose private reports in public channels.

## 7. Existing bot and technical architecture

Current production worker:
- Cloudflare Worker: `unity-ai-agents`
- Existing HTTP endpoint: `POST /api/discord/interactions`
- Existing handler validates Ed25519 signatures, timestamp skew, and request size.
- Current commands: `/ping`, `/intro`, `/guide`.
- Current `/intro` and `/guide` replies are ephemeral.
- Existing Durable Object console, scheduled jobs, AI bindings, and admin routes must remain isolated and unchanged unless specifically reviewed.

### Important Discord delivery constraint

Discord delivers application interactions either through a Gateway WebSocket connection or through an HTTP Interactions Endpoint; these are mutually exclusive for an application. The current app is configured for HTTP interactions. HTTP interactions alone do not deliver guild member join/leave events.

A custom join-event bot therefore requires a deliberate architecture change:
- Option A (preferred initial rollout): keep HTTP interactions; use native Community welcome/onboarding/system messages for joins and self-service channel/role selection. This avoids a permanently connected bot and preserves the working endpoint.
- Option B (later, only if justified): migrate the same application to Gateway delivery, implement a reliable long-running Gateway client with reconnect/resume/heartbeat/session handling, enable only required intents (likely GUILDS and GUILD_MEMBERS), and move interaction handling to Gateway. This requires a Bot token as a runtime secret and a hosting/cost/reliability decision. Do not run both delivery modes for the same app.
- Do not enable MESSAGE_CONTENT or GUILD_PRESENCES unless a specific reviewed feature requires them.
- Cloudflare Durable Objects can maintain outbound WebSockets, but outbound connections do not use WebSocket hibernation and can keep the object active / billable. Prove the free-tier cost and reconnect behavior before choosing this path.
- Do not assume a free Render service is suitable for a continuously connected Gateway process.

## 8. Bot feature roadmap

### Phase A — foundation (keep current HTTP endpoint)
- Keep and test /ping, /intro, /guide.
- Add a polished /help command and command descriptions.
- Add interaction ID deduplication before any future side effect.
- Add structured logs with secrets and member content redacted.
- Add graceful, useful ephemeral error responses and unknown-command handling.
- Build a documented channel/role configuration manifest, but do not mutate the server until IDs and permissions are verified.

### Phase B — member experience
- Native welcome / onboarding / rules / interest roles.
- `/start` first-visit guide with optional, low-pressure next steps.
- `/icebreaker` user-invoked public conversation prompt; no scheduled posting or forced participation.
- Add /events as read-only cards only after a trusted, read-only Unity event data source is verified.
- Add /activity or /interests only if native onboarding cannot meet the requirement.
- Add event reminder opt-ins only with explicit consent and unsubscribe controls.

### Phase C — community engagement
- `/icebreaker` is available only when a member explicitly invokes it; prompts are optional and never scheduled automatically.
- Lightweight polls and other icebreakers with rate limits and opt-out.
- Board-game / cafe / reading group prompts.
- Scheduled community prompts only after timezone, frequency, and opt-out behavior are tested.
- No timer pressure or forced participation.

### Phase D — organizer workflows
- `/ops-help` documents organizer-only commands and operating boundaries.
- `/event-checklist activity:` provides an ephemeral, activity-specific preparation checklist for cafe, board games, darts, reading, latte art, futsal, exchange meetups, and seasonal events.
- Checklists are read-only guidance; no event publication, booking, payment, role change, DM, or participant-data collection.
- Future inquiry triage and event publication workflows require a reviewed data source, retention policy, permission checks, and explicit human confirmation.

### Phase E — Unity integrations
- Link Unity member identity only through opt-in, short-lived, single-use linking codes.
- Never assume Discord ID equals Unity member ID.
- Unity MIX deep links only after confirming stable public URLs and safe room creation semantics.
- Analytics only from aggregated, consented, minimized activity; do not collect raw message content or infer personal attributes.

### Phase F — custom Gateway (optional)
- Only if native Discord features are insufficient.
- Document the exact reason, required events/intents, hosting, uptime, free quota, cost ceiling, secret storage, and failure mode.
- Implement member join/leave events idempotently, retry-safe, and scoped to the configured guild ID.
- Welcome message must be posted once; no automatic unsolicited DM.
- Any role assignment must use explicit self-selection or a narrowly defined policy; no inferred traits.
- Provide health monitoring, reconnect/resume, rate-limit handling, and a kill switch.

## 9. Security and operational requirements

- Never commit Bot tokens, public keys, or secrets. Never ask the user to paste secrets into ChatGPT.
- Bot permissions: least privilege; never Administrator by default.
- Verify role hierarchy and channel overwrites before any write.
- Use guild allowlists and fixed channel/role IDs from reviewed config, not user-supplied arbitrary IDs.
- Validate interaction signatures and timestamps for HTTP mode.
- For side effects: interaction ID idempotency, permission checks, rate limits, audit trail, dry-run, and explicit kill switch.
- No bulk DMs, scraping, member profiling, mass role grants, mass deletion, or automatic bans.
- Do not change Unity MIX, Unity Analytics, Supabase schema/data, or unrelated Worker routes.
- Avoid new paid services and new databases. If a proposal can incur charges, stop and present the estimate and approval point.
- Never report a deployment or live behavior as complete until production deployment and a real Discord test are confirmed.

## 10. Acceptance criteria

- Existing /ping, /intro, /guide continue to work.
- Existing Worker routes, Durable Object behavior, cron, AI bindings, and authentication tests remain green.
- Onboarding choices reveal only intended channels and non-privileged roles.
- Default channels and staff-only channels have correct permissions.
- No role can escalate privileges or bypass staff boundaries.
- No forced DM or sensitive data collection.
- New commands have schema, permission, replay/idempotency, rate-limit, error, and tests as appropriate.
- Every external write has dry-run evidence and a reversible plan.
- CI, typecheck, tests, build, Cloudflare dry-run, and smoke tests pass.
- Production deployment and real Discord test are separately verified.
