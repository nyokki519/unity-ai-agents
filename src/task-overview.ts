import type {StateData} from './model.js';

const openStatuses=['queued','running','awaiting_inference','awaiting_approval','blocked','paused','failed'] as const;

/** Read-only task portfolio summary. Failed and approval-waiting tasks remain actionable. */
export function taskOverview(s:Pick<StateData,'tasks'>,now=new Date()){
 const counts={queued:0,running:0,awaiting_inference:0,awaiting_approval:0,blocked:0,paused:0,succeeded:0,failed:0};
 for(const task of s.tasks)counts[task.status]++;
 const open=s.tasks.filter(task=>(openStatuses as readonly string[]).includes(task.status));
 const oldest=open.map(task=>({createdAt:task.createdAt,priority:task.priority,status:task.status})).filter(task=>{
  const time=Date.parse(task.createdAt);return Number.isFinite(time)&&time<=now.getTime();
 }).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))[0]??null;
 return {
  total:s.tasks.length,
  open:open.length,
  completed:counts.succeeded,
  failed:counts.failed,
  awaitingHuman:counts.awaiting_inference+counts.awaiting_approval,
  counts,
  oldestOpen:oldest?{...oldest,ageHours:Math.floor((now.getTime()-Date.parse(oldest.createdAt))/3600000)}:null,
  priority:{high:open.filter(t=>t.priority===1).length,normal:open.filter(t=>t.priority===2).length,low:open.filter(t=>t.priority===3).length},
 };
}
