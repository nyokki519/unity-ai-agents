import type {StoragePort} from './cloud.js';

const EVENT_PLANS='unity-discord-event-plans-v1';
const EVENT_RETROS='unity-discord-event-retrospectives-v1';
type Step={id:string;label:string;status:'todo'|'in_progress'|'done'};
type Plan={id:string;title:string;date:string;steps:Step[]};
type Retro={eventId:string;applications:number;attended:number;satisfaction:number;createdAt:string};
function plans(value:unknown):Plan[]{return Array.isArray(value)?value.filter((x):x is Plan=>!!x&&typeof x==='object'&&typeof (x as Plan).id==='string'&&typeof (x as Plan).title==='string'&&/^\d{4}-\d{2}-\d{2}$/.test((x as Plan).date)&&Array.isArray((x as Plan).steps)):[];}
function retros(value:unknown):Retro[]{return Array.isArray(value)?value.filter((x):x is Retro=>!!x&&typeof x==='object'&&typeof (x as Retro).eventId==='string'&&Number.isInteger((x as Retro).applications)&&Number.isInteger((x as Retro).attended)&&Number.isInteger((x as Retro).satisfaction)&&typeof (x as Retro).createdAt==='string'):[];}
function average(rows:Retro[],metric:'attendance'|'satisfaction'){
 const eligible=metric==='attendance'?rows.filter(x=>x.applications>0):rows;
 if(!eligible.length)return null;
 const value=metric==='attendance'?eligible.reduce((n,x)=>n+x.attended/x.applications,0)/eligible.length*100:eligible.reduce((n,x)=>n+x.satisfaction,0)/eligible.length;
 return Math.round(value*10)/10;
}
/** Organizer-only reminder queue. No member data or participant messages are read. */
export async function readEventOperationsDigest(storage:StoragePort,now=new Date()){
 return storage.transaction(async s=>{
  const rows=plans(await s.get(EVENT_PLANS));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const base=Date.parse(today+'T00:00:00Z');
  const items=rows.map(event=>{
   const days=Math.round((Date.parse(event.date+'T00:00:00Z')-base)/86400000);
   const remaining=event.steps.filter(step=>step.status!=='done');
   const due=days<0?'overdue':days===0?'today':days<=1?'1_day':days<=3?'3_days':days<=7?'7_days':null;
   return {id:event.id,title:event.title,date:event.date,daysUntil:days,due,completed:event.steps.length-remaining.length,total:event.steps.length,remaining:remaining.map(step=>({id:step.id,label:step.label,status:step.status}))};
  }).filter(x=>x.due!==null&&x.remaining.length>0).sort((a,b)=>a.daysUntil-b.daysUntil).slice(0,20);
  const all=retros(await s.get(EVENT_RETROS)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const recent=all.slice(0,5),previous=all.slice(5,10);
  const recentAttendance=average(recent,'attendance'),previousAttendance=average(previous,'attendance');
  const recentSatisfaction=average(recent,'satisfaction'),previousSatisfaction=average(previous,'satisfaction');
  const improvementHints:string[]=[];
  if(items.length)improvementHints.push('開催日が近い企画の未完了準備項目を先に確認する。');
  if(recentAttendance!==null&&recentAttendance<70)improvementHints.push('直近の参加率が70%未満。告知時期・申込導線・定員設定を公式記録で確認する。');
  if(recentSatisfaction!==null&&recentSatisfaction<3.5)improvementHints.push('直近の満足度が3.5/5未満。進行・会場・初参加者向け案内を振り返る。');
  if(!all.length)improvementHints.push('振り返り実績がまだありません。開催後に集計値を記録すると比較できます。');
  return {generatedAt:now.toISOString(),pending:items.length,items,retrospectives:{total:all.length,recentCount:recent.length,averageAttendanceRate:average(all.slice(0,10),'attendance'),averageSatisfaction:average(all.slice(0,10),'satisfaction'),comparison:{recentCount:recent.length,previousCount:previous.length,recentAttendanceRate:recentAttendance,previousAttendanceRate:previousAttendance,attendanceRateDelta:recentAttendance!==null&&previousAttendance!==null?Math.round((recentAttendance-previousAttendance)*10)/10:null,recentSatisfaction,previousSatisfaction,satisfactionDelta:recentSatisfaction!==null&&previousSatisfaction!==null?Math.round((recentSatisfaction-previousSatisfaction)*10)/10:null}},improvementHints};
 });
}
/** Build a copy-ready participant reminder from the saved event plan; posting remains manual. */
export async function buildEventReminderDraft(storage:StoragePort,eventId:string){
 if(!/^[A-Z0-9]{6,8}$/.test(eventId))throw new Error('event_plan_invalid');
 return storage.transaction(async s=>{
  const event=plans(await s.get(EVENT_PLANS)).find(x=>x.id===eventId);
  if(!event)throw new Error('event_plan_missing');
  const date=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',weekday:'short'}).format(new Date(event.date+'T12:00:00+09:00'));
  const title=event.title.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/@everyone|@here/gi,'＠').replace(/<@/g,'＜＠').slice(0,80);
  const content=['📢 **Unity イベント開催前のご案内**','','**'+title+'**','開催日：'+date,'','開催が近づいてきました！当日の時間・集合場所・参加費・持ち物などは、必ず最新の公式イベント案内をご確認ください。','初参加・ひとり参加も歓迎です。気をつけてお越しください ☕','','詳細・申込内容の確認：','https://tunagate.com/circle/93279','','※これは下書きです。公式情報との照合後、運営メンバーが必要なチャンネルへ手動で投稿してください。'].join('\n');
  return {eventId:event.id,title:event.title,date:event.date,content};
 });
}
/** Store aggregate metrics only; reject impossible attendance and never accept free text. */
export async function saveEventRetrospective(storage:StoragePort,input:{eventId:string;applications:number;attended:number;satisfaction:number},now=new Date()){
 if(!/^[A-Z0-9]{6,8}$/.test(input.eventId)||!Number.isInteger(input.applications)||input.applications<0||input.applications>1000||!Number.isInteger(input.attended)||input.attended<0||input.attended>input.applications||!Number.isInteger(input.satisfaction)||input.satisfaction<1||input.satisfaction>5)throw new Error('event_retro_invalid');
 return storage.transaction(async s=>{
  if(!plans(await s.get(EVENT_PLANS)).some(x=>x.id===input.eventId))throw new Error('event_plan_missing');
  const rows=retros(await s.get(EVENT_RETROS)),record:Retro={...input,createdAt:now.toISOString()},index=rows.findIndex(x=>x.eventId===input.eventId);
  if(index>=0)rows[index]=record;else rows.push(record);
  await s.put(EVENT_RETROS,rows.slice(-80));
  return {eventId:record.eventId,applications:record.applications,attended:record.attended,attendanceRate:record.applications?Math.round(record.attended/record.applications*1000)/10:null,satisfaction:record.satisfaction};
 }
 );
}
