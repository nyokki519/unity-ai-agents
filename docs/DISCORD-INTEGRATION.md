# Unity Discord Integration

## 現在の構成（2026-12-24）

Unity Discordは既存の `unity-ai-agents` Cloudflare WorkerでDiscord HTTP Interactionsを処理します。Unity MIX、Unity Analytics、Supabaseの既存環境は変更しません。

- Endpoint: `POST https://unity-ai-agents.kukki519.workers.dev/api/discord/interactions`
- Discord署名: Ed25519検証、timestamp ±300秒、本文64KB上限。
- Gateway常駐接続・Message Content Intent・DM監視は使用しません。
- Discord Bot tokenはコマンド登録時のみGitHub Actions Secretから使用し、Workerへ渡しません。
- Workerの通常更新は同じWorker/既存Durable Object namespaceを維持し、`keep_vars: true` でDashboard設定を保持します。

## 登録済みコマンド

GitHub Actionsで管理するコマンドは14個。無関係なglobal commandは保持します。

| コマンド | 内容 |
|---|---|
| `/help` | コマンド一覧 |
| `/about` | Unityの紹介 |
| `/faq` | よくある質問 |
| `/channels` | チャンネル案内 |
| `/contact` | 質問・相談先 |
| `/ask question:` | UnityについてAIに質問（1人1日2回・サーバー全体20回まで） |
| `/agent-status` | AIエージェントの稼働状況（管理権限が必要） |
| `/intro` | 自己紹介テンプレート |
| `/guide` | サーバーの使い方 |
| `/rules` | コミュニティルール |
| `/ping` | 接続確認 |
| `/serverid` | サーバーIDをephemeral表示 |
| `/analytics` | Unity Analyticsの集計値をephemeral表示（管理権限が必要） |
| `/events` | 公開中の開催予定と公式申込先をephemeral表示 |

案内系コマンドはephemeral応答です。Unityはカフェや趣味を楽しむ普通のコミュニティであり、恋活・マッチング用途として案内しません。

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

Wrangler設定のWorkers AI bindingとSQLite Durable Object bindingも必要です。Free契約を確認できない場合はAI機能・定期処理を有効化しないでください。Paidへの自動切替や有料fallbackはありません。

## 初回設定と確認

1. Discord Developer PortalのGeneral InformationからPublic Keyを取得し、Cloudflare Worker Secret `DISCORD_PUBLIC_KEY` に設定。
2. Discord Developer Portal → General Information → Interactions Endpoint URLに上記Endpointを登録。Discordの検証リクエストが成功することを確認。
3. GitHub Actionsのrepository secretsにBot tokenとCloudflare deploy credentialsを設定（値はチャットに貼らない）。
4. Actionsのデプロイworkflowが成功し、Worker readiness checkが通ることを確認。
5. Discordで `/help`、`/ping`、`/ask question: Unityではどんな活動ができる？` を試す。AI回答は実機確認が済むまで未検証扱い。

## Welcome、ロール、プライバシー

Discord HTTP Interactionsではメンバー参加イベントを受け取れません。自動歓迎メッセージや参加時ロール付与は未実装で、Discord標準のCommunity Onboardingを利用します。Gatewayを追加する場合は、別途コスト・権限・個人情報の扱いをレビューします。

- メッセージ本文、DM、presenceを読み取りません。
- 参加者の個人情報やセンシティブ情報をAIへ送信しません。
- 無断DM、勧誘・営業、嫌がらせを推奨しません。
- 既存Unity MIX/Analytics/Supabaseのデータや権限を変更しません。


## Analytics連携コマンド

管理画面の「連携状況」にもDiscordカードを追加し、Workerの準備状態を手動確認できます。コマンド一覧とHTTP Interactionsの制約を同じ画面で確認できます。health checkは設定の読み取りのみで、Discordへの投稿・設定変更は行いません。

