import type {IncidentRecord} from './incidents.js';

const WINDOW_MS=30*24*60*60*1000;
const ACTIONS=['checked_logs','checked_connection','changed_setting','restarted_service','contacted_provider','other'] as const;
const OUTCOMES=['resolved','improved','unchanged','recurred','false_positive','monitoring'] as const;
type Action=typeof ACTIONS[number];
type Outcome=typeof OUTCOMES[number];

/** Aggregate only the bounded incident history; no writes, free text, or external reads. */
export function buildIncidentInsights(items:IncidentRecord[],now=new Date()){
 const end=now.getTime(),start=end-WINDOW_MS;
 const inWindow=(value:string)=>{const time=Date.parse(value);return Number.isFinite(time)&&time>=start&&time<=end;};
 const incidents=items.filter(x=>inWindow(x.lastSeenAt));
 const byKey=new Map<string,{key:string;incidents:number;unresolved:number;observations:number;recurrences:number}>();
 let unresolved=0,resolved=0,recurrentIncidents=0,recurrenceObservations=0;
 const severity={warning:0,critical:0,unknown:0};
 for(const incident of incidents){
  if(incident.resolvedAt===null)unresolved++;else resolved++;
  severity[incident.status]++;
  const recurrences=Math.max(0,incident.occurrenceCount-1);
  if(recurrences>0)recurrentIncidents++;
  recurrenceObservations+=recurrences;
  const row=byKey.get(incident.key)??{key:incident.key,incidents:0,unresolved:0,observations:0,recurrences:0};
  row.incidents++;if(incident.resolvedAt===null)row.unresolved++;row.observations+=incident.occurrenceCount;row.recurrences+=recurrences;
  byKey.set(incident.key,row);
 }
 const actions=new Map<Action,{action:Action;total:number;outcomes:Record<Outcome,number>}>();
 for(const action of ACTIONS)actions.set(action,{action,total:0,outcomes:{resolved:0,improved:0,unchanged:0,recurred:0,false_positive:0,monitoring:0}});
 let responseCount=0;
 for(const incident of incidents)for(const event of incident.responseEvents??[]){
  if(!inWindow(event.at))continue;
  const row=actions.get(event.action);if(!row)continue;
  row.total++;row.outcomes[event.outcome]++;responseCount++;
 }
 return {
  generatedAt:now.toISOString(),windowDays:30,windowStart:new Date(start).toISOString(),
  sampleIncidents:incidents.length,unresolved,resolved,recurrentIncidents,recurrenceObservations,severity,
  issues:[...byKey.values()].sort((a,b)=>b.recurrences-a.recurrences||b.incidents-a.incidents||a.key.localeCompare(b.key)),
  responseCount,actions:[...actions.values()].filter(x=>x.total>0),
  minimumSampleForBreakdown:3,
  disclaimer:'直近30日以内に最終確認された最大100件を集計した記述統計です。再発観測回数は各対象記録の保存期間全体の累計で、30日内の発生回数ではありません。対応と結果の関連は因果効果を示しません。記録されていない対応・未記録期間は集計できず、サンプルが3件未満の対応別内訳は参考値です。'
 };
}
