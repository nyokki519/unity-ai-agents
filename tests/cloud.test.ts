import {describe,it,expect} from 'vitest';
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
 it('exposes only an authenticated aggregate summary to the Discord status bridge',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  expect((await app.fetch(req('/_internal/discord-agent-status'))).status).toBe(401);
  const response=await app.fetch(req('/_internal/discord-agent-status',undefined,{Authorization:'Bearer '+token}));
  expect(response.status).toBe(200);
  const summary=await response.json() as {stopped:boolean;tasks:{open:number;failed:number;overdue:number;stalled:number};experiments:{total:number};daily:unknown;integrations:{analytics:boolean;github:boolean}};
  expect(summary).toMatchObject({stopped:false,tasks:{open:0,failed:0,overdue:0,stalled:0},experiments:{total:0},daily:null,integrations:{analytics:false,github:false}});
  expect(JSON.stringify(summary)).not.toContain('instruction');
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

 it('creates at most three idempotent internal review tasks in plan mode without executing them',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  await app.fetch(req('/api/autonomy/mode',{mode:'plan'},headers));
  const first=await app.fetch(req('/api/autonomy/cycle',{},headers));expect(first.status).toBe(200);
  const firstResult=await first.json() as {status:string;mode:string;candidates:number;createdTasks:number;existingTasks:number};
  expect(firstResult).toMatchObject({status:'succeeded',mode:'plan',existingTasks:0});
  expect(firstResult.candidates).toBeGreaterThan(0);expect(firstResult.candidates).toBeLessThanOrEqual(3);
  expect(firstResult.createdTasks).toBe(firstResult.candidates);
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:{status:string;attempts:number;idempotencyKey:string}[];usage:{aiCalls:number;paidApiCalls:number;externalApiCalls:number}};
  expect(state.tasks).toHaveLength(firstResult.createdTasks);
  expect(state.tasks.every(task=>task.status==='queued'&&task.attempts===0&&/^autonomy:v1:/.test(task.idempotencyKey))).toBe(true);
  expect(state.usage).toMatchObject({aiCalls:0,paidApiCalls:0,externalApiCalls:0});
  const second=await app.fetch(req('/api/autonomy/cycle',{},headers));
  expect(await second.json()).toMatchObject({status:'succeeded',createdTasks:0,existingTasks:firstResult.candidates});
  const after=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:{status:string}[]};
  expect(after.tasks).toHaveLength(firstResult.candidates);expect(after.tasks.every(task=>task.status==='queued')).toBe(true);
 });
 it('runs scheduled autonomy as observe-only on the existing daily trigger',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env);
  const internal=(authorization='Bearer '+token)=>req('/_internal/autonomy-observe',{}, {Authorization:authorization});
  expect((await app.fetch(internal('Bearer wrong'))).status).toBe(401);
  expect(await (await app.fetch(internal())).json()).toMatchObject({status:'skipped',reason:'not_enabled'});
  const headers=await login(app);
  await app.fetch(req('/api/autonomy/mode',{mode:'plan'},headers));
  expect(await (await app.fetch(internal())).json()).toMatchObject({status:'skipped',reason:'not_enabled'});
  const empty=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:unknown[]};
  expect(empty.tasks).toHaveLength(0);
  await app.fetch(req('/api/autonomy/mode',{mode:'observe'},headers));
  const result=await app.fetch(internal());
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({status:'succeeded',mode:'observe',createdTasks:0});
  const state=await (await app.fetch(req('/api/state',undefined,headers))).json() as {tasks:unknown[];autonomy:{mode:string;cycle:{status:string;candidates:number}};usage:{aiCalls:number;paidApiCalls:number;externalApiCalls:number}};
  expect(state.tasks).toHaveLength(0);
  expect(state.autonomy).toMatchObject({mode:'observe',cycle:{status:'succeeded'}});
  expect(state.autonomy.cycle.candidates).toBeLessThanOrEqual(3);
  expect(state.usage).toMatchObject({aiCalls:0,paidApiCalls:0,externalApiCalls:0});
  await app.fetch(req('/api/stop',{stopped:true},headers));
  expect(await (await app.fetch(internal())).json()).toMatchObject({status:'skipped',reason:'emergency_stop'});
 });
 it('exposes disabled-by-default autonomy controls behind authenticated CSRF protection',async()=>{
  const storage=new MemoryStorage(),app=new CloudConsole(storage,env),headers=await login(app);
  const initial=await (await app.fetch(req('/api/state',undefined,headers))).json() as {autonomy:{mode:string;cycle:{status:string}}};
  expect(initial.autonomy).toMatchObject({mode:'disabled',cycle:{status:'idle'}});
  expect((await app.fetch(req('/api/autonomy/mode',{mode:'observe'}))).status).toBe(401);
  expect((await app.fetch(req('/api/autonomy/mode',{mode:'observe'},{cookie:headers.cookie}))).status).toBe(403);
  expect((await app.fetch(req('/api/autonomy/mode',{mode:'observe'},headers))).status).toBe(200);
  const cycle=await app.fetch(req('/api/autonomy/cycle',{},headers));expect(cycle.status).toBe(200);
  expect(await cycle.json()).toMatchObject({status:'succeeded',mode:'observe'});
  const restarted=new CloudConsole(storage,env);
  expect((await (await restarted.fetch(req('/api/state',undefined,headers))).json() as {autonomy:{mode:string;cycle:{status:string}}}).autonomy).toMatchObject({mode:'observe',cycle:{status:'succeeded'}});
 });
});
