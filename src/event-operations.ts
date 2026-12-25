import type {StoragePort} from './cloud.js';

const EVENT_PLANS='unity-discord-event-plans-v1';
const EVENT_RETROS='unity-discord-event-retrospectives-v1';
type Step={id:string;label:string;status:'todo'|'in_progress'|'done'};
type Plan={id:string;title:string;date:string;steps:Step[]};
type Retro={eventId:string;applications:number;attended:number;satisfaction:number;createdAt:string};
function plans(value:unknown):Plan[]{return Array.isArray(value)?value.filter((x):x is Plan=>!!x&&typeof x==='object'&&typeof (x as Plan).id==='string'&&typeof (x as Plan).title==='string'&&/^\d{4}-\d{2}-\d{2}$/.test((x as Plan).date)&&Array.isArray((x as Plan).steps)):[];}
function retros(value:unknown):Retro[]{return Array.isArray(value)?value.filter((x):x is Retro=>!!x&&typeof x==='object'&&typeof (x as Retro).eventId==='string'&&Number.isInteger((x as Retro).applications)&&Number.isInteger((x as Retro).attended)&&Number.isInteger((x as Retro).satisfaction)&&typeof (x as Retro).createdAt==='string'):[];}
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
  const all=retros(await s.get(EVENT_RETROS)),recent=all.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,10),rates=recent.filter(x=>x.applications>0);
  return {generatedAt:now.toISOString(),pending:items.length,items,retrospectives:{total:all.length,recentCount:recent.length,averageAttendanceRate:rates.length?Math.round(rates.reduce((n,x)=>n+x.attended/x.applications,0)/rates.length*1000)/10:null,averageSatisfaction:recent.length?Math.round(recent.reduce((n,x)=>n+x.satisfaction,0)/recent.length*10)/10:null}};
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
 });
}
