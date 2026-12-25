import type {z} from 'zod';
import type {DailyRecord} from './daily.js';
import type {StateStore} from './state-store.js';
import type {StoragePort} from './cloud.js';
import {systemDiagnostics} from './system-diagnostics.js';
import {recordSystemIncidents,readSystemIncidents} from './incidents.js';
import {buildIncidentRecommendations} from './incident-insights.js';
import {addRoadmapRecommendation,readImprovementRoadmap} from './improvement-roadmap.js';
import type {IncidentRecommendation} from './incident-insights.js';
import {readAutonomousOperationsSignals} from './discord-operations.js';

/**
 * Scheduled, deterministic operations planning.
 * Records aggregate diagnostics and creates idempotent internal roadmap items only.
 * It never calls AI, mutates task execution state, posts messages, or repairs services.
 */
export async function runAutonomousOperations(
 store:StateStore,
 storage:StoragePort,
 daily:z.infer<typeof DailyRecord>|null,
 aiConfigured:boolean,
 discordReady:boolean,
 now=new Date()
){
 const state=await store.read();
 const diagnostics=systemDiagnostics(state,daily,aiConfigured,discordReady,now);
 const history=await recordSystemIncidents(storage,diagnostics.items,now);
 const recommendations=buildIncidentRecommendations(diagnostics.items,history.items);
 const signals=await readAutonomousOperationsSignals(storage,now);
 const operationsRecommendations:IncidentRecommendation[]=[
  ...signals.staleInquiries.map(item=>({key:'inquiry-followup-'+item.id,priority:'P2' as const,title:'匿名問い合わせ '+item.id+' のフォロー確認',reason:'分類 '+item.category+' の問い合わせ案件が24時間以上未解決です。現在の状態は '+item.status+' です。',nextStep:'公式フォーム・LINE側の受付状況を運営が確認し、必要に応じて案件状態を更新してください。Botは相談本文・申告者情報を保持していません。',evidence:{status:'warning' as const,incidentCount:1,unresolved:1,recurrences:0}})),
  ...signals.overdueEvents.map(item=>({key:'event-followup-'+item.id,priority:'P2' as const,title:'イベント '+item.id+' の準備残件を確認',reason:item.date+'開催予定の「'+item.title+'」に未完了の準備項目があります（'+item.completed+'/'+item.total+'件完了）。',nextStep:'イベント運営ボードを確認し、未完了項目を更新してください。公式申込・参加者情報・告知送信は自動操作しません。',evidence:{status:'warning' as const,incidentCount:1,unresolved:1,recurrences:0}}))
 ];
 const actionable=[...recommendations.filter(item=>item.key!=='routine'&&item.priority!=='P3'),...operationsRecommendations];
 let created=0,existing=0,blocked=0;
 const before=await readImprovementRoadmap(storage);
 const known=new Set(before.map(item=>item.sourceKey));
 for(const recommendation of actionable){
  if(known.has(recommendation.key)){existing++;continue;}
  try{await addRoadmapRecommendation(storage,recommendation,now);created++;}
  catch{blocked++;}
 }
 return {
  status:blocked?'partial':'completed',
  diagnostics:diagnostics.overall,
  incidents:history.recordingStatus,
  recommendations:actionable.length,
  communityOperations:{staleInquiries:signals.staleInquiries.length,overdueEventPlans:signals.overdueEvents.length},
  created,
  existing,
  blocked,
  roadmapCount:(await readImprovementRoadmap(storage)).length
 };
}
