import type {StateData} from './model.js';

const openStatuses=['queued','running','awaiting_inference','awaiting_approval','blocked','paused','failed'] as const;
const stagnationThresholdHours:Partial<Record<typeof openStatuses[number],number>>={queued:24,running:2,awaiting_inference:48,awaiting_approval:48,blocked:24,paused:168};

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
  overdue:(()=>{
   const items=open.flatMap(task=>{
    if(!task.dueAt)return [];
    const due=Date.parse(task.dueAt);
    return Number.isFinite(due)&&due<=now.getTime()?[{id:task.id,status:task.status,dueAt:task.dueAt,overdueHours:Math.floor((now.getTime()-due)/3600000)}]:[];
   }).sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt));
   return {count:items.length,items:items.slice(0,20)};
  })(),
  priority:{high:open.filter(t=>t.priority===1).length,normal:open.filter(t=>t.priority===2).length,low:open.filter(t=>t.priority===3).length},
  stagnation:(()=>{
   const items:Array<{id:string;status:string;updatedAt:string;ageHours:number|null;thresholdHours:number;reason:string}>=[];
   for(const task of open){
    const updated=Date.parse(task.updatedAt);
    const ageHours=Number.isFinite(updated)&&updated<=now.getTime()?Math.floor((now.getTime()-updated)/3600000):null;
    if(task.status==='failed'){
     items.push({id:task.id,status:task.status,updatedAt:task.updatedAt,ageHours,thresholdHours:0,reason:'失敗状態のため確認が必要'});
     continue;
    }
    const threshold=stagnationThresholdHours[task.status as keyof typeof stagnationThresholdHours];
    if(ageHours!==null&&threshold!==undefined&&ageHours>=threshold)items.push({id:task.id,status:task.status,updatedAt:task.updatedAt,ageHours,thresholdHours:threshold,reason:'状態更新から'+threshold+'時間以上経過'});
   }
   items.sort((a,b)=>(b.ageHours??-1)-(a.ageHours??-1));
   return {thresholdHours:stagnationThresholdHours,items:items.slice(0,20)};
  })(),
 };
}
