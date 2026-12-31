import {recordOperationDay} from './operations-history.js';
import {runOperationsAlert} from './operations-alert.js';
import {automationHealth} from './automation-health.js';
import {runFreeAI,type AIPort} from './free-ai.js';
import {runDaily,DAILY_KEY,DailyRecord} from './daily.js';
import {syncAndPlanAnalytics} from './analytics-tasks.js';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {State,emptyState,audit,type StateData} from './model.js';
import type {StateStore} from './state-store.js';
import {Engine} from './engine.js';
import {GitHubReader,syncGitHub} from './github.js';
import {view} from './view.js';
import {runWeeklyReport,readLatestWeeklyReport} from './weekly-report.js';
import {assertNoCredentials} from './input-safety.js';
import {readExperiments,createExperiment,markExperimentImplemented,addExperimentFollowup,effectSummary} from './experiments.js';
import {systemDiagnostics} from './system-diagnostics.js';
import {recordSystemIncidents,recordIncidentResponse,readSystemIncidents} from './incidents.js';
import {buildIncidentInsights,buildIncidentRecommendations} from './incident-insights.js';
import {readImprovementRoadmap,addRoadmapRecommendation,updateRoadmapItem} from './improvement-roadmap.js';
import {runAutonomousOperations} from './autonomous-operations.js';
import {createInquiry,listInquiries,updateInquiry,createEventPlan,listEventPlans,updateEventStep,readEventMetrics,operationsOverview,syncEventPlansFromAnalytics} from './discord-operations.js';
import {buildWeeklyEventAnnouncement,claimWeeklyAnnouncement,finishWeeklyAnnouncement,readWeeklyAnnouncementStatus} from './weekly-event-announcement.js';
import {fetchDiscord,notifyOperationsFailure} from './discord-delivery.js';
import {readEventOperationsDigest,saveEventRetrospective,buildEventReminderDraft,runEventReminders} from './event-operations.js';

