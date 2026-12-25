import {describe,it,expect} from 'vitest';
import {emptyState,type StateData} from '../src/model.js';
import type {StateStore} from '../src/state-store.js';
import type {StoragePort} from '../src/cloud.js';
import {runAutonomousOperations} from '../src/autonomous-operations.js';
import {readImprovementRoadmap} from '../src/improvement-roadmap.js';

class MemoryStore implements StateStore{
 state:StateData=emptyState();
 async read(){return structuredClone(this.state);}
 async transaction<T>(fn:(state:StateData)=>T|Promise<T>):Promise<T>{const copy=structuredClone(this.state);try{const result=await fn(this.state);return structuredClone(result);}catch(error){this.state=copy;throw error;}}
}
class MemoryStorage implements StoragePort{
 data=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){this.data.delete(key);}
 async transaction<T>(fn:(s:StoragePort)=>Promise<T>):Promise<T>{const copy=new Map(this.data);try{return await fn(this);}catch(error){this.data=copy;throw error;}}
}
describe('scheduled autonomous operations planner',()=>{
 it('turns current diagnostic findings into idempotent internal roadmap tasks',async()=>{
  const store=new MemoryStore(),storage=new MemoryStorage(),now=new Date('2026-12-25T23:30:00.000Z');
  const first=await runAutonomousOperations(store,storage,null,false,false,now);
  expect(first).toMatchObject({status:'completed',created:4,existing:0,blocked:0,roadmapCount:4});
  const rows=await readImprovementRoadmap(storage);
  expect(rows.map(x=>x.sourceKey).sort()).toEqual(['analytics','automation','discord','github']);
  expect(rows.every(x=>x.status==='planned')).toBe(true);
  expect(JSON.stringify(rows)).not.toContain('participant');
 });
 it('does not duplicate roadmap tasks on the watchdog rerun',async()=>{
  const store=new MemoryStore(),storage=new MemoryStorage(),now=new Date('2026-12-25T23:30:00.000Z');
  await runAutonomousOperations(store,storage,null,false,false,now);
  const second=await runAutonomousOperations(store,storage,null,false,false,new Date(+now+10*60_000));
  expect(second).toMatchObject({created:0,existing:4,roadmapCount:4});
  expect(await readImprovementRoadmap(storage)).toHaveLength(4);
 });
 it('uses only persisted aggregate state and never resumes stopped execution',async()=>{
  const store=new MemoryStore(),storage=new MemoryStorage();store.state.stopped=true;
  const result=await runAutonomousOperations(store,storage,null,false,false,new Date('2026-12-25T23:30:00.000Z'));
  expect(result.created).toBeGreaterThan(0);
  expect(store.state.stopped).toBe(true);
  expect(store.state.tasks).toHaveLength(0);
  expect(store.state.usage.paidApiCalls).toBe(0);
 });
});
