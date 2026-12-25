# Unity Discord Integration

## 現在の構成（2026-12-26）

Unity Discordは既存の `unity-ai-agents` Cloudflare WorkerでDiscord HTTP Interactionsを処理します。Unity MIX、Unity Analytics、Supabaseの既存環境は変更しません。

- Endpoint: `POST https://unity-ai-agents.kukki519.workers.dev/api/discord/interactions`
- Discord署名: Ed25519検証、timestamp ±300秒、本文64KB上限。
- Gateway常駐接続・Message Content Intent・DM監視は使用しません。
- Discord Bot tokenはGitHub Actionsのコマンド登録に加え、スタッフ限定の運営アラートと週次レポート送信にWorker Secret `DISCORD_BOT_TOKEN` として使用します。参加者へのDMや一斉送信には使用しません。
- Workerの通常更新は同じWorker/既存Durable Object namespaceを維持し、`keep_vars: true` でDashboard設定を保持します。

## 登録済みコマンド

GitHub Actionsで31コマンドを管理・登録する構成。既存の無関係なglobal commandは保持します。

| コマンド | 内容 |
|---|---|
| `/help` | コマンド一覧 |
| `/about` | Unityの紹介 |
| `/faq` | よくある質問 |
| `/channels` | チャンネル案内 |
| `/contact` | 質問・相談先。公式フォーム・LINEへの案内 |
| `/ask question:` | UnityについてAIに質問（1人1日2回・サーバー全体20回まで） |
| `/intro` | 自己紹介テンプレート |
| `/guide` | サーバーの使い方 |
| `/rules` | コミュニティルール |
| `/ping` | 接続確認 |
| `/serverid` | サーバーIDをephemeral表示 |
| `/events` | 最新イベント一覧（Analyticsの完全・新鮮な同期データ）と公式申込リンクボタン |
| `/weekend` | 今週末（金〜日）のイベントだけを表示し、公式申込リンクへ案内 |
| `/event-channel-setup` | 運営限定。実行したチャンネルを検証し、週次告知先に設定（#イベント情報内で初回1回） |
| `/announcement-status` | 運営限定。週末自動告知のチャンネル設定・直近の実行結果を確認（閲覧専用） |
| `/start` | 初参加者向けの最初の一歩ガイド |
| `/icebreaker` | 任意参加の会話テーマをチャンネルへ投稿 |
| `/ops-help` | 運営コマンドと基本運用の案内（運営限定） |
| `/event-checklist activity:` | 活動別のイベント準備チェックリスト（運営限定・表示のみ） |
| `/event-retro` | 開催後の振り返りテンプレート表示、または申込数・実参加数・満足度の集計保存（運営限定） |
| `/event-ops-digest` | 開催日が近いイベントの未完了準備項目、振り返り比較、改善候補を確認（運営限定） |
| `/event-reminder-draft event_id:` | 保存済みイベント情報から開催前リマインドの下書きを作成（運営限定・投稿は手動） |
| `/inquiry-log category:` | 匿名の問い合わせ分類を登録（運営限定） |
| `/inquiry-queue` | 未解決問い合わせのID・分類・状態を確認（運営限定） |
| `/inquiry-update case_id: status:` | 問い合わせ状態を更新（運営限定） |
| `/event-create title: date: activity:` | イベント準備ボードを作成（運営限定） |
| `/event-board` | イベント準備進捗を確認（運営限定） |
| `/event-step event_id: step_id: status:` | 準備チェック項目を更新（運営限定） |
| `/event-metrics` | Analyticsの集計値・改善候補を確認（運営限定） |
| `/event-draft` | 告知文の下書き生成（運営限定・ephemeral表示のみ。投稿は手動） |
| `/agent-status` | AIエージェントの稼働状況（運営限定・ephemeral表示） |
| `/approval-queue` | 承認待ち一覧（運営限定・ephemeral表示・閲覧専用） |
| `/incident` | 直近の診断・障害履歴（運営限定・ephemeral表示・閲覧専用） |
| `/agent-report` | 保存済み週次運営レポート（運営限定・ephemeral表示・閲覧専用。再分析・再投稿なし） |

案内系コマンドはephemeral応答です。運営系コマンドは管理権限を確認し、閲覧専用の一覧には参加者情報やタスク本文を含めません。Unityはカフェや趣味を楽しむ普通のコミュニティであり、恋活・マッチング用途として案内しません。

