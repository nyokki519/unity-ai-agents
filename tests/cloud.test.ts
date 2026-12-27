import {describe,it,expect,vi} from 'vitest';
import {CloudConsole,CloudStore,type StoragePort} from '../src/cloud.js';
class MemoryStorage implements StoragePort {
 data=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){this.data.delete(key);}
 async transaction<T>(fn:(s:StoragePort)=>Promise<T>):Promise<T>{const copy=new Map(this.data);try{return await fn(this);}catch(e){this.data=copy;throw e;}}
}
const origin='https://agents.example.com',token='a'.repeat(40);
const env={UNITY_ADMIN_TOKEN:token,UNITY_PUBLIC_ORIGIN:origin,UNITY_FREE_CLOUD_CONFIRMED:'true'};
function req(path:string,body?:unknown,headers:Record<string,string>={}){return new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},...body===undefined?{}:{body:JSON.stringify(body)}});}
async function login(app:CloudConsole){const res=await app.fetch(req('/api/login',{token}));expect(res.status).toBe(200);const data=await res.json() as {csrf:string};return {cookie:res.headers.get('set-cookie')!.split(';')[0]!,'x-csrf-token':data.csrf};}
describe('cloud console security and persistence',()=>{
 it('fails closed without configured secret/free confirmation and denies anonymous state',async()=>{
  expect((await new CloudConsole(new MemoryStorage(),{}).fetch(req('/api/login',{token}))).status).toBe(503);
  const app=new CloudConsole(new MemoryStorage(),env);
  expect((await app.fetch(req('/api/state'))).status).toBe(401);
  expect((await app.fetch(req('/api/login',{token},{Origin:'https://evil.example'}))).status).toBe(403);
 });
 it('persists login, tasks and stop across object recreation, enforces CSRF and logout',async()=>{
  const storage=new MemoryStorage();let app=new CloudConsole(storage,env);
  const response=await app.fetch(req('/api/login',{token}));expect(response.headers.get('set-cookie')).toContain('Secure');
  const headers=await login(app);
  expect((await app.fetch(req('/api/tasks',{instruction:'このシステムの稼働状態を確認',idempotencyKey:'cloud-test'}, {cookie:headers.cookie}))).status).toBe(403);
  const created=await app.fetch(req('/api/tasks',{instruction:'このシステムの稼働状態を確認',idempotencyKey:'cloud-test'},headers));expect(created.status).toBe(201);expect((await created.json() as {task:{status:string}}).task.status).toBe('succeeded');
  app=new CloudConsole(storage,env);
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:unknown[]};expect(state.tasks).toHaveLength(1);
  expect((await app.fetch(req('/api/stop',{stopped:true},headers))).status).toBe(200);
  const restarted=new CloudConsole(storage,env);expect((await (await restarted.fetch(req('/api/state',undefined,headers))).json() as {stopped:boolean}).stopped).toBe(true);
  await restarted.fetch(req('/api/logout',{},headers));expect((await app.fetch(req('/api/state',undefined,headers))).status).toBe(401);
 });
 it('stores and evaluates improvement experiments through authenticated APIs',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  const created=await app.fetch(req('/api/tasks',{instruction:'集客施策の確認タスク',idempotencyKey:'experiment-linked-task'},headers));
  const task=(await created.json() as {task:{id:string}}).task;
  const payload={idempotencyKey:'experiment-api-0001',taskId:task.id,title:'申込導線改善',hypothesis:'導線を整理すると申込率が上がる',metric:'申込率',unit:'%',direction:'increase',baselineValue:10,baselineSource:'改善前7日間のAnalytics'};
  expect((await app.fetch(req('/api/experiments',payload))).status).toBe(401);
  expect((await app.fetch(req('/api/experiments',{...payload,baselineSource:'Bearer abcdefghijklmnopqrs'},headers))).status).toBe(400);
  expect((await app.fetch(req('/api/experiments',payload,headers))).status).toBe(200);
  const item=(await (await app.fetch(req('/api/state',undefined,headers))).json() as {experiments:{id:string;status:string}[]}).experiments[0]!;
  expect(item.status).toBe('planned');
  expect((await app.fetch(req('/api/experiments/'+item.id+'/implemented',{},headers))).status).toBe(200);
  expect((await app.fetch(req('/api/experiments/'+item.id+'/follow-up',{value:11,source:'Bearer abcdefghijklmnopqrs'},headers))).status).toBe(400);
  expect((await app.fetch(req('/api/experiments/'+item.id+'/follow-up',{value:12,source:'実施後7日間のAnalytics'},headers))).status).toBe(200);
  const restarted=new CloudConsole(storage,env);
  const state=await (await restarted.fetch(req('/api/state',undefined,headers))).json() as {experiments:{status:string;effect:{delta:number;improved:boolean}}[]};
  expect(state.experiments[0]).toMatchObject({status:'evaluated',effect:{delta:2,improved:true}});
 });
 it('adds and updates improvement roadmap items through authenticated CSRF-protected APIs',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env),headers=await login(app);
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {incidentRecommendations:{key:string}[];improvementRoadmap:unknown[]};
  const key=state.incidentRecommendations[0]!.key,payload={key};
  expect((await app.fetch(req('/api/roadmap',payload))).status).toBe(401);
  expect((await app.fetch(req('/api/roadmap',payload,{cookie:headers.cookie}))).status).toBe(403);
  const created=await app.fetch(req('/api/roadmap',payload,headers));expect(created.status).toBe(201);
  const item=await created.json() as {id:string;sourceKey:string;status:string};
  expect(item).toMatchObject({sourceKey:key,status:'planned'});
  const updated=await app.fetch(req('/api/roadmap/'+item.id,{status:'in_progress',dueDate:'2027-01-15'},headers));
  expect(updated.status).toBe(200);expect(await updated.json()).toMatchObject({status:'in_progress',dueDate:'2027-01-15'});
  expect((await app.fetch(req('/api/roadmap/'+item.id,{status:'completed',dueDate:'2027-02-30'},headers))).status).toBe(400);
  expect((await app.fetch(req('/api/roadmap/'+item.id,{status:'completed',dueDate:null,note:'private'},headers))).status).toBe(400);
  const next=await (await app.fetch(req('/api/state',undefined,headers))).json() as {improvementRoadmap:{status:string}[]};
  expect(next.improvementRoadmap).toHaveLength(1);expect(next.improvementRoadmap[0]!.status).toBe('in_progress');
 });
 it('requires authenticated CSRF protection to record structured incident responses',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env),headers=await login(app);
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {incidentHistory:{id:string}[]};
  expect(state.incidentHistory.length).toBeGreaterThan(0);
  const id=state.incidentHistory[0]!.id,path='/api/incidents/'+id+'/responses',payload={action:'checked_connection',outcome:'improved'};
  expect((await app.fetch(req(path,payload))).status).toBe(401);
  expect((await app.fetch(req(path,payload,{cookie:headers.cookie}))).status).toBe(403);
  const saved=await app.fetch(req(path,payload,headers));
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({id,responseEvents:[{action:'checked_connection',outcome:'improved'}]});
 });
 it('verifies the event channel once and publishes the fresh weekend announcement only once',async()=>{
  const now=new Date('2026-12-23T04:26:40.000Z'),storage=new MemoryStorage(),app=new CloudConsole(storage,{...env,DISCORD_BOT_TOKEN:'test-bot-token'});
  vi.useFakeTimers();vi.setSystemTime(now);
  const startsAt='2026-12-25T14:00:00+09:00';
  await new CloudStore(storage).transaction(state=>{
   state.analytics={previousSnapshot:null,tasksProcessedAt:null,lastAttemptAt:now.toISOString(),lastSuccessAt:now.toISOString(),lease:null,error:null,snapshot:{
    observedAt:now.toISOString(),sourceUpdatedAt:now.toISOString(),period:{start:'2026-10-01T00:00:00.000Z',end:'2027-01-07T00:00:00.000Z'},findings:[],syncStatus:'complete',events:1,pastEvents:0,upcomingEvents:1,
    bookings:{value:5,knownEvents:1,totalEvents:1},attendance:{value:null,knownEvents:0,totalEvents:0},pageviews:{value:40,knownEvents:1,totalEvents:1},revenue:null,repeatRate:null,satisfaction:null,
    eventDetails:[{eventId:'a'.repeat(64),title:'Unity cafe event',startsAt,status:'open',capacity:20,applications:5,bookingsActive:5,cancelled:0,attended:null,firstTime:null,repeat:null,pageviews:40,memberHistoryComplete:false}]
   }};
  });
  const calls:{url:string;body?:Record<string,unknown>}[]=[];
  vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input),method=init?.method??'GET',body=init?.body?JSON.parse(String(init.body)) as Record<string,unknown>:undefined;
   calls.push({url,body});
   if(url==='https://discord.com/api/v10/channels/123456789012345678')return Response.json({id:'123456789012345678',guild_id:'1585593468904931341',name:'イベント情報',type:0});
   if(url.endsWith('/messages')&&method==='POST')return Response.json({id:'223456789012345678'});
   return new Response(null,{status:404});
  }));
  try{
   const setup=await app.fetch(req('/_internal/discord-ops',{action:'event_channel_set',channelId:'123456789012345678'},{Authorization:'Bearer '+token}));
   expect(setup.status).toBe(200);expect(await setup.json()).toMatchObject({configured:true,channelName:'イベント情報'});
   const scheduled=()=>app.fetch(new Request(origin+'/_internal/weekly-event-announcement',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}}));
   const first=await scheduled();expect(first.status).toBe(200);expect(await first.json()).toMatchObject({status:'published',eventCount:1});
   const second=await scheduled();expect(await second.json()).toMatchObject({status:'already_processed_or_in_progress'});
   const posts=calls.filter(x=>x.url.endsWith('/messages'));
   expect(posts).toHaveLength(1);expect(posts[0]?.body).toMatchObject({allowed_mentions:{parse:[]},enforce_nonce:true});
   expect(String(posts[0]?.body?.content)).toContain('Unity cafe event');
  }finally{vi.unstubAllGlobals();vi.useRealTimers();}
 });

 it('runs an authenticated Japan-time event deadline scan once per day and exposes its result',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-27T13:00:00.000Z'));
  try{
   const storage=new MemoryStorage(),app=new CloudConsole(storage,env),auth={Authorization:'Bearer '+token};
   expect((await app.fetch(req('/_internal/event-deadline-watch',{},auth))).status).toBe(200);
   const created=await app.fetch(req('/_internal/discord-ops',{action:'event_create',title:'Unity Cafe',date:'2026-12-28',activity:'cafe'},auth));
   expect(created.status).toBe(201);
   const first=await app.fetch(req('/_internal/event-deadline-watch',{},auth));
   expect(await first.json()).toMatchObject({status:'scanned',day:'2026-12-27',pending:1,items:[{title:'Unity Cafe',daysUntil:1}]});
   const second=await app.fetch(req('/_internal/event-deadline-watch',{},auth));
   expect(await second.json()).toMatchObject({status:'already_processed',day:'2026-12-27',pending:1});
   const digest=await app.fetch(req('/_internal/discord-ops',{action:'event_deadline_digest'},auth));
   expect(await digest.json()).toMatchObject({pending:1,lastScanDay:'2026-12-27',items:[{title:'Unity Cafe'}]});
  }finally{vi.useRealTimers();}
 });
 it('exposes only an authenticated aggregate summary to the Discord status bridge',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  expect((await app.fetch(req('/_internal/discord-agent-status'))).status).toBe(401);
  const response=await app.fetch(req('/_internal/discord-agent-status',undefined,{Authorization:'Bearer '+token}));
  expect(response.status).toBe(200);
  const summary=await response.json() as {stopped:boolean;tasks:{open:number;failed:number;overdue:number;stalled:number};experiments:{total:number};daily:unknown;integrations:{analytics:boolean;github:boolean}};
  expect(summary).toMatchObject({stopped:false,tasks:{open:0,failed:0,awaitingApproval:0,overdue:0,stalled:0},roadmap:{open:0,overdue:0},experiments:{total:0},daily:null,integrations:{analytics:false,github:false}});
  expect(JSON.stringify(summary)).not.toContain('instruction');
 });
 it('exposes the saved weekly report only through the authenticated Discord bridge',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  storage.data.set('unity-weekly-2026-12-21',{week:{start:'2026-12-21',end:'2026-12-27'},status:'posted',startedAt:'2026-12-28T00:30:00.000Z',content:'予約合計: 5',messageId:'987654321098765432',aiStatus:'succeeded',updatedAt:'2026-12-28T00:35:00.000Z'});
  expect((await app.fetch(req('/_internal/discord-weekly-report'))).status).toBe(401);
  const response=await app.fetch(req('/_internal/discord-weekly-report',undefined,{Authorization:'Bearer '+token}));
  expect(response.status).toBe(200);expect(await response.json()).toMatchObject({report:{week:{start:'2026-12-21',end:'2026-12-27'},status:'posted',content:'予約合計: 5'}});
 });
 it('exposes only a minimal authenticated incident summary to the Discord bridge',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  storage.data.set('system-incidents-v1',{version:1,items:[{id:'123e4567-e89b-12d3-a456-426614174000',key:'discord',status:'warning',firstSeenAt:'2026-12-25T09:00:00.000Z',lastSeenAt:'2026-12-25T10:00:00.000Z',occurrenceCount:2,resolvedAt:null,transitions:[{at:'2026-12-25T09:00:00.000Z',status:'warning'}],responseEvents:[]}]});
  expect((await app.fetch(req('/_internal/discord-incidents'))).status).toBe(401);
  const response=await app.fetch(req('/_internal/discord-incidents',undefined,{Authorization:'Bearer '+token}));
  expect(response.status).toBe(200);
  const summary=await response.json() as {total:number;unresolved:number;items:{key:string;status:string;occurrenceCount:number;resolved:boolean}[]};
  expect(summary).toMatchObject({total:1,unresolved:1,items:[{key:'discord',status:'warning',occurrenceCount:2,resolved:false}]});
  expect(JSON.stringify(summary)).not.toContain('responseEvents');expect(JSON.stringify(summary)).not.toContain('participant');
 });
 it('exposes only a minimal authenticated approval queue to the Discord bridge',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env);
  expect((await app.fetch(req('/_internal/discord-approval-queue'))).status).toBe(401);
  const headers=await login(app);
  const created=await app.fetch(req('/api/tasks',{instruction:'本番デプロイして',idempotencyKey:'approval-queue-test'},headers));
  expect(created.status).toBe(201);
  const response=await app.fetch(req('/_internal/discord-approval-queue',undefined,{Authorization:'Bearer '+token}));
  expect(response.status).toBe(200);
  const queue=await response.json() as {total:number;items:{id:string;priority:number;createdAt:string}[]};
  expect(queue.total).toBe(1);expect(queue.items).toHaveLength(1);expect(queue.items[0]).toMatchObject({priority:2});
  expect(queue.items[0]!.id).toHaveLength(8);expect(JSON.stringify(queue)).not.toContain('本番デプロイ');
 });
 it('protects the scheduled watchdog endpoint and never reruns daily work',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env);
  const unauthorized=await app.fetch(new Request(origin+'/_internal/daily-watchdog',{method:'POST',headers:{Origin:origin}}));
  expect(unauthorized.status).toBe(401);
  const authorized=await app.fetch(new Request(origin+'/_internal/daily-watchdog',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}}));
  expect(authorized.status).toBe(200);
  expect(await authorized.json()).toMatchObject({status:'watchdog_checked',alert:{status:'discord_not_configured'}});
 });
 it('keeps login throttling across restarts and rejects oversized bodies',async()=>{
  const storage=new MemoryStorage();for(let i=0;i<5;i++)expect((await new CloudConsole(storage,env).fetch(req('/api/login',{token:'wrong'}))).status).toBe(401);
  expect((await new CloudConsole(storage,env).fetch(req('/api/login',{token}))).status).toBe(429);
  expect((await new CloudConsole(new MemoryStorage(),env).fetch(req('/api/login',{token:'x'.repeat(65000)}))).status).toBe(400);
 });
 it('revokes existing sessions when the administrator secret changes',async()=>{
  const storage=new MemoryStorage(),old=new CloudConsole(storage,env),headers=await login(old);
  const rotated=new CloudConsole(storage,{...env,UNITY_ADMIN_TOKEN:'b'.repeat(40)});
  expect((await rotated.fetch(req('/api/state',undefined,headers))).status).toBe(401);
 });
 it('requires HTTPS and exact configured origin',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env);
  expect((await app.fetch(new Request('http://agents.example.com/api/state'))).status).toBe(403);
  expect((await app.fetch(new Request('https://attacker.example/api/state'))).status).toBe(403);
 });
 it('records approval without enabling a protected executor',async()=>{
  const app=new CloudConsole(new MemoryStorage(),env),headers=await login(app);
  const created=await (await app.fetch(req('/api/tasks',{instruction:'本番デプロイして',idempotencyKey:'protected-cloud'},headers))).json() as {task:{id:string;status:string}};
  expect(created.task.status).toBe('awaiting_approval');
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:{id:string;operationHash:string}[]};
  const approval=await app.fetch(req('/api/tasks/'+created.task.id+'/approve',{operationHash:state.tasks[0]!.operationHash},headers));
  expect(approval.status).toBe(200);expect((await approval.json() as {executable:boolean}).executable).toBe(false);
 });
 it('does not charge anonymous traffic to the admin quota and preserves emergency stop/logout at the limit',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  for(let i=0;i<125;i++)expect((await app.fetch(req('/api/state'))).status).toBe(401);
  expect((await app.fetch(req('/api/state',undefined,headers))).status).toBe(200);
  const auth=storage.data.get('auth') as {daily:number};auth.daily=2000;
  expect((await app.fetch(req('/api/state',undefined,headers))).status).toBe(429);
  expect((await app.fetch(req('/api/stop',{stopped:true},headers))).status).toBe(200);
  expect((await new CloudStore(storage).read()).stopped).toBe(true);
  expect((await app.fetch(req('/api/stop',{stopped:false},headers))).status).toBe(429);
  expect((await app.fetch(req('/api/logout',{},headers))).status).toBe(200);
 });
 it('rolls back invalid state and stores chunks below provider value limits',async()=>{
  const storage=new MemoryStorage(),store=new CloudStore(storage);
  await expect(store.transaction(s=>{s.version=2 as 1;})).rejects.toThrow();expect((await store.read()).version).toBe(1);
  await store.transaction(s=>{s.stopped=true;});expect((await new CloudStore(storage).read()).stopped).toBe(true);
  expect([...storage.data.values()].every(v=>typeof v!=='string'||Buffer.byteLength(v)<=32000)).toBe(true);
 });
 it('enforces per-member and server-wide Discord AI quotas with replay protection',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  const claim=async(interactionId:string,userId:string,authorization='Bearer '+token)=>app.fetch(new Request(origin+'/_internal/discord-ai-claim',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify({interactionId,userId})}));
  expect((await claim('123456789012345678','123456789012345680','Bearer wrong')).status).toBe(401);
  expect((await claim('bad-id','123456789012345680')).status).toBe(400);
  expect((await claim('123456789012345678','bad-user')).status).toBe(400);
  expect(await (await claim('123456789012345678','123456789012345680')).json()).toEqual({allowed:true});
  expect(await (await claim('123456789012345678','123456789012345680')).json()).toEqual({allowed:false});
  expect(await (await claim('123456789012345679','123456789012345680')).json()).toEqual({allowed:true});
  expect(await (await claim('123456789012345681','123456789012345680')).json()).toEqual({allowed:false});
  expect(await (await claim('123456789012345682','123456789012345683')).json()).toEqual({allowed:true});
  for(let i=0;i<17;i++){const result=await (await claim(String(123456789012345684n+BigInt(i)),String(123456789012345710n+BigInt(i)))).json();expect(result).toEqual({allowed:true});}
  expect(await (await claim('123456789012345701','123456789012345686')).json()).toEqual({allowed:false});
  const budget=storage.data.get('discord-ai-budget') as {day:string;count:number;ids:string[];users:Record<string,number>};
  expect(budget.count).toBe(20);expect(budget.ids).toHaveLength(20);
  expect(budget.users['123456789012345680']).toBe(2);
  expect(Object.keys(budget).sort()).toEqual(['count','day','ids','users']);
 });

 it('serves private task metadata and allows priority-only updates for queued tasks',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  const created=await app.fetch(req('/api/tasks',{instruction:'イベント運営の企画方針を整理',idempotencyKey:'ops-panel-task-test'},headers));
  expect(created.status).toBe(201);
  const task=(await created.json() as {task:{id:string;status:string}}).task;
  expect(task.status).toBe('awaiting_inference');
  const internal={Authorization:'Bearer '+token};
  const list=await app.fetch(req('/_internal/discord-ops',{action:'task_list'},internal));
  expect(list.status).toBe(200);
  const listing=await list.json() as {total:number;items:Record<string,unknown>[]};
  expect(listing.total).toBe(1);expect(listing.items[0]).toMatchObject({id:task.id,status:'awaiting_inference',priority:2});
  expect(listing.items[0]).not.toHaveProperty('instruction');
  const detail=await app.fetch(req('/_internal/discord-ops',{action:'task_detail',taskId:task.id},internal));
  expect(detail.status).toBe(200);expect(await detail.json()).toMatchObject({id:task.id,status:'awaiting_inference',steps:[{action:'handoff.reasoning'},{action:'local.audit'}]});
  const locked=await app.fetch(req('/_internal/discord-ops',{action:'task_priority',taskId:task.id,priority:1},internal));
  expect(locked.status).toBe(409);
  await new CloudStore(storage).transaction(state=>{state.tasks.find(item=>item.id===task.id)!.status='queued';});
  const updated=await app.fetch(req('/_internal/discord-ops',{action:'task_priority',taskId:task.id,priority:1},internal));
  expect(updated.status).toBe(200);expect(await updated.json()).toMatchObject({id:task.id,priority:1,status:'queued'});
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:{priority:number}[];audit:{event:string}[]};
  expect(state.tasks[0]!.priority).toBe(1);expect(state.audit.some(item=>item.event==='task_priority_changed')).toBe(true);
 });

 it('uses the optional Worker GitHub token for read-only API requests',async()=>{
  const storage=new MemoryStorage(),githubToken='test-github-read-token-'+ 'x'.repeat(40),app=new CloudConsole(storage,{...env,UNITY_GITHUB_TOKEN:githubToken}),headers=await login(app);
  const payloads=[{full_name:'nyokki519/unity-ai-agents',private:false},[],{workflow_runs:[]}];
  const authorizations:string[]=[];
  const workerFetch=vi.fn((_input:RequestInfo|URL,init?:RequestInit)=>{authorizations.push(new Headers(init?.headers).get('Authorization')??'');return Promise.resolve(Response.json(payloads.shift()));});
  vi.stubGlobal('fetch',workerFetch);
  try{
   const response=await app.fetch(req('/api/github/sync',{},headers));
   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({status:'success',apiCalls:3});
   expect(workerFetch).toHaveBeenCalledTimes(3);
   expect(authorizations).toEqual(Array(3).fill('Bearer '+githubToken));
   expect(workerFetch.mock.calls.every(([,init])=>init?.method==='GET')).toBe(true);
  }finally{vi.unstubAllGlobals();}
 });

 it('invokes the Worker global fetch without binding the GitHubReader instance as its receiver',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  const payloads=[
   {full_name:'nyokki519/unity-ai-agents',private:false},
   [],
   {workflow_runs:[]}
  ];
  let receiver:unknown='not-called';
  const workerFetch=vi.fn(function(this:unknown,_input:RequestInfo|URL,_init?:RequestInit){receiver=this;return Promise.resolve(Response.json(payloads.shift()));});
  vi.stubGlobal('fetch',workerFetch);
  try{
   const response=await app.fetch(req('/api/github/sync',{},headers));
   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({status:'success',apiCalls:3});
   expect(workerFetch).toHaveBeenCalledTimes(3);
   expect(receiver).toBeUndefined();
   expect(workerFetch.mock.calls.every(([,init])=>init?.method==='GET')).toBe(true);
  }finally{vi.unstubAllGlobals();}
 });

});
