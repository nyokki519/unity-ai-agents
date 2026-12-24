import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {DiagnosticItem} from './system-diagnostics.js';

const Transition=z.object({at:z.string().datetime(),status:z.enum(['healthy','warning','critical','unknown'])}).strict();
const ResponseEvent=z.object({id:z.string().uuid(),at:z.string().datetime(),action:z.enum(['checked_logs','checked_connection','changed_setting','restarted_service','contacted_provider','other']),outcome:z.enum(['resolved','improved','unchanged','recurred','false_positive','monitoring'])}).strict();
const Incident=z.object({
 id:z.string().uuid(),key:z.string().min(1).max(40),status:z.enum(['warning','critical','unknown']),
 firstSeenAt:z.string().datetime(),lastSeenAt:z.string().datetime(),occurrenceCount:z.number().int().min(1),
 resolvedAt:z.string().datetime().nullable(),transitions:z.array(Transition).max(20),responseEvents:z.array(ResponseEvent).max(10).default([])
}).strict();
export type IncidentRecord=z.infer<typeof Incident>;
type History={version:1;items:IncidentRecord[]};
interface IncidentStorage{
 get<T>(key:string):Promise<T|undefined>;
 put(key:string,value:unknown):Promise<unknown>;
 transaction<T>(fn:(storage:IncidentStorage)=>Promise<T>):Promise<T>;
}
const KEY='system-incidents-v1',MAX=100,COOLDOWN=60*60*1000;
const HistorySchema=z.object({version:z.literal(1),items:z.array(Incident).max(MAX)}).strict();

/** Record only diagnostic state transitions. No task text, integration payloads, or user data are stored. */
export async function recordSystemIncidents(storage:IncidentStorage,items:DiagnosticItem[],now=new Date()):Promise<{items:IncidentRecord[];recordingStatus:'saved'|'capacity'}>{
 return storage.transaction(async s=>{
  const raw=await s.get<unknown>(KEY),history=raw===undefined?{version:1 as const,items:[]}:HistorySchema.parse(raw);
  const rows=history.items.map(x=>({...x,transitions:[...x.transitions],responseEvents:[...(x.responseEvents??[])]}));
  let changed=false,capacity=false;
  for(const diagnostic of items){
   const activeIndex=rows.findIndex(x=>x.key===diagnostic.key&&x.resolvedAt===null);
   if(diagnostic.status==='healthy'){
    if(activeIndex>=0){const active=rows[activeIndex]!;active.resolvedAt=now.toISOString();active.lastSeenAt=now.toISOString();active.transitions=[...active.transitions,{at:now.toISOString(),status:'healthy' as const}].slice(-20);changed=true;}
    continue;
   }
   if(activeIndex<0){
    if(rows.length>=MAX){capacity=true;continue;}
    const status=diagnostic.status as IncidentRecord['status'];
    rows.push({id:randomUUID(),key:diagnostic.key,status,firstSeenAt:now.toISOString(),lastSeenAt:now.toISOString(),occurrenceCount:1,resolvedAt:null,transitions:[{at:now.toISOString(),status}],responseEvents:[]});
    changed=true;continue;
   }
   const active=rows[activeIndex]!;
   if(active.status!==diagnostic.status){
    active.status=diagnostic.status;active.lastSeenAt=now.toISOString();active.occurrenceCount++;active.transitions=[...active.transitions,{at:now.toISOString(),status:diagnostic.status}].slice(-20);changed=true;
   }else if(now.getTime()-Date.parse(active.lastSeenAt)>=COOLDOWN){
    active.lastSeenAt=now.toISOString();active.occurrenceCount++;changed=true;
   }
  }
  if(changed)await s.put(KEY,{version:1,items:rows});
  return {items:rows,recordingStatus:capacity?'capacity' as const:'saved' as const};
 });
}

const ResponseInput=z.object({action:z.enum(['checked_logs','checked_connection','changed_setting','restarted_service','contacted_provider','other']),outcome:z.enum(['resolved','improved','unchanged','recurred','false_positive','monitoring'])}).strict();
export async function recordIncidentResponse(storage:IncidentStorage,id:string,input:unknown,now=new Date()):Promise<IncidentRecord>{
 const parsed=ResponseInput.parse(input);
 return storage.transaction(async s=>{
  const raw=await s.get<unknown>(KEY);
  if(raw===undefined)throw new Error('incident_not_found');
  const history=HistorySchema.parse(raw),index=history.items.findIndex(x=>x.id===id);
  if(index<0)throw new Error('incident_not_found');
  const rows=history.items.map(x=>({...x,transitions:[...x.transitions],responseEvents:[...(x.responseEvents??[])]}));
  const target=rows[index]!;
  if(target.responseEvents.length>=10)throw new Error('incident_response_capacity');
  target.responseEvents.push({id:randomUUID(),at:now.toISOString(),...parsed});
  await s.put(KEY,{version:1,items:rows});
  return target;
 });
}

/** Read the bounded, validated history without recording a new diagnostic observation. */
export async function readSystemIncidents(storage:IncidentStorage):Promise<IncidentRecord[]>{
 const raw=await storage.get<unknown>(KEY);if(raw===undefined)return [];
 return HistorySchema.parse(raw).items;
}
