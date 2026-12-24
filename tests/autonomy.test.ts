import {describe,it,expect} from 'vitest';
import {changeAutonomyMode,claimAutonomyCycle,emptyAutonomy,failAutonomyCycle,finishAutonomyCycle,readAutonomy,AUTONOMY_KEY,type AutonomyStorage} from '../src/autonomy.js';
class Memory implements AutonomyStorage{
 data=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async transaction<T>(fn:(storage:AutonomyStorage)=>Promise<T>):Promise<T>{const copy=structuredClone(this.data);try{return await fn(this);}catch(e){this.data=copy;throw e;}}
}
describe('autonomy control plane',()=>{
 it('defaults to disabled and rejects malformed persisted records',async()=>{
  const store=new Memory();expect(await readAutonomy(store)).toMatchObject({version:1,mode:'disabled',cycle:{status:'idle'},lease:null});
  store.data.set(AUTONOMY_KEY,{version:99});await expect(readAutonomy(store)).rejects.toThrow();
 });
 it('requires an explicit mode change and serializes active leases',async()=>{
  const store=new Memory(),now=new Date('2026-12-25T00:00:00.000Z');
  expect((await claimAutonomyCycle(store,0,now)).reason).toBe('not_enabled');
  await changeAutonomyMode(store,'observe',now);
  const first=await claimAutonomyCycle(store,0,now);expect(first.status).toBe('claimed');
  expect((await claimAutonomyCycle(store,0,new Date(now.getTime()+1000))).reason).toBe('already_running');
  await expect(changeAutonomyMode(store,'disabled',new Date(now.getTime()+1000))).rejects.toThrow('autonomy_cycle_running');
 });
 it('recovers an expired lease and fences a result after emergency stop',async()=>{
  const store=new Memory(),now=new Date('2026-12-25T00:00:00.000Z');await changeAutonomyMode(store,'plan',now);
  const first=await claimAutonomyCycle(store,0,now,1000);if(first.status!=='claimed')throw new Error('claim failed');
  const second=await claimAutonomyCycle(store,0,new Date(now.getTime()+1001));expect(second.status).toBe('claimed');
  if(second.status!=='claimed')throw new Error('claim failed');
  expect(await finishAutonomyCycle(store,first.runId,0,2,new Date(now.getTime()+1002))).toBe(false);
  expect(await finishAutonomyCycle(store,second.runId,1,2,new Date(now.getTime()+1003))).toBe(false);
  expect(await readAutonomy(store)).toMatchObject({lease:null,cycle:{status:'skipped',reason:'stopped_during_cycle',candidates:0}});
 });
 it('records a failed cycle and releases its lease without exposing error text',async()=>{
  const store=new Memory(),now=new Date('2026-12-25T00:00:00.000Z');await changeAutonomyMode(store,'plan',now);
  const claim=await claimAutonomyCycle(store,0,now);if(claim.status!=='claimed')throw new Error('claim failed');
  expect(await failAutonomyCycle(store,claim.runId,0,new Date(now.getTime()+10))).toBe(true);
  expect(await readAutonomy(store)).toMatchObject({lease:null,cycle:{status:'failed',reason:'cycle_failed',candidates:0}});
 });
 it('records only bounded candidate counts and completes the current lease',async()=>{
  const store=new Memory(),now=new Date('2026-12-25T00:00:00.000Z');await changeAutonomyMode(store,'observe',now);
  const claim=await claimAutonomyCycle(store,0,now);if(claim.status!=='claimed')throw new Error('claim failed');
  expect(await finishAutonomyCycle(store,claim.runId,0,99,new Date(now.getTime()+10))).toBe(true);
  expect(await readAutonomy(store)).toMatchObject({lease:null,cycle:{status:'succeeded',candidates:3,reason:'cycle_completed'}});
 });
});
