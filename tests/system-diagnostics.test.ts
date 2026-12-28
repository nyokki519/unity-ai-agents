import {it,expect} from 'vitest';
import {systemDiagnostics} from '../src/system-diagnostics.js';
import {emptyState} from '../src/model.js';

const now=new Date('2026-12-25T12:00:00.000Z');
it('reports the Worker as reachable but leaves unobserved integrations unknown',()=>{
 const state=emptyState(),before=structuredClone(state);
 const result=systemDiagnostics(state,null,false,false,now);
 expect(result.items.find(x=>x.key==='cloud')?.status).toBe('healthy');
 expect(result.items.find(x=>x.key==='analytics')?.status).toBe('unknown');
 expect(result.items.find(x=>x.key==='github')?.status).toBe('unknown');
 expect(result.items.find(x=>x.key==='discord')?.status).toBe('warning');
 expect(state).toEqual(before);
});
it('does not expose raw connector errors or credential-like strings',()=>{
 const state=emptyState();
 state.analytics={previousSnapshot:null,lastAttemptAt:now.toISOString(),lastSuccessAt:null,lease:null,error:'Bearer secret-value-should-not-appear',snapshot:null};
 state.github={lastAttemptAt:now.toISOString(),lastSuccessAt:null,error:'token=private-value',lease:null,leaseUntil:null,snapshot:null};
 const result=systemDiagnostics(state,null,true,false,now);
 const rendered=JSON.stringify(result);
 expect(rendered).not.toContain('secret-value-should-not-appear');
 expect(rendered).not.toContain('private-value');
 expect(result.items.find(x=>x.key==='analytics')?.status).toBe('warning');
 expect(result.items.find(x=>x.key==='github')?.status).toBe('warning');
});
it('surfaces emergency stop and failed tasks without attempting recovery',()=>{
 const state=emptyState();state.stopped=true;
 state.tasks.push({id:'00000000-0000-4000-8000-000000000001',instruction:'private task text',repository:'nyokki519/unity-ai-agents',idempotencyKey:'test-task-0001',fingerprint:'a'.repeat(64),priority:2,dependencies:[],steps:[{id:'00000000-0000-4000-8000-000000000002',agent:'Auditor',action:'local.audit',status:'pending'}],status:'failed',createdAt:now.toISOString(),updatedAt:now.toISOString(),attempts:1,retryAt:null,lease:null,leaseUntil:null,handoff:null,error:'failed'});
 const result=systemDiagnostics(state,null,true,true,now);
 expect(result.overall).toBe('critical');
 expect(result.items.find(x=>x.key==='automation')?.status).toBe('critical');
 expect(result.items.find(x=>x.key==='tasks')?.summary).toContain('失敗 1件');
 expect(JSON.stringify(result)).not.toContain('private task text');
});

it('explains GitHub permission and edge failures using safe stored diagnostic metadata',()=>{
 const state=emptyState();state.github={lastAttemptAt:now.toISOString(),lastSuccessAt:null,error:'github_http_403',lease:null,leaseUntil:null,snapshot:null,diagnostic:{stage:'http',tokenConfigured:true,httpReason:'token_permission',responseSource:'github_api',responseServer:'github',responseContentType:'json',githubRequestIdPresent:true,cfRayPresent:false,cfMitigated:false,cfErrorCode:null,edgeReason:null,endpoint:'repository',errorName:null,causeCode:null,httpStatus:403,requestId:'AB12',rateLimitRemaining:4999,retryAfterSeconds:null,observedAt:now.toISOString()}};
 const result=systemDiagnostics(state,null,true,false,now),github=result.items.find(x=>x.key==='github')!;
 expect(github.cause).toContain('権限');
 expect(JSON.stringify(result)).not.toContain('AB12');
});
it('does not count completed tasks as stagnant and keeps counts consistent',()=>{
 const state=emptyState();
 const base={repository:'nyokki519/unity-ai-agents' as const,fingerprint:'a'.repeat(64),priority:2 as const,dependencies:[],steps:[{id:'00000000-0000-4000-8000-000000000002',agent:'Auditor' as const,action:'local.audit' as const,status:'pending' as const}],attempts:0,retryAt:null,lease:null,leaseUntil:null,handoff:null,error:null};
 for(let i=0;i<44;i++)state.tasks.push({...base,id:'00000000-0000-4000-8000-'+String(i+10).padStart(12,'0'),instruction:'open',idempotencyKey:'open-task-'+String(i).padStart(4,'0'),status:'queued',createdAt:'2026-12-20T00:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z'});
 for(let i=0;i<46;i++)state.tasks.push({...base,id:'00000000-0000-4000-8000-'+String(i+100).padStart(12,'0'),instruction:'completed',idempotencyKey:'done-task-'+String(i).padStart(4,'0'),status:'succeeded',createdAt:'2026-12-20T00:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z'});
 const result=systemDiagnostics(state,null,false,false,now);
 const tasks=result.items.find(x=>x.key==='tasks')!;
 expect(tasks.summary).toContain('未完了 44件 / 失敗 0件 / 停滞・要確認 44件');
 expect(tasks.cause).toContain('queued 44');
});
