import type {z} from 'zod';
import type {DailyRecord} from './daily.js';
import type {StateData} from './model.js';
import {automationHealth} from './automation-health.js';
import {taskOverview} from './task-overview.js';

export type DiagnosticStatus='healthy'|'warning'|'critical'|'unknown';
export interface DiagnosticItem{
 key:string;name:string;status:DiagnosticStatus;summary:string;cause:string;action:string;
}
const ageHours=(value:string|null|undefined,now:Date):number|null=>{
 if(!value)return null;const time=Date.parse(value);if(!Number.isFinite(time)||time>now.getTime())return null;
 return (now.getTime()-time)/3600000;
};
/** Read-only diagnostics based exclusively on the existing saved state and Worker request context. */
export function systemDiagnostics(
 state:StateData,
 daily:z.infer<typeof DailyRecord>|null,
 aiConfigured:boolean,
 discordReady:boolean,
 now=new Date()
):{generatedAt:string;overall:DiagnosticStatus;items:DiagnosticItem[];disclaimer:string}{
 const items:DiagnosticItem[]=[];
 const add=(item:DiagnosticItem)=>items.push(item);
 add({key:'cloud',name:'Cloudflare Worker',status:'healthy',summary:'管理画面の状態取得に成功しています。',cause:'この診断画面を読み込めているため、Workerと管理用APIは応答しています。',action:'現時点で追加対応は不要です。'});
 add({key:'discord',name:'Discord連携',status:discordReady?'healthy':'warning',summary:discordReady?'Discord Interactionの必要設定が揃っています。':'Discord Interactionの準備状態を満たしていません。',cause:discordReady?'公開鍵・無料AI binding・既存の管理設定を確認できています。':'公開鍵、無料AI binding、Free確認、管理設定、HTTPS originのいずれかが不足しています。',action:discordReady?'実際のDiscordコマンド応答は別途テストしてください。':'Cloudflare Workerの既存設定とDiscord公開鍵を確認してください。秘密値をチャットや画面に貼らないでください。'});
 const a=state.analytics,analyticsAge=ageHours(a?.lastSuccessAt,now);
 if(a?.error)add({key:'analytics',name:'Unity Analytics',status:'warning',summary:'直近の読み取り処理でエラーが記録されています。',cause:'保存済みの読み取りエラーがあります。詳細コードや応答本文は表示しません。',action:'連携状況タブで読み取り専用の再取得を行い、専用キーとAnalytics側の集計APIを確認してください。'});
 else if(!a?.snapshot||analyticsAge===null)add({key:'analytics',name:'Unity Analytics',status:'unknown',summary:'実データの正常取得をまだ確認できません。',cause:'成功記録または有効な取得日時がありません。',action:'連携状況タブで読み取り専用の取得を実行してください。'});
 else if(analyticsAge>36||a.snapshot.syncStatus!=='complete')add({key:'analytics',name:'Unity Analytics',status:'warning',summary:'取得データが古いか、部分取得です。',cause:analyticsAge>36?'最終成功から36時間を超えています。':'直近スナップショットの同期状態がcompleteではありません。',action:'連携状況タブで取得日時・同期状態・取得できたイベント数を確認してください。欠損を0として扱わないでください。'});
 else add({key:'analytics',name:'Unity Analytics',status:'healthy',summary:'36時間以内の完全な読み取り記録があります。',cause:'保存済みスナップショットと成功日時に問題は検出されていません。',action:'追加対応は不要です。'});
 const g=state.github,githubAge=ageHours(g?.lastSuccessAt,now);
 if(g?.error){
  const d=g.diagnostic;
  const cause=d?.responseSource==='edge_or_proxy'?'GitHub APIではなくCloudflare等の中継層から拒否応答が返っています。':
   d?.httpReason==='token_permission'?'GitHub APIが認証情報またはリポジトリ読取権限を拒否しました。':
   d?.httpReason==='rate_limit'?'GitHub APIの通常レート制限に達しています。':
   d?.httpReason==='secondary_rate_limit'?'GitHub APIの二次レート制限に達しています。':
   d?.httpReason==='sso_required'?'GitHub組織のSSO認可が必要です。':
   d?.httpReason==='ip_restriction'?'GitHub組織のIP許可制限に該当しています。':
   d?.httpReason==='repository_access'?'対象リポジトリが見つからないか、現在の接続から参照できません。':
   d?.causeCode?'GitHubへの通信でネットワーク/TLSエラーが発生しました（'+d.causeCode+'）。':
   '保存済みの読み取りエラーがあります。応答本文や秘密情報は表示しません。';
  const action=d?.httpReason==='rate_limit'||d?.httpReason==='secondary_rate_limit'?'API制限の解除時刻を待ってから、連携状況タブで読み取り確認を実行してください。':
   d?.httpReason==='sso_required'?'GitHub側で対象組織へのSSO認可を確認してから、連携状況タブで読み取り確認を実行してください。':
   d?.responseSource==='edge_or_proxy'?'Cloudflare Access/WAF・中継プロキシの拒否履歴を確認してください。GitHub側の権限変更だけでは解消しない可能性があります。':
   '連携状況タブで読み取り確認を実行し、GitHubの接続先・専用キー・最小読取権限を確認してください。';
  add({key:'github',name:'GitHub',status:'warning',summary:'直近の読み取り処理でエラーが記録されています。',cause,action});
 }
 else if(!g?.snapshot||githubAge===null)add({key:'github',name:'GitHub',status:'unknown',summary:'GitHubの実データ取得は未確認です。',cause:'成功記録または有効な取得日時がありません。',action:'連携状況タブからGitHubの読み取り確認を実行してください。'});
 else if(githubAge>24)add({key:'github',name:'GitHub',status:'warning',summary:'GitHubの保存済み状態が24時間以上更新されていません。',cause:'最終成功から24時間を超えています。',action:'連携状況タブで読み取り確認を実行してください。'});
 else add({key:'github',name:'GitHub',status:'healthy',summary:'24時間以内の読み取り記録があります。',cause:'保存済みスナップショットと成功日時に問題は検出されていません。',action:'追加対応は不要です。'});
 const health=automationHealth(state,daily,aiConfigured,now);
 if(state.stopped)add({key:'automation',name:'定期処理・無料AI',status:'critical',summary:'緊急停止が有効です。',cause:'停止状態では新しい自動処理を開始しません。',action:'停止理由と監査ログを確認してください。意図した停止でなければ、内容を確認したうえで管理画面から手動で再開してください。'});
 else if(health.level==='attention')add({key:'automation',name:'定期処理・無料AI',status:'warning',summary:'定期処理またはAI分析に確認事項があります。',cause:health.issues.map(x=>x.message).join(' / '),action:health.issues.map(x=>x.check).join(' ' )});
 else if(health.level==='waiting')add({key:'automation',name:'定期処理・無料AI',status:'unknown',summary:'初回記録または処理完了を待っています。',cause:health.issues.map(x=>x.message).join(' / '),action:health.issues.map(x=>x.check).join(' ')});
 else add({key:'automation',name:'定期処理・無料AI',status:'healthy',summary:'保存済みの定期処理・AI記録に異常は検出されていません。',cause:'実行記録ベースの診断です。',action:'追加対応は不要です。'});
 const taskSummary=taskOverview(state,now);
 const failed=taskSummary.failed;
 const active=taskSummary.open-failed;
 const stale=taskSummary.stagnation.items.length;
 add({key:'tasks',name:'タスクキュー',status:failed||stale?'warning':'healthy',summary:'未完了 '+active+'件 / 失敗 '+failed+'件 / 停滞・要確認 '+stale+'件。',cause:failed||stale?'状態内訳: queued '+taskSummary.counts.queued+' / running '+taskSummary.counts.running+' / AI待ち '+taskSummary.counts.awaiting_inference+' / 承認待ち '+taskSummary.counts.awaiting_approval+' / blocked '+taskSummary.counts.blocked+' / paused '+taskSummary.counts.paused+' / failed '+failed+'。停滞判定は状態別の更新期限に基づきます。'+(taskSummary.oldestOpen?'最古の未完了タスクは約'+taskSummary.oldestOpen.ageHours+'時間経過。':''):'失敗・停滞の基準に該当するタスクはありません。',action:failed||stale?'タスクタブで状態別に絞り込み、対象ごとに原因を確認してください。自動再実行・一括リセットは行いません。':'追加対応は不要です。'});
 const warnings=items.filter(x=>x.status==='warning').length,critical=items.some(x=>x.status==='critical'),unknown=items.some(x=>x.status==='unknown');
 return {generatedAt:now.toISOString(),overall:critical?'critical':warnings?'warning':unknown?'unknown':'healthy',items,disclaimer:'読み取り専用の推定診断です。外部サービスへの実通信やDiscordコマンド実行、保存容量・無料枠残量の保証は行いません。異常原因を断定せず、設定変更・自動修復・通知は実行しません。'};
}
