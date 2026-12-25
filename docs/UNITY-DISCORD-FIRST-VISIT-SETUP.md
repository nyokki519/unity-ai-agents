# Unity Discord first-visit setup

## Published starter posts

The `publish-unity-first-visit-guides.yml` workflow posts a starter guide to `#はじめに` and the seven community rules to `#ルール・ガイド` only when the channel has no latest message. It never reads message history, edits, deletes, or pins existing messages. If a channel already has a latest message, it is skipped.

## Weekly event discovery and announcement

- The bot posts the next Friday–Sunday events to `#イベント情報` every Monday at 09:00 JST, but only when the latest Analytics snapshot is complete and no older than 36 hours.
- A manager must run `/event-channel-setup` once while inside `#イベント情報`. The bot verifies the exact channel and guild before saving its ID. It does not require Manage Channels.
- The bot needs View Channel and Send Messages in `#イベント情報`. If there are no open/scheduled weekend events, or data is stale/partial, it posts nothing.
- Members can use `/events` for upcoming events or `/weekend` for the current weekend. Both show a one-tap official circle link. Registration, prices, availability, cancellations and attendance remain on the official Tunagate page.
- No mass mentions, role mentions, DMs, or participant-level data are used.

## Recommended native Discord Onboarding

Keep the existing HTTP Interactions bot. Do not enable Gateway or privileged intents for welcome messages. Configure Discord's built-in Community Onboarding in the server settings.

### Default channels

Select these seven channels as the initial channels shown to new members:

- #はじめに
- #ルール・ガイド
- #お知らせ
- #自己紹介
- #質問・お問い合わせ
- #雑談
- #イベント情報

Keep self-introduction optional. Do not require a public post to access the rest of the server.

### Optional interest question

Question: **Unityで気になる活動は？**

Allow multiple selections and make the question optional.

- カフェ → カフェ role; #カフェ・グルメ
- ボードゲーム → ボードゲーム role; #ボードゲーム
- ダーツ → ダーツ role; #ダーツ
- 読書 → 読書 role; #読書会
- ラテアート → ラテアート role; #ラテアート
- フットサル → フットサル role; #フットサル
- まだ決めていない → no role

### Optional event-notification question

Question: **Unityのイベント情報を受け取りますか？**

- 受け取る → イベント通知 role
- 今は受け取らない → no role

Make the question optional and explain that the role can be changed later. Never add the notification role by default.

## Permission and role safety

- Existing interest and notification roles have no permissions (`0`). Keep them that way.
- Do not assign 運営 or モデレーター to anyone automatically.
- STAFF category is private to 運営 and モデレーター; keep it private.
- Bot currently lacks Manage Messages; therefore it cannot pin or moderate messages. Do not grant that permission just for onboarding.
- Bot role and interest roles currently report the same numeric position in Discord's role list. Do not implement custom bot-managed role assignment until hierarchy is explicitly verified.
- No automatic DMs, public personal-data requirements, member profiling, or inferred interest roles.

## Acceptance checks

- New members can see the seven default channels.
- New members can skip both questions and still participate.
- Interest selections map only to the corresponding zero-permission interest roles.
- Event notifications are opt-in and removable.
- Staff-only channels remain invisible to ordinary members.
- Existing commands `/help`, `/intro`, `/guide`, `/rules`, `/ping`, and `/serverid` continue to work.
