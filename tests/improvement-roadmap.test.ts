import {describe,it,expect} from 'vitest';
import {addRoadmapRecommendation,readImprovementRoadmap,updateRoadmapItem} from '../src/improvement-roadmap.js';
import type {StoragePort} from '../src/cloud.js';
import type {IncidentRecommendation} from '../src/incident-insights.js';
class MemoryStorage implements StoragePort{
 data=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){this.data.delete(key);}
 async transaction<T>(fn:(s:StoragePort)=>Promise<T>):Promise<T>{const copy=new Map(this.data);try{return await fn(this);}catch(e){this.data=copy;throw e;}}
}
const recommendation:IncidentRecommendation={key:'discord',priority:'P1',title:'Discord連携を確認',reason:'状態を確認',nextStep:'接続状態を確認',evidence:{status:'warning',incidentCount:2,unresolved:1,recurrences:2}};
describe('improvement roadmap',()=>{
 it('adds server-derived recommendations idempotently without mutating task state',async()=>{
  const storage=new MemoryStorage(),before=await storage.get('state-count');
  const first=await addRoadmapRecommendation(storage,recommendation,new Date('2026-12-25T00:00:00.000Z'));
  const second=await addRoadmapRecommendation(storage,recommendation,new Date('2026-12-26T00:00:00.000Z'));
  expect(second.id).toBe(first.id);expect(await readImprovementRoadmap(storage)).toHaveLength(1);
  expect(await storage.get('state-count')).toBe(before);
 });
 it('tracks status, due date and completion time using structured fields only',async()=>{
  const storage=new MemoryStorage(),item=await addRoadmapRecommendation(storage,recommendation);
  const updated=await updateRoadmapItem(storage,item.id,{status:'completed',dueDate:'2027-01-15'},new Date('2026-12-25T01:00:00.000Z'));
  expect(updated).toMatchObject({status:'completed',dueDate:'2027-01-15',completedAt:'2026-12-25T01:00:00.000Z'});
  expect(JSON.stringify(await readImprovementRoadmap(storage))).not.toContain('note');
 });
 it('rejects invalid dates, unknown fields and missing items',async()=>{
  const storage=new MemoryStorage(),item=await addRoadmapRecommendation(storage,recommendation);
  await expect(updateRoadmapItem(storage,item.id,{status:'planned',dueDate:'2027-02-30'})).rejects.toThrow('roadmap_date_invalid');
  await expect(updateRoadmapItem(storage,item.id,{status:'planned',dueDate:null,note:'private'})).rejects.toThrow();
  await expect(updateRoadmapItem(storage,'00000000-0000-4000-8000-000000000000',{status:'planned',dueDate:null})).rejects.toThrow('roadmap_not_found');
 });
 it('fails closed at the 100 item limit without pruning',async()=>{
  const storage=new MemoryStorage();
  for(let i=0;i<100;i++)await addRoadmapRecommendation(storage,{...recommendation,key:'key-'+i});
  await expect(addRoadmapRecommendation(storage,{...recommendation,key:'overflow'})).rejects.toThrow('roadmap_capacity');
  expect(await readImprovementRoadmap(storage)).toHaveLength(100);
 });
});
