import {describe,it,expect} from 'vitest';
import {createInquiry,listInquiries,updateInquiry,createEventPlan,listEventPlans,updateEventStep,readEventMetrics} from '../src/discord-operations.js';
import type {StoragePort} from '../src/cloud.js';
function memory():StoragePort{
 const map=new Map<string,unknown>();
 const store:StoragePort={async get<T>(key:string){return map.get(key) as T|undefined;},async put(key:string,value:unknown){map.set(key,structuredClone(value));},async delete(key:string){map.delete(key);},async transaction<T>(fn:(storage:StoragePort)=>Promise<T>){return fn(store);}};
 return store;
}
describe('privacy-minimized Discord operations',()=>{
 it('stores inquiry category and status without reporter identity or message content',async()=>{
  const s=memory(),record=await createInquiry(s,'event',new Date('2026-12-25T10:00:00.000Z'));
  expect(record.id).toMatch(/^[A-Z0-9]{8}$/);
  const raw=await s.get('unity-discord-inquiries-v1');
  expect(JSON.stringify(raw)).not.toContain('discordUser');
  expect(JSON.stringify(raw)).not.toContain('messageBody');
  expect(await listInquiries(s)).toMatchObject({total:1,counts:{open:1}});
  await updateInquiry(s,record.id,'in_progress',new Date('2026-12-25T11:00:00.000Z'));
  expect(await listInquiries(s)).toMatchObject({total:1,counts:{inProgress:1}});
  await updateInquiry(s,record.id,'resolved');
  expect(await listInquiries(s)).toMatchObject({total:0});
 });
 it('rejects invalid inquiry categories, identifiers and statuses',async()=>{
  const s=memory();await expect(createInquiry(s,'personal_data')).rejects.toThrow('inquiry_category_invalid');
  await expect(updateInquiry(s,'bad!','resolved')).rejects.toThrow('inquiry_update_invalid');
 });
 it('creates bounded event plans with six preparation steps and supports progress updates',async()=>{
  const s=memory(),event=await createEventPlan(s,{title:'Unity カフェ会',date:'2027-01-10',activity:'cafe'});
  expect(event.steps).toHaveLength(6);
  expect(await listEventPlans(s)).toMatchObject({total:1,items:[{id:event.id,status:'preparing',progress:0}]});
  await updateEventStep(s,event.id,'announce','done');
  expect(await listEventPlans(s)).toMatchObject({items:[{id:event.id,status:'in_progress',progress:1}]});
  for(const step of event.steps.slice(1))await updateEventStep(s,event.id,step.id,'done');
  expect(await listEventPlans(s)).toMatchObject({items:[{id:event.id,status:'ready',progress:6}]});
 });
 it('rejects malformed event plans and unknown checklist steps',async()=>{
  const s=memory();await expect(createEventPlan(s,{title:'x',date:'2027-02-30',activity:'cafe'})).rejects.toThrow('event_plan_invalid');
  await expect(updateEventStep(s,'ABCD1234','missing','done')).rejects.toThrow('event_plan_missing');
 });
 it('returns aggregate Analytics metrics only',async()=>{
  const result=await readEventMetrics({observedAt:'2026-12-25T10:00:00.000Z',syncStatus:'complete',events:4,pastEvents:2,upcomingEvents:2,bookings:{value:12,knownEvents:3,totalEvents:4},attendance:{value:8,knownEvents:2,totalEvents:4},pageviews:{value:100,knownEvents:4,totalEvents:4},eventDetails:[{applications:5,firstTime:2,repeat:1,memberHistoryComplete:true},{applications:null,firstTime:null,repeat:null,memberHistoryComplete:false}],findings:[]});
  expect(result).toMatchObject({available:true,bookings:{value:12},attendance:{value:8},pageviews:{value:100}});
  expect(result).toMatchObject({applications:{value:5,knownEvents:1,totalEvents:2},firstTime:{value:2,knownEvents:1,totalEvents:1},repeat:{value:1,knownEvents:1,totalEvents:1},repeatHistoryCoverage:{knownEvents:1,totalEvents:2}});expect(JSON.stringify(result)).not.toContain('userId');
 });

 it('shows official Analytics events separately from manual checklists',async()=>{
  const store=memory(),manual=await createEventPlan(store,{title:'Manual plan',date:'2027-01-12',activity:'cafe'});
  const result=await listEventPlans(store,{observedAt:'2026-12-25T10:00:00.000Z',syncStatus:'partial',eventDetails:[{eventId:'a'.repeat(64),title:'Tunagate event',startsAt:'2027-01-10T10:00:00+09:00',status:'open',capacity:20,applications:8,bookingsActive:7,cancelled:1,attended:null,pageviews:120,firstTime:null,repeat:null,memberHistoryComplete:false}]});
  expect(result.items[0].id).toBe(manual.id);
  expect(result).toMatchObject({sourceSyncStatus:'partial',sourceTotal:1,sourceEvents:[{eventId:'a'.repeat(64)),title:'Tunagate event',applications:8,bookingsActive:7,capacity:20,attended:null,firstTime:null,repeat:null}]});
  expect(JSON.stringify(result)).not.toContain('participantName');
 });
});
