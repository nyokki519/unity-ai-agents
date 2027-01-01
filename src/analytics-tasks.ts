import {marketingContext} from './marketing-context.js';
import {analyticsGuidance,formatGuidance} from './analytics-guidance.js';
import {Engine} from './engine.js';
import type {StateStore} from './state-store.js';
import type {StateData,TaskData} from './model.js';
import {syncAnalytics} from './analytics.js';
const requestKey=(key:string)=>'analytics-finding-'+key;
const DAY=86400000,HOUR=3600000;
/** Attendance findings get a grace period for operators to enter actuals. */
export const ATTENDANCE_GRACE_DAYS=14;
const AUTO_KEY=/^analytics-finding-([a-f0-9]{64})$/;
const OPEN_AUTO_STATUSES=new Set(['queued','awaiting_inference','blocked']);
type Kind='source_quality'|'booking_gap'|'attendance_gap';
const TITLE_KIND:Record<string,Kind>={'Analyticsデータの完全性・鮮度を確認':'source_quality','開催間近の予約状況を確認':'booking_gap','開催有無・実参加データを確認':'attendance_gap'};
function autoTaskInfo(state:StateData,task:TaskData):{kind:Kind,startsAt:number|null}|null{
 const match=AUTO_KEY.exec(task.idempotencyKey);
 if(!match||!OPEN_AUTO_STATUSES.has(task.status))return null;
 // Only tasks this module created: exact prefix and the finding key echoed in the instruction.
 if(!task.instruction.startsWith('Analytics確認: ')||!task.instruction.includes(`確認番号: ${match[1]}`))return null;
 const finding=state.analytics?.snapshot?.findings.find(f=>f.key===match[1]);
 const title=task.instruction.slice('Analytics確認: '.length).split('\n')[0]!;
 const kind=finding?.kind??TITLE_KIND[title];
 if(!kind)return null;
 const parsed=/開催予定日時: (\S+)/.exec(task.instruction)?.[1];
 const startsAt=finding?.startsAt?Date.parse(finding.startsAt):parsed?Date.parse(parsed):null;
 return {kind,startsAt:startsAt!==null&&Number.isFinite(startsAt)?startsAt:null};
}
function snapshotFresh(state:StateData,now:number){
 const snap=state.analytics?.snapshot;
 if(!snap||state.analytics?.error||snap.syncStatus!=='complete')return false;
 const observed=Date.parse(snap.observedAt),updated=snap.sourceUpdatedAt?Date.parse(snap.sourceUpdatedAt):NaN;
 return Number.isFinite(observed)&&Number.isFinite(updated)&&now-observed<=36*HOUR&&now-updated<=36*HOUR;
}
function matchingDetails(state:StateData,startsAt:number|null){
 if(startsAt===null)return [];
 return (state.analytics?.snapshot?.eventDetails??[]).filter(e=>Date.parse(e.startsAt)===startsAt);
}
function resolutionReason(state:StateData,info:{kind:Kind,startsAt:number|null},now:number):string|null{
 const details=matchingDetails(state,info.startsAt);
 if(info.kind==='booking_gap'){
  if(info.startsAt!==null&&info.startsAt<=now)return 'booking_event_passed';
  if(details.length&&details.every(e=>e.status==='cancelled'||e.status==='completed'))return 'booking_event_closed';
  if(snapshotFresh(state,now)&&details.length&&details.every(e=>e.capacity!==null&&e.capacity>0&&e.bookingsActive!==null&&e.bookingsActive/e.capacity>=0.5))return 'booking_recovered';
 }
 if(info.kind==='attendance_gap'){
  if(snapshotFresh(state,now)&&details.length&&details.every(e=>e.attended!==null||e.status==='cancelled'))return 'attendance_recorded';
  if(info.startsAt!==null&&now-info.startsAt>=ATTENDANCE_GRACE_DAYS*DAY)return 'attendance_grace_expired';
 }
 if(info.kind==='source_quality'&&snapshotFresh(state,now)&&!state.analytics!.snapshot!.findings.some(f=>f.kind==='source_quality'))return 'source_fresh';
 return null;
}
const REASON_TEXT:Record<string,string>={booking_event_passed:'開催日時を過ぎたため、予約確認タスクは期限切れとして自動解消しました。',booking_event_closed:'イベントが中止／完了状態のため自動解消しました。',booking_recovered:'予約率が確認基準（50%）以上に回復したため自動解消しました。',attendance_recorded:'実参加データが取得できたため自動解消しました。',attendance_grace_expired:`開催から${ATTENDANCE_GRACE_DAYS}日の猶予を過ぎたため自動解消しました。実参加数は未確認のままです。`,source_fresh:'Analyticsデータが完全同期・鮮度基準内に戻ったため自動解消しました。',aggregated_duplicate:'同じ確認の新しいタスクへ集約して自動解消しました。',aggregated_old:'古い同種タスクを最新の1件へ集約して自動解消しました。'};
function resolveTask(task:TaskData,reason:string,now:number,keptId?:string){
 const at=new Date(now).toISOString();
 const pending=task.steps.filter(s=>s.status==='pending');
 pending.forEach((step,i)=>{step.status='done';if(i===0)step.result={summary:REASON_TEXT[reason]??'条件を満たしたため自動解消しました。',evidence:[`auto_resolution:${reason}`,...keptId?[`集約先タスク: ${keptId}`]:[]],objections:[],unverified:reason==='attendance_grace_expired'?['実参加数は未確認です。0人とは扱っていません。']:[]};});
 task.status='succeeded';task.handoff=null;task.error=null;task.lease=null;task.leaseUntil=null;task.retryAt=null;task.updatedAt=at;
}
/**
 * Conditional auto-resolution for module-created Analytics tasks only.
 * Manual tasks, paused/approval/running/failed tasks are never touched.
 * Returns the number resolved. Mutates state inside the caller's transaction.
 */
