import {z} from 'zod';
import {randomUUID} from 'node:crypto';

export const AutonomyMode=z.enum(['disabled','observe','plan']);
const Reason=z.enum(['not_enabled','emergency_stop','already_running','lease_expired','cycle_completed','cycle_failed','stopped_during_cycle','inputs_unavailable']);
export const AutonomyRecord=z.object({
 version:z.literal(1),mode:AutonomyMode,
 cycle:z.object({status:z.enum(['idle','running','succeeded','skipped','failed']),runId:z.string().uuid().nullable(),startedAt:z.string().datetime().nullable(),finishedAt:z.string().datetime().nullable(),reason:Reason.nullable(),candidates:z.number().int().min(0).max(3),nextWindowAt:z.string().datetime().nullable()}).strict(),
 lease:z.object({runId:z.string().uuid(),expiresAt:z.string().datetime(),stopCount:z.number().int().nonnegative()}).strict().nullable(),
 updatedAt:z.string().datetime()
}).strict();
export type AutonomyRecordData=z.infer<typeof AutonomyRecord>;
export interface AutonomyStorage {get<T>(key:string):Promise<T|undefined>;put(key:string,value:unknown):Promise<unknown>;transaction<T>(fn:(storage:AutonomyStorage)=>Promise<T>):Promise<T>}
export const AUTONOMY_KEY='autonomy-v1';
export function emptyAutonomy(now=new Date()):AutonomyRecordData{return {version:1,mode:'disabled',cycle:{status:'idle',runId:null,startedAt:null,finishedAt:null,reason:null,candidates:0,nextWindowAt:null},lease:null,updatedAt:now.toISOString()};}
export async function readAutonomy(storage:AutonomyStorage,now=new Date()){
 const raw=await storage.get<unknown>(AUTONOMY_KEY);
 return raw===undefined?emptyAutonomy(now):AutonomyRecord.parse(raw);
}
export async function changeAutonomyMode(storage:AutonomyStorage,mode:unknown,now=new Date()){
 const parsed=AutonomyMode.parse(mode),at=now.toISOString();
 return storage.transaction(async s=>{const current=await readAutonomy(s,now);if(current.lease&&Date.parse(current.lease.expiresAt)>now.getTime())throw new Error('autonomy_cycle_running');const next={...current,mode:parsed,updatedAt:at};AutonomyRecord.parse(next);await s.put(AUTONOMY_KEY,next);return next;});
}
export async function claimAutonomyCycle(storage:AutonomyStorage,stopCount:number,now=new Date(),leaseMs=120000,requiredMode?:'observe'){
 const at=now.toISOString(),runId=randomUUID();
 return storage.transaction(async s=>{const current=await readAutonomy(s,now);
  if(current.mode==='disabled'||(requiredMode!==undefined&&current.mode!==requiredMode))return {status:'skipped' as const,reason:'not_enabled' as const};
  if(current.lease&&Date.parse(current.lease.expiresAt)>now.getTime())return {status:'skipped' as const,reason:'already_running' as const};
  const next={...current,lease:{runId,expiresAt:new Date(now.getTime()+leaseMs).toISOString(),stopCount},cycle:{status:'running' as const,runId,startedAt:at,finishedAt:null,reason:null,candidates:0,nextWindowAt:null},updatedAt:at};
  AutonomyRecord.parse(next);await s.put(AUTONOMY_KEY,next);return {status:'claimed' as const,runId,mode:current.mode,stopCount};
 });
}
export async function finishAutonomyCycle(storage:AutonomyStorage,runId:string,stopCount:number,candidates:number,now=new Date()){
 const at=now.toISOString();
 return storage.transaction(async s=>{const current=await readAutonomy(s,now);
  if(!current.lease||current.lease.runId!==runId||current.cycle.runId!==runId)return false;
  const stopped=current.lease.stopCount!==stopCount;
  const next={...current,lease:null,cycle:{...current.cycle,status:stopped?'skipped' as const:'succeeded' as const,finishedAt:at,reason:stopped?'stopped_during_cycle' as const:'cycle_completed' as const,candidates:stopped?0:Math.max(0,Math.min(3,candidates))},updatedAt:at};
  AutonomyRecord.parse(next);await s.put(AUTONOMY_KEY,next);return !stopped;
 });
}

export async function failAutonomyCycle(storage:AutonomyStorage,runId:string,stopCount:number,now=new Date()){
 const at=now.toISOString();
 return storage.transaction(async s=>{
  const current=await readAutonomy(s,now);
  if(!current.lease||current.lease.runId!==runId||current.cycle.runId!==runId)return false;
  const stopped=current.lease.stopCount!==stopCount;
  const next={...current,lease:null,cycle:{...current.cycle,status:stopped?'skipped' as const:'failed' as const,finishedAt:at,reason:stopped?'stopped_during_cycle' as const:'cycle_failed' as const,candidates:0},updatedAt:at};
  AutonomyRecord.parse(next);await s.put(AUTONOMY_KEY,next);return !stopped;
 });
}
