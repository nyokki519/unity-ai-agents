import {describe,it,expect} from 'vitest';
import {buildWeeklyEventAnnouncement,weekendWindow,isFreshCompleteSnapshot,claimWeeklyAnnouncement,finishWeeklyAnnouncement,readWeeklyAnnouncementStatus} from '../src/weekly-event-announcement.js';
import type {StoragePort} from '../src/cloud.js';

function memory():StoragePort{
 const values=new Map<string,unknown>();
 const storage:StoragePort={async get<T>(key:string){return values.get(key) as T|undefined;},async put(key:string,value:unknown){values.set(key,structuredClone(value));},async delete(key:string){values.delete(key);},async transaction<T>(fn:(storage:StoragePort)=>Promise<T>){return fn(storage);}};
 return storage;
}
const now=new Date('2026-12-23T04:26:40.000Z');
const snapshot=(overrides:Record<string,unknown>={})=>({syncStatus:'complete',observedAt:now.toISOString(),sourceUpdatedAt:now.toISOString(),eventDetails:[
 {title:'Unity 昼カフェ会',startsAt:'2026-12-25T14:00:00+09:00',status:'open'},
 {title:'Unity ボードゲーム会',startsAt:'2026-12-26T15:00:00+09:00',status:'scheduled'},
 {title:'Closed event',startsAt:'2026-12-27T10:00:00+09:00',status:'closed'},
 {title:'Next week',startsAt:'2027-01-02T10:00:00+09:00',status:'open'}
 ],...overrides});

describe('weekly Unity event announcements',()=>{
 it('calculates the next weekend in Tokyo time',()=>{
  expect(weekendWindow(now)).toEqual({start:'2026-12-25',endExclusive:'2026-12-28',weekKey:'2026-12-25'});
  expect(weekendWindow(new Date('2026-12-26T00:00:00+09:00')).start).toBe('2026-12-25');
  expect(weekendWindow(new Date('2026-12-27T00:00:00+09:00')).endExclusive).toBe('2026-12-28');
 });
 it('requires complete and fresh Analytics data',()=>{
  expect(isFreshCompleteSnapshot(snapshot(),now)).toBe(true);
  expect(isFreshCompleteSnapshot(snapshot({syncStatus:'partial'}),now)).toBe(false);
  expect(isFreshCompleteSnapshot(snapshot({sourceUpdatedAt:null}),now)).toBe(true);
  expect(isFreshCompleteSnapshot(snapshot({sourceUpdatedAt:'2026-12-01T00:00:00.000Z'}),now)).toBe(true);
  expect(isFreshCompleteSnapshot(snapshot({observedAt:'2026-12-20T00:00:00.000Z'}),now)).toBe(false);
 });
 it('creates a concise weekend announcement with only open and scheduled events',()=>{
  const result=buildWeeklyEventAnnouncement(snapshot(),now);
  expect(result.status).toBe('ready');
  if(result.status!=='ready')return;
  expect(result.eventCount).toBe(2);
  expect(result.content).toContain('Unity 昼カフェ会');
  expect(result.content).toContain('Unity ボードゲーム会');
  expect(result.content).not.toContain('Closed event');
  expect(result.content).not.toContain('Next week');
  expect(result.components[0]).toMatchObject({type:1});
 });
 it('skips partial, stale, missing and empty source data without posting',()=>{
  expect(buildWeeklyEventAnnouncement(null,now)).toMatchObject({status:'skipped',reason:'snapshot_missing'});
  expect(buildWeeklyEventAnnouncement(snapshot({syncStatus:'partial'}),now)).toMatchObject({status:'skipped',reason:'snapshot_stale_or_partial'});
  expect(buildWeeklyEventAnnouncement(snapshot({eventDetails:[]}),now)).toMatchObject({status:'skipped',reason:'no_weekend_events'});
 });
 it('reports channel setup and a sent announcement without exposing the Discord message ID',async()=>{
  const storage=memory();
  expect(await readWeeklyAnnouncementStatus(storage,false,now)).toEqual({channelConfigured:false,currentWeekKey:'2026-12-25',lastAttempt:null});
  await claimWeeklyAnnouncement(storage,'2026-12-25',now);
  await finishWeeklyAnnouncement(storage,'2026-12-25',{status:'sent',messageId:'123456789012345678'},now);
  const result=await readWeeklyAnnouncementStatus(storage,true,new Date(now.getTime()+60_000));
  expect(result).toMatchObject({channelConfigured:true,currentWeekKey:'2026-12-25',lastAttempt:{weekKey:'2026-12-25',status:'sent',sentAt:now.toISOString()}});
  expect(JSON.stringify(result)).not.toContain('123456789012345678');
 });
 it('marks abandoned sending attempts as stalled after fifteen minutes',async()=>{
  const storage=memory();
  await claimWeeklyAnnouncement(storage,'2026-12-25',now);
  expect(await readWeeklyAnnouncementStatus(storage,true,new Date(now.getTime()+16*60_000))).toMatchObject({lastAttempt:{status:'stalled'}});
 });
 it('claims each weekend once and allows retry after a failed attempt',async()=>{
  const storage=memory(),key='2026-12-25';
  expect(await claimWeeklyAnnouncement(storage,key,now)).toBe(true);
  expect(await claimWeeklyAnnouncement(storage,key,new Date(now.getTime()+1000))).toBe(false);
  await finishWeeklyAnnouncement(storage,key,{status:'sent',messageId:'123456789012345678'},now);
  expect(await claimWeeklyAnnouncement(storage,key,new Date(now.getTime()+20*60*1000))).toBe(false);
  const next='2027-01-01';
  expect(await claimWeeklyAnnouncement(storage,next,now)).toBe(true);
  await finishWeeklyAnnouncement(storage,next,{status:'failed'},now);
  expect(await claimWeeklyAnnouncement(storage,next,new Date(now.getTime()+1000))).toBe(true);
 });
});
