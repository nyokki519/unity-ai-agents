import type {z} from 'zod';
import type {DailyRecord} from './daily.js';
import type {StateStore} from './state-store.js';
import type {StoragePort} from './cloud.js';
import {systemDiagnostics} from './system-diagnostics.js';
import {readEventOperationsDigest} from './event-operations.js';
import {fetchDiscord} from './discord-delivery.js';
const GUILD_ID='1585593468904931341',CHANNEL_NAME='bot・障害通知',PREFIX='unity-ops-alert-';
type RecordValue={day:string;status:'running'|'prepared'|'posted'|'no_alert';startedAt:string;updatedAt:string;content?:string;messageId?:string};
const jstDay=(now:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
/** Daily staff-only alert. Sends metadata-only warnings; never reads member messages or repairs services. */
export async function runOperationsAlert(store:StateStore,storage:StoragePort,daily:z.infer<typeof DailyRecord>|null,botToken:string,aiConfigured:boolean,discordReady:boolean,now=new Date()){
 const state=await store.read(),day=jstDay(now),key=PREFIX+day;
 if(!botToken||botToken.length<20)return {status:'discord_not_configured',day};
 const diagnostics=systemDiagnostics(state,daily,aiConfigured,discordReady,now);
 const issues=diagnostics.items.filter(x=>x.status==='critical'||x.status==='warning');
 const eventOps=await readEventOperationsDigest(storage,now).catch(()=>({items:[]} as {items:never[]}));
 const eventReminders=eventOps.items.filter(x=>{const e=x as {due?:string;daysUntil?:number};return ['today','1_day','3_days'].includes(String(e.due))||(e.due==='overdue'&&typeof e.daysUntil==='number'&&e.daysUntil>=-3);}).slice(0,8);
 const claim=await storage.transaction(async s=>{
  const old=await s.get<RecordValue>(key);
  if(old?.status==='posted'||old?.status==='no_alert')return {mode:'done' as const,record:old};
  if(old?.status==='running'&&now.getTime()-Date.parse(old.startedAt)<15*60_000)return {mode:'busy' as const,record:old};
  if(old?.status==='prepared')return {mode:'send' as const,record:old};
  if(issues.length===0&&eventReminders.length===0){const record:RecordValue={day,status:'no_alert',startedAt:now.toISOString(),updatedAt:now.toISOString()};await s.put(key,record);return {mode:'none' as const,record};}
  const lines=['🔎 **Unity 自動運営チェック**','確認日：'+day+'（日本時間）','','次の項目を確認してください。',...issues.slice(0,5).flatMap(x=>['','**'+x.name+'｜'+(x.status==='critical'?'重大':'要確認')+'**',x.summary,x.action]),...(eventReminders.length?['','**イベント準備リマインド**',...eventReminders.flatMap(x=>{const e=x as {date:string;title:string;due:string;total:number;completed:number;remaining:{label:string}[]};return ['・'+e.date+'「'+e.title+'」：'+(e.due==='overdue'?'開催日超過':e.due==='today'?'本日開催':e.due==='1_day'?'開催前日':'開催3日前')+' / 未完了 '+(e.total-e.completed)+'項目',...e.remaining.slice(0,2).map(step=>'  - '+step.label)];})]:[]),'','※運営向けの準備確認です。参加者へのDM・公開告知・自動修復は行いません。'];
  const record:RecordValue={day,status:'prepared',startedAt:now.toISOString(),updatedAt:now.toISOString(),content:lines.join('\n').slice(0,1800)};
  await s.put(key,record);return {mode:'send' as const,record};
 });
 if(claim.mode==='done')return {status:claim.record.status==='posted'?'already_posted':'no_alert',day};
 if(claim.mode==='busy')return {status:'in_progress',day};
 if(claim.mode==='none')return {status:'no_alert',day};
 const record=claim.record;if(!record.content)return {status:'content_missing',day};
 const channelResponse=await fetchDiscord('https://discord.com/api/v10/guilds/'+GUILD_ID+'/channels',{headers:{Authorization:'Bot '+botToken}});
 if(!channelResponse.ok)throw new Error('discord_channel_lookup_failed');
 const channels=await channelResponse.json() as Array<{id:string;name:string;type:number;guild_id?:string;parent_id?:string|null;permission_overwrites?:Array<{id:string;type:number;allow:string;deny:string}>}>;
 const matches=channels.filter(c=>c.name===CHANNEL_NAME&&c.type===0&&(!c.guild_id||c.guild_id===GUILD_ID));
 if(matches.length!==1)throw new Error('discord_alert_channel_not_unique');
 const channel=matches[0]!,direct=channel.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 const parent=channel.parent_id?channels.find(c=>c.id===channel.parent_id&&c.type===4):undefined;
 const everyone=direct??parent?.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 if(!everyone||((BigInt(everyone.deny)&1024n)===0n)||((BigInt(everyone.allow)&1024n)!==0n))throw new Error('discord_alert_channel_not_private');
 const nonce='unityops'+day.replaceAll('-','');
 const response=await fetchDiscord('https://discord.com/api/v10/channels/'+channel.id+'/messages',{method:'POST',headers:{Authorization:'Bot '+botToken,'Content-Type':'application/json'},body:JSON.stringify({content:record.content,nonce,enforce_nonce:true,allowed_mentions:{parse:[]}})});
 if(!response.ok)throw new Error('discord_alert_post_failed');
 const message=await response.json() as {id?:string};
 if(!message.id)throw new Error('discord_alert_confirmation_missing');
 await storage.put(key,{...record,status:'posted',messageId:message.id,updatedAt:now.toISOString()});
 return {status:'posted',day,issues:issues.length};
}
