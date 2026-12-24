import type {IncidentRecord} from './incidents.js';
import type {DiagnosticItem} from './system-diagnostics.js';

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


export type RecommendationPriority='P0'|'P1'|'P2'|'P3';
export interface IncidentRecommendation{
 key:string;priority:RecommendationPriority;title:string;reason:string;nextStep:string;
 evidence:{status:'warning'|'critical'|'unknown'|'healthy';incidentCount:number;unresolved:number;recurrences:number};
}

/** Deterministic, explainable recommendations from current diagnostic state and bounded incident history. */
export function buildIncidentRecommendations(diagnostics:DiagnosticItem[],items:IncidentRecord[]):IncidentRecommendation[]{
 const history=new Map<string,{incidentCount:number;unresolved:number;recurrences:number}>();
 for(const incident of items){
  const row=history.get(incident.key)??{incidentCount:0,unresolved:0,recurrences:0};
  row.incidentCount++;if(incident.resolvedAt===null)row.unresolved++;
  row.recurrences+=Math.max(0,incident.occurrenceCount-1);
  history.set(incident.key,row);
 }
 const names:Record<string,string>={cloud:'Worker',discord:'Discord連携',analytics:'Unity Analytics',github:'GitHub連携',automation:'定期処理・無料AI',tasks:'タスクキュー'};
 const recommendations:IncidentRecommendation[]=[];
 for(const item of diagnostics){
  const past=history.get(item.key)??{incidentCount:0,unresolved:0,recurrences:0};
  if(item.status==='healthy'&&past.recurrences<2)continue;
  if(item.status==='healthy'){
   recommendations.push({key:item.key,priority:'P2',title:names[item.key]+'の再発防止を確認',reason:'現在の診断は正常ですが、保存履歴では再発観測が'+past.recurrences+'回あります。',nextStep:'インシデント履歴の対応結果と状態変化を確認し、同じ問題が起きないか次回の定期確認で観察してください。',evidence:{status:'healthy',...past}});
   continue;
  }
  const priority:RecommendationPriority=item.status==='critical'?'P0':item.status==='warning'&&(past.recurrences>=2||past.unresolved>=2)?'P1':'P2';
  const reason=item.summary+(past.incidentCount?' 保存履歴: '+past.incidentCount+'件、未解決 '+past.unresolved+'件、再発観測（累計） '+past.recurrences+'回。':' 保存履歴はまだありません。');
  recommendations.push({key:item.key,priority,title:(priority==='P0'?'最優先で確認: ':priority==='P1'?'優先して確認: ':'確認を推奨: ')+item.name,reason,nextStep:item.action,evidence:{status:item.status,...past}});
 }
 const order:Record<RecommendationPriority,number>={P0:0,P1:1,P2:2,P3:3};
 recommendations.sort((a,b)=>order[a.priority]-order[b.priority]||b.evidence.unresolved-a.evidence.unresolved||b.evidence.recurrences-a.evidence.recurrences||a.key.localeCompare(b.key));
 if(!recommendations.length)recommendations.push({key:'routine',priority:'P3',title:'通常の定期確認を継続',reason:'現在の診断で要確認・重大・未確認の項目はなく、再発傾向の強い履歴もありません。',nextStep:'次回の定期確認を継続してください。設定変更や追加操作は不要です。',evidence:{status:'healthy',incidentCount:0,unresolved:0,recurrences:0}});
 return recommendations;
}
