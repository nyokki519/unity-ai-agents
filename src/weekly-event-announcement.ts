import type {StoragePort} from './cloud.js';

const ANNOUNCEMENT_STATE='unity-weekly-event-announcement-v1';
const TOKYO_OFFSET='+09:00';
const FRESHNESS_MS=36*60*60*1000;

type EventDetail={title?:unknown;startsAt?:unknown;status?:unknown};
type Snapshot={syncStatus?:unknown;observedAt?:unknown;sourceUpdatedAt?:unknown;eventDetails?:unknown};

function tokyoDateParts(now:Date){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=(type:string)=>parts.find(x=>x.type===type)?.value??'';
 return {year:Number(get('year')),month:Number(get('month')),day:Number(get('day'))};
}
function dateKey(date:Date){return date.toISOString().slice(0,10);}
export function weekendWindow(now=new Date()){
 const p=tokyoDateParts(now),today=new Date(Date.UTC(p.year,p.month-1,p.day)),weekday=today.getUTCDay();
 const fridayOffset=weekday===6?-1:weekday===0?-2:weekday===5?0:5-weekday;
 const friday=new Date(today.getTime()+fridayOffset*86400000);
 const monday=new Date(friday.getTime()+3*86400000);
 return {start:dateKey(friday),endExclusive:dateKey(monday),weekKey:dateKey(friday)};
}
export function isFreshCompleteSnapshot(snapshot:Snapshot,now=new Date()){
 if(snapshot.syncStatus!=='complete'||typeof snapshot.observedAt!=='string')return false;
 const observed=Date.parse(snapshot.observedAt),current=now.getTime();
 if(!Number.isFinite(observed)||observed>current+5*60*1000||current-observed>FRESHNESS_MS)return false;
 if(typeof snapshot.sourceUpdatedAt==='string'){
  const source=Date.parse(snapshot.sourceUpdatedAt);
  if(!Number.isFinite(source)||source>current+5*60*1000)return false;
 }
 return true;
}
function formatDateTime(value:string){
 const date=new Date(value);
 const dateLabel=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',weekday:'short'}).format(date);
 const timeLabel=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);
 return dateLabel+' '+timeLabel;
}
export type WeeklyAnnouncement={status:'ready';weekKey:string;eventCount:number;content:string;components:Record<string,unknown>[]}|
 {status:'skipped';reason:'snapshot_missing'|'snapshot_stale_or_partial'|'no_weekend_events';weekKey:string};
export function buildWeeklyEventAnnouncement(snapshot:unknown,now=new Date()):WeeklyAnnouncement{
 const window=weekendWindow(now),s=snapshot&&typeof snapshot==='object'?snapshot as Snapshot:{};
 if(!snapshot||typeof snapshot!=='object')return {status:'skipped',reason:'snapshot_missing',weekKey:window.weekKey};
 if(!isFreshCompleteSnapshot(s,now))return {status:'skipped',reason:'snapshot_stale_or_partial',weekKey:window.weekKey};
 const rows=Array.isArray(s.eventDetails)?s.eventDetails as EventDetail[]:[];
 const start=Date.parse(window.start+'T00:00:00'+TOKYO_OFFSET),end=Date.parse(window.endExclusive+'T00:00:00'+TOKYO_OFFSET);
 const events=rows.filter(event=>typeof event.title==='string'&&event.title.trim().length>0&&typeof event.startsAt==='string'&&Number.isFinite(Date.parse(event.startsAt))&&Date.parse(event.startsAt)>=Math.max(start,now.getTime())&&Date.parse(event.startsAt)<end&&['open','scheduled'].includes(String(event.status))).sort((a,b)=>Date.parse(String(a.startsAt))-Date.parse(String(b.startsAt))).slice(0,8);
 if(!events.length)return {status:'skipped',reason:'no_weekend_events',weekKey:window.weekKey};
 const lines=events.map(event=>'• **'+formatDateTime(String(event.startsAt))+'**　'+String(event.title).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/@everyone|@here/gi,'＠').replace(/<@/g,'＜＠').replace(/[*_~`|>\[\]()]/g,' ').replace(/https?:\/\//gi,'').slice(0,100));
 const content=['📣 **今週末のUnityイベント**','',...lines,'','気になるイベントがあれば、詳細をチェックしてぜひ参加してね！','初参加・ひとり参加も歓迎です ☕','', '🔗 企画の詳細・参加申込はこちら： https://tunagate.com/circle/93279'].join('\n').slice(0,1900);
 const components=[{type:1,components:[{type:2,style:5,label:'イベント詳細・参加申込',url:'https://tunagate.com/circle/93279'}]}];
 return {status:'ready',weekKey:window.weekKey,eventCount:events.length,content,components};
}
type AnnouncementState={weekKey:string;status:'sending'|'sent'|'failed';startedAt:string;sentAt?:string;messageId?:string};
function validState(value:unknown):value is AnnouncementState{
 if(!value||typeof value!=='object')return false;
 const s=value as Record<string,unknown>;
 return typeof s.weekKey==='string'&&['sending','sent','failed'].includes(String(s.status))&&typeof s.startedAt==='string';
}

export async function readWeeklyAnnouncementStatus(storage:StoragePort,channelConfigured:boolean,now=new Date()){
 const value=await storage.get<unknown>(ANNOUNCEMENT_STATE);
 if(!validState(value)||!Number.isFinite(Date.parse(value.startedAt))){
  return {channelConfigured,currentWeekKey:weekendWindow(now).weekKey,lastAttempt:null};
 }
 const age=now.getTime()-Date.parse(value.startedAt);
 const status=value.status==='sending'&&age>15*60*1000?'stalled':value.status;
 return {channelConfigured,currentWeekKey:weekendWindow(now).weekKey,lastAttempt:{
  weekKey:value.weekKey,status,startedAt:value.startedAt,
  ...(typeof value.sentAt==='string'&&Number.isFinite(Date.parse(value.sentAt))?{sentAt:value.sentAt}:{})
 }};
}
export async function claimWeeklyAnnouncement(storage:StoragePort,weekKey:string,now=new Date()){
 return storage.transaction(async s=>{
  const previous=await s.get<unknown>(ANNOUNCEMENT_STATE);
  if(validState(previous)&&previous.weekKey===weekKey){
   if(previous.status==='sent')return false;
   if(previous.status==='sending'&&now.getTime()-Date.parse(previous.startedAt)<15*60*1000)return false;
  }
  await s.put(ANNOUNCEMENT_STATE,{weekKey,status:'sending',startedAt:now.toISOString()} satisfies AnnouncementState);
  return true;
 });
}
export async function finishWeeklyAnnouncement(storage:StoragePort,weekKey:string,result:{status:'sent';messageId:string}|{status:'failed'},now=new Date()){
 await storage.transaction(async s=>{
  const current=await s.get<unknown>(ANNOUNCEMENT_STATE);
  if(!validState(current)||current.weekKey!==weekKey||current.status!=='sending')return;
  await s.put(ANNOUNCEMENT_STATE,result.status==='sent'?{weekKey,status:'sent',startedAt:current.startedAt,sentAt:now.toISOString(),messageId:result.messageId}:{weekKey,status:'failed',startedAt:current.startedAt});
 });
}
