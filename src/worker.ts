import {CloudConsole,type CloudEnv,type StoragePort} from './cloud.js';
import {handleDiscordInteraction} from './discord-interactions.js';
import {fetchDiscord} from './discord-delivery.js';
import type {DiscordAgentStatus,DiscordApprovalQueue,DiscordIncidentSummary,DiscordWeeklyReport} from './discord-interactions.js';
interface Context {storage:StoragePort;blockConcurrencyWhile<T>(fn:()=>Promise<T>):Promise<T>}
interface Env extends CloudEnv {
 CONSOLE:{idFromName(name:string):unknown;get(id:unknown):{fetch(req:Request):Promise<Response>}};
 ASSETS:{fetch(req:Request):Promise<Response>};
 DISCORD_PUBLIC_KEY?:string;
 UNITY_MIX_BRIDGE_SECRET?:string;
 UNITY_MIX_URL?:string;
}
/** One object per installation; no user-controlled namespace/object selection. */
export class UnityConsole {
 private console:CloudConsole;
 constructor(private ctx:Context,env:CloudEnv){this.console=new CloudConsole(ctx.storage,env);}
 fetch(request:Request){if(['/_internal/daily','/_internal/weekly-report','/_internal/weekly-event-announcement','/_internal/event-deadline-watch'].includes(new URL(request.url).pathname))return this.console.fetch(request);return this.ctx.blockConcurrencyWhile(()=>this.console.fetch(request));}
}
export default {
 async scheduled(event:{cron?:string;scheduledTime?:number},env:Env):Promise<void>{
  const knownCrons=['40 22 * * *','15 23 * * *','30 23 * * SUN','0 0 * * 1'];
  if(!event.cron||!knownCrons.includes(event.cron))throw new Error('unknown_cron_schedule');
  if(env.UNITY_FREE_CLOUD_CONFIRMED!=='true'||(env.UNITY_ADMIN_TOKEN?.length??0)<32||!env.UNITY_PUBLIC_ORIGIN?.startsWith('https://'))return;
  const eventAnnouncement=event.cron==='0 0 * * 1',weekly=event.cron==='30 23 * * SUN',watchdog=event.cron==='15 23 * * *',daily=event.cron==='40 22 * * *',path=eventAnnouncement?'/_internal/weekly-event-announcement':weekly?'/_internal/weekly-report':watchdog?'/_internal/daily-watchdog':'/_internal/daily';
  const consoleObject=env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1'));
  const headers={Origin:env.UNITY_PUBLIC_ORIGIN,Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN};
  const req=new Request(env.UNITY_PUBLIC_ORIGIN+path,{method:'POST',headers});
  const response=await consoleObject.fetch(req);
  if(!response.ok)throw new Error(eventAnnouncement?'weekly_event_announcement_failed':weekly?'weekly_report_failed':watchdog?'daily_watchdog_failed':'daily_run_failed');
  if(daily){
   const deadlineRequest=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/event-deadline-watch',{method:'POST',headers});
   const deadlineResponse=await consoleObject.fetch(deadlineRequest);
   if(!deadlineResponse.ok)throw new Error('event_deadline_watch_failed');
   // Tuesday 07:40 JST: retry a failed Monday announcement from the existing daily cron,
   // avoiding a fifth cron trigger (Workers Free allows 5 cron triggers per account).
   if(new Date((event.scheduledTime??Date.now())+9*60*60*1000).getUTCDay()===2){const retryRequest=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/weekly-event-announcement',{method:'POST',headers});const retryResponse=await consoleObject.fetch(retryRequest);if(!retryResponse.ok)throw new Error('weekly_event_announcement_failed');}
  }
 },
 async fetch(request:Request,env:Env,ctx?:{waitUntil(promise:Promise<unknown>):void}):Promise<Response>{
  const url=new URL(request.url);
  if(request.method==='GET'&&url.pathname==='/api/discord/health'){
   const ready=/^[0-9a-f]{64}$/i.test(env.DISCORD_PUBLIC_KEY??'')&&!!env.AI&&env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(env.UNITY_ADMIN_TOKEN?.length??0)>=32&&env.UNITY_PUBLIC_ORIGIN===url.origin;
   return Response.json({status:ready?'discord_ready':'discord_not_ready'},{status:ready?200:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(url.pathname==='/api/discord/interactions')return handleDiscordInteraction(request,env.DISCORD_PUBLIC_KEY,undefined,{
   ai:env.AI,
   freeConfirmed:env.UNITY_FREE_CLOUD_CONFIRMED==='true',
   weeklyReport:async()=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('weekly_report_not_configured');
    const internal=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/discord-weekly-report',{method:'GET',headers:{Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)throw new Error('weekly_report_unavailable');
    return await response.json() as DiscordWeeklyReport;
   },
   incidentSummary:async()=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('incident_history_not_configured');
    const internal=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/discord-incidents',{method:'GET',headers:{Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)throw new Error('incident_history_unavailable');
    return await response.json() as DiscordIncidentSummary;
   },
   approvalQueue:async()=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('approval_queue_not_configured');
    const internal=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/discord-approval-queue',{method:'GET',headers:{Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)throw new Error('approval_queue_unavailable');
    return await response.json() as DiscordApprovalQueue;
   },
   agentStatus:async()=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('status_not_configured');
    const origin=env.UNITY_PUBLIC_ORIGIN;
    const internal=new Request(origin+'/_internal/discord-agent-status',{method:'GET',headers:{Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)throw new Error('status_unavailable');
    return await response.json() as DiscordAgentStatus;
   },
   operations:async(action,input={})=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('discord_ops_not_configured');
    const internal=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/discord-ops',{method:'POST',headers:{Origin:env.UNITY_PUBLIC_ORIGIN,Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({action,...input})});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok){
     let code='discord_ops_unavailable';
     try{const body=await response.json() as {error?:unknown};if(typeof body.error==='string'&&/^[a-z0-9_]{1,64}$/.test(body.error))code=body.error;}catch{}
     throw new Error(code);
    }
    return await response.json() as Record<string,unknown>;
   },
   createMixRoom:async()=>{
    const secret=env.UNITY_MIX_BRIDGE_SECRET??'';
    const base=(env.UNITY_MIX_URL??'https://unity-mix.onrender.com').replace(/\/$/,'');
    if(secret.length<32||!/^https:\/\/[^\s]+$/.test(base))throw new Error('mix_bridge_not_configured');
    const response=await fetch(base+'/api/discord/rooms',{method:'POST',headers:{'Content-Type':'application/json','x-unity-discord-key':secret},body:JSON.stringify({settings:{rounds:6}}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('mix_room_create_failed');
    const room=await response.json() as {code?:unknown;joinUrl?:unknown};
    if(typeof room.code!=='string'||typeof room.joinUrl!=='string'||new URL(room.joinUrl).origin!==new URL(base).origin)throw new Error('mix_room_invalid');
    return {code:room.code,joinUrl:room.joinUrl};
   },
   waitUntil:ctx?promise=>ctx.waitUntil(promise):undefined,
   claimAsk:async (interactionId,userId)=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')return false;
    const origin=env.UNITY_PUBLIC_ORIGIN;
    const internal=new Request(origin+'/_internal/discord-ai-claim',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({interactionId,userId})});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)return false;
    const result=await response.json() as {allowed?:unknown};return result.allowed===true;
   },
   completeAsk:async(token,applicationId,content)=>{
    const response=await fetchDiscord('https://discord.com/api/v10/webhooks/'+applicationId+'/'+token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}})},{attempts:2});
    if(!response.ok)throw new Error('discord_followup_failed');
   }
  });
  if(request.method==='GET'&&['/','/app.js','/style.css'].includes(url.pathname)){
   const result=await env.ASSETS.fetch(request),response=new Response(result.body,result);
   response.headers.set('Cache-Control','no-store');response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('Referrer-Policy','no-referrer');response.headers.set('Strict-Transport-Security','max-age=31536000');
   response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");return response;
  }
  if(!url.pathname.startsWith('/api/'))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  return env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(request);
 }
};
