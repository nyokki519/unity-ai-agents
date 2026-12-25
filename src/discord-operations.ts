import type {StoragePort} from './cloud.js';
export type InquiryCategory='event'|'technical'|'feedback'|'safety'|'other';
export type InquiryStatus='open'|'in_progress'|'follow_up'|'resolved';
export type EventStepStatus='todo'|'in_progress'|'done';
type Inquiry={id:string;category:InquiryCategory;status:InquiryStatus;createdAt:string;updatedAt:string;history:{status:InquiryStatus;at:string}[]};
type EventStep={id:string;label:string;status:EventStepStatus};
type EventPlan={id:string;title:string;date:string;activity:string;createdAt:string;updatedAt:string;steps:EventStep[]};
const INQUIRIES='unity-discord-inquiries-v1',EVENTS='unity-discord-event-plans-v1';
const categories=new Set<InquiryCategory>(['event','technical','feedback','safety','other']);
const statuses=new Set<InquiryStatus>(['open','in_progress','follow_up','resolved']);
const activities=new Set(['cafe','boardgame','darts','reading','latte','futsal','exchange','seasonal']);
const stepTemplates=[{id:'announce',label:'告知・公式申込ページ確認'},{id:'venue',label:'会場・日時・定員・費用確認'},{id:'staff',label:'当日担当・進行・緊急連絡確認'},{id:'reminder',label:'参加者向け事前案内・リマインド'},{id:'materials',label:'備品・購入物・持ち物準備'},{id:'closeout',label:'開催後の集計・振り返り'}];
const makeId=()=>crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase();
function validInquiries(v:unknown):Inquiry[]{return Array.isArray(v)?v.filter((x):x is Inquiry=>!!x&&typeof x==='object'&&typeof (x as Inquiry).id==='string'&&categories.has((x as Inquiry).category)&&statuses.has((x as Inquiry).status)&&typeof (x as Inquiry).createdAt==='string'&&Array.isArray((x as Inquiry).history)):[];}
function validEvents(v:unknown):EventPlan[]{return Array.isArray(v)?v.filter((x):x is EventPlan=>!!x&&typeof x==='object'&&typeof (x as EventPlan).id==='string'&&typeof (x as EventPlan).title==='string'&&/^\d{4}-\d{2}-\d{2}$/.test((x as EventPlan).date)&&Array.isArray((x as EventPlan).steps)):[];}
export async function createInquiry(storage:StoragePort,category:string,now=new Date()){
 if(!categories.has(category as InquiryCategory))throw new Error('inquiry_category_invalid');
 return storage.transaction(async s=>{const rows=validInquiries(await s.get(INQUIRIES));const record:Inquiry={id:makeId(),category:category as InquiryCategory,status:'open',createdAt:now.toISOString(),updatedAt:now.toISOString(),history:[{status:'open',at:now.toISOString()}]};rows.push(record);await s.put(INQUIRIES,rows.slice(-200));return {id:record.id,category:record.category,status:record.status,createdAt:record.createdAt};});
}
export async function listInquiries(storage:StoragePort){
 return storage.transaction(async s=>{const rows=validInquiries(await s.get(INQUIRIES)),open=rows.filter(x=>x.status!=='resolved');return {total:open.length,counts:{open:open.filter(x=>x.status==='open').length,inProgress:open.filter(x=>x.status==='in_progress').length,followUp:open.filter(x=>x.status==='follow_up').length},items:open.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,12).map(({id,category,status,createdAt,updatedAt})=>({id,category,status,createdAt,updatedAt}))};});
}
export async function updateInquiry(storage:StoragePort,caseId:string,status:string,now=new Date()){
 if(!/^[A-Z0-9]{6,8}$/.test(caseId)||!statuses.has(status as InquiryStatus)||status==='open')throw new Error('inquiry_update_invalid');
 return storage.transaction(async s=>{const rows=validInquiries(await s.get(INQUIRIES)),record=rows.find(x=>x.id===caseId);if(!record)throw new Error('inquiry_missing');record.status=status as InquiryStatus;record.updatedAt=now.toISOString();record.history=[...record.history,{status:record.status,at:record.updatedAt}].slice(-20);await s.put(INQUIRIES,rows);return {id:record.id,status:record.status,updatedAt:record.updatedAt};});
}
export async function createEventPlan(storage:StoragePort,input:{title:string;date:string;activity:string},now=new Date()){
 const title=input.title.trim().replace(/[\u0000-\u001f\u007f]/g,' ').replace(/@everyone|@here/gi,'').replace(/<@/g,'').replace(/https?:\/\//gi,'').replace(/\s+/g,' ').slice(0,60);
 if(title.length<2||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(Date.parse(input.date+'T00:00:00Z'))||new Date(input.date+'T00:00:00Z').toISOString().slice(0,10)!==input.date||!activities.has(input.activity))throw new Error('event_plan_invalid');
 return storage.transaction(async s=>{const rows=validEvents(await s.get(EVENTS));const record:EventPlan={id:makeId(),title,date:input.date,activity:input.activity,createdAt:now.toISOString(),updatedAt:now.toISOString(),steps:stepTemplates.map(x=>({...x,status:'todo'}))};rows.push(record);await s.put(EVENTS,rows.slice(-80));return record;});
}
export async function listEventPlans(storage:StoragePort,snapshot:unknown=null){
 return storage.transaction(async s=>{
  const rows=validEvents(await s.get(EVENTS)),source=snapshot&&typeof snapshot==='object'?snapshot as Record<string,unknown>:{};
  const details=Array.isArray(source.eventDetails)?source.eventDetails.filter((x):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)): [];
  const sourceEvents=details.filter(x=>typeof x.eventId==='string'&&typeof x.title==='string'&&typeof x.startsAt==='string'&&Number.isFinite(Date.parse(x.startsAt))).slice(0,20).map(x=>({
   eventId:String(x.eventId),title:String(x.title).slice(0,100),startsAt:String(x.startsAt),date:String(x.startsAt).slice(0,10),
   status:['cancelled','completed','open','closed','scheduled'].includes(String(x.status))?String(x.status):'unknown',
   capacity:typeof x.capacity==='number'?x.capacity:null,applications:typeof x.applications==='number'?x.applications:null,
   bookingsActive:typeof x.bookingsActive==='number'?x.bookingsActive:null,cancelled:typeof x.cancelled==='number'?x.cancelled:null,
   attended:typeof x.attended==='number'?x.attended:null,pageviews:typeof x.pageviews==='number'?x.pageviews:null,
   firstTime:x.memberHistoryComplete===true&&typeof x.firstTime==='number'?x.firstTime:null,
   repeat:x.memberHistoryComplete===true&&typeof x.repeat==='number'?x.repeat:null,
   memberHistoryComplete:x.memberHistoryComplete===true
  }));
  return {total:rows.length,sourceTotal:details.length,sourceSyncStatus:source.syncStatus??'unknown',sourceObservedAt:source.observedAt??null,sourceUpdatedAt:source.sourceUpdatedAt??null,sourceEvents,
   items:rows.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(x=>({id:x.id,title:x.title,date:x.date,activity:x.activity,progress:x.steps.filter(y=>y.status==='done').length,totalSteps:x.steps.length,status:x.steps.every(y=>y.status==='done')?'ready':x.steps.some(y=>y.status!=='todo')?'in_progress':'preparing',steps:x.steps}))};
 });
}
export async function updateEventStep(storage:StoragePort,eventId:string,stepId:string,status:string,now=new Date()){
 if(!/^[A-Z0-9]{6,8}$/.test(eventId)||!['todo','in_progress','done'].includes(status))throw new Error('event_step_invalid');
 return storage.transaction(async s=>{const rows=validEvents(await s.get(EVENTS)),event=rows.find(x=>x.id===eventId);if(!event)throw new Error('event_plan_missing');const step=event.steps.find(x=>x.id===stepId);if(!step)throw new Error('event_step_missing');step.status=status as EventStepStatus;event.updatedAt=now.toISOString();await s.put(EVENTS,rows);return {id:event.id,step:step.id,status:step.status,progress:event.steps.filter(x=>x.status==='done').length,totalSteps:event.steps.length};});
}
export async function readEventMetrics(snapshot:unknown){
 if(!snapshot||typeof snapshot!=='object')return {available:false,reason:'analytics_snapshot_missing'};
 const s=snapshot as Record<string,unknown>,metric=(key:string)=>{const v=s[key];if(!v||typeof v!=='object')return null;const m=v as Record<string,unknown>;return {value:typeof m.value==='number'?m.value:null,knownEvents:typeof m.knownEvents==='number'?m.knownEvents:0,totalEvents:typeof m.totalEvents==='number'?m.totalEvents:0};};
 const details=Array.isArray(s.eventDetails)?s.eventDetails.filter((x):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)):[];
 const sum=(key:string,eligible:(x:Record<string,unknown>)=>boolean=()=>true)=>{const rows=details.filter(x=>eligible(x)&&typeof x[key]==='number'&&Number.isSafeInteger(x[key])&&(x[key] as number)>=0);return {value:rows.length?rows.reduce((n,x)=>n+(x[key] as number),0):null,knownEvents:rows.length,totalEvents:details.filter(eligible).length};};
 const historyEligible=(x:Record<string,unknown>)=>x.memberHistoryComplete===true;
 return {available:true,observedAt:typeof s.observedAt==='string'?s.observedAt:null,syncStatus:s.syncStatus??'unknown',events:s.events??null,pastEvents:s.pastEvents??null,upcomingEvents:s.upcomingEvents??null,
  bookings:metric('bookings'),attendance:metric('attendance'),pageviews:metric('pageviews'),applications:sum('applications'),firstTime:sum('firstTime',historyEligible),repeat:sum('repeat',historyEligible),
  repeatHistoryCoverage:{knownEvents:details.filter(historyEligible).length,totalEvents:details.length},
  findings:Array.isArray(s.findings)?s.findings.slice(0,5).map((x:Record<string,unknown>)=>({kind:x.kind,priority:x.priority,title:x.title,check:x.check})):[]};
}