export function autoResolveAnalyticsTasks(state:StateData,now=Date.now()):number{
 if(state.stopped)return 0;
 const candidates=state.tasks.map(task=>({task,info:autoTaskInfo(state,task)})).filter((c):c is {task:TaskData,info:{kind:Kind,startsAt:number|null}}=>c.info!==null);
 let resolved=0;
 const remaining:typeof candidates=[];
 for(const c of candidates){
  const reason=resolutionReason(state,c.info,now);
  if(reason){resolveTask(c.task,reason,now);resolved++;}
  else remaining.push(c);
 }
 // Aggregate exact duplicates (same finding key), keeping the newest. Same start time alone is not a duplicate.
 const groups=new Map<string,typeof remaining>();
 for(const c of remaining){
  const key=c.task.idempotencyKey;
  groups.set(key,[...(groups.get(key)??[]),c]);
 }
 const afterDuplicates:typeof remaining=[];
 for(const group of groups.values()){
  if(group.length<2){afterDuplicates.push(...group);continue;}
  const sorted=[...group].sort((a,b)=>Date.parse(b.task.createdAt)-Date.parse(a.task.createdAt));
  afterDuplicates.push(sorted[0]!);
  for(const c of sorted.slice(1)){resolveTask(c.task,'aggregated_duplicate',now,sorted[0]!.task.id);resolved++;}
 }
 // Aggregate stale clusters: 3+ same-kind auto tasks older than 30 days keep only the newest.
 const staleByKind=new Map<Kind,typeof afterDuplicates>();
 for(const c of afterDuplicates)if(now-Date.parse(c.task.createdAt)>=30*DAY)staleByKind.set(c.info.kind,[...(staleByKind.get(c.info.kind)??[]),c]);
 for(const group of staleByKind.values()){
  if(group.length<3)continue;
  const sorted=[...group].sort((a,b)=>Date.parse(b.task.createdAt)-Date.parse(a.task.createdAt));
  for(const c of sorted.slice(1)){resolveTask(c.task,'aggregated_old',now,sorted[0]!.task.id);resolved++;}
 }
 if(resolved&&state.audit.length<1000)state.audit.push({at:new Date(now).toISOString(),event:'task_auto_resolved',code:`count:${resolved}`});
 return resolved;
}
/** At most one bounded task batch per successful snapshot, atomically reserved. */
export async function createAnalyticsTasks(store:StateStore,now=Date.now()){
 const claim=await store.transaction(s=>{
  // Clear conditionally-resolved backlog first so backlog_held can lift in the same run.
  const resolved=autoResolveAnalyticsTasks(s,now);
  const a=s.analytics;
  if(s.stopped)return {status:'stopped' as const,resolved};
  if(!a?.snapshot||a.error||!a.lastSuccessAt||now-Date.parse(a.lastSuccessAt)>3600000)return {status:'no_data' as const,resolved};
  if(a.tasksProcessedAt===a.lastSuccessAt)return {status:'already_processed' as const,resolved};
  if(s.tasks.filter(task=>!['succeeded','failed'].includes(task.status)).length>=20)return {status:'backlog_held' as const,resolved};
  a.tasksProcessedAt=a.lastSuccessAt;
  const findings=a.snapshot.findings.filter(f=>!s.requests.some(r=>r.key===requestKey(f.key))).slice(0,3);
  return {status:'claimed' as const,resolved,findings,analytics:structuredClone(a),observedAt:a.snapshot.observedAt,successAt:a.lastSuccessAt,stopCount:s.safety.stopCount};
 });
 if(claim.status!=='claimed')return {status:claim.status,created:0,resolved:claim.resolved};
 const guarded:StateStore={read:()=>store.read(),transaction:fn=>store.transaction(s=>{
  if(s.stopped||s.safety.stopCount!==claim.stopCount||s.analytics?.lastSuccessAt!==claim.successAt||s.analytics.error)throw new Error('analytics_task_interrupted');
  return fn(s);
 })};
 const engine=new Engine(guarded);let created=0;
 try{
  for(const finding of claim.findings){
   const time=finding.startsAt?`\n開催予定日時: ${finding.startsAt}`:'';
   const instruction=`Analytics確認: ${finding.title}${time}\n確認番号: ${finding.key}\n検出時: ${claim.observedAt}\n根拠: ${finding.evidence}\n確認内容: ${finding.check}\nこれはルールによる確認候補です。確認専用タスクです。\n${formatGuidance(analyticsGuidance(finding.kind))}${finding.kind==='booking_gap'?'\n'+marketingContext(claim.analytics,requestKey(finding.key))+'\n集客改善案の下書きを最大3件、根拠・反論・未確認事項・期待効果・難易度・費用・リスク・完了条件とともに整理してください。外部操作は行いません。':''}`;
   const task=await engine.create({instruction,priority:finding.priority,idempotencyKey:requestKey(finding.key)});
   created++;await engine.runNext(task.id);
  }
  return {status:'completed',created,resolved:claim.resolved};
 }catch(e){return {status:e instanceof Error&&e.message==='analytics_task_interrupted'?'interrupted':'blocked',created,resolved:claim.resolved};}
}
export async function syncAndPlanAnalytics(store:StateStore,token:string){
 const result=await syncAnalytics(store,token);
 if(result.status!=='success')return result;
 try{return {...result,followup:await createAnalyticsTasks(store)};}
 catch{return {...result,followup:{status:'blocked',created:0,resolved:0}};}
}
