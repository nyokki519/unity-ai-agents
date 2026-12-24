import {describe,it,expect} from 'vitest';
import {createExperiment,markExperimentImplemented,addExperimentFollowup,effectSummary,readExperiments} from '../src/experiments.js';
import type {StoragePort} from '../src/cloud.js';

class MemoryStorage implements StoragePort{
 data=new Map<string,unknown>();
 async get<T>(key:string){return this.data.get(key) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){this.data.delete(key);}
 async transaction<T>(fn:(storage:StoragePort)=>Promise<T>):Promise<T>{return fn(this);}
}
const input={idempotencyKey:'effect-test-001',taskId:'00000000-0000-4000-8000-000000000001',title:'読書会申込導線の改善',hypothesis:'申込フォームへの導線整理で申込率が上がる',metric:'申込率',unit:'%',direction:'increase' as const,baselineValue:10,baselineSource:'改善前7日間のAnalytics集計'};
describe('improvement effect tracking',()=>{
 it('stores baseline, implementation time and follow-up readings across reads',async()=>{
  const storage=new MemoryStorage(),base=new Date('2026-12-25T00:00:00.000Z');
  const item=await createExperiment(storage,input,base);
  expect(item.status).toBe('planned');expect(item.baseline.value).toBe(10);
  expect(await readExperiments(storage)).toHaveLength(1);
  const implemented=await markExperimentImplemented(storage,item.id,new Date('2026-12-26T00:00:00.000Z'));
  expect(implemented.implementedAt).toBe('2026-12-26T00:00:00.000Z');
  const evaluated=await addExperimentFollowup(storage,item.id,{value:12,source:'実施後7日間のAnalytics集計'},new Date('2027-01-02T00:00:00.000Z'));
  expect(evaluated.status).toBe('evaluated');
  expect(effectSummary(evaluated)).toMatchObject({baseline:10,latest:12,delta:2,percentChange:20,improved:true,unchanged:false});
  const again=await addExperimentFollowup(storage,item.id,{value:9,source:'次の7日間のAnalytics集計'});
  expect(effectSummary(again)).toMatchObject({baseline:10,latest:9,delta:-1,improved:false,sampleCount:2});
 });
 it('is idempotent and rejects reuse of the key for different content',async()=>{
  const storage=new MemoryStorage(),first=await createExperiment(storage,input);
  expect((await createExperiment(storage,input)).id).toBe(first.id);
  await expect(createExperiment(storage,{...input,baselineValue:11})).rejects.toThrow('experiment_idempotency_conflict');
  expect(await readExperiments(storage)).toHaveLength(1);
 });
 it('requires implementation before follow-up and preserves zero-baseline math',async()=>{
  const storage=new MemoryStorage(),item=await createExperiment(storage,{...input,idempotencyKey:'effect-test-zero',baselineValue:0});
  await expect(addExperimentFollowup(storage,item.id,{value:1,source:'post'})).rejects.toThrow('experiment_not_implemented');
  await markExperimentImplemented(storage,item.id);
  const result=await addExperimentFollowup(storage,item.id,{value:1,source:'post'});
  expect(effectSummary(result)).toMatchObject({delta:1,percentChange:null,improved:true});
 });
 it('caps the serialized experiment record below the Durable Object value limit',async()=>{
  const storage=new MemoryStorage(),base=await createExperiment(storage,input);
  const records=Array.from({length:10},(_,i)=>({...base,id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),idempotencyKey:'large-record-'+String(i).padStart(3,'0'),baseline:{...base.baseline,source:'b'.repeat(500)},followups:Array.from({length:20},(_,j)=>({value:j,source:'f'.repeat(500),recordedAt:base.createdAt}))}));
  storage.data.set('experiments-v1',records);
  await expect(createExperiment(storage,{...input,idempotencyKey:'overflow-check'})).rejects.toThrow('experiment_capacity_exceeded');
 });
 it('supports decrease targets and rejects missing or invalid records',async()=>{
  const storage=new MemoryStorage(),item=await createExperiment(storage,{...input,idempotencyKey:'effect-test-down',direction:'decrease'});
  await markExperimentImplemented(storage,item.id);
  const result=await addExperimentFollowup(storage,item.id,{value:8,source:'after'});
  expect(effectSummary(result)?.improved).toBe(true);
  storage.data.set('experiments-v1',[{bad:true}]);
  await expect(readExperiments(storage)).rejects.toThrow();
 });
});
