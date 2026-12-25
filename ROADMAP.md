# Roadmap

|Phase|実装/検証|状態・外部設定待ち|
|---|---|---|
|0|公式無料条件・Codex契約利用・安全な初期値|検証済み。公開/課金設定は変更なし|
|1|TypeScript司令塔、queue/依存、JSON保存、6役、手動引継ぎ、権限制御、ローカルUI、CLI|実装済み。独立public repoへpush済み|
|2|自律scheduler、停滞検知、稼働集計、Webhook署名|日次readonly設定済み。無料フラグ有効、手動実run成功。cron初回起動は予定待ち|
|3|GitHub読み取り、Issues依頼、CI失敗、重複防止|固定repoの読み取り・一覧/タスク化を実装。実API/Actions読取り成功。Issueからの指示受付は未実装|
|4|複数視点の議論、反論/根拠/未検証の評価|手動promptと出力schemaのみ。実モデルは未接続|
|5|外部アプリ連携|Analytics集計読取り・根拠付き候補・内部確認タスクを実装。他サービスは契約/未接続モックのみ|
|6|承認されたlevel2実行器、内部通知、重要操作の承認UI|期限/単回primitiveのみ実装。実行器は未実装|
|7|iPhone遠隔操作、TLS、公開ホスティング、永続化|Workers Free＋SQLite DO/認証で公開済み。利用者ログイン/Analytics取得成功。新機能はローカルworkerd/スマホ幅で検証|
|8|過去施策・実行効果の評価、最適化提案|ローカル成功率/再試行/時間の集計のみ|

## 継続改善の優先順
1. 運用上の見落としを減らす：停止・エラー・データ鮮度・保留から次の確認を提示（実装済み）。
2. 確認タスクの結果記録を改善：検証根拠・未確認事項・次回確認を扱いやすくし、施策の成果と作業完了を区別する。
3. データの分類と比較：同一定義/イベント群/既知母数による前回比較は実装。運用に合う細分類は後回し。
4. 日次Analytics取得/内部判定をWorkers Cronで実装済み。報告の外部送付は未実装。無料枠、停止、重複、認証を維持する。

当repoの通常改善は包括承認済み。履歴とテストを再利用し、小さく検証・反映する。追加課金、他の既存Unityシステム変更、対外送信、権限変更、削除は別途承認対象。AI推論の無人自動化は利用条件と契約の裏付けがなければ追加しない。

## 無人AIの次段階
2026-10-21にCloudflare公式Workers AI pricingを確認し、Freeの1日10,000 Neurons/超過時停止と一部モデルのPaid限定を確認。未接続・推論未実行。固定したFree対応モデル、入力を非個人の集計に限定、1日回数/出力上限、JSON検証、結果を未検証として記録、停止fenceを先に実装する。自動課金への切替・有料fallbackは不可。外部操作やコードの自動公開は別の承認境界に残す。

## 日次AIの実装到達点
固定Workers AIモデルで全体集計の改善案を生成し、JSON検証後に未検証レポートとして表示する機能を追加。模擬モデル/workerdと実プロバイダの確認は分ける。個別指示の自由なAI実行や自己コード改修、外部操作の自動実行は対象外。

## 2026-10-22の到達点
主要数値と詳細を分けたスマホ表示、最大90日の永続運用記録、月選択/Markdown保存付き月次運用レポートを実装。次は実際の日次AI結果と蓄積した運用記録で品質を確認する。実AIの成功は未確認。売上/満足度など未接続の業務指標を推測して補わない。


## Unity Autonomous AI v2 (2026-12-25)

`docs/AUTONOMY_V2.md` defines the staged target architecture and the first safe implementation milestone. The first milestone is deliberately disabled by default and adds only a bounded deterministic control plane: no new AI calls, no new cron, no external writes, no automatic task execution, and no production deployment. Implement it in a separate code PR after reviewing current code and preserving the existing free-only policy and stop/approval boundaries.


## 2026-12-25 自律運転制御基盤の実装着手

`feat/autonomy-control-plane` で、versioned `autonomy-v1` 状態、disabled-by-default モード、期限付き実行リース、緊急停止フェンス、認証済み手動プレビューAPI、管理画面タブを実装。現段階は手動の読み取り専用プレビューのみ。AI推論・定期スケジュール追加・タスク自動作成/実行・外部書き込み・デプロイは未実装。


## 2026-12-25 自律運転 plan モードの内部タスク生成

`feat/autonomy-plan-task-generation` で、手動サイクルの `plan` モードが保存済み診断のwarning/criticalから最大3件の内部レビュータスクを日次冪等キーで登録するよう拡張。タスク作成は緊急停止カウンターを同一StateStore transaction内で検証し、タスクの自動実行・AI推論・外部通信・定期スケジュールは追加しない。CI検証はPRで実施予定。


## 2026-12-25 定期 observe サイクル

既存の日次Worker Cron（40 22 UTC）を再利用し、既存の日次処理成功後に自律 observe サイクルを呼び出す。observe モードのみリースを取得し、disabled / plan はスキップ。診断候補を最大3件記録するだけで、タスク生成・実行、追加AI推論、追加Cron、外部書き込みは行わない。PRで検証中。