export interface StoragePort {
 get<T>(key:string):Promise<T|undefined>;
 put(key:string,value:unknown):Promise<unknown>;
 delete(key:string):Promise<unknown>;
 transaction<T>(fn:(storage:StoragePort)=>Promise<T>):Promise<T>;
}
export class CloudStore implements StateStore {
 constructor(private storage:StoragePort){}
 private async load(storage:StoragePort):Promise<StateData>{
  const count=await storage.get<number>('state-count');if(count===undefined)return emptyState();
  if(!Number.isInteger(count)||count<1||count>250)throw new Error('state_invalid_or_unreadable');
  let json='';for(let i=0;i<count;i++){const part=await storage.get<string>('state-'+i);if(typeof part!=='string')throw new Error('state_invalid_or_unreadable');json+=part;}
  if(Buffer.byteLength(json)>2_000_000)throw new Error('state_capacity_exceeded');
  return State.parse(JSON.parse(json));
 }
 async read(){return this.storage.transaction(s=>this.load(s));}
 async transaction<T>(mutate:(state:StateData)=>T|Promise<T>):Promise<T>{return this.storage.transaction(async storage=>{
  const state=await this.load(storage),result=await mutate(state);state.revision++;State.parse(state);const text=JSON.stringify(state);
  if(Buffer.byteLength(text)>2_000_000)throw new Error('state_capacity_exceeded');
  // 8000 UTF-16 code units <= 32000 UTF-8 bytes, safely below 128 KiB/value.
  const old=await storage.get<number>('state-count')??0,count=Math.ceil(text.length/8000);
  for(let i=0;i<count;i++)await storage.put('state-'+i,text.slice(i*8000,(i+1)*8000));
  for(let i=count;i<old;i++)await storage.delete('state-'+i);
  await storage.put('state-count',count);return structuredClone(result);
 });}
}
const Auth=z.object({epoch:z.string().default(''),sessions:z.array(z.object({hash:z.string(),csrf:z.string(),expires:z.number()})).max(100),minute:z.number(),logins:z.number(),calls:z.number(),day:z.string(),daily:z.number()});
const EVENT_ANNOUNCEMENT_CHANNEL_KEY='unity-event-announcement-channel-v1';
const EVENT_DEADLINE_WATCH_KEY='unity-event-deadline-watch-v1';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const equal=(a:string,b:string)=>timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
export type CloudEnv={AI?:AIPort;DISCORD_PUBLIC_KEY?:string;UNITY_ANALYTICS_READ_TOKEN?:string;UNITY_GITHUB_TOKEN?:string;DISCORD_BOT_TOKEN?:string;UNITY_ADMIN_TOKEN?:string;UNITY_PUBLIC_ORIGIN?:string;UNITY_FREE_CLOUD_CONFIRMED?:string};
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'Strict-Transport-Security':'max-age=31536000'};
async function readBody(req:Request){
 const reader=req.body?.getReader();if(!reader)return {};
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>64000){await reader.cancel();throw new Error('request_invalid');}chunks.push(r.value);}
 try{return JSON.parse(Buffer.concat(chunks).toString());}catch{throw new Error('request_invalid');}
}
export class CloudConsole {
 private store:CloudStore;private engine:Engine;
 constructor(private storage:StoragePort,private env:CloudEnv){this.store=new CloudStore(storage);this.engine=new Engine(this.store);}
 private async syncEventBoardsAndReminders(){
  const state=await this.store.read().catch(()=>null);
  const eventBoards=await syncEventPlansFromAnalytics(this.storage,state?.analytics?.snapshot??null).catch(()=>({status:'failed',created:0,updated:0,unchanged:0}));
  const channelId=await this.storage.get<string>(EVENT_ANNOUNCEMENT_CHANNEL_KEY).catch(()=>undefined);
  const eventReminders=await runEventReminders(this.storage,this.env.DISCORD_BOT_TOKEN??'',typeof channelId==='string'?channelId:undefined).catch(async error=>{
   await notifyOperationsFailure(this.env.DISCORD_BOT_TOKEN??'','event-reminders',error instanceof Error?error.message:'event_reminders_failed');
   return {status:'failed',posted:0,failed:1,skipped:0};
  });
  if(eventReminders.failed>0&&eventReminders.status!=='failed')await notifyOperationsFailure(this.env.DISCORD_BOT_TOKEN??'','event-reminders','discord_reminder_post_failed');
  return {eventBoards,eventReminders};
 }
 async fetch(req:Request):Promise<Response>{
  const json=(data:unknown,status=200,extra:Record<string,string>={})=>Response.json(data,{status,headers:{...headers,...extra}});
  if((this.env.UNITY_ADMIN_TOKEN?.length??0)<32||this.env.UNITY_FREE_CLOUD_CONFIRMED!=='true')return json({error:'cloud_configuration_required'},503);
  const url=new URL(req.url),mutation=req.method!=='GET',origin=this.env.UNITY_PUBLIC_ORIGIN??'';
  if(!origin.startsWith('https://')||url.origin!==origin)return json({error:'origin_rejected'},403);
  if(mutation&&req.headers.get('Origin')!==origin)return json({error:'origin_rejected'},403);
  if(req.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'origin_rejected'},403);
  const path=url.pathname;
  if(path==='/_internal/discord-agent-status'){
   if(req.method!=='GET'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{
    await this.engine.expireApprovals();const state=await this.store.read(),summary=view(state),experiments=await readExperiments(this.storage),dailyValue=await this.storage.get(DAILY_KEY),daily=dailyValue?DailyRecord.parse(dailyValue):null;const roadmap=await readImprovementRoadmap(this.storage),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    return json({
     stopped:state.stopped,
     tasks:{open:summary.taskOverview.open,failed:summary.taskOverview.failed,awaitingHuman:summary.taskOverview.awaitingHuman,awaitingApproval:state.tasks.filter(task=>task.status==='awaiting_approval').length,approvalExpired:state.approvals.filter(approval=>approval.status==='expired').length,overdue:summary.taskOverview.overdue.count,stalled:summary.taskOverview.stagnation.items.length},roadmap:{open:roadmap.filter(item=>['planned','in_progress'].includes(item.status)).length,overdue:roadmap.filter(item=>['planned','in_progress'].includes(item.status)&&!!item.dueDate&&item.dueDate<today).length},
     experiments:{total:experiments.length,planned:experiments.filter(x=>x.status==='planned').length,implemented:experiments.filter(x=>x.status==='implemented').length,evaluated:experiments.filter(x=>x.status==='evaluated').length},
     daily:daily?{status:daily.status,created:daily.created,startedAt:daily.startedAt}:null,
     integrations:{analytics:!!state.analytics?.snapshot&&!state.analytics.error,github:!!state.github?.snapshot&&!state.github.error},
     communityOps:await operationsOverview(this.storage)
    });
   }catch{return json({error:'status_unavailable'},503);}
  }
  if(path==='/_internal/discord-approval-queue'){
   if(req.method!=='GET'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{
    await this.engine.expireApprovals();
    const state=await this.store.read();
    const pending=state.tasks.filter(task=>task.status==='awaiting_approval');
    const items=pending.sort((a,b)=>a.priority-b.priority||a.createdAt.localeCompare(b.createdAt)).slice(0,10).map(task=>({id:task.id.slice(0,8),priority:task.priority,createdAt:task.createdAt}));
    return json({total:pending.length,items});
   }catch{return json({error:'approval_queue_unavailable'},503);}
  }
  if(path==='/_internal/discord-weekly-report'){
   if(req.method!=='GET'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{return json({report:await readLatestWeeklyReport(this.storage)});}catch{return json({error:'weekly_report_unavailable'},503);}
  }
  if(path==='/_internal/discord-incidents'){
   if(req.method!=='GET'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{
    const incidents=await readSystemIncidents(this.storage);
    const items=incidents.sort((a,b)=>b.lastSeenAt.localeCompare(a.lastSeenAt)).slice(0,5).map(item=>({key:item.key,status:item.status,occurrenceCount:item.occurrenceCount,lastSeenAt:item.lastSeenAt,resolved:item.resolvedAt!==null}));
    return json({total:incidents.length,unresolved:incidents.filter(item=>item.resolvedAt===null).length,items});
   }catch{return json({error:'incident_history_unavailable'},503);}
  }
  if(path==='/_internal/discord-ai-claim'){
   if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{
    const input=z.object({interactionId:z.string().regex(/^\d{17,20}$/),userId:z.string().regex(/^\d{17,20}$/)}).strict().parse(await readBody(req));
    const day=new Date().toISOString().slice(0,10);
    const allowed=await this.storage.transaction(async storage=>{
     type Budget={day:string;count:number;ids:string[];users:Record<string,number>};
     const current=await storage.get<Budget>('discord-ai-budget');
     if(current!==undefined&&(!current||typeof current.day!=='string'||!Number.isInteger(current.count)||!Array.isArray(current.ids)||current.ids.some(id=>typeof id!=='string')||(current.users!==undefined&&(!current.users||typeof current.users!=='object'||Array.isArray(current.users)||Object.values(current.users).some(value=>!Number.isInteger(value)||value<0)))))return false;
     const state:Budget=current?.day===day?{...current,users:current.users??{}}:{day,count:0,ids:[],users:{}};
     if(state.ids.includes(input.interactionId)||state.count>=20||(state.users[input.userId]??0)>=2)return false;
     state.count+=1;state.users[input.userId]=(state.users[input.userId]??0)+1;state.ids=[...state.ids,input.interactionId].slice(-40);
     await storage.put('discord-ai-budget',state);return true;
    });
    return json({allowed});
   }catch{return json({error:'request_invalid'},400);}
  }
  if(path==='/_internal/discord-ops'){
   if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   try{
    const input=z.object({action:z.enum(['overview','inquiry_create','inquiry_list','inquiry_update','event_create','event_list','event_step','event_metrics','event_channel_set','event_announcement_status','event_ops_digest','event_deadline_digest','event_retro_save','event_reminder_draft','task_list','task_detail','task_priority']),category:z.string().max(30).optional(),caseId:z.string().max(8).optional(),status:z.string().max(20).optional(),title:z.string().max(100).optional(),date:z.string().max(10).optional(),activity:z.string().max(20).optional(),eventId:z.string().max(8).optional(),stepId:z.string().max(20).optional(),channelId:z.string().max(20).optional(),taskId:z.string().max(36).optional(),priority:z.coerce.number().int().min(1).max(3).optional(),applications:z.coerce.number().int().min(0).max(1000).optional(),attended:z.coerce.number().int().min(0).max(1000).optional(),satisfaction:z.coerce.number().int().min(1).max(5).optional()}).strict().parse(await readBody(req));
    if(input.action==='event_announcement_status'){
     const channelId=await this.storage.get<string>(EVENT_ANNOUNCEMENT_CHANNEL_KEY);
     return json(await readWeeklyAnnouncementStatus(this.storage,typeof channelId==='string'&&/^\d{17,20}$/.test(channelId)));
    }
    if(input.action==='event_channel_set'){
     const channelId=input.channelId??'';
     if(!/^\d{17,20}$/.test(channelId))return json({error:'channel_id_invalid'},400);
     if(!this.env.DISCORD_BOT_TOKEN)return json({error:'discord_bot_not_configured'},503);
     const response=await fetch('https://discord.com/api/v10/channels/'+channelId,{headers:{Authorization:'Bot '+this.env.DISCORD_BOT_TOKEN,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
     if(!response.ok)return json({error:'channel_verification_failed'},403);
     const channel=await response.json() as Record<string,unknown>;
     if(channel.id!==channelId||channel.guild_id!=='1585593468904931341'||channel.name!=='イベント情報'||(channel.type!==0&&channel.type!==5))return json({error:'target_must_be_unity_event_channel'},400);
     await this.storage.put(EVENT_ANNOUNCEMENT_CHANNEL_KEY,channelId);
     return json({configured:true,channelName:'イベント情報'});
    }
    if(input.action==='task_list'||input.action==='task_detail'){
     const state=await this.store.read(),open=state.tasks.filter(task=>!['succeeded'].includes(task.status)).sort((a,b)=>a.priority-b.priority||a.createdAt.localeCompare(b.createdAt));
     if(input.action==='task_list')return json({total:open.length,items:open.slice(0,10).map(task=>({id:task.id,priority:task.priority,status:task.status,createdAt:task.createdAt,updatedAt:task.updatedAt,dueAt:task.dueAt??null,steps:task.steps.length,completed:task.steps.filter(step=>step.status==='done').length,actions:task.steps.map(step=>step.agent+'.'+step.action)}))});
     const task=state.tasks.find(item=>item.id===input.taskId);if(!task)return json({error:'task_missing'},404);
     return json({id:task.id,priority:task.priority,status:task.status,createdAt:task.createdAt,updatedAt:task.updatedAt,dueAt:task.dueAt??null,attempts:task.attempts,error:task.error,steps:task.steps.map(step=>({agent:step.agent,action:step.action,status:step.status}))});
    }
    if(input.action==='task_priority'){
     const taskId=input.taskId??'',priority=input.priority??0;
     if(!/^[0-9a-f-]{36}$/i.test(taskId)||![1,2,3].includes(priority))return json({error:'task_priority_invalid'},400);
     const updated=await this.store.transaction(state=>{
      const task=state.tasks.find(item=>item.id===taskId);if(!task)throw new Error('task_missing');
      if(!['queued','blocked','paused','failed'].includes(task.status))throw new Error('task_priority_locked');
      task.priority=priority;task.updatedAt=new Date().toISOString();audit(state,'task_priority_changed',task.updatedAt,task.id);
      return {id:task.id,priority:task.priority,status:task.status};
     });
     return json(updated);
    }
    if(input.action==='event_ops_digest'){const state=await this.store.read();await syncEventPlansFromAnalytics(this.storage,state.analytics?.snapshot??null).catch(()=>null);return json(await readEventOperationsDigest(this.storage));}
    if(input.action==='event_deadline_digest'){
     const digest=await readEventOperationsDigest(this.storage),last=await this.storage.get<{day:string;scannedAt:string;pending:number}> (EVENT_DEADLINE_WATCH_KEY);
     return json({...digest,lastScanAt:last?.scannedAt??null,lastScanDay:last?.day??null});
    }
    if(input.action==='event_reminder_draft')return json(await buildEventReminderDraft(this.storage,input.eventId??''));
    if(input.action==='event_retro_save')return json(await saveEventRetrospective(this.storage,{eventId:input.eventId??'',applications:input.applications??-1,attended:input.attended??-1,satisfaction:input.satisfaction??-1}));
    if(input.action==='overview')return json(await operationsOverview(this.storage));
    if(input.action==='inquiry_create')return json(await createInquiry(this.storage,input.category??''));
    if(input.action==='inquiry_list')return json(await listInquiries(this.storage));
    if(input.action==='inquiry_update')return json(await updateInquiry(this.storage,input.caseId??'',input.status??''));
    if(input.action==='event_create')return json(await createEventPlan(this.storage,{title:input.title??'',date:input.date??'',activity:input.activity??''}),201);
    if(input.action==='event_list'){const state=await this.store.read();await syncEventPlansFromAnalytics(this.storage,state.analytics?.snapshot??null).catch(()=>null);return json(await listEventPlans(this.storage,state.analytics?.snapshot??null));}
    if(input.action==='event_step')return json(await updateEventStep(this.storage,input.eventId??'',input.stepId??'',input.status??''));
    const state=await this.store.read();return json(await readEventMetrics(state.analytics?.snapshot??null));
   }catch(error){const code=error instanceof Error?error.message:'discord_ops_failed';const status=code==='task_priority_locked'?409:code.endsWith('_missing')?404:code.endsWith('_invalid')?400:503;return json({error:status===503?'discord_ops_unavailable':code},status);}
  }
  if(path==='/_internal/event-deadline-watch'){
   if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   const now=new Date(),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
   try{
    const digest=await readEventOperationsDigest(this.storage,now),record={day,scannedAt:now.toISOString(),pending:digest.pending,items:digest.items.slice(0,20)};
    const outcome=await this.storage.transaction(async storage=>{
     const previous=await storage.get<{day:string;scannedAt:string;pending:number}>(EVENT_DEADLINE_WATCH_KEY);
     if(previous?.day===day)return {status:'already_processed',day,scannedAt:previous.scannedAt,pending:previous.pending};
     await storage.put(EVENT_DEADLINE_WATCH_KEY,record);
     return {status:'scanned',...record};
    });
    return json(outcome);
   }catch{return json({error:'event_deadline_watch_failed'},503);}
  }
  if(path==='/_internal/weekly-event-announcement'){
   if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
   const state=await this.store.read(),announcement=buildWeeklyEventAnnouncement(state.analytics?.snapshot??null);
   if(announcement.status==='skipped')return json({status:'skipped',reason:announcement.reason,weekKey:announcement.weekKey});
   if(!this.env.DISCORD_BOT_TOKEN)return json({status:'skipped',reason:'discord_bot_not_configured',weekKey:announcement.weekKey});
   const channelId=await this.storage.get<string>(EVENT_ANNOUNCEMENT_CHANNEL_KEY);
   if(!channelId||!/^\d{17,20}$/.test(channelId))return json({status:'skipped',reason:'announcement_channel_not_configured',weekKey:announcement.weekKey});
   const claimed=await claimWeeklyAnnouncement(this.storage,announcement.weekKey);
   if(!claimed)return json({status:'already_processed_or_in_progress',weekKey:announcement.weekKey});
   try{
    const headers={Authorization:'Bot '+this.env.DISCORD_BOT_TOKEN,Accept:'application/json'};
    const channelResponse=await fetchDiscord('https://discord.com/api/v10/channels/'+channelId,{headers});
    if(!channelResponse.ok)throw new Error('discord_channel_lookup_failed');
    const channel=await channelResponse.json() as Record<string,unknown>;
    if(channel.id!==channelId||channel.guild_id!=='1585593468904931341'||channel.name!=='イベント情報'||(channel.type!==0&&channel.type!==5))throw new Error('event_announcement_channel_rejected');
    const nonce='unity-'+announcement.weekKey.replace(/-/g,'');
    const posted=await fetchDiscord('https://discord.com/api/v10/channels/'+channelId+'/messages',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({content:announcement.content,components:announcement.components,allowed_mentions:{parse:[]},nonce,enforce_nonce:true})});
    if(!posted.ok)throw new Error('discord_announcement_post_failed');
    const message=await posted.json() as {id?:unknown};
    if(typeof message.id!=='string'||!/^\d{17,20}$/.test(message.id))throw new Error('discord_announcement_response_invalid');
    await finishWeeklyAnnouncement(this.storage,announcement.weekKey,{status:'sent',messageId:message.id});
    return json({status:'published',weekKey:announcement.weekKey,eventCount:announcement.eventCount});
   }catch(error){
    await finishWeeklyAnnouncement(this.storage,announcement.weekKey,{status:'failed'});
    await notifyOperationsFailure(this.env.DISCORD_BOT_TOKEN??'','weekly-event-announcement',error instanceof Error?error.message:'weekly_event_announcement_failed');
    return json({error:'weekly_event_announcement_failed',weekKey:announcement.weekKey},503);
   }
  }
  if(path==='/_internal/daily'){if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN))return json({error:'unauthorized'},401);try{const previous=await this.storage.get(DAILY_KEY);if(previous)await recordOperationDay(this.store,DailyRecord.parse(previous)).catch(()=>null);const daily=await runDaily(this.store,this.storage,this.env.UNITY_ANALYTICS_READ_TOKEN??'');if(['success','partial'].includes(daily.status))await runFreeAI(this.store,this.env.AI,this.env.UNITY_FREE_CLOUD_CONFIRMED==='true');const github=await syncGitHub(this.store,new GitHubReader((input,init)=>fetch(input,init),()=>new Date(),this.env.UNITY_GITHUB_TOKEN??'')).then(value=>({status:value.status})).catch(()=>({status:'failed'}));const history=await recordOperationDay(this.store,daily).catch(()=>({status:'blocked'}));const discordReady=/^[0-9a-f]{64}$/i.test(this.env.DISCORD_PUBLIC_KEY??'')&&!!this.env.AI&&this.env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(this.env.UNITY_ADMIN_TOKEN?.length??0)>=32&&this.env.UNITY_PUBLIC_ORIGIN===origin;const eventAutomation=await this.syncEventBoardsAndReminders();const alert=await runOperationsAlert(this.store,this.storage,daily,this.env.DISCORD_BOT_TOKEN??'',!!this.env.AI,discordReady).then(value=>value).catch(()=>({status:'failed'}));const operations=await runAutonomousOperations(this.store,this.storage,daily,!!this.env.AI,discordReady).catch(()=>({status:'failed',created:0,blocked:1}));return json({...daily,history,github,alert,operations,...eventAutomation});}catch{return json({error:'daily_run_failed'},503);}}
  if(path==='/_internal/daily-watchdog'){if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN))return json({error:'unauthorized'},401);try{const value=await this.storage.get(DAILY_KEY),daily=value?DailyRecord.parse(value):null;const discordReady=/^[0-9a-f]{64}$/i.test(this.env.DISCORD_PUBLIC_KEY??'')&&!!this.env.AI&&this.env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(this.env.UNITY_ADMIN_TOKEN?.length??0)>=32&&this.env.UNITY_PUBLIC_ORIGIN===origin;const eventAutomation=await this.syncEventBoardsAndReminders();const alert=await runOperationsAlert(this.store,this.storage,daily,this.env.DISCORD_BOT_TOKEN??'',!!this.env.AI,discordReady).then(result=>result).catch(()=>({status:'failed'}));const operations=await runAutonomousOperations(this.store,this.storage,daily,!!this.env.AI,discordReady).catch(()=>({status:'failed',created:0,blocked:1}));return json({status:'watchdog_checked',alert,operations,...eventAutomation});}catch{return json({error:'watchdog_failed'},503);}}
  if(path==='/_internal/weekly-report'){if(req.method!=='POST'||!equal(req.headers.get('Authorization')??'','Bearer '+this.env.UNITY_ADMIN_TOKEN))return json({error:'unauthorized'},401);try{return json(await runWeeklyReport(this.store,this.storage,this.env.AI,this.env.DISCORD_BOT_TOKEN??''));}catch{return json({error:'weekly_report_failed'},503);}}
  if(path==='/api/health'&&req.method==='GET')return json({status:'cloud_ready'});
  try{
   const now=Date.now(),minute=Math.floor(now/60000),day=new Date(now).toISOString().slice(0,10);
   const access=await this.storage.transaction(async s=>{
    const auth=Auth.parse(await s.get('auth')??{sessions:[],minute,logins:0,calls:0,day,daily:0});
    const epoch=digest(this.env.UNITY_ADMIN_TOKEN!);if(auth.epoch!==epoch){auth.epoch=epoch;auth.sessions=[];}
    auth.sessions=auth.sessions.filter(s=>s.expires>now);
    if(auth.minute!==minute){auth.minute=minute;auth.logins=0;auth.calls=0;}
    if(auth.day!==day){auth.day=day;auth.daily=0;}
    const sid=(req.headers.get('cookie')??'').split(';').map(s=>s.trim()).find(s=>s.startsWith('unity_session='))?.slice(14)??'';
    const session=auth.sessions.find(s=>equal(s.hash,digest(sid)));
    const login=path==='/api/login'&&req.method==='POST';
    if(login)auth.logins++;else if(session){auth.daily++;auth.calls++;}
    const limited=login?auth.logins>5:!!session&&(auth.daily>2000||auth.calls>120);
    // Saturate counters to avoid unlimited growth under hostile traffic.
    auth.daily=Math.min(auth.daily,2001);auth.calls=Math.min(auth.calls,121);auth.logins=Math.min(auth.logins,6);
    if(login||session)await s.put('auth',auth);return {session,limited};
   });
   const safetyOperation=access.session&&req.method==='POST'&&['/api/stop','/api/logout'].includes(path);
   if(access.limited&&!safetyOperation)return json({error:'rate_limited'},429);
   if(path==='/api/login'&&req.method==='POST'){
    const input=z.object({token:z.string().max(512)}).strict().parse(await readBody(req));
    if(!equal(input.token,this.env.UNITY_ADMIN_TOKEN!))return json({error:'unauthorized'},401);
    const sid=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url');
    await this.storage.transaction(async s=>{const auth=Auth.parse(await s.get('auth'));if(auth.sessions.length>=100)throw new Error('session_capacity');auth.sessions.push({hash:digest(sid),csrf,expires:now+3600000});await s.put('auth',auth);});
    return json({ok:true,csrf},200,{'Set-Cookie':`unity_session=${sid}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600`});
   }
   if(!access.session)return json({error:'unauthorized'},401);
   if(mutation&&!equal(req.headers.get('x-csrf-token')??'',access.session.csrf))return json({error:'csrf_rejected'},403);
   if(path==='/api/logout'&&req.method==='POST'){
    await this.storage.transaction(async s=>{const a=Auth.parse(await s.get('auth'));a.sessions=a.sessions.filter(x=>x.hash!==access.session!.hash);await s.put('auth',a);});
    return json({ok:true},200,{'Set-Cookie':'unity_session=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
   }
   if(path==='/api/state'&&req.method==='GET'){
    await this.engine.expireApprovals();const rawState=await this.store.read(),data=view(rawState),last=await this.storage.get(DAILY_KEY),daily=last?DailyRecord.parse(last):null,experiments=await readExperiments(this.storage),automation=automationHealth(rawState,daily,!!this.env.AI),discordReady=/^[0-9a-f]{64}$/i.test(this.env.DISCORD_PUBLIC_KEY??'')&&!!this.env.AI&&this.env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(this.env.UNITY_ADMIN_TOKEN?.length??0)>=32&&this.env.UNITY_PUBLIC_ORIGIN===url.origin;const diagnostics=systemDiagnostics(rawState,daily,!!this.env.AI,discordReady),incidentHistory=await recordSystemIncidents(this.storage,diagnostics.items),incidentInsights=buildIncidentInsights(incidentHistory.items),incidentRecommendations=buildIncidentRecommendations(diagnostics.items,incidentHistory.items);return json({...data,experiments:experiments.map(item=>({...item,effect:effectSummary(item)})),freeAIConfigured:!!this.env.AI,automation:{schedule:'毎日07:40（日本時間）',lastRun:daily,health:automation},systemDiagnostics:diagnostics,incidentHistory:incidentHistory.items,incidentHistoryStatus:incidentHistory.recordingStatus,incidentInsights,incidentRecommendations,improvementRoadmap:await readImprovementRoadmap(this.storage),usage:{...data.usage,mode:'cloud_rules_only',cloudUsage:null}});
   }
   if(req.method!=='POST')return json({error:'not_found'},404);
   if(path==='/api/roadmap'&&req.method==='POST'){
    const input=z.object({key:z.string().min(1).max(40)}).strict().parse(await readBody(req));
    const rawState=await this.store.read(),last=await this.storage.get(DAILY_KEY),daily=last?DailyRecord.parse(last):null;
    const discordReady=/^[0-9a-f]{64}$/i.test(this.env.DISCORD_PUBLIC_KEY??'')&&!!this.env.AI&&this.env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(this.env.UNITY_ADMIN_TOKEN?.length??0)>=32&&this.env.UNITY_PUBLIC_ORIGIN===url.origin;
    const diagnostics=systemDiagnostics(rawState,daily,!!this.env.AI,discordReady),recommendations=buildIncidentRecommendations(diagnostics.items,await readSystemIncidents(this.storage));
    const recommendation=recommendations.find(x=>x.key===input.key);if(!recommendation)return json({error:'roadmap_recommendation_missing'},404);
    return json(await addRoadmapRecommendation(this.storage,recommendation),201);
   }
   const roadmapMatch=path.match(/^\/api\/roadmap\/([0-9a-f-]{36})$/);
   if(roadmapMatch&&req.method==='POST')return json(await updateRoadmapItem(this.storage,z.uuid().parse(roadmapMatch[1]),await readBody(req)));
   const incidentResponseMatch=path.match(/^\/api\/incidents\/([0-9a-f-]{36})\/responses$/);
   if(incidentResponseMatch){const id=z.uuid().parse(incidentResponseMatch[1]);const input=await readBody(req);return json(await recordIncidentResponse(this.storage,id,input));}
   if(path==='/api/experiments'){
    const input=z.object({idempotencyKey:z.string().min(8).max(128),taskId:z.string().uuid(),title:z.string().min(1).max(120),hypothesis:z.string().min(1).max(1000),metric:z.string().min(1).max(80),unit:z.string().min(1).max(24),direction:z.enum(['increase','decrease']),baselineValue:z.number().finite(),baselineSource:z.string().min(1).max(500)}).strict().parse(await readBody(req));
    assertNoCredentials(input);const state=await this.store.read();if(!state.tasks.some(t=>t.id===input.taskId))return json({error:'experiment_task_missing'},400);
    return json(await createExperiment(this.storage,input));
   }
   const experimentMatch=path.match(/^\/api\/experiments\/([0-9a-f-]{36})\/(implemented|follow-up)$/);
   if(experimentMatch){
    const id=z.uuid().parse(experimentMatch[1]);
    if(experimentMatch[2]==='implemented')return json(await markExperimentImplemented(this.storage,id));
    const input=await readBody(req);assertNoCredentials(input);return json(await addExperimentFollowup(this.storage,id,input));
   }
   if(path==='/api/tasks')return json(await this.engine.createAndAdvance(await readBody(req)),201);
   if(path==='/api/run')return json(await this.engine.runNext());
   if(path==='/api/stop'){const input=z.object({stopped:z.boolean()}).strict().parse(await readBody(req));if(access.limited&&!input.stopped)return json({error:'rate_limited'},429);return json(await this.engine.stop(input.stopped));}
   if(path==='/api/analytics/sync')return json(await syncAndPlanAnalytics(this.store,this.env.UNITY_ANALYTICS_READ_TOKEN??''));
   if(path==='/api/github/sync'){const workerFetch:typeof fetch=(input,init)=>fetch(input,init);return json(await syncGitHub(this.store,new GitHubReader(workerFetch,()=>new Date(),this.env.UNITY_GITHUB_TOKEN??'')));}
   if(path==='/api/github/tasks'){
    const input=z.object({key:z.string().max(120)}).strict().parse(await readBody(req));const finding=(await this.store.read()).github?.snapshot?.findings.find(f=>f.key===input.key);
    if(!finding)return json({error:'github_finding_missing'},400);const ci=finding.kind==='ci_failure';
    return json(await this.engine.createAndAdvance({instruction:ci?`GitHub CI run #${finding.number}の失敗原因を調査して`:`GitHub Issue #${finding.number}の対応状況を確認して`,priority:ci?1:2,idempotencyKey:'github-source-'+finding.key.replace(':','-')}));
   }
   const match=path.match(/^\/api\/tasks\/([0-9a-f-]{36})\/(pause|resume|handoff|approve|reject)$/);
   if(match){const id=z.uuid().parse(match[1]);switch(match[2]){
    case 'pause':return json(await this.engine.pause(id));case 'resume':return json(await this.engine.resume(id));case 'handoff':return json(await this.engine.handoff(id,await readBody(req)));
    case 'approve':{const input=z.object({operationHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(await readBody(req));const a=await this.engine.approve(id,input.operationHash);return json({id:a.id,expiresAt:a.expiresAt,executable:false});}case 'reject':return json(await this.engine.rejectApproval(id));
   }}
   return json({error:'not_found'},404);
  }catch(e){
   const safe=new Set(['request_invalid','secret_detected','repository_not_allowed','idempotency_conflict','dependency_missing','task_capacity_exceeded','request_capacity_exceeded','audit_capacity_exceeded','history_capacity_exceeded','handoff_not_expected','task_not_pauseable','task_not_resumable','approval_target_changed','approval_invalid','approval_not_expected','approval_already_active','approval_capacity_exceeded','state_capacity_exceeded','session_capacity','experiment_idempotency_conflict','experiment_capacity_exceeded','experiment_not_planned','experiment_not_implemented','experiment_reading_capacity','incident_not_found','incident_response_capacity','roadmap_capacity','roadmap_not_found','roadmap_date_invalid','task_priority_locked']);
   const code=e instanceof Error?e.message:'';const status=code==='task_priority_locked'?409:code.endsWith('_missing')?404:e instanceof z.ZodError||safe.has(code)?400:503;return json({error:e instanceof z.ZodError?'request_invalid':safe.has(code)||code.endsWith('_missing')||code==='task_priority_locked'?code:'operation_failed'},status);
  }
 }
}
