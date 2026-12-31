import {AIReport} from './free-ai-model.js';
import type {AIPort} from './free-ai.js';
import type {StateStore} from './state-store.js';
import type {StoragePort} from './cloud.js';
import type {OperationDayData} from './operations-history-model.js';
import {fetchDiscord,notifyOperationsFailure} from './discord-delivery.js';

const GUILD_ID='1585593468904931341';
const CHANNEL_NAME='モデレーション記録';
const REPORT_PREFIX='unity-weekly-';
const dateInJst=(date:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const shift=(day:string,amount:number)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+amount);return d.toISOString().slice(0,10);};
type Week={start:string;end:string};
type Stored={week:Week;status:'running'|'prepared'|'posted';startedAt:string;content?:string;messageId?:string;aiStatus:'succeeded'|'unavailable'|'not_run';updatedAt:string};
function completedWeek(now:Date):Week{const end=shift(dateInJst(now),-1),weekday=new Date(end+'T12:00:00Z').getUTCDay();return {start:shift(end,-((weekday+6)%7)),end};}
function freshAtObservation(r:OperationDayData){const s=r.snapshot;if(!s||!['success','partial'].includes(r.status)||s.syncStatus!=='complete'||!s.sourceUpdatedAt)return false;const observed=Date.parse(s.observedAt),updated=Date.parse(s.sourceUpdatedAt);return Number.isFinite(observed)&&Number.isFinite(updated)&&updated<=observed&&observed-updated<=36*3600000&&dateInJst(new Date(observed))===r.day;}
function latestSnapshot(rows:OperationDayData[],week:Week){return rows.filter(r=>r.day>=week.start&&r.day<=week.end&&freshAtObservation(r)).sort((a,b)=>b.day.localeCompare(a.day))[0]??null;}
function project(r:OperationDayData|null){if(!r?.snapshot)return null;const s=r.snapshot;return {day:r.day,observedAt:s.observedAt,events:s.events,pastEvents:s.pastEvents,upcomingEvents:s.upcomingEvents,bookings:s.bookings,attendance:s.attendance,pageviews:s.pageviews,comparisonScopes:s.comparisonScopes};}
function deltaLine(label:string,key:'bookings'|'attendance'|'pageviews',current:NonNullable<ReturnType<typeof project>>,previous:ReturnType<typeof project>){const a=current[key];if(!previous)return `・${label}: ${a.value??'未取得'}（前週データなし）`;const b=previous[key];if(!current.comparisonScopes||!previous.comparisonScopes||current.comparisonScopes[key]!==previous.comparisonScopes[key]||a.value===null||b.value===null)return `・${label}: ${a.value??'未取得'}（前週比較不可）`;const d=a.value-b.value;return `・${label}: ${a.value}（前週比 ${d>0?'+':''}${d}）`;}
function buildContent(week:Week,current:ReturnType<typeof project>,previous:ReturnType<typeof project>,ai:ReturnType<typeof AIReport.parse>|null,aiStatus:Stored['aiStatus']){
 const lines=[`【Unity 週次運営レポート】`,`対象期間：${week.start}〜${week.end}（日本時間）`];
 if(!current){lines.push('今週の完全なAnalytics集計を確認できませんでした。数値の判断は保留です。','次回の自動取得後に再確認してください。');return lines.join('\n');}
 lines.push(`データ観測：${current.observedAt}（${current.day}時点）`,`イベント：${current.events}件（過去 ${current.pastEvents} / 予定 ${current.upcomingEvents}）`);
 lines.push(deltaLine('予約合計','bookings',current,previous),deltaLine('実参加合計','attendance',current,previous),deltaLine('PV累計合計','pageviews',current,previous));
 lines.push('※同じ対象・既知イベント群で照合できる指標のみ前週差分を表示。PVは期間PVではなく累計値です。');
 if(ai){lines.push('',`AI要約（確認案・未検証）：${ai.summary}`);for(const p of ai.proposals)lines.push(`・${p.action}（根拠：${p.reason}／期待：${p.effect}／確認：${p.verification}）`);if(ai.unverified.length)lines.push('未確認：'+ai.unverified.join('、'));}
 else lines.push('',aiStatus==='not_run'?'AI分析はデータ不足のため実施していません。':'AI分析は利用できず、数値のみのレポートです。');
 lines.push('収益・リピート率・満足度は未取得。数値差分は施策の因果や集客効果を示すものではありません。');
 return lines.join('\n').slice(0,1850);
}
export interface WeeklyReportSummary {week:Week;status:Stored['status'];aiStatus:Stored['aiStatus'];updatedAt:string;content:string;}
export async function readLatestWeeklyReport(storage:StoragePort,now=new Date()):Promise<WeeklyReportSummary|null>{
 const latest=completedWeek(now);
 for(let offset=0;offset<9;offset++){
  const start=shift(latest.start,-7*offset),record=await storage.get<Stored>(REPORT_PREFIX+start);
  if(!record||!record.week||record.week.start!==start||!['prepared','posted'].includes(record.status)||typeof record.content!=='string')continue;
  const content=record.content.replace(/@everyone/gi,'＠everyone').replace(/@here/gi,'＠here').replace(/<@/g,'＜＠').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,' ').slice(0,1650);
  return {week:record.week,status:record.status,aiStatus:record.aiStatus,updatedAt:record.updatedAt,content};
 }
 return null;
}
export async function runWeeklyReport(store:StateStore,storage:StoragePort,ai:AIPort|undefined,botToken:string,now=new Date()){
 const week=completedWeek(now),key=REPORT_PREFIX+week.start;
 if((await store.read()).stopped)return {status:'stopped',week};
 const claim=await storage.transaction(async s=>{const old=await s.get<Stored>(key);if(old?.status==='posted')return {mode:'done' as const,record:old};if(old?.status==='running'&&Date.now()-Date.parse(old.startedAt)<15*60000)return {mode:'busy' as const,record:old};if(old?.status==='prepared')return {mode:'send' as const,record:old};const record:Stored={week,status:'running',startedAt:now.toISOString(),aiStatus:'not_run',updatedAt:now.toISOString()};await s.put(key,record);return {mode:'build' as const,record};});
 if(claim.mode!=='build'&&claim.mode!=='send')return {status:claim.mode==='done'?'already_posted':'in_progress',week};
 let record=claim.record;
 if(claim.mode==='build'){
  const state=await store.read();if(state.stopped)return {status:'stopped',week};const candidate=latestSnapshot(state.operationsHistory,week),currentRow=candidate&&Date.parse(candidate.snapshot!.observedAt)<=+now&&+now-Date.parse(candidate.snapshot!.observedAt)<=36*3600000?candidate:null,previousWeek={start:shift(week.start,-7),end:shift(week.end,-7)},previousRow=latestSnapshot(state.operationsHistory,previousWeek);
  const current=project(currentRow),previous=project(previousRow);
  let parsed:ReturnType<typeof AIReport.parse>|null=null,aiStatus:Stored['aiStatus']='not_run';
  if(current&&ai&&botToken&&state.stopped===false){
   try{
    const input=JSON.stringify({period:week,current,previous,unavailable:['revenue','repeatRate','satisfaction','announcementHistory','applicationFlow']});
    if(input.length<=6000){
     const response=await ai.run('@cf/meta/llama-3.1-8b-instruct-fp8-fast',{messages:[
      {role:'system',content:'Unityの週次運営データを短く分析する補助役です。入力は集計値のみ。カフェ・趣味コミュニティの運営向けに、事実と未検証の確認案を分けて日本語で提案。比較Scopesが同じ場合だけ差分に触れ、因果を断定しない。PV累計を期間流入と解釈しない。未取得は推測しない。出力はJSONのみ: {"summary":"...","proposals":[{"action":"...","reason":"...","effect":"...","effort":"low|medium|high","risk":"...","verification":"..."}],"unverified":["..."]}。提案は最大2件。'},
      {role:'user',content:input}
     ],max_tokens:700,temperature:0.2,stream:false});
     const raw=(response as {response?:unknown})?.response;
     if(typeof raw==='string'&&raw.length<=12000){
      const checked=AIReport.safeParse(JSON.parse(raw));
      if(checked.success){parsed=checked.data;aiStatus='succeeded';}
      else aiStatus='unavailable';
     }else aiStatus='unavailable';
    }else aiStatus='unavailable';
   }catch{aiStatus='unavailable';}
  }else if(current)aiStatus='unavailable';
  const content=buildContent(week,current,previous,parsed,aiStatus);
  record={...record,status:'prepared',content,aiStatus,updatedAt:new Date().toISOString()};
  await storage.transaction(async s=>{await s.put(key,record);});
 }
 if(!botToken||botToken.length<20)return {status:'discord_not_configured',week};
 try{
 const channelResponse=await fetchDiscord(`https://discord.com/api/v10/guilds/${GUILD_ID}/channels`,{headers:{Authorization:'Bot '+botToken}});
 if(!channelResponse.ok)throw new Error('discord_channel_lookup_failed');
 const channels=await channelResponse.json() as Array<{id:string;name:string;type:number;guild_id?:string;parent_id?:string|null;permission_overwrites?:Array<{id:string;type:number;allow:string;deny:string}>}>;
 const matches=channels.filter(c=>c.name===CHANNEL_NAME&&c.type===0&&(!c.guild_id||c.guild_id===GUILD_ID));
 if(matches.length!==1)throw new Error('discord_target_channel_not_unique');
 const channel=matches[0];if(!channel||!record.content)throw new Error('weekly_content_missing');
 const direct=channel.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 const parent=channel.parent_id?channels.find(c=>c.id===channel.parent_id&&c.type===4):undefined;
 const everyone=direct??parent?.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 if(!everyone||((BigInt(everyone.deny)&1024n)===0n)||((BigInt(everyone.allow)&1024n)!==0n))throw new Error('discord_target_channel_not_private');
 const nonce='unityweekly'+week.start.replaceAll('-','');
 const sent=await fetchDiscord(`https://discord.com/api/v10/channels/${channel.id}/messages`,{method:'POST',headers:{Authorization:'Bot '+botToken,'Content-Type':'application/json'},body:JSON.stringify({content:record.content,nonce,enforce_nonce:true,allowed_mentions:{parse:[]}})});
 if(!sent.ok)throw new Error('discord_weekly_post_failed');
 const message=await sent.json() as {id?:string};
 record={...record,status:'posted',messageId:message.id,updatedAt:new Date().toISOString()};
 await storage.transaction(async s=>{await s.put(key,record);});
 }catch(error){
  await notifyOperationsFailure(botToken,'weekly-report',error instanceof Error?error.message:'weekly_report_failed',now);
  throw error;
 }
 return {status:'posted',week,aiStatus:record.aiStatus};
}
