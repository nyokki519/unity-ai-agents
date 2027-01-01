import {it,expect} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {FileStore} from '../src/store.js';import {Engine} from '../src/engine.js';import {AnalyticsSnapshot} from '../src/analytics-model.js';
import {createAnalyticsTasks,autoResolveAnalyticsTasks} from '../src/analytics-tasks.js';import {emptyState} from '../src/model.js';
async function fixture(){const dir=await mkdtemp(join(tmpdir(),'unity-findings-')),store=new FileStore(dir),now=new Date().toISOString();const snapshot=AnalyticsSnapshot.parse({observedAt:now,sourceUpdatedAt:now,period:{start:now,end:new Date(Date.now()+86400000).toISOString()},syncStatus:'complete',events:5,pastEvents:0,upcomingEvents:5,bookings:{value:5,knownEvents:5,totalEvents:5},attendance:{value:null,knownEvents:0,totalEvents:0},pageviews:{value:null,knownEvents:0,totalEvents:5},revenue:null,repeatRate:null,satisfaction:null,findings:Array.from({length:5},(_,i)=>({key:String(i).repeat(64),kind:'booking_gap',priority:1,title:'開催間近の予約状況を確認',startsAt:new Date(Date.now()+86400000).toISOString(),evidence:'予約 1 / 20、予約率5%。',check:'告知状況を確認して集客対策を検討してください。'}))});await store.transaction(s=>{s.analytics={lastAttemptAt:now,lastSuccessAt:now,lease:null,error:null,snapshot};});return {store,cleanup:()=>rm(dir,{recursive:true,force:true})};}
it('creates at most three internal handoff tasks with evidence and no duplicates or paid operations',async()=>{const f=await fixture();try{
 expect((await createAnalyticsTasks(f.store)).created).toBe(3);let s=await f.store.read();expect(s.tasks).toHaveLength(3);expect(s.tasks.every(t=>t.status==='awaiting_inference')).toBe(true);expect(s.tasks[0]!.instruction).toContain('予約 1 / 20');expect(s.tasks[0]!.instruction).toContain('検出時');expect(s.tasks[0]!.instruction).toContain('自動添付');expect(s.tasks[0]!.instruction).toContain('元データ更新日時');expect(s.tasks[0]!.instruction).toContain('全体集計');expect(s.tasks.every(t=>t.instruction.length<=4000)).toBe(true);expect(s.usage.paidApiCalls).toBe(0);
 expect((await createAnalyticsTasks(f.store)).created).toBe(0);expect((await f.store.read()).tasks).toHaveLength(3);
 const engine=new Engine(f.store),id=s.tasks[0]!.id;await engine.handoff(id,{summary:'確認した',evidence:[],objections:[],unverified:[]});await engine.runNext(id);
 await createAnalyticsTasks(f.store);s=await f.store.read();expect(s.tasks).toHaveLength(3);expect(s.tasks.find(t=>t.id===id)!.status).toBe('succeeded');
 }finally{await f.cleanup();}});
it('does not act on stopped, failed or old snapshots and preserves data when task capacity is unavailable',async()=>{const f=await fixture();try{
 await f.store.transaction(s=>{s.stopped=true;});expect((await createAnalyticsTasks(f.store)).created).toBe(0);
 await f.store.transaction(s=>{s.stopped=false;s.analytics!.error='analytics_http_503';});expect((await createAnalyticsTasks(f.store)).created).toBe(0);
 await f.store.transaction(s=>{s.analytics!.error=null;s.analytics!.lastSuccessAt=new Date(Date.now()-2*3600000).toISOString();});expect((await createAnalyticsTasks(f.store)).created).toBe(0);
 await f.store.transaction(s=>{s.analytics!.lastSuccessAt=new Date().toISOString();s.audit=Array.from({length:1000},()=>({event:'task_created',at:new Date().toISOString()}));});
 expect((await createAnalyticsTasks(f.store)).status).toBe('blocked');const s=await f.store.read();expect(s.tasks).toHaveLength(0);expect(s.analytics!.snapshot).not.toBeNull();
 }finally{await f.cleanup();}});
it('reserves one batch across concurrent calls and handles remaining candidates on the next successful scan',async()=>{const f=await fixture();try{
 const results=await Promise.all([createAnalyticsTasks(f.store),createAnalyticsTasks(f.store)]);expect(results.reduce((n,r)=>n+r.created,0)).toBe(3);expect((await f.store.read()).tasks).toHaveLength(3);
 await f.store.transaction(s=>{s.analytics!.lastSuccessAt=new Date(Date.now()+1000).toISOString();s.analytics!.tasksProcessedAt=null;});
 expect((await createAnalyticsTasks(f.store)).created).toBe(2);expect((await f.store.read()).tasks).toHaveLength(5);
 }finally{await f.cleanup();}});
it('fences automatic tasks if stop/resume occurs after the batch was reserved',async()=>{const f=await fixture();try{
 let transactions=0;const guarded={read:()=>f.store.read(),transaction:async<T>(fn:Parameters<FileStore['transaction']>[0]):Promise<T>=>{if(++transactions===2){const engine=new Engine(f.store);await engine.stop(true);await engine.stop(false);}return f.store.transaction(fn) as Promise<T>;}};
 expect((await createAnalyticsTasks(guarded)).status).toBe('interrupted');expect((await f.store.read()).tasks).toHaveLength(0);
 }finally{await f.cleanup();}});

