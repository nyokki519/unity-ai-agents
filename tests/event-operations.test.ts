import {describe,it,expect} from 'vitest';
import {createEventPlan,updateEventStep} from '../src/discord-operations.js';
import {readEventOperationsDigest,saveEventRetrospective} from '../src/event-operations.js';
import type {StoragePort} from '../src/cloud.js';

function memory():StoragePort{
 const values=new Map<string,unknown>();
 const storage:StoragePort={async get<T>(key:string){return values.get(key) as T|undefined;},async put(key:string,value:unknown){values.set(key,structuredClone(value));},async delete(key:string){values.delete(key);},async transaction<T>(fn:(storage:StoragePort)=>Promise<T>){return fn(storage);}};
 return storage;
}
describe('event operations lifecycle',()=>{
 it('surfaces 7-day, 3-day, 1-day, today and overdue preparation reminders',async()=>{
  const storage=memory(),now=new Date('2026-12-26T03:00:00.000Z');
  for(const [date,label] of [['2027-01-02','seven'],['2026-12-29','three'],['2026-12-27','one'],['2026-12-26','today'],['2026-12-25','past']] as const){
   const plan=await createEventPlan(storage,{title:label,date,activity:'cafe'},now);
   const digest=await readEventOperationsDigest(storage,now);
   expect(digest.items.some(x=>x.id===plan.id)).toBe(true);
  }
  const digest=await readEventOperationsDigest(storage,now);
  expect(digest.items.find(x=>x.title==='past')?.due).toBe('overdue');
  expect(digest.items.find(x=>x.title==='today')?.due).toBe('today');
  expect(digest.items.find(x=>x.title==='one')?.due).toBe('1_day');
  expect(digest.items.find(x=>x.title==='three')?.due).toBe('3_days');
  expect(digest.items.find(x=>x.title==='seven')?.due).toBe('7_days');
 });
 it('removes completed checklist items from reminders',async()=>{
  const storage=memory(),plan=await createEventPlan(storage,{title:'Unity cafe',date:'2026-12-27',activity:'cafe'},new Date('2026-12-26T03:00:00.000Z'));
  await updateEventStep(storage,plan.id,'announce','done');
  const digest=await readEventOperationsDigest(storage,new Date('2026-12-26T03:00:00.000Z'));
  expect(digest.items[0]?.remaining.some(x=>x.id==='announce')).toBe(false);
 });
 it('stores only aggregate retrospective metrics and computes rates',async()=>{
  const storage=memory(),plan=await createEventPlan(storage,{title:'Unity cafe',date:'2026-12-20',activity:'cafe'});
  const saved=await saveEventRetrospective(storage,{eventId:plan.id,applications:20,attended:16,satisfaction:4});
  expect(saved).toMatchObject({applications:20,attended:16,attendanceRate:80,satisfaction:4});
  const digest=await readEventOperationsDigest(storage,new Date('2026-12-26T03:00:00.000Z'));
  expect(digest.retrospectives).toMatchObject({total:1,averageAttendanceRate:80,averageSatisfaction:4});
  expect(JSON.stringify(digest)).not.toContain('userId');
 });
 it('rejects impossible or out-of-range retrospective values',async()=>{
  const storage=memory(),plan=await createEventPlan(storage,{title:'Unity cafe',date:'2026-12-20',activity:'cafe'});
  await expect(saveEventRetrospective(storage,{eventId:plan.id,applications:2,attended:3,satisfaction:4})).rejects.toThrow('event_retro_invalid');
  await expect(saveEventRetrospective(storage,{eventId:plan.id,applications:2,attended:1,satisfaction:6})).rejects.toThrow('event_retro_invalid');
 });
});
