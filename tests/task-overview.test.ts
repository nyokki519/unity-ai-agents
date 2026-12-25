import {it,expect} from 'vitest';
import {emptyState} from '../src/model.js';
import {taskOverview} from '../src/task-overview.js';

const now=new Date('2026-12-25T00:00:00.000Z');
function task(id:string,status:'queued'|'running'|'awaiting_inference'|'awaiting_approval'|'blocked'|'paused'|'succeeded'|'failed',createdAt:string,priority:1|2|3=2){
 return {id,instruction:id,repository:'nyokki519/unity-ai-agents' as const,idempotencyKey:'test-key-'+id,fingerprint:'a'.repeat(64),priority,dependencies:[],steps:[{id:'00000000-0000-4000-8000-000000000001',agent:'Research' as const,action:'local.report' as const,status:'pending' as const}],status,createdAt,updatedAt:createdAt,attempts:0,retryAt:null,lease:null,leaseUntil:null,handoff:null,error:null};
}
it('summarizes task states and keeps failed/approval tasks actionable',()=>{
 const s=emptyState();s.tasks=[
  task('a','queued','2026-12-24T00:00:00.000Z',1),
  task('b','awaiting_inference','2026-12-24T12:00:00.000Z',2),
  task('c','awaiting_approval','2026-12-24T13:00:00.000Z',3),
  task('d','failed','2026-12-24T14:00:00.000Z'),
  task('e','succeeded','2026-12-24T15:00:00.000Z'),
 ];
 const result=taskOverview(s,now);
 expect(result.total).toBe(5);expect(result.open).toBe(4);expect(result.completed).toBe(1);
 expect(result.failed).toBe(1);expect(result.awaitingHuman).toBe(2);
 expect(result.priority).toEqual({high:1,normal:2,low:1});
 expect(result.oldestOpen).toEqual({createdAt:'2026-12-24T00:00:00.000Z',priority:1,status:'queued',ageHours:24});
});
it('handles empty queues and ignores future-dated tasks when finding the oldest',()=>{
 const s=emptyState();expect(taskOverview(s,now).open).toBe(0);s.tasks=[task('future','paused','2026-12-26T00:00:00.000Z')];
 expect(taskOverview(s,now).oldestOpen).toBeNull();expect(taskOverview(s,now).counts.paused).toBe(1);
});
it('detects status-specific stagnation without flagging fresh or future-dated tasks',()=>{
 const s=emptyState();s.tasks=[
  {...task('queued-stale','queued','2026-12-24T00:00:00.000Z'),updatedAt:'2026-12-24T00:00:00.000Z'},
  {...task('running-stale','running','2026-12-24T23:00:00.000Z'),updatedAt:'2026-12-24T21:00:00.000Z'},
  {...task('human-fresh','awaiting_approval','2026-12-24T23:30:00.000Z'),updatedAt:'2026-12-24T23:30:00.000Z'},
  {...task('future','blocked','2026-12-24T00:00:00.000Z'),updatedAt:'2026-12-26T00:00:00.000Z'},
  {...task('failed','failed','2026-12-24T23:00:00.000Z'),updatedAt:'2026-12-24T23:00:00.000Z'},
 ];
 const result=taskOverview(s,now);
 expect(result.stagnation.items.map(x=>x.id)).toEqual(['queued-stale','running-stale','failed']);
 expect(result.stagnation.items[0]!.thresholdHours).toBe(24);
 expect(result.stagnation.items[1]!.thresholdHours).toBe(2);
});
it('detects overdue tasks only when an explicit due date exists',()=>{
 const s=emptyState();s.tasks=[
  {...task('late','queued','2026-12-24T00:00:00.000Z'),dueAt:'2026-12-24T12:00:00.000Z'},
  {...task('today','running','2026-12-24T23:00:00.000Z'),dueAt:'2026-12-25T00:01:00.000Z'},
  task('no-deadline','paused','2026-12-24T00:00:00.000Z'),
  {...task('done-late','succeeded','2026-12-24T00:00:00.000Z'),dueAt:'2026-12-24T00:00:00.000Z'},
 ];
 const result=taskOverview(s,now);
 expect(result.overdue.count).toBe(1);
 expect(result.overdue.items[0]!.id).toBe('late');
 expect(result.overdue.items[0]!.overdueHours).toBe(12);
});
it('does not mutate persisted tasks',()=>{
 const s=emptyState();s.tasks=[task('a','failed','2026-12-24T00:00:00.000Z')];const before=structuredClone(s.tasks);
 taskOverview(s,now);expect(s.tasks).toEqual(before);
});

it('returns every stagnant task so the dashboard count and detail list stay consistent',()=>{
 const s=emptyState();
 for(let i=0;i<46;i++)s.tasks.push({...task('stale-'+i,'queued','2026-12-20T00:00:00.000Z'),updatedAt:'2026-12-20T00:00:00.000Z'});
 const result=taskOverview(s,now);
 expect(result.stagnation.items).toHaveLength(46);
 expect(result.stagnation.items.map(x=>x.id)).toContain('stale-45');
});