const DAY=86400000;
function autoTask(kind:string,key:string,startsAt:string|null,createdDaysAgo=1,status='awaiting_inference'){
 const titles:Record<string,string>={booking_gap:'開催間近の予約状況を確認',attendance_gap:'開催有無・実参加データを確認',source_quality:'Analyticsデータの完全性・鮮度を確認'};
 return {id:crypto.randomUUID(),instruction:`Analytics確認: ${titles[kind]}${startsAt?`\n開催予定日時: ${startsAt}`:''}\n確認番号: ${key}\n根拠: x`,repository:'nyokki519/unity-ai-agents',idempotencyKey:'analytics-finding-'+key,fingerprint:'f'.repeat(64),priority:2,dependencies:[],steps:[{id:crypto.randomUUID(),agent:'Analytics',action:'handoff.reasoning',status:'pending'},{id:crypto.randomUUID(),agent:'Auditor',action:'local.audit',status:'pending'}],status,createdAt:new Date(Date.now()-createdDaysAgo*DAY).toISOString(),updatedAt:new Date(Date.now()-createdDaysAgo*DAY).toISOString(),attempts:0,retryAt:null,lease:null,leaseUntil:null,handoff:'h',error:null} as never;
}
function stateWithSnapshot(findings:unknown[]=[],eventDetails?:unknown[]){
 const s=emptyState(),now=new Date().toISOString();
 s.analytics={lastAttemptAt:now,lastSuccessAt:now,lease:null,error:null,snapshot:AnalyticsSnapshot.parse({observedAt:now,sourceUpdatedAt:now,period:{start:now,end:now},syncStatus:'complete',events:1,pastEvents:1,upcomingEvents:0,bookings:{value:1,knownEvents:1,totalEvents:1},attendance:{value:1,knownEvents:1,totalEvents:1},pageviews:{value:1,knownEvents:1,totalEvents:1},revenue:null,repeatRate:null,satisfaction:null,findings,...eventDetails?{eventDetails}:[]})};
 return s;
}
it('auto-resolves past booking, attendance after grace, and source_quality when fresh',()=>{
 const now=Date.now(),s=stateWithSnapshot();
 s.tasks.push(
  autoTask('booking_gap','a'.repeat(64),new Date(now-DAY).toISOString()),
  autoTask('booking_gap','b'.repeat(64),new Date(now+DAY).toISOString()),
  autoTask('attendance_gap','c'.repeat(64),new Date(now-15*DAY).toISOString()),
  autoTask('attendance_gap','d'.repeat(64),new Date(now-3*DAY).toISOString()),
  autoTask('source_quality','e'.repeat(64),null),
 );
 expect(autoResolveAnalyticsTasks(s,now)).toBe(3);
 expect(s.tasks.map(t=>t.status)).toEqual(['succeeded','awaiting_inference','succeeded','awaiting_inference','succeeded']);
 expect(s.tasks[2]!.steps[0]!.result!.unverified.join()).toContain('未確認');
 expect(s.audit.at(-1)).toMatchObject({event:'task_auto_resolved',code:'count:3'});
});
it('never touches manual, paused, approval, running or failed tasks',()=>{
 const now=Date.now(),s=stateWithSnapshot();
 const manual=autoTask('booking_gap','a'.repeat(64),new Date(now-DAY).toISOString()) as {instruction:string;idempotencyKey:string;status:string};
 manual.instruction='手動タスク';manual.idempotencyKey='manual-request-1';
 s.tasks.push(manual as never,
  autoTask('booking_gap','b'.repeat(64),new Date(now-DAY).toISOString(),1,'paused'),
  autoTask('booking_gap','c'.repeat(64),new Date(now-DAY).toISOString(),1,'awaiting_approval'),
  autoTask('booking_gap','d'.repeat(64),new Date(now-DAY).toISOString(),1,'running'),
  autoTask('booking_gap','e'.repeat(64),new Date(now-DAY).toISOString(),1,'failed'),
 );
 expect(autoResolveAnalyticsTasks(s,now)).toBe(0);
 expect(s.tasks.every(t=>t.status!=='succeeded')).toBe(true);
});
it('resolves early when fresh details show recovery or recorded attendance, and aggregates duplicates',()=>{
 const now=Date.now(),starts=new Date(now+DAY).toISOString(),past=new Date(now-3*DAY).toISOString();
 const detail=(startsAt:string,extra:object)=>({eventId:startsAt,title:'x',startsAt,status:'open',capacity:20,applications:15,bookingsActive:15,cancelled:0,attended:12,firstTime:null,repeat:null,pageviews:1,memberHistoryComplete:true,...extra});
 const s=stateWithSnapshot([],[detail(starts,{}),detail(past,{status:'completed'})]);
 s.tasks.push(autoTask('booking_gap','a'.repeat(64),starts),autoTask('attendance_gap','b'.repeat(64),past),
  autoTask('source_quality','c'.repeat(64),null,40),autoTask('source_quality','c'.repeat(64),null,41));
 // source_quality still resolves by freshness; duplicate pair both close, booking/attendance by details
 expect(autoResolveAnalyticsTasks(s,now)).toBe(4);
 expect(s.tasks.every(t=>t.status==='succeeded')).toBe(true);
});
it('does not resolve source_quality while data is stale and respects stopped state',()=>{
 const now=Date.now(),s=stateWithSnapshot([{key:'e'.repeat(64),kind:'source_quality',priority:2,title:'Analyticsデータの完全性・鮮度を確認',startsAt:null,evidence:'x',check:'y'}]);
 s.tasks.push(autoTask('source_quality','e'.repeat(64),null));
 expect(autoResolveAnalyticsTasks(s,now)).toBe(0);
 const s2=stateWithSnapshot();s2.stopped=true;
 s2.tasks.push(autoTask('booking_gap','a'.repeat(64),new Date(now-DAY).toISOString()));
 expect(autoResolveAnalyticsTasks(s2,now)).toBe(0);
});