export async function operationsOverview(storage:StoragePort,now=new Date()){
 const inquiries=await listInquiries(storage),events=await listEventPlans(storage);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const active=events.items.filter(x=>x.status!=='ready');
 return {openInquiries:inquiries.total,unassignedInquiries:inquiries.counts.open,activeEventPlans:active.length,overdueEventPlans:active.filter(x=>x.date<today).length};
}

/** Aggregate-only signals for the scheduled planner; never includes reporter identity or inquiry text. */
export async function readAutonomousOperationsSignals(storage:StoragePort,now=new Date()){
 return storage.transaction(async s=>{
  const inquiries=validInquiries(await s.get(INQUIRIES));
  const events=validEvents(await s.get(EVENTS));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const staleInquiries=inquiries.filter(x=>x.status!=='resolved'&&now.getTime()-Date.parse(x.createdAt)>=24*60*60_000).slice(0,20).map(x=>({id:x.id,category:x.category,status:x.status,createdAt:x.createdAt}));
  const overdueEvents=events.filter(x=>x.date<today&&!x.steps.every(step=>step.status==='done')).slice(0,20).map(x=>({id:x.id,title:x.title,date:x.date,completed:x.steps.filter(step=>step.status==='done').length,total:x.steps.length}));
  return {staleInquiries,overdueEvents};
 });
}