## 運営ダッシュボード
- `/ops-panel` は運営権限限定のephemeral画面。概要・イベント・問い合わせ・Analytics・システムの5つの画面をDiscordボタンで切り替えます。
- ボタン操作は署名検証済みのDiscord component interactionとして処理し、画面更新時も運営権限を再確認します。画面は閲覧専用で、既存の個別コマンドによる変更操作は維持します。
- 個人情報・相談本文・メンバー一覧は表示しません。Discordのメッセージ本文・DM・presenceを読み取らず、Gatewayや追加権限も導入しません。

## 問い合わせ・イベント運営・Analytics連携
- /inquiry-log は分類（イベント・技術・意見・安全・その他）とランダム案件ID、状態、時刻だけを保存します。DiscordユーザーID、相談本文、連絡先、参加者情報は保存しません。
- /inquiry-queue は未解決案件の匿名ID・分類・状態のみ表示し、/inquiry-update で対応中・要フォロー・解決済みに更新できます。保存上限は200件です。
- 個別相談の本文受付は公式フォーム・公式LINEを利用します。Bot上の匿名案件IDと公式フォームの個人情報を結合する仕組みはありません。
- /event-create は企画名・開催日・活動種別と6つの準備項目を作成します。/event-board で最大10件の進捗を確認し、/event-step で項目状態を更新します。保存上限は80企画です。
- /event-metrics はAnalyticsの集計値（申込・参加・PV）と同期状態・改善候補を表示します。イベントID・参加者単位のデータは表示しません。値が不明な場合は未取得として扱います。
- /agent-status に未解決問い合わせ・未対応件数・進行中イベント・開催日超過の件数を追加しています。
- すべて運営権限限定・ephemeral表示です。イベント準備ボードは内部チェックリストであり、公式申込ページや参加者名簿の代替ではありません。公開投稿、DM、決済、参加確定、ロール変更は行いません。

## 週末イベントの自動告知
- 毎週月曜09:00 JST（Cloudflare cron: `0 0 * * 1` UTC）に、次の金〜日曜のイベントを確認して `#イベント情報` へ告知します。
- 初回のみ運営メンバーが `#イベント情報` 内で `/event-channel-setup` を実行します。BotはDiscord APIでGuild ID・チャンネル名・テキスト/Announcement channel種別を検証し、チャンネルIDだけをDurable Objectに保存します。Guild全チャンネル一覧を読むMANAGE_CHANNELS権限は要求しません。
- Botには対象チャンネルのView ChannelとSend Messagesが必要です。チャンネル名変更・削除・Guild不一致があれば送信を停止します。
- Analyticsの同期状態がcompleteで、観測時刻が36時間以内の場合だけ投稿します。次の週末に公開状態のイベントがなければ投稿しません。partial・古いデータ・同期失敗は必ずスキップします。
- 投稿はイベント名・日本時間の開催日時・公式サークルへのリンクボタンだけ。空席や料金を推測せず、`@everyone`・`@here`・ユーザーメンション・DMは使いません。
- Durable Objectの週単位記録とDiscord nonceで重複を抑止します。個別のイベント告知や参加者へのリマインドを勝手に投稿する機能ではありません。

## 自動運営アラート
- 毎日07:40 JSTのAnalytics定期処理後に診断アラートと自律運営プランナーを実行し、08:15 JSTにも独立したwatchdogを実行します。両方の実行で、集計診断とインシデント履歴から未登録の要対応項目を内部改善ロードマップへ冪等登録します。watchdogは当日の定期処理記録がない場合も検知し、`#bot・障害通知` にスタッフ向けの集計アラートを最大1件/日投稿します。
- 投稿先はGuild内で同名チャンネルが一つだけ存在し、`@everyone` のView Channelが明示的に拒否されている場合のみ使用します。確認できない場合は送信を停止します。
- 内容はシステム名・状態・確認手順だけで、参加者の発言、ID、申込情報、個人情報は含めません。メンションは無効化し、Discord nonceで重複投稿を防ぎます。
- 自動修復、ロール変更、参加者DM、一斉連絡、週次告知以外の公開チャンネル投稿は行いません。緊急停止状態もスタッフ向けに通知します。

## AI conciergeの制限

