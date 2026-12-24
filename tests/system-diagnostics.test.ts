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
