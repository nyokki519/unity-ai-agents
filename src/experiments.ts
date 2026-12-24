import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {StoragePort} from './cloud.js';

const value=z.number().finite().min(-1_000_000_000_000).max(1_000_000_000_000);
const source=z.string().trim().min(1).max(500);
const Reading=z.object({value,source,recordedAt:z.string().datetime()}).strict();
export const Experiment=z.object({
 id:z.string().uuid(),
 idempotencyKey:z.string().min(8).max(128).regex(/^[a-zA-Z0-9:_-]+$/),
 taskId:z.string().uuid(),
 title:z.string().trim().min(1).max(120),
 hypothesis:z.string().trim().min(1).max(1000),
 metric:z.string().trim().min(1).max(80),
 unit:z.string().trim().min(1).max(24),
 direction:z.enum(['increase','decrease']),
 baseline:Reading,
 status:z.enum(['planned','implemented','evaluated']),
 implementedAt:z.string().datetime().nullable(),
 followups:z.array(Reading).max(20),
 createdAt:z.string().datetime(),
}).strict();
export type ExperimentData=z.infer<typeof Experiment>;
export const CreateExperiment=z.object({
 idempotencyKey:z.string().min(8).max(128).regex(/^[a-zA-Z0-9:_-]+$/),
 taskId:z.string().uuid(),
 title:z.string().trim().min(1).max(120),
 hypothesis:z.string().trim().min(1).max(1000),
 metric:z.string().trim().min(1).max(80),
 unit:z.string().trim().min(1).max(24),
 direction:z.enum(['increase','decrease']),
 baselineValue:value,
 baselineSource:source,
}).strict();
export const AddFollowup=z.object({value,source}).strict();

export function parseExperiments(value:unknown):ExperimentData[]{
 if(value===undefined)return [];
 return z.array(Experiment).max(100).parse(value);
}
export function effectSummary(experiment:ExperimentData){
 const latest=experiment.followups.at(-1);
 if(!latest)return null;
 const delta=latest.value-experiment.baseline.value;
 const percentChange=experiment.baseline.value===0?null:delta/Math.abs(experiment.baseline.value)*100;
 const improved=experiment.direction==='increase'?delta>0:delta<0;
 const unchanged=delta===0;
 return {baseline:experiment.baseline.value,latest:latest.value,delta,percentChange,improved,unchanged,interpretation:unchanged?'基準値から変化なし':improved?'設定した方向に変化':'設定した方向と逆に変化',sampleCount:experiment.followups.length};
}
export async function readExperiments(storage:StoragePort){return storage.transaction(async s=>parseExperiments(await s.get('experiments-v1')));}
async function saveExperiments(storage:StoragePort,items:ExperimentData[]){
 const bytes=new TextEncoder().encode(JSON.stringify(items)).byteLength;
 if(bytes>96_000)throw new Error('experiment_capacity_exceeded');
 await storage.put('experiments-v1',items);
}
export async function createExperiment(storage:StoragePort,input:unknown,now=new Date()){
 const data=CreateExperiment.parse(input);
 return storage.transaction(async s=>{
  const items=parseExperiments(await s.get('experiments-v1'));
  const prior=items.find(x=>x.idempotencyKey===data.idempotencyKey);
  if(prior){const same=prior.taskId===data.taskId&&prior.title===data.title&&prior.hypothesis===data.hypothesis&&prior.metric===data.metric&&prior.unit===data.unit&&prior.direction===data.direction&&prior.baseline.value===data.baselineValue&&prior.baseline.source===data.baselineSource;if(!same)throw new Error('experiment_idempotency_conflict');return prior;}
  if(items.length>=100)throw new Error('experiment_capacity_exceeded');
  const at=now.toISOString();
  const item:ExperimentData={id:randomUUID(),idempotencyKey:data.idempotencyKey,taskId:data.taskId,title:data.title,hypothesis:data.hypothesis,metric:data.metric,unit:data.unit,direction:data.direction,baseline:{value:data.baselineValue,source:data.baselineSource,recordedAt:at},status:'planned',implementedAt:null,followups:[],createdAt:at};
  items.push(item);await saveExperiments(s,items);return item;
 });
}
export async function markExperimentImplemented(storage:StoragePort,id:string,now=new Date()){
 return storage.transaction(async s=>{
  const items=parseExperiments(await s.get('experiments-v1')),item=items.find(x=>x.id===id);
  if(!item||item.status!=='planned')throw new Error('experiment_not_planned');
  item.status='implemented';item.implementedAt=now.toISOString();await saveExperiments(s,items);return item;
 });
}
export async function addExperimentFollowup(storage:StoragePort,id:string,input:unknown,now=new Date()){
 const data=AddFollowup.parse(input);
 return storage.transaction(async s=>{
  const items=parseExperiments(await s.get('experiments-v1')),item=items.find(x=>x.id===id);
  if(!item||!['implemented','evaluated'].includes(item.status))throw new Error('experiment_not_implemented');
  if(item.followups.length>=20)throw new Error('experiment_reading_capacity');
  item.followups.push({value:data.value,source:data.source,recordedAt:now.toISOString()});item.status='evaluated';await saveExperiments(s,items);return item;
 });
}
