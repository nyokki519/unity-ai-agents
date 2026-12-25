import {describe,it,expect} from 'vitest';
import {createEventPlan} from '../src/discord-operations.js';
import {buildEventReminderDraft,readEventOperationsDigest,saveEventRetrospective} from '../src/event-operations.js';
import type {StoragePort} from '../src/cloud.js';

function memory():StoragePort{
 const values=new Map<string,unknown>();
 const storage:StoragePort={async get<T>(key:string){return values.get(key) as T|undefined;},async put(key:string,value:unknown){values.set(key,structuredClone(value));},async delete(key:string){values.delete(key);},async transaction<T>(fn:(storage:StoragePort)=>Promise<T>){return fn(storage);}};
 return storage;
}
describe('event operations lifecycle',()=>{
 it('compares the latest five retrospectives with the previous five',async()=>{
  const storage=memory();
  for(let i=0;i<10;i++){
   const plan=await createEventPlan(storage,{title:'Unity event '+i,date:'2026-12-20',activity:'cafe'},new Date(Date.UTC(2026,11,20,i)));
   await saveEventRetrospective(storage,{eventId:plan.id,applications:20,attended:i<5?10:18,satisfaction:i<5?2:4},new Date(Date.UTC(2026,11,21,i)));
  }
  const digest=await readEventOperationsDigest(storage,new Date('2026-12-26T03:00:00.000Z'));
  expect(digest.retrospectives.comparison).toMatchObject({recentCount:5,previousCount:5,recentAttendanceRate:90,previousAttendanceRate:50,attendanceRateDelta:40,recentSatisfaction:4,previousSatisfaction:2,satisfactionDelta:2});
  expect(digest.improvementHints.some(x=>x.includes('未完了準備'))).toBe(false);
 });
 it('creates a copy-ready pre-event reminder without inventing venue or fee',async()=>{
  const storage=memory(),plan=await createEventPlan(storage,{title:'Unity cafe',date:'2027-01-10',activity:'cafe'});
  const draft=await buildEventReminderDraft(storage,plan.id);
  expect(draft.content).toContain('Unity cafe');
  expect(draft.content).toContain('2027年1月10日');
  expect(draft.content).toContain('https://tunagate.com/circle/93279');
  expect(draft.content).not.toContain('参加費：0円');
  await expect(buildEventReminderDraft(storage,'UNKNOWN1')).rejects.toThrow('event_plan_missing');
 });
});
