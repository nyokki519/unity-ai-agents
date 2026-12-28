import {afterEach,it,expect,vi} from 'vitest';
import {emptyState,type StateData} from '../src/model.js';
import {runWeeklyReport,readLatestWeeklyReport} from '../src/weekly-report.js';
import type {StateStore} from '../src/state-store.js';
import type {StoragePort} from '../src/cloud.js';

const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;vi.restoreAllMocks();});
function fixture(stopped=false){
 const data=new Map<string,unknown>(),state=emptyState() as StateData;
 state.stopped=stopped;
 state.operationsHistory=[{
  day:'2026-12-27',startedAt:'2026-12-26T22:40:00.000Z',finishedAt:'2026-12-26T22:41:00.000Z',recordedAt:'2026-12-26T22:41:00.000Z',status:'success',created:0,
  fetchedAt:'2026-12-26T22:40:00.000Z',snapshot:{observedAt:'2026-12-26T22:40:00.000Z',sourceUpdatedAt:'2026-12-26T22:40:00.000Z',period:{start:'2026-12-21T00:00:00.000Z',end:'2026-12-27T23:59:59.000Z'},syncStatus:'complete',events:3,pastEvents:1,upcomingEvents:2,bookings:{value:5,knownEvents:2,totalEvents:3},attendance:{value:2,knownEvents:1,totalEvents:1},pageviews:{value:100,knownEvents:3,totalEvents:3},revenue:null,repeatRate:null,satisfaction:null},
  aiStatus:'not_run',aiReason:null
 } as StateData['operationsHistory'][number]];
 const store={async read(){return structuredClone(state);},async transaction<T>(fn:(s:StateData)=>T|Promise<T>){return fn(state);}} as unknown as StateStore;
 const storage={async get<T>(key:string){return data.get(key) as T|undefined;},async put(key:string,value:unknown){data.set(key,structuredClone(value));},async delete(key:string){data.delete(key);},async transaction<T>(fn:(s:StoragePort)=>Promise<T>){return fn(this as unknown as StoragePort);}} as StoragePort;
 return {state,store,storage,data};
}
it('posts one bounded AI report to the exact staff channel and deduplicates the week',async()=>{
 const f=fixture(),calls:string[]=[];
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);calls.push(url);
  if(url.includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'モデレーション記録',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'1024'}]}]),{status:200});
  const body=JSON.parse(String(init?.body));expect(body.allowed_mentions).toEqual({parse:[]});expect(body.enforce_nonce).toBe(true);expect(body.content).toContain('対象期間：2026-12-21〜2026-12-27');expect(body.content).toContain('前週データなし');
  return new Response(JSON.stringify({id:'987654321098765432'}),{status:200});
 }) as typeof fetch;
 let aiCalls=0;
 const ai={async run(_model:string,input:unknown){aiCalls++;expect(JSON.stringify(input)).not.toContain('private');return {response:JSON.stringify({summary:'参加状況を確認する',proposals:[{action:'次回イベントの募集状況を確認',reason:'予約データを確認する',effect:'判断材料が増える',effort:'low',risk:'因果は未確認',verification:'申込一覧と照合'}],unverified:['告知履歴']})};}};
 const now=new Date('2026-12-28T00:30:00.000Z');
 expect(await runWeeklyReport(f.store,f.storage,ai,'test-discord-bot-token-1234567890',now)).toMatchObject({status:'posted',week:{start:'2026-12-21',end:'2026-12-27'},aiStatus:'succeeded'});
 expect(await runWeeklyReport(f.store,f.storage,ai,'test-discord-bot-token-1234567890',now)).toMatchObject({status:'already_posted'});
 expect(aiCalls).toBe(1);expect(calls).toHaveLength(2);
});
it('never sends a report while the emergency stop is active',async()=>{
 const f=fixture(true);let calls=0;globalThis.fetch=vi.fn(async()=>{calls++;return new Response('{}');}) as typeof fetch;
 expect(await runWeeklyReport(f.store,f.storage,{async run(){throw new Error('must not run');}},'test-discord-bot-token-1234567890',new Date('2026-12-28T00:30:00.000Z'))).toMatchObject({status:'stopped'});
 expect(calls).toBe(0);
});

it('uses a complete Analytics snapshot even when downstream daily task planning was partial',async()=>{
 const f=fixture();f.state.operationsHistory[0]!.status='partial';let posted='';
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  if(String(input).includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'モデレーション記録',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'1024'}]}]),{status:200});
  posted=String(JSON.parse(String(init?.body)).content);return new Response(JSON.stringify({id:'987654321098765432'}),{status:200});
 }) as typeof fetch;
 const result=await runWeeklyReport(f.store,f.storage,undefined,'test-discord-bot-token-1234567890',new Date('2026-12-28T00:30:00.000Z'));
 expect(result).toMatchObject({status:'posted',aiStatus:'unavailable'});
 expect(posted).toContain('イベント：3件');
 expect(posted).toContain('予約合計');
 expect(posted).not.toContain('今週の完全なAnalytics集計を確認できませんでした');
});
it('reads the latest saved weekly report without rerunning AI or posting',async()=>{
 const f=fixture();f.data.set('unity-weekly-2026-12-21',{week:{start:'2026-12-21',end:'2026-12-27'},status:'posted',startedAt:'2026-12-28T00:30:00.000Z',content:'週次レポート @everyone <@123456789012345678>',messageId:'987654321098765432',aiStatus:'succeeded',updatedAt:'2026-12-28T00:35:00.000Z'});
 const report=await readLatestWeeklyReport(f.storage,new Date('2026-12-28T00:40:00.000Z'));
 expect(report).toMatchObject({week:{start:'2026-12-21',end:'2026-12-27'},status:'posted',aiStatus:'succeeded'});
 expect(report?.content).toContain('＠everyone');expect(report?.content).toContain('＜＠');
 expect(f.data.size).toBe(1);
});
it('returns no report when no saved weekly report exists',async()=>{
 const f=fixture();expect(await readLatestWeeklyReport(f.storage,new Date('2026-12-28T00:40:00.000Z'))).toBeNull();
});