`/analytics` は既存のAnalytics読み取りスナップショットをCloudflare Worker内から参照し、管理権限を持つUnityサーバーメンバーにだけephemeralで集計を返します。新しい外部API呼び出しやDB書き込みは行いません。

- 開催回数・終了/今後の開催回数、申込、実参加、PV、観測時刻、元データ更新時刻、最終成功取得時刻を表示。
- 申込と実参加は別指標として表示し、既知件数/対象開催数を併記。欠損は0として補完しません。
- 個人名、イベント名、参加者情報、イベントIDはDiscordへ出しません。
- 古い値は前回成功値として表示し、同期エラー時は要再確認と明示。
- データが未取得なら、未同期であることを案内。推測値は表示しません。


## Discord利用状況の匿名集計

Workerは署名検証済みのUnityサーバー内での既知のスラッシュコマンド呼び出し名だけを、Unity Analyticsの集計APIへ非同期送信します（権限拒否や処理失敗も呼び出し回数に含みます）。送信先は `POST /api/agent/discord-usage`。Discord応答を遅らせず、送信失敗もコマンド応答へ影響しません。

- 保存するのはJST日付・コマンド名・日次回数のみ。interaction ID、メンバーID、ユーザー名、チャンネルID、本文、イベントIDはアプリケーションのペイロードに含めず、DBへ保存しません。IPアドレスはペイロードに含めずDBへ永続化しませんが、通信時の接続メタデータはホスティング事業者側で処理される場合があります。
- Unity guild/applicationの署名検証後に限り、許可リストのコマンド名を送信します。
- Cloudflare Worker Secret `UNITY_ANALYTICS_WRITE_TOKEN` とVercel `DISCORD_USAGE_WRITE_TOKEN` は同じランダム32文字以上の値を設定します。既存の読み取りトークンとは分離します。
- Analytics側の追加SQL migration `021_discord_command_usage.sql` 適用と両環境変数の設定が完了するまでは、集計送信は有効になりません。
- コマンド回数は利用者数・ユニーク利用者数・イベント閲覧・申込・実参加を意味しません。特に `/events` はコマンド呼び出し回数です。

## 公開イベント連携

`/events` は Unity Analytics の公開読み取り専用エンドポイント `/api/public/registration-events` を参照します。公開済みの今後の開催予定だけを最大5件表示し、日時は Asia/Tokyo で整形します。公式申込URLは Tunagate のイベントURL形式を検証できた場合だけ表示し、URL未掲載時はリンクを推測しません。

- 表示対象は公開済みイベントのみ。非公開イベントや参加者・申込者情報は取得・表示しません。
- 取得はコマンド実行時のみ。追加のAI呼び出し、DB書き込み、定期処理、Discordチャンネル投稿はありません。
- 応答は実行者だけに見えるephemeral形式です。参加申込・空席・定員・参加確定はリンク先の公式案内を正とします。
- 公開APIは5秒でタイムアウトし、リダイレクトを追跡しません。応答は最大10件を検証してから表示上位5件に絞ります。公開API障害時はエラー案内に切り替え、古い予定や推測値を表示しません。


## 管理画面の公開イベント一覧

「連携状況」>「Discord」カードから、Unity Analyticsの公開登録イベントAPIをオンデマンドで読み取り、開催予定・日本時間・カテゴリ・公開エリア・検証済み公式申込リンクを確認できます。Workerの同一オリジン `GET /api/public/events` が公開APIを読み取り、表示用の許可リスト項目だけを返します。

- 管理画面の操作時のみ取得し、定期ポーリング・DB保存・Discord投稿は行いません。
- 内部イベントID、参加者情報、申込数、非公開イベントは返しません。
- 公式申込URLはTunagateの正規イベントURL形式だけを表示します。
- Analyticsの最終取得時刻と同期状態もDiscordカード内に表示します。申込・実参加・PVは引き続き別指標です。
- Discord health checkはWorker設定の準備状態であり、実サーバーへのコマンド登録や応答成功を保証しません。