- `/ask` は利用者が明示的に実行した場合だけ動きます。質問は最大1000文字、回答は最大256 tokens。
- 既存のWorkers AI Free bindingと固定モデルのみ。Paid providerや有料fallbackなし。
- Durable Objectで利用者ごとにUTC日次2回、サーバー全体でUTC日次20回に制限し、interaction IDで重複処理を防止します。既存の当日カウンターは維持し、翌UTC日から新しい上限で集計します。
- 質問・回答本文は保存もログ出力もしません。保存するのは日付・回数・interaction IDのみ。
- イベント日時、料金、空席、定員、参加確定、キャンセル条件は推測しません。最新情報は `#イベント情報` と公式申込ページへ案内します。
- 予約、決済、ロール変更、DM、モデレーション、外部投稿などの操作はできません。
- 日次Analytics AI提案は別枠でUTC1日1回。Discord相談20回と合わせてAI呼出しは最大21回/日を設計上限とします（他Workerと共有するアカウント全体枠は別）。

## GitHub Actionsとデプロイ

- `.github/workflows/deploy-unity-discord-worker.yml` はWorker関連の `src/**`、Wrangler設定、依存関係の変更時、または手動実行で動きます。
- 必要なGitHub repository secrets: `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`DISCORD_BOT_TOKEN`。
- デプロイ後に `/api/health` と `/api/discord/health` を確認し、Cloudflare側のWorker設定・Discord公開鍵・AI binding・Free確認フラグが不足している場合はworkflowを失敗させます。
- デプロイ成功後に `.github/workflows/register-discord-commands.yml` が自動実行されます。
- tokenやsecret値はチャット、ソース、Issue、ログに貼り付けないでください。

## Cloudflare Workerの必須設定

Cloudflare Dashboard → Workers & Pages → `unity-ai-agents` → Settings → Variables and Secrets:

- `DISCORD_PUBLIC_KEY`: Discord Developer Portalに表示される公開鍵。Worker Secretとして設定。
- `UNITY_ADMIN_TOKEN`: 32文字以上のランダム値。Worker Secretとして設定。
- `UNITY_PUBLIC_ORIGIN`: `https://unity-ai-agents.kukki519.workers.dev`（末尾スラッシュなし）。
- `UNITY_FREE_CLOUD_CONFIRMED`: CloudflareアカウントがWorkers Freeであることを確認した場合のみ `true`。
- `DISCORD_BOT_TOKEN`: 運営限定アラート・週次レポート・週末イベント告知に使うBot token。未設定ならDiscord通知は送信されません。値はチャットやGitHubへ貼らず、Cloudflare Secretに設定してください。

Wrangler設定のWorkers AI bindingとSQLite Durable Object bindingも必要です。Free契約を確認できない場合はAI機能・定期処理を有効化しないでください。Paidへの自動切替や有料fallbackはありません。

## 初回設定と確認

1. Discord Developer PortalのGeneral InformationからPublic Keyを取得し、Cloudflare Worker Secret `DISCORD_PUBLIC_KEY` に設定。
2. Discord Developer Portal → General Information → Interactions Endpoint URLに上記Endpointを登録。Discordの検証リクエストが成功することを確認。
3. GitHub Actionsのrepository secretsにBot tokenとCloudflare deploy credentialsを設定（値はチャットに貼らない）。
4. Actionsのデプロイworkflowが成功し、Worker readiness checkが通ることを確認。
5. Discordで `/help`、`/ping`、`/events`、`/weekend` を試す。
6. 運営メンバーが `#イベント情報` 内で `/event-channel-setup` を1回実行し、ephemeralの設定完了を確認する。
7. AI回答は実機確認が済むまで未検証扱い。

## Welcome、ロール、プライバシー

Discord HTTP Interactionsではメンバー参加イベントを受け取れません。自動歓迎メッセージや参加時ロール付与は未実装で、Discord標準のCommunity Onboardingを利用します。Gatewayを追加する場合は、別途コスト・権限・個人情報の扱いをレビューします。

- メッセージ本文、DM、presenceを読み取りません。
- 参加者の個人情報やセンシティブ情報をAIへ送信しません。
- 無断DM、勧誘・営業、嫌がらせを推奨しません。
- 既存Unity MIX/Analytics/Supabaseのデータや権限を変更しません。
