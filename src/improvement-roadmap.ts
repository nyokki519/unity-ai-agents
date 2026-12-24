import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {IncidentRecommendation,RecommendationPriority} from './incident-insights.js';

const Item=z.object({
 id:z.string().uuid(),sourceKey:z.string().min(1).max(40),priority:z.enum(['P0','P1','P2','P3']),
 title:z.string().min(1).max(160),reason:z.string().min(1).max(1200),nextStep:z.string().min(1).max(1200),
 status:z.enum(['planned','in_progress','completed','deferred']),dueDate:z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).nullable(),
 createdAt:z.string().datetime(),updatedAt:z.string().datetime(),completedAt:z.string().datetime().nullable()
}).strict();
export type RoadmapItem=z.infer<typeof Item>;
type History={version:1;items:RoadmapItem[]};
interface RoadmapStorage{get<T>(key:string):Promise<T|undefined>;put(key:string,value:unknown):Promise<unknown>;transaction<T>(fn:(storage:RoadmapStorage)=>Promise<T>):Promise<T>;}
const KEY='improvement-roadmap-v1',MAX=100,MAX_BYTES=96_000;
const HistorySchema=z.object({version:z.literal(1),items:z.array(Item).max(MAX)}).strict();
const validDate=(value:string|null)=>value===null||(/^\\d{4}-\\d{2}-\\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00.000Z'))&&new Date(value+'T00:00:00.000Z').toISOString().slice(0,10)===value);
async function load(storage:RoadmapStorage):Promise<History>{const raw=await storage.get<unknown>(KEY);return raw===undefined?{version:1,items:[]}:HistorySchema.parse(raw);}
export async function readImprovementRoadmap(storage:RoadmapStorage):Promise<RoadmapItem[]>{return (await load(storage)).items;}
/** Explicitly add a server-derived recommendation; repeated requests for the same key are idempotent. */
export async function addRoadmapRecommendation(storage:RoadmapStorage,recommendation:IncidentRecommendation,now=new Date()):Promise<RoadmapItem>{
 return storage.transaction(async s=>{
  const history=await load(s),existing=history.items.find(x=>x.sourceKey===recommendation.key);
  if(existing)return existing;
  if(history.items.length>=MAX)throw new Error('roadmap_capacity');
  const item:RoadmapItem={id:randomUUID(),sourceKey:recommendation.key,priority:recommendation.priority as RecommendationPriority,title:recommendation.title.slice(0,160),reason:recommendation.reason.slice(0,1200),nextStep:recommendation.nextStep.slice(0,1200),status:'planned',dueDate:null,createdAt:now.toISOString(),updatedAt:now.toISOString(),completedAt:null};
  const next={version:1 as const,items:[...history.items,item]};
  if(Buffer.byteLength(JSON.stringify(next))>MAX_BYTES)throw new Error('roadmap_capacity');
  await s.put(KEY,next);return item;
 });
}
const Update=z.object({status:z.enum(['planned','in_progress','completed','deferred']),dueDate:z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).nullable()}).strict();
export async function updateRoadmapItem(storage:RoadmapStorage,id:string,input:unknown,now=new Date()):Promise<RoadmapItem>{
 const parsed=Update.parse(input);if(!validDate(parsed.dueDate))throw new Error('roadmap_date_invalid');
 return storage.transaction(async s=>{
  const history=await load(s),index=history.items.findIndex(x=>x.id===id);if(index<0)throw new Error('roadmap_not_found');
  const items=history.items.map(x=>({...x})),item=items[index]!;
  item.status=parsed.status;item.dueDate=parsed.dueDate;item.updatedAt=now.toISOString();item.completedAt=parsed.status==='completed'?(item.completedAt??now.toISOString()):null;
  await s.put(KEY,{version:1,items});return item;
 });
}
