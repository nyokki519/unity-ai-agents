import {describe,it,expect} from 'vitest';
import {recordSystemIncidents,recordIncidentResponse} from '../src/incidents.js';
import type {StoragePort} from '../src/cloud.js';
import type {DiagnosticItem} from '../src/system-diagnostics.js';

class MemoryStorage implements StoragePort{
 data=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){this.data.delete(key);}
 async transaction<T>(fn:(s:StoragePort)=>Promise<T>):Promise<T>{const copy=new Map(this.data);try{return await fn(this);}catch(e){this.data=copy;throw e;}}
}
const item=(status:DiagnosticItem['status'],key='discord'):DiagnosticItem=>({key,name:'test',status,summary:'safe summary',cause:'cause',action:'action'});
describe('diagnostic incident history',()=>{
 it('deduplicates observations, records recurrence and transitions, and resolves on healthy',async()=>{
  const storage=new MemoryStorage(),start=new Date('2026-12-25T00:00:00.000Z');
  let result=await recordSystemIncidents(storage,[item('warning')],start);
  expect(result.items).toHaveLength(1);expect(result.items[0]).toMatchObject({status:'warning',occurrenceCount:1,resolvedAt:null});
  result=await recordSystemIncidents(storage,[item('warning')],new Date(start.getTime()+1000));
  expect(result.items[0]!.occurrenceCount).toBe(1);
  result=await recordSystemIncidents(storage,[item('warning')],new Date(start.getTime()+3600000));
  expect(result.items[0]!.occurrenceCount).toBe(2);
  result=await recordSystemIncidents(storage,[item('critical')],new Date(start.getTime()+3601000));
  expect(result.items[0]).toMatchObject({status:'critical',occurrenceCount:3});
  result=await recordSystemIncidents(storage,[item('healthy')],new Date(start.getTime()+7200000));
  expect(result.items[0]!.resolvedAt).toBe(new Date(start.getTime()+7200000).toISOString());
  result=await recordSystemIncidents(storage,[item('healthy')],new Date(start.getTime()+7300000));
  expect(result.items).toHaveLength(1);
  result=await recordSystemIncidents(storage,[item('warning')],new Date(start.getTime()+8000000));
  expect(result.items).toHaveLength(2);expect(result.items[1]!.resolvedAt).toBeNull();
 });
 it('stores metadata only and does not persist diagnostic free text',async()=>{
  const storage=new MemoryStorage();
  await recordSystemIncidents(storage,[{...item('warning'),summary:'participant secret text',cause:'Bearer abcdefghijklmnopqrs',action:'private detail'}],new Date('2026-12-25T00:00:00.000Z'));
  const saved=JSON.stringify(storage.data.get('system-incidents-v1'));
  expect(saved).not.toContain('participant secret text');expect(saved).not.toContain('Bearer');
  expect(saved).toContain('"key":"discord"');
 });
 it('records only structured response categories and enforces a per-incident cap',async()=>{
  const storage=new MemoryStorage(),created=await recordSystemIncidents(storage,[item('warning')],new Date('2026-12-25T00:00:00.000Z'));
  const id=created.items[0]!.id;
  const saved=await recordIncidentResponse(storage,id,{action:'checked_connection',outcome:'improved'},new Date('2026-12-25T01:00:00.000Z'));
  expect(saved.responseEvents).toHaveLength(1);
  expect(saved.responseEvents[0]).toMatchObject({action:'checked_connection',outcome:'improved'});
  await expect(recordIncidentResponse(storage,id,{action:'other',outcome:'monitoring',note:'secret'})).rejects.toThrow();
  for(let i=1;i<10;i++)await recordIncidentResponse(storage,id,{action:'other',outcome:'monitoring'},new Date(Date.UTC(2026,11,25,1,i)));
  await expect(recordIncidentResponse(storage,id,{action:'other',outcome:'monitoring'})).rejects.toThrow('incident_response_capacity');
  const raw=JSON.stringify(storage.data.get('system-incidents-v1'));
  expect(raw).not.toContain('secret');expect(raw).not.toContain('note');
 });
 it('does not prune old incidents when the bounded history is full',async()=>{
  const storage=new MemoryStorage(),at=new Date('2026-12-25T00:00:00.000Z');
  const diagnostics=Array.from({length:100},(_,i)=>item('warning','key-'+i));
  const first=await recordSystemIncidents(storage,diagnostics,at);
  expect(first.items).toHaveLength(100);expect(first.recordingStatus).toBe('saved');
  const next=await recordSystemIncidents(storage,[item('warning','new-key')],new Date(at.getTime()+3600000));
  expect(next.items).toHaveLength(100);expect(next.recordingStatus).toBe('capacity');
  expect(JSON.stringify(next.items)).not.toContain('new-key');
 });
});
