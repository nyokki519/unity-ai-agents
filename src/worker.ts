import {CloudConsole,type CloudEnv,type StoragePort} from './cloud.js';
import {handleDiscordInteraction} from './discord-interactions.js';
import type {DiscordAgentStatus,DiscordUpcomingEvent} from './discord-interactions.js';
interface Context {storage:StoragePort;blockConcurrencyWhile<T>(fn:()=>Promise<T>):Promise<T>}
interface Env extends CloudEnv {
 CONSOLE:{idFromName(name:string):unknown;get(id:unknown):{fetch(req:Request):Promise<Response>}};
 ASSETS:{fetch(req:Request):Promise<Response>};
 DISCORD_PUBLIC_KEY?:string;
 UNITY_ANALYTICS_WRITE_TOKEN?:string;
}
/** One object per installation; no user-controlled namespace/object selection. */
export class UnityConsole {
 private console:CloudConsole;
 constructor(private ctx:Context,env:CloudEnv){this.console=new CloudConsole(ctx.storage,env);}
 fetch(request:Request){if(['/_internal/daily','/_internal/weekly-report'].includes(new URL(request.url).pathname))return this.console.fetch(request);return this.ctx.blockConcurrencyWhile(()=>this.console.fetch(request));}
}
async function recordDiscordCommandUsage(command:string,token:string|undefined):Promise<void>{
 if(!token||token.length<32)return;
 try{
  await fetch('https://unity-analytics.vercel.app/api/agent/discord-usage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({command}),redirect:'error',signal:AbortSignal.timeout(2500)});
 }catch{ /* Aggregate telemetry must never affect the Discord response; never log payloads or secrets. */ }
}
async function fetchUpcomingEvents():Promise<DiscordUpcomingEvent[]>{
 const response=await fetch('https://unity-analytics.vercel.app/api/public/registration-events',{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw new Error('events_unavailable');
 const payload=await response.json() as {events?:unknown};
 if(!payload||!Array.isArray(payload.events))throw new Error('events_invalid');
 const now=Date.now();
 return payload.events.flatMap((value):DiscordUpcomingEvent[]=>{
  if(!value||typeof value!=='object')return [];
  const item=value as Record<string,unknown>;
  const title=typeof item.title==='string'?item.title.trim().slice(0,120):'';
  const startsAt=typeof item.startsAt==='string'?item.startsAt:'';
  if(!title||!Number.isFinite(Date.parse(startsAt))||Date.parse(startsAt)<=now)return [];
  const rawUrl=typeof item.url==='string'?item.url:null;
  let url:string|null=null;
  if(rawUrl){try{const parsed=new URL(rawUrl);if(parsed.protocol==='https:'&&['tunagate.com','www.tunagate.com'].includes(parsed.hostname)&&/^\\/event\\/\\d+\\/?$/.test(parsed.pathname)&&!parsed.search&&!parsed.hash&&!parsed.username&&!parsed.password)url=parsed.href;}catch{}}
  const endsAt=typeof item.endsAt==='string'&&Number.isFinite(Date.parse(item.endsAt))&&Date.parse(item.endsAt)>=Date.parse(startsAt)?item.endsAt:null;
  return [{title,startsAt,endsAt,category:typeof item.category==='string'?item.category.slice(0,40):'交流会',location:typeof item.location==='string'?item.location.slice(0,80):null,url}];
 }).sort((a,b)=>a.startsAt.localeCompare(b.startsAt)).slice(0,10);
}
export default {
 async scheduled(event:{cron?:string},env:Env):Promise<void>{
  if(env.UNITY_FREE_CLOUD_CONFIRMED!=='true'||(env.UNITY_ADMIN_TOKEN?.length??0)<32||!env.UNITY_PUBLIC_ORIGIN?.startsWith('https://'))return;
  const weekly=event.cron==='30 23 * * SUN',path=weekly?'/_internal/weekly-report':'/_internal/daily';
  const req=new Request(env.UNITY_PUBLIC_ORIGIN+path,{method:'POST',headers:{Origin:env.UNITY_PUBLIC_ORIGIN,Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
  const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(req);if(!response.ok)throw new Error(weekly?'weekly_report_failed':'daily_run_failed');
 },
 async fetch(request:Request,env:Env,ctx?:{waitUntil(promise:Promise<unknown>):void}):Promise<Response>{
  const url=new URL(request.url);
  if(request.method==='GET'&&url.pathname==='/api/public/events'){
   try{
    const events=await fetchUpcomingEvents();
    return Response.json({observedAt:new Date().toISOString(),timeZone:'Asia/Tokyo',events},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
   }catch{
    return Response.json({error:'events_unavailable'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   }
  }
  if(request.method==='GET'&&url.pathname==='/api/discord/health'){
   const ready=/^[0-9a-f]{64}$/i.test(env.DISCORD_PUBLIC_KEY??'')&&!!env.AI&&env.UNITY_FREE_CLOUD_CONFIRMED==='true'&&(env.UNITY_ADMIN_TOKEN?.length??0)>=32&&env.UNITY_PUBLIC_ORIGIN===url.origin;
   return Response.json({status:ready?'discord_ready':'discord_not_ready'},{status:ready?200:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(url.pathname==='/api/discord/interactions')return handleDiscordInteraction(request,env.DISCORD_PUBLIC_KEY,undefined,{
   ai:env.AI,
   freeConfirmed:env.UNITY_FREE_CLOUD_CONFIRMED==='true',
   upcomingEvents:fetchUpcomingEvents,
   recordCommandUsage:command=>recordDiscordCommandUsage(command,env.UNITY_ANALYTICS_WRITE_TOKEN),
   agentStatus:async()=>{
    if(!env.UNITY_ADMIN_TOKEN||!env.UNITY_PUBLIC_ORIGIN||env.UNITY_FREE_CLOUD_CONFIRMED!=='true')throw new Error('status_not_configured');
    const origin=env.UNITY_PUBLIC_ORIGIN;
    const internal=new Request(origin+'/_internal/discord-agent-status',{method:'GET',headers:{Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
    const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(internal);
    if(!response.ok)throw new Error('status_unavailable');
    return await response.json() as DiscordAgentStatus;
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
    const response=await fetch('https://discord.com/api/v10/webhooks/'+applicationId+'/'+token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}})});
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
