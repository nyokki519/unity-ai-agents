import type {z} from 'zod';
import type {DailyRecord} from './daily.js';
import type {StateStore} from './state-store.js';
import type {StoragePort} from './cloud.js';
import {systemDiagnostics} from './system-diagnostics.js';
import {recordSystemIncidents,readSystemIncidents} from './incidents.js';
import {buildIncidentRecommendations} from './incident-insights.js';
import {addRoadmapRecommendation,readImprovementRoadmap} from './improvement-roadmap.js';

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
 const actionable=recommendations.filter(item=>item.key!=='routine'&&item.priority!=='P3');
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
  created,
  existing,
  blocked,
  roadmapCount:(await readImprovementRoadmap(storage)).length
 };
}
