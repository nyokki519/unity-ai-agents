'use strict';
let csrf='',state=null,tab='ダッシュボード',busy=false,dashboardDetailsOpen=false,monthlyDetailsOpen=false,selectedReportMonth='',taskStatusFilter='all',taskSearch='';
const tabs=['ダッシュボード','システム診断','エージェント','タスク','効果測定','実行履歴','承認待ち','連携状況','監査ログ','設定'];
const tabGroups=[
 {label:'OVERVIEW',items:['ダッシュボード','システム診断','効果測定']},
 {label:'OPERATIONS',items:['タスク','エージェント','承認待ち']},
 {label:'RECORDS',items:['実行履歴','連携状況','監査ログ','設定']}
];
const pageMeta={
 'ダッシュボード':['OVERVIEW','今日の運営状況と、次に確認すること。'],
 'システム診断':['SYSTEM HEALTH','接続状態、定期処理、障害の兆候を確認。'],
 'エージェント':['AGENT DIRECTORY','役割、利用できる機能、権限の境界。'],
 'タスク':['WORK QUEUE','指示、進行状況、人の確認が必要な作業。'],
 '効果測定':['MEASUREMENT','施策の前後差を、根拠とともに記録。'],
 '実行履歴':['ACTIVITY LOG','処理の履歴と、実行結果を確認。'],
 '承認待ち':['APPROVALS','重要操作の対象と内容を確認。'],
 '連携状況':['INTEGRATIONS','接続先の状態と、読み取り範囲を確認。'],
 '監査ログ':['AUDIT TRAIL','操作・エラーの記録を確認。'],
 '設定':['POLICY & SETTINGS','安全設定、利用状況、固定ポリシー。']
};
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const labels={queued:'実行待ち',running:'実行中',awaiting_inference:'ChatGPT / Codex引継ぎ待ち',awaiting_approval:'重要操作・承認待ち',blocked:'未対応 / 保留',paused:'中断',succeeded:'完了',failed:'失敗',held:'判断待ち',interrupted:'中断',approved:'承認記録済み',consumed:'トークン使用済み',expired:'期限切れ',rejected:'却下済み'};
const date=x=>x?new Date(x).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):'未実行';
const card=(title,parent=$('content'))=>{const c=el('section',undefined,'card');c.append(el('h2',title));parent.append(c);return c;};
const button=(text,action,parent)=>{const b=el('button',text);b.type='button';b.addEventListener('click',()=>perform(action));parent.append(b);return b;};
async function request(path,value){const r=await fetch(path,{method:value===undefined?'GET':'POST',headers:{...(value===undefined?{}:{'Content-Type':'application/json'}),...(csrf?{'x-csrf-token':csrf}:{})},...(value===undefined?{}:{body:JSON.stringify(value)}),cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'operation_failed');return d;}
async function refresh(){state=await request('/api/state');render();}
async function perform(action){if(busy)return;busy=true;$('notice').textContent='';document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await action();if(csrf)await refresh();}catch(e){$('notice').textContent='処理を完了できませんでした: '+e.message;}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
function details(parent,title,text){const d=el('details');d.append(el('summary',title),el('pre',text));parent.append(d);}
function resultForm(parent,t){
 const form=el('form'),fields={};
 for(const [key,title,placeholder,max] of [
  ['summary','確認結果の要約（必須）','確認できたことと、まだ判断できないこと',2000],
  ['evidence','確認した根拠（1行1件・最大8件）','参照した集計・記録・確認日時。個人情報や秘密値は入力しない',16000],
  ['objections','反論・注意点（1行1件・最大8件）','別の可能性や、この結果の限界',16000],
  ['unverified','未確認事項（1行1件・最大8件）','分からない点は未確認と記録する',16000],
  ['next','次回の確認予定・担当候補（任意）','例: 明日の昼に運営担当が予約数を再確認。自動予約や通知は行いません',1980],
 ]){const label=el('label',title),input=el('textarea');input.maxLength=max;input.placeholder=placeholder;input.required=key==='summary';label.append(input);form.append(label);fields[key]=input;}
 form.append(el('small','内容は未検証の記録として保存します。保存だけで効果確認・タスク完了・予定の自動実行にはなりません。次回確認を入力する場合、未確認事項は7件まで。'));
 const submit=el('button','確認結果を保存');submit.type='submit';form.append(submit);form.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{
  const lines=(key,title)=>{const values=fields[key].value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(values.length>8)throw new Error(title+'は8件以内で入力してください。');if(values.some(v=>v.length>2000))throw new Error(title+'は1件2000文字以内で入力してください。');return values;};
  const summary=fields.summary.value.trim();if(!summary)throw new Error('確認結果の要約を入力してください。');const evidence=lines('evidence','根拠'),objections=lines('objections','反論・注意点'),unverified=lines('unverified','未確認事項');if(fields.next.value.trim())unverified.push('次回確認（予定・未検証）: '+fields.next.value.trim());if(unverified.length>8)throw new Error('次回確認がある場合、未確認事項は7件以内で入力してください。');
  await request('/api/tasks/'+t.id+'/handoff',{summary,evidence,objections,unverified});
 });});parent.append(form);
 const advanced=el('details');advanced.append(el('summary','JSONで取り込む（詳細操作）'));const label=el('label','人が確認した結果JSON'),area=el('textarea');area.placeholder='{"summary":"要約","evidence":[],"objections":[],"unverified":[]}';label.append(area);advanced.append(label);button('JSONの結果を取り込む（未検証）',()=>request('/api/tasks/'+t.id+'/handoff',JSON.parse(area.value)),advanced);parent.append(advanced);
}
function savedResults(parent,t){for(const step of t.steps){if(!step.result)continue;const r=step.result;parent.append(el('h3','保存された結果（効果は未検証）'),el('p',r.summary));for(const [title,values] of [['根拠',r.evidence],['反論・注意点',r.objections],['未確認事項・次回確認',r.unverified]]){if(!values.length)continue;parent.append(el('h4',title));const list=el('ul');for(const value of values)list.append(el('li',value));parent.append(list);}}}

function renderDigest(r){
 const c=card('日次運営サマリー · '+r.date);c.classList.add('overview-card');
 const tags=el('div',undefined,'status-tags'),tag=el('span',{usable:'保存データを参照',held:'データの判断保留',missing:'データ取得待ち'}[r.sourceStatus]||r.sourceStatus,'status-tag '+(r.sourceStatus==='held'?'status-warning':'status-neutral'));tags.append(tag);
 const h=state.automation?.health;if(h)tags.append(el('span',{stopped:'自動運転は停止中',attention:'自動運転に要確認あり',waiting:'実行結果の確認待ち',recorded:'取得・生成の完了記録あり'}[h.level]||h.level,'status-tag '+(['attention','stopped'].includes(h.level)?'status-warning':'status-neutral')));c.append(tags,el('p',r.headline,'overview-intro'));
 const short=x=>x?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(x)):'未取得';c.append(el('p','観測: '+short(r.observedAt)+'（日本時間）','muted'));
 if(r.contextFact)c.append(el('p',r.contextFact,'muted'));if(r.metrics?.length){const grid=el('div',undefined,'metric-grid');if(r.metrics.some(m=>m.value!==null&&m.value.toLocaleString('ja-JP').length>7))grid.classList.add('metrics-wide');for(const m of r.metrics){const tile=el('div',undefined,'metric-tile');tile.append(el('p',m.label,'metric-label'),el('p',m.value===null?'未取得':m.value.toLocaleString('ja-JP'),'metric-value'+(m.value===null?' value-empty':'')),el('small',m.knownEvents+' / '+m.totalEvents+'イベントから集計'));grid.append(tile);}c.append(grid);}for(const fact of r.supportingFacts??r.facts)c.append(el('p',fact,'digest-note'));
 c.append(el('h3','次に確認すること'));const list=el('ol',undefined,'priority-list');for(const p of r.priorities){const item=el('li');item.append(el('p',p.message));button(p.target+'で確認',async()=>{tab=p.target;},item);list.append(item);}if(r.priorities.length)c.append(list);else c.append(el('p','保存記録から追加の確認事項は検出していません。','muted'));
 const ai=el('div',undefined,'ai-summary');ai.append(el('h3','AI要約 · 内容は未検証'),el('p',({not_generated:'生成記録なし',running:'分析中・未完了',failed:'生成失敗。取得できた事実は上に表示しています。',held:'分析保留',unverified:'形式検証済み。提案の実行・効果確認はしていません。',outdated:'参照データが異なるか古いため、ここには提案を掲載しません。'}[r.ai.status]||r.ai.status)));if(r.ai.summary)ai.append(el('p',r.ai.summary));c.append(ai);
 const metadata=el('details',undefined,'source-details');metadata.append(el('summary','参照データの日時を確認'),el('p','保存データの観測日時: '+(r.observedAt?date(r.observedAt):'未取得')),el('p','元データ更新日時: '+(r.updatedAt?date(r.updatedAt):'不明')));c.append(metadata);
 const save=el('button','運営サマリーを保存（Markdown）');save.type='button';save.className='export-button';save.addEventListener('click',()=>{if(busy)return;const url=URL.createObjectURL(new Blob([r.markdown],{type:'text/markdown;charset=utf-8'})),link=el('a');link.href=url;link.download='unity-operations-'+r.date+'.md';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});c.append(save,el('small','表示時に保存データから作成。保存ファイルは事実と確認事項だけです。外部通知は行いません。','export-note'));
}

function saveReport(filename,content){const url=URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'})),link=el('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderMonthly(m){
 const parent=el('details',undefined,'monthly-overview');parent.open=monthlyDetailsOpen;parent.addEventListener('toggle',()=>{monthlyDetailsOpen=parent.open;});const r=m.reports.find(x=>x.month===selectedReportMonth)||m.reports.find(x=>x.month===m.currentMonth)||m.reports[0];if(!r)return;
 parent.append(el('summary','月次運用レポート · '+r.month+'（記録'+r.coverage.recordedDays+'日）'+(m.atCapacity?' · 履歴追記は上限':m.storagePressure?' · 保存余力を確認':'')));const body=el('div',undefined,'monthly-body'),label=el('label','対象の月'),select=el('select');select.id='monthly-report-month';for(const report of m.reports){const option=el('option',report.month);option.value=report.month;option.selected=report.month===r.month;select.append(option);}select.addEventListener('change',()=>{selectedReportMonth=select.value;monthlyDetailsOpen=true;render();$('monthly-report-month')?.focus({preventScroll:true});});label.htmlFor=select.id;body.append(label,select);
 body.append(el('p','経過'+r.coverage.elapsedDays+'日中、記録'+r.coverage.recordedDays+'日・未記録'+r.coverage.missingDays+'日。未記録を失敗や人数0と決めつけません。','digest-note'));
 const grid=el('div',undefined,'metric-grid');for(const [title,value,caption] of [['記録日',r.coverage.recordedDays+'日','経過'+r.coverage.elapsedDays+'日中'],['処理完了率',r.executions.completionRate===null?'未算出':r.executions.completionRate+'%','対象記録'+r.executions.rateDenominator+'回'],['AI生成記録',r.ai.succeeded+'日','形式検証済み・内容は未検証']]){const tile=el('div',undefined,'metric-tile');tile.append(el('p',title,'metric-label'),el('p',String(value),'report-value'),el('small',caption));grid.append(tile);}body.append(grid);
 body.append(el('p','取得・タスク化: 完了'+r.executions.success+' / 一部保留'+r.executions.partial+' / 失敗'+r.executions.failed+' / 見送り'+r.executions.skipped+' / 未完了'+r.executions.running),el('p','記録上の確認タスク作成: '+r.recordedCreatedTasks+'件'),el('p','AI記録: 生成失敗'+r.ai.failed+' / 保留'+r.ai.held+' / 未完了'+r.ai.running+' / 対応記録なし'+r.ai.notRun));
 body.append(el('h3','直近の保存値 · 期間合計ではありません'));if(r.latest){body.append(el('p','観測日時: '+date(r.latest.observedAt)),el('p','保存時の品質: '+(r.latest.quality==='complete'?'完全':'部分・不明（参考値）')));for(const x of r.latest.metrics)body.append(el('p',x.label+': '+(x.value===null?'未取得':x.value.toLocaleString('ja-JP'))+'（既知'+x.knownEvents+' / 対象'+x.totalEvents+'イベント）'));}else body.append(el('p','保存値はありません。導入後の定期処理から記録が蓄積します。','muted'));
 const days=el('details');days.append(el('summary','日ごとの実行記録（'+r.days.length+'日）'));const list=el('ul',undefined,'run-days');for(const d of r.days){const item=el('li');item.append(el('strong',d.day),el('p',d.status+' / 作成'+d.created+'件'),el('small','AI: '+d.ai+(d.aiReason?' / '+d.aiReason:'')));list.append(item);}days.append(list);body.append(days);for(const note of r.notes)body.append(el('p',note,'digest-note'));
 if(m.atCapacity||m.storagePressure)body.append(el('p','履歴の保存上限に達しているため、新しい日付の追記は保留します。過去は削除せず、最新の取得・判定は継続します。','status-warning'));if(m.ignoredFutureDays)body.append(el('p','未来の日付の記録'+m.ignoredFutureDays+'件を集計から除いています。','status-warning'));
 body.append(el('p','運用記録: '+m.recordedDays+' / '+m.maximumDays+'日分。上限で古い記録を自動削除しません。','digest-note'));const save=el('button','月次レポートを保存（Markdown）');save.type='button';save.className='export-button';save.addEventListener('click',()=>{if(!busy)saveReport('unity-operations-month-'+r.month+'.md',r.markdown);});body.append(save);parent.append(body);$('content').append(parent);
}

function renderActionCenter(){
 const r=state.taskOverview;if(!r)return;
 const c=card('運営アクションセンター');c.classList.add('action-center');
 c.append(el('p','いま確認が必要な件数と、よく使う操作をまとめています。','action-intro'));
 const grid=el('div',undefined,'action-metric-grid');
 for(const [label,value,caption,tone] of [
  ['未完了',r.open,'対応・確認が必要',''],
  ['期限超過',r.overdue?.count??0,'登録済み期限のみ','warning'],
  ['人の確認待ち',r.awaitingHuman,'引継ぎ・承認',''],
  ['失敗',r.failed,'原因確認が必要','danger']
 ]){
  const tile=el('div',undefined,'action-metric'+(tone?' '+tone:''));tile.append(el('span',label,'action-metric-label'),el('strong',String(value),'action-metric-value'),el('small',caption));grid.append(tile);
 }
 c.append(grid);
 const shortcuts=el('div',undefined,'action-shortcuts');
 button('新しい指示を登録',async()=>{tab='タスク';},shortcuts);
 button('承認待ちを確認',async()=>{tab='承認待ち';},shortcuts);
 button('システム診断',async()=>{tab='システム診断';},shortcuts);
 button('連携状況',async()=>{tab='連携状況';},shortcuts);
 c.append(shortcuts);
 const items=(state.attention??[]).slice(0,3),queue=el('div',undefined,'attention-queue');
 queue.append(el('h3','優先して確認すること'));
 if(items.length){
  for(const item of items){const row=el('div',undefined,'attention-row');row.append(el('p',item.message));button('確認する',async()=>{tab=item.target;},row);queue.append(row);}
 }else queue.append(el('p','保存済みデータから追加の確認事項は検出していません。','muted'));
 c.append(queue);
}

function renderExperiments(){
 const intro=card('改善施策の効果測定');
 intro.append(el('p','AI提案や運営タスクに紐付けて、実施前の基準値・実施日時・実施後の数値を記録します。数値は手入力で、Analyticsの自動取得や施策の自動実行はしません。'));
 intro.append(el('p','比較結果は前後差です。季節性・参加者数・告知量などの影響を分離していないため、施策が変化の原因だとは断定しません。','muted'));
 const tasks=state.tasks??[];
 if(!tasks.length){intro.append(el('p','先に「タスク」から改善施策の確認タスクを作成してください。'));return;}
 const form=el('form'),fields={};
 const addField=(key,title,type,placeholder,required=true)=>{const label=el('label',title),input=el('input');input.type=type;input.placeholder=placeholder;input.required=required;if(type==='number')input.step='any';label.append(input);form.append(label);fields[key]=input;return input;};
 const taskLabel=el('label','紐付ける確認タスク'),taskSelect=el('select');for(const t of tasks){const option=el('option',t.instruction.split('\\n')[0].slice(0,90)+' · '+(labels[t.status]||t.status));option.value=t.id;taskSelect.append(option);}taskLabel.append(taskSelect);form.append(taskLabel);
 addField('title','施策名','text','例: 読書会の申込導線を整理');
 addField('hypothesis','仮説','text','何を変えると、どの数値がどう変わる想定か');
 addField('metric','測定指標','text','例: 申込率、参加率、新規参加者数');
 addField('unit','単位','text','例: %、人、件');
 const directionLabel=el('label','改善したい方向'),direction=el('select');for(const [v,t] of [['increase','数値が増えるほど良い'],['decrease','数値が減るほど良い']]){const o=el('option',t);o.value=v;direction.append(o);}directionLabel.append(direction);form.append(directionLabel);
 addField('baselineValue','実施前の基準値','number','例: 12.5');
 addField('baselineSource','基準値の根拠・対象期間','text','例: 実施前7日間のAnalytics集計');
 const submit=el('button','基準値を保存して測定を開始');form.append(submit);
 form.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{await request('/api/experiments',{idempotencyKey:'experiment-'+crypto.randomUUID(),taskId:taskSelect.value,title:fields.title.value,hypothesis:fields.hypothesis.value,metric:fields.metric.value,unit:fields.unit.value,direction:direction.value,baselineValue:Number(fields.baselineValue.value),baselineSource:fields.baselineSource.value});form.reset();});});
 intro.append(form);
 for(const x of state.experiments??[]){
  const item=card(x.title);
  item.append(el('p','状態: '+({planned:'実施前の基準値を保存済み',implemented:'実施済み・効果測定待ち',evaluated:'実施後の数値を記録済み'}[x.status]||x.status)));
  const linked=tasks.find(t=>t.id===x.taskId);item.append(el('p','関連タスク: '+(linked?linked.instruction.split('\\n')[0]:'タスク情報なし')));
  item.append(el('p','仮説: '+x.hypothesis),el('p','指標: '+x.metric+' ('+x.unit+') / 改善方向: '+(x.direction==='increase'?'増加':'減少')));
  item.append(el('p','実施前: '+x.baseline.value+' '+x.unit+' / '+date(x.baseline.recordedAt)),el('small','根拠: '+x.baseline.source));
  if(x.implementedAt)item.append(el('p','実施記録日時: '+date(x.implementedAt)));
  for(let i=0;i<x.followups.length;i++){const r=x.followups[i];item.append(el('p','実施後 '+(i+1)+': '+r.value+' '+x.unit+' / '+date(r.recordedAt)),el('small','根拠: '+r.source));}
  if(x.effect){const effect=x.effect;item.append(el('h3','実施前後の比較'),el('p','最新値: '+effect.latest+' '+x.unit+' / 差分: '+(effect.delta>0?'+':'')+effect.delta+' '+x.unit+(effect.percentChange===null?'': ' ('+(effect.percentChange>0?'+':'')+effect.percentChange.toFixed(1)+'%)')),el('p',effect.interpretation),el('small','実施後の記録 '+effect.sampleCount+'件。前後差のみで、因果関係は未確定です。'));}
  if(x.status==='planned')button('実施済みに記録する',()=>request('/api/experiments/'+x.id+'/implemented',{}),item);
  if(['implemented','evaluated'].includes(x.status)){
   const follow=el('form'),label=el('label','実施後の測定値'),value=el('input');value.type='number';value.step='any';value.required=true;label.append(value);const sourceLabel=el('label','測定根拠・対象期間'),source=el('input');source.required=true;source.maxLength=500;source.placeholder='例: 実施後7日間のAnalytics';sourceLabel.append(source);const save=el('button','測定値を追加');follow.append(label,sourceLabel,save);follow.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{await request('/api/experiments/'+x.id+'/follow-up',{value:Number(value.value),source:source.value});});});item.append(follow);
  }
 }
 if(!(state.experiments??[]).length)intro.append(el('p','まだ効果測定はありません。施策を実施する前に、基準値を保存しておくと比較できます。'));
}
function renderSystemDiagnostics(){
 const data=state.systemDiagnostics;
 if(!data){const c=card('システム診断');c.append(el('p','診断データを取得できません。状態を再取得してください。'));button('状態を再取得',async()=>{},c);return;}
 const names={healthy:'正常',warning:'要確認',critical:'重大',unknown:'未確認'};
 const panel=card('システム全体の診断');
 panel.append(el('p','全体判定: '+names[data.overall]),el('p','診断時刻: '+date(data.generatedAt)));
 button('診断を再取得',async()=>{},panel);
 const report=['Unity AI Agents システム診断','診断日時: '+date(data.generatedAt),'全体判定: '+(names[data.overall]||data.overall),'',...data.items.flatMap(item=>[item.name+' ['+(names[item.status]||item.status)+']',item.summary,'原因候補: '+item.cause,'次の対応: '+item.action,'']) ,data.disclaimer].join('\n');
 button('診断レポートをコピー',async()=>{await navigator.clipboard.writeText(report);$('notice').textContent='個人情報・秘密値を含まない診断概要をコピーしました。';},panel);
 for(const item of data.items){
  const section=card(item.name,panel);
  section.append(el('span',names[item.status]||item.status,'badge'),el('p',item.summary),el('h3','原因候補'),el('p',item.cause),el('h3','安全な次の対応'),el('p',item.action));
  if(item.key==='cloud')button('Worker接続を再確認',async()=>{const response=await fetch('/api/health',{cache:'no-store'});const result=await response.json();if(!response.ok||result.status!=='cloud_ready')throw new Error('Worker health check failed');$('notice').textContent='Worker: cloud_ready';},section);
  if(item.key==='discord')button('Discord設定の準備状態を再確認',async()=>{const response=await fetch('/api/discord/health',{cache:'no-store'});const result=await response.json();if(!response.ok||result.status!=='discord_ready')throw new Error(result.status||'discord_not_ready');$('notice').textContent='Discord設定: discord_ready（実コマンド応答は別途確認が必要です）';},section);
  if(item.key==='analytics')button('Analytics連携状況を開く',async()=>{tab='連携状況';},section);
  if(item.key==='github')button('GitHubを読み取り再確認',async()=>{const result=await request('/api/github/sync',{});if(result.status==='cooldown')$('notice').textContent='再確認はクールダウン中です。時間をおいてください。';},section);
  if(item.key==='automation')button('自動運転の記録を確認',async()=>{tab='ダッシュボード';},section);
  if(item.key==='tasks')button('対象タスクを確認',async()=>{tab='タスク';},section);
 }
 const insights=state.incidentInsights;
 if(insights){
  const summary=card('インシデント傾向分析 · 直近30日');
  const grid=el('div',undefined,'metric-grid');
  for(const [label,value,caption] of [
   ['対象インシデント',insights.sampleIncidents,'最大100件の保存履歴から'],
   ['未解決',insights.unresolved,'対象期間内の最終状態'],
   ['再発記録',insights.recurrentIncidents,'観測回数が2回以上の記録'],
   ['再発観測（累計）',insights.recurrenceObservations,'対象記録の保存期間全体・30日内に限定しない']
  ]){const tile=el('div',undefined,'metric-tile');tile.append(el('p',label,'metric-label'),el('p',String(value),'metric-value'),el('small',caption));grid.append(tile);}
  summary.append(grid,el('p','対応結果の記録 '+insights.responseCount+'件 / 期間開始 '+date(insights.windowStart)));
  summary.append(el('h3','繰り返し発生している領域'));
  if(insights.issues.length){
   const list=el('ul');
   const names={cloud:'Worker',discord:'Discord',analytics:'Analytics',github:'GitHub',automation:'定期処理・AI',tasks:'タスク'};
   for(const issue of insights.issues){const item=el('li');item.append(el('strong',names[issue.key]||issue.key),el('p','記録 '+issue.incidents+'件 / 未解決 '+issue.unresolved+'件 / 再発観測 '+issue.recurrences+'回 / 総観測 '+issue.observations+'回'));list.append(item);}
   summary.append(list);
  }else summary.append(el('p','対象期間内のインシデント記録はありません。'));
  summary.append(el('h3','対応別に記録された結果'));
  const actionNames={checked_logs:'ログ・記録確認',checked_connection:'接続確認',changed_setting:'設定変更',restarted_service:'サービス再起動',contacted_provider:'提供元へ確認',other:'その他'};
  const outcomeNames={resolved:'解決',improved:'改善',unchanged:'変化なし',recurred:'再発',false_positive:'誤検知',monitoring:'経過観察'};
  if(insights.actions.length){
   for(const action of insights.actions){
    const item=el('div',undefined,'incident-entry');
    item.append(el('strong',(actionNames[action.action]||action.action)+' · '+action.total+'件'));
    if(action.total<insights.minimumSampleForBreakdown)item.append(el('p','記録数が少ないため内訳は参考値です（目安: '+insights.minimumSampleForBreakdown+'件以上）。'));
    item.append(el('p',Object.entries(action.outcomes).filter(([,count])=>count>0).map(([key,count])=>(outcomeNames[key]||key)+' '+count+'件').join(' / ')));
    summary.append(item);
   }
  }else summary.append(el('p','対応結果はまだ記録されていません。'));
  summary.append(el('small',insights.disclaimer));
 }

 const recommendations=Array.isArray(state.incidentRecommendations)?state.incidentRecommendations:[];
 const plan=card('改善の優先順位・次のアクション');
 plan.append(el('p','現在の診断状態と保存済みインシデント履歴から、固定ルールで優先順位を算出しています。'));
 const priorityNames={P0:'最優先',P1:'優先',P2:'確認推奨',P3:'通常'};
 for(const recommendation of recommendations){
  const item=el('section',undefined,'incident-entry');
  item.append(el('h3',(priorityNames[recommendation.priority]||recommendation.priority)+' · '+recommendation.title));
  item.append(el('p',recommendation.reason));
  item.append(el('strong','次に行うこと'));
  item.append(el('p',recommendation.nextStep));
  const evidence=recommendation.evidence;
  item.append(el('small','根拠: 現在の状態 '+({healthy:'正常',warning:'要確認',critical:'重大',unknown:'未確認'}[evidence.status]||evidence.status)+' / 履歴 '+evidence.incidentCount+'件 / 未解決 '+evidence.unresolved+'件 / 再発観測（累計） '+evidence.recurrences+'回'));
  plan.append(item);
 }
 plan.append(el('small','優先順位は決定論的な目安です。P0は重大状態、P1は要確認かつ再発・未解決が多い場合、P2はその他の確認事項または再発履歴、P3は通常監視です。自動実行・設定変更は行いません。07:40の定期監視でP0〜P2の未登録項目を改善ロードマップへ自動登録します。'));
 const roadmap=Array.isArray(state.improvementRoadmap)?state.improvementRoadmap:[];
 const roadmapPanel=card('改善ロードマップ');
 roadmapPanel.append(el('p','診断の提案を必要なものだけ登録し、進捗と期限を管理します。定期監視が未登録の要対応項目を自動登録し、進捗・期限の更新はこの管理画面で行います。'));
 const tracked=new Set(roadmap.map(x=>x.sourceKey));
 for(const recommendation of recommendations){
  if(recommendation.key==='routine'||tracked.has(recommendation.key))continue;
  const add=el('button','ロードマップに追加');
  add.addEventListener('click',()=>perform(async()=>{await request('/api/roadmap',{key:recommendation.key});}));
  roadmapPanel.append(add);
 }
 const statusLabels={planned:'未着手',in_progress:'進行中',completed:'完了',deferred:'保留'};
 const priorityLabels={P0:'最優先',P1:'優先',P2:'確認推奨',P3:'通常'};
 if(!roadmap.length)roadmapPanel.append(el('p','まだ登録された改善項目はありません。上の提案から必要な項目を追加できます。'));
 for(const entry of roadmap){
  const item=el('section',undefined,'incident-entry');
  item.append(el('h3',(priorityLabels[entry.priority]||entry.priority)+' · '+entry.title),el('p',entry.nextStep),el('p','現在の状態: '+(statusLabels[entry.status]||entry.status)));
  const form=el('form',undefined,'incident-response-form'),statusSelect=el('select'),dateInput=el('input');
  for(const [value,label] of Object.entries(statusLabels)){const option=el('option',label);option.value=value;statusSelect.append(option);}
  statusSelect.value=entry.status;dateInput.type='date';dateInput.value=entry.dueDate||'';
  const statusLabel=el('label','進捗');statusLabel.append(statusSelect);
  const dueLabel=el('label','期限（任意）');dueLabel.append(dateInput);
  const save=el('button','進捗・期限を保存');save.type='submit';form.append(statusLabel,dueLabel,save);
  form.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{await request('/api/roadmap/'+entry.id,{status:statusSelect.value,dueDate:dateInput.value||null});});});
  item.append(form);
  if(entry.completedAt)item.append(el('small','完了日時: '+date(entry.completedAt)));
  roadmapPanel.append(item);
 }
 roadmapPanel.append(el('small','最大100件。項目は自動削除されません。自由記述は保存せず、進捗と日付のみ記録します。既存タスク・Analytics・Discordには書き込みません。'));
 const history=card('インシデント履歴');
 const incidents=Array.isArray(state.incidentHistory)?state.incidentHistory:[];
 const active=incidents.filter(x=>!x.resolvedAt),recent=[...incidents].sort((a,b)=>Date.parse(b.lastSeenAt)-Date.parse(a.lastSeenAt)).slice(0,20);
 history.append(el('p','現在の未解決 '+active.length+'件 / 保存履歴 '+incidents.length+'件（最大100件・古い履歴は自動削除しません）'));
 if(!incidents.length)history.append(el('p','まだインシデントはありません。診断で要確認・重大・未確認が検出されると、状態変化を記録します。'));
 for(const incident of recent){
  const section=el('section',undefined,'incident-entry');
  const label={cloud:'Worker',discord:'Discord',analytics:'Analytics',github:'GitHub',automation:'定期処理・AI',tasks:'タスク'}[incident.key]||incident.key;
  section.append(el('h3',label+' · '+({warning:'要確認',critical:'重大',unknown:'未確認'}[incident.status]||incident.status)+(incident.resolvedAt?' · 解決済み':' · 未解決')));
  section.append(el('p','初回検知: '+date(incident.firstSeenAt)),el('p','最終確認: '+date(incident.lastSeenAt)),el('p','観測回数: '+incident.occurrenceCount+'回'));
  if(incident.resolvedAt)section.append(el('p','正常復帰: '+date(incident.resolvedAt)));
  if(incident.transitions?.length)section.append(el('p','状態変化: '+incident.transitions.map(x=>({healthy:'正常',warning:'要確認',critical:'重大',unknown:'未確認'}[x.status]||x.status)+' ('+date(x.at)+')').join(' → ')));
  const actions={checked_logs:'ログ・記録を確認',checked_connection:'接続状態を確認',changed_setting:'設定を変更',restarted_service:'サービスを再起動',contacted_provider:'提供元へ確認',other:'その他'};
   const outcomes={resolved:'解決',improved:'改善',unchanged:'変化なし',recurred:'再発',false_positive:'誤検知と判断',monitoring:'経過観察'};
   for(const event of incident.responseEvents??[])section.append(el('p',date(event.at)+' · '+actions[event.action]+' → '+outcomes[event.outcome]));
   if((incident.responseEvents??[]).length<10){
    const form=el('form',undefined,'incident-response-form'),actionSelect=el('select'),outcomeSelect=el('select');
    for(const [value,label] of Object.entries(actions)){const option=el('option',label);option.value=value;actionSelect.append(option);}
    for(const [value,label] of Object.entries(outcomes)){const option=el('option',label);option.value=value;outcomeSelect.append(option);}
    const actionLabel=el('label','実施した対応');actionLabel.append(actionSelect);
    const outcomeLabel=el('label','結果');outcomeLabel.append(outcomeSelect);
    const save=el('button','対応結果を記録');save.type='submit';form.append(actionLabel,outcomeLabel,save);
    form.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{await request('/api/incidents/'+incident.id+'/responses',{action:actionSelect.value,outcome:outcomeSelect.value});});});
    section.append(form);
   }else section.append(el('small','このインシデントの対応履歴は上限10件です。'));
   history.append(section);
 }
 if(state.incidentHistoryStatus==='capacity')history.append(el('p','履歴が100件に達したため、新しいインシデントの追加を停止しています。過去の記録は削除していません。','status-warning'));
 const note=card('診断の範囲と注意事項');
 note.append(el('p',data.disclaimer),el('p','Analyticsの再取得は確認タスクを作成する場合があるため、この画面からは自動実行しません。連携状況タブで内容を確認してから操作してください。'),el('p','GitHubの再確認は読み取り専用です。Worker/Discordの再確認も状態取得のみで、設定変更や修復は行いません。'),el('p','この画面は保存済み記録とWorker応答から状態を推定します。Discordコマンドの実動作、外部サービスへの実通信全般、無料枠残量、保存容量の実測値は保証しません。'));
}

function render(){
 $('mode').textContent=state.stopped?'緊急停止中':state.usage.mode==='cloud_rules_only'?'クラウド・ルール実行':'ローカル・ルール実行';$('mode').dataset.state=state.stopped?'stopped':'active';$('stop').textContent=state.stopped?'停止を解除':'緊急停止';
 const nav=$('tabs'),navScroll=nav.scrollLeft;nav.replaceChildren();let navIndex=0;for(const group of tabGroups){const section=el('div',undefined,'nav-group');section.append(el('span',group.label,'nav-group-label'));for(const title of group.items){navIndex++;const b=el('button',undefined);b.type='button';b.setAttribute('aria-current',String(tab===title));b.append(el('span',String(navIndex).padStart(2,'0'),'nav-index'),el('span',title));b.addEventListener('click',()=>{tab=title;render();nav.querySelector('[aria-current=true]')?.focus({preventScroll:true});});section.append(b);}nav.append(section);}nav.scrollLeft=navScroll;const meta=pageMeta[tab]||['WORKSPACE','Unityの運営状況を確認。'];$('page-kicker').textContent=meta[0];$('page-title').textContent=tab;$('page-description').textContent=meta[1];
 $('content').replaceChildren();
 if(tab==='ダッシュボード'){
  if(state.operationsDigest)renderDigest(state.operationsDigest);
  renderActionCenter();
  if(state.monthlyOperations)renderMonthly(state.monthlyOperations);
  if(state.taskOverview){
   const r=state.taskOverview,c=card('タスク全体の状況'),grid=el('div',undefined,'metric-grid');
   for(const [label,value] of [['対応中',r.open],['完了',r.completed],['失敗',r.failed],['人の確認待ち',r.awaitingHuman]]){const tile=el('div',undefined,'metric-tile');tile.append(el('p',label,'metric-label'),el('p',String(value),'metric-value'));grid.append(tile);}
   c.append(grid);
   const rows=[['実行待ち',r.counts.queued],['実行中',r.counts.running],['AI引継ぎ待ち',r.counts.awaiting_inference],['重要操作の承認待ち',r.counts.awaiting_approval],['依存・確認待ち',r.counts.blocked],['中断',r.counts.paused],['失敗',r.counts.failed]];
   const list=el('ul');for(const [label,value] of rows)list.append(el('li',label+': '+value));c.append(list);
   c.append(el('p','対応中の優先度: 高 '+r.priority.high+' / 通常 '+r.priority.normal+' / 低 '+r.priority.low));
   if(r.oldestOpen)c.append(el('p','最も古い未完了タスク: '+date(r.oldestOpen.createdAt)+'（'+r.oldestOpen.ageHours+'時間経過・'+labels[r.oldestOpen.status]+ '）'));
   else c.append(el('p','対応が必要な未完了タスクはありません。'));
   const stalled=r.stagnation?.items??[],alert=el('div',undefined,'stagnation-summary');
   alert.append(el('h3','期限超過・停滞タスク'));const overdue=r.overdue?.items??[];alert.append(el('p','期限超過 '+(r.overdue?.count??0)+'件 / 停滞・要確認 '+stalled.length+'件。期限は登録時に指定したタスクのみ判定します。'));if(overdue.length){const overdueList=el('ul');for(const item of overdue){const row=el('li');row.append(el('strong',(labels[item.status]||item.status)+' · '+item.overdueHours+'時間超過'),el('p','期限: '+date(item.dueAt)));overdueList.append(row);}alert.append(overdueList);}
   alert.append(el('p',stalled.length+'件を検出。実行待ち24h・実行中2h・人の確認待ち48h・依存/確認待ち24h・中断7日を目安にしています。失敗は即時表示。'));
   if(stalled.length){const list=el('ul');for(const item of stalled){const row=el('li');row.append(el('strong',(labels[item.status]||item.status)+' · '+(item.ageHours===null?'経過時間不明':item.ageHours+'時間経過')),el('p',item.reason));list.append(row);}alert.append(list);}
   else alert.append(el('p','現在、設定した停滞基準に該当するタスクはありません。'));
   alert.append(el('small','期限未設定の既存タスクは対象外。期限超過の表示は読み取り専用で、タスク状態は自動変更しません。'));
   c.append(alert);
   button('タスク一覧を開く',async()=>{tab='タスク';},c);
  }

  if(state.automation?.health){const h=state.automation.health,c=card('自動運転の実行診断');c.append(el('p',{stopped:'緊急停止中',attention:'確認が必要です',waiting:'処理・初回確認待ち',recorded:'直近の取得・AI生成の完了記録があります'}[h.level]||h.level));for(const issue of h.issues){c.append(el('h3',issue.message),el('p',issue.check));}c.append(el('small','保存済み記録の診断です。AI提案の正しさや全サービスの正常稼働を保証するものではありません。'));}

  if(state.analyticsComparison){const r=state.analyticsComparison,c=card('前回との比較（条件一致時のみ）');c.append(el('p','前回観測: '+(r.previousObservedAt?date(r.previousObservedAt):'比較待ち')+' / 今回観測: '+(r.currentObservedAt?date(r.currentObservedAt):'未取得')));for(const m of r.metrics){const name={bookings:'予約合計',attendance:'実参加合計',pageviews:'PV累計合計'}[m.name]||m.name,reason={no_baseline:'比較用データ待ち',source_not_trustworthy:'鮮度・完全性の確認が必要',time_order:'観測時刻の順序が不適切',unverified_scope:'対象の照合情報なし',scope_changed:'対象または取得できたイベントが変化',no_values:'数値未取得'}[m.reason]||m.reason;c.append(el('p',m.comparable?name+': '+m.previous+' → '+m.current+'（差分 '+(m.delta>0?'+':'')+m.delta+'）':name+': 比較不可 / '+reason));}c.append(el('small',r.note));}

  if(state.freeAIConfigured||state.freeAI){const ai=card('AI改善案（未検証・自動実行なし）'),r=state.freeAI;ai.append(el('p','固定モデル / UTC1日最大1試行 / 出力1024トークンまで。アカウント全体の残枠は未取得。'));if(!r)ai.append(el('p','初回の日次分析待ち。実モデルの成功はまだ確認していません。'));else{ai.append(el('p',date(r.startedAt)+' / '+({running:'分析中・未完了',succeeded:'提案生成・形式検証済み（内容は未検証）',failed:'生成失敗・当日は再試行しません',held:'停止・データ不足/変更により分析を保留'}[r.status]||r.status)),el('p','参照データの取得日時: '+(r.sourceAt?date(r.sourceAt):'未取得')));if(r.reason)ai.append(el('p','診断: '+r.reason));if(r.result){ai.append(el('p',r.result.summary));r.result.proposals.forEach((p,index)=>{const item=card(p.action,ai);item.append(el('p','根拠: '+p.reason),el('p','期待効果（未検証）: '+p.effect),el('p','作業量: '+({low:'小',medium:'中',high:'大'}[p.effort]||p.effort)),el('p','反論・リスク: '+p.risk),el('p','検証方法: '+p.verification));const key='ai-proposal-'+r.utcDay+'-'+index,linked=state.tasks.find(t=>t.idempotencyKey===key);if(linked){item.append(el('p','関連タスク: '+(labels[linked.status]||linked.status)));button('関連タスクを確認',async()=>{tab='タスク';},item);}else{button('確認タスクを作成',()=>request('/api/tasks',{instruction:'AI改善提案の確認タスク（提案は未検証・実施指示ではありません）\n提案: '+p.action+'\n根拠: '+p.reason+'\n期待効果（未検証）: '+p.effect+'\n作業量: '+p.effort+'\n反論・リスク: '+p.risk+'\n検証方法・完了条件: '+p.verification+'\n参照元: 無料AIの日次提案 '+r.utcDay+'。提案内容を人が確認し、実施可否・担当・実施前の基準値・次回確認日を整理してください。外部操作・告知・送信・予約・支払は行いません。',priority:p.effort==='high'?1:p.effort==='medium'?2:3,idempotencyKey:key}),item);}});for(const u of r.result.unverified)ai.append(el('p','未確認: '+u));}}}

  if(state.automation){const auto=card('自動監視'),r=state.automation.lastRun;auto.append(el('p','予定: '+state.automation.schedule),el('p','Analytics取得→確認候補→最大3タスク。無料AIは設定済みの場合のみ日次提案を生成します。外部操作は行いません。'),el('p',!r?'初回の定期実行待ち':date(r.startedAt)+' / '+({running:'実行中・未完了',success:'取得・判定成功',partial:'取得成功・タスク作成は一部/保留',failed:'失敗',stopped:'緊急停止により未実行',not_configured:'読取りキー未設定',cooldown:'取得間隔のため未実行'}[r.status]||r.status)+' / 作成 '+r.created+'件'));}
  const next=card('次に確認すること');for(const item of state.attention??[]){next.append(el('p',item.message));button(item.target+'を開く',async()=>{tab=item.target;},next);}if(!state.attention?.length)next.append(el('p','保存済みデータから検出した確認事項はありません。全サービスの正常稼働や施策の有効性を保証するものではありません。'));
  const c=card('今日の状態（日本時間・実行工程単位）'),grid=el('div',undefined,'grid');for(const [label,value] of [['本日の実行',state.metrics.todayExecutions],['成功',state.metrics.success],['失敗',state.metrics.failed],['保留タスク',state.metrics.pending],['承認待ち',state.metrics.approvalWaiting]]){const item=el('div');item.append(el('p',label),el('span',String(value),'stat'));grid.append(item);}c.append(grid,el('p','最終実行: '+date(state.metrics.lastRun)),el('p','日次の全体改善案は無料AIの設定時に自動生成します。個別の自由な指示は手動引継ぎです。外部データの取得状況は「連携状況」で確認できます。'));button('キューを1工程進める（手動）',()=>request('/api/run',{}),c);button('状態を再取得',async()=>{},c);
  const sections=[...$('content').children],more=el('details',undefined,'dashboard-details');more.append(el('summary','比較・AI提案・実行履歴の詳細'));for(const section of sections)if(!section.classList.contains('overview-card')&&!section.classList.contains('monthly-overview')&&!section.classList.contains('action-center'))more.append(section);more.open=dashboardDetailsOpen;more.addEventListener('toggle',()=>{dashboardDetailsOpen=more.open;});$('content').append(more);
 }
 if(tab==='効果測定')renderExperiments();
 if(tab==='システム診断')renderSystemDiagnostics();
 if(tab==='エージェント')for(const a of state.registry){const c=card(a.name+' Agent');c.append(el('p',a.description),el('p','使用可能: '+a.tools.join(', ')),el('small','必要時のみ。AIモデルの常駐プロセスではありません。'));details(c,'入出力と権限',JSON.stringify({input:a.input,output:a.output,permissions:a.permissions},null,2));}
 if(tab==='タスク'){
  const c=card('新しい指示'),form=el('form'),label=el('label','依頼内容'),input=el('textarea');input.required=true;input.maxLength=4000;input.placeholder='例: このシステムの稼働状態を確認 / 集客改善案を考えて';label.append(input);const select=el('select');for(const [value,text] of [['1','優先度 高'],['2','優先度 通常'],['3','優先度 低']]){const o=el('option',text);o.value=value;o.selected=value==='2';select.append(o);}const dueLabel=el('label','期限（任意）'),dueInput=el('input');dueInput.type='datetime-local';dueLabel.append(dueInput);const submit=el('button','指示を登録');form.append(label,select,dueLabel,submit);form.addEventListener('submit',e=>{e.preventDefault();perform(async()=>{const dueAt=dueInput.value?new Date(dueInput.value).toISOString():undefined;await request('/api/tasks',{instruction:input.value,priority:Number(select.value),idempotencyKey:crypto.randomUUID(),...(dueAt?{dueAt}:{})});input.value='';dueInput.value='';});});c.append(form,el('small','登録後、安全なルール処理は自動で進みます。AIへの引継ぎ・承認待ちでは停止します。秘密情報・個人情報は入力しないでください。'));const templateButton=el('button','集客確認テンプレートを入れる');templateButton.type='button';templateButton.addEventListener('click',()=>{if(busy)return;if(input.value.trim()){$('notice').textContent='入力中の依頼を残しています。テンプレートを使う場合は、内容を控えてから入力欄を空にしてください。';return;}$('notice').textContent='';input.value=state.marketingTemplate;input.focus();});c.append(templateButton);c.append(el('p','イベント情報・予約数・告知状況を整理する入力ひな形です。未確認のままでも登録できます。AIの検討は手動引継ぎで、外部操作は行いません。'));
  const queue=card('タスクキュー');queue.classList.add('task-queue');
  const filter=el('form',undefined,'task-filter-form'),searchLabel=el('label','キーワード'),search=el('input'),statusLabel=el('label','状態'),status=el('select');
  search.type='search';search.placeholder='指示内容・タスクIDで検索';search.value=taskSearch;
  const statusOptions=[['all','すべて'],['open','未完了'],['awaiting_approval','承認待ち'],['awaiting_inference','引継ぎ待ち'],['queued','実行待ち'],['running','実行中'],['blocked','保留'],['paused','中断'],['failed','失敗'],['succeeded','完了']];
  for(const [value,labelText] of statusOptions){const option=el('option',labelText);option.value=value;option.selected=value===taskStatusFilter;status.append(option);}
  searchLabel.append(search);statusLabel.append(status);const apply=el('button','絞り込む');apply.type='submit';const reset=el('button','条件をリセット');reset.type='button';reset.className='button-quiet';
  reset.addEventListener('click',()=>{taskSearch='';taskStatusFilter='all';render();});
  filter.append(searchLabel,statusLabel,apply,reset);filter.addEventListener('submit',e=>{e.preventDefault();taskSearch=search.value.trim();taskStatusFilter=status.value;render();});queue.append(filter);
  const allTasks=[...(state.tasks??[])].reverse();
  const visibleTasks=allTasks.filter(t=>{
   const matchesStatus=taskStatusFilter==='all'||(taskStatusFilter==='open'?t.status!=='succeeded':t.status===taskStatusFilter);
   const query=taskSearch.toLocaleLowerCase('ja-JP');
   const matchesSearch=!query||t.instruction.toLocaleLowerCase('ja-JP').includes(query)||t.id.toLowerCase().includes(query);
   return matchesStatus&&matchesSearch;
  });
  queue.append(el('p','表示 '+Math.min(visibleTasks.length,50)+'件 / 該当 '+visibleTasks.length+'件 / 全体 '+allTasks.length+'件','queue-count'));
  const taskList=el('div',undefined,'task-list');queue.append(taskList);
  if(!visibleTasks.length)taskList.append(el('p','条件に一致するタスクはありません。検索条件を変えてください。','muted'));
  for(const t of visibleTasks.slice(0,50)){const item=card(t.instruction.split('\\n')[0],taskList);if(t.instruction.includes('\\n'))details(item,'依頼内容・根拠',t.instruction);item.append(el('span',t.error==='approval_rejected'?'却下済み':labels[t.status]||t.status,'badge'),el('p','優先度 '+t.priority+' / '+date(t.createdAt)),...(t.dueAt?[el('p','期限: '+date(t.dueAt),'task-due')]:[]),el('small',t.id));if(t.guidance){const guide=el('details');guide.append(el('summary','確認手順・完了条件'));const steps=el('ol');for(const step of t.guidance.steps)steps.append(el('li',step));guide.append(steps,el('h3','完了として記録する条件'));const done=el('ul');for(const condition of t.guidance.doneWhen)done.append(el('li',condition));guide.append(done,el('p',t.guidance.ifUnknown));item.append(guide);}if(t.dependencies.length)item.append(el('p','依存タスク: '+t.dependencies.join(', ')));if(['queued','running'].includes(t.status))button('中断',()=>request('/api/tasks/'+t.id+'/pause',{}),item);if(t.status==='paused')button('再開',()=>request('/api/tasks/'+t.id+'/resume',{}),item);
   details(item,'実行計画',JSON.stringify(t.steps,null,2));if(t.error)item.append(el('p','診断: '+t.error));savedResults(item,t);if(t.handoff){details(item,'ChatGPT / Codexへの引継ぎプロンプト',t.handoff);if(t.handoff.includes('【自動添付・Analytics参照データ'))item.append(el('p','引継ぎに保存済みAnalyticsデータを自動添付しています。取得日時・母数・判断保留の表示を確認してください。個別候補と一致しない場合は全体集計のみです。'));resultForm(item,t);}
  }
  if(visibleTasks.length>50)queue.append(el('p','表示は最新50件です。検索・状態フィルターで対象を絞り込めます。','muted'));
 }
 if(tab==='実行履歴'){
  const c=card('実行履歴・自己改善の基礎集計');c.append(el('p','ルール処理の工程履歴です。クラウドの定期取得結果はダッシュボードの「自動監視」に表示します。'));details(c,'実行統計',JSON.stringify(state.optimization,null,2));for(const r of [...state.runs].reverse().slice(0,50))c.append(el('p',`${date(r.startedAt)} / ${labels[r.status]||r.status} / 試行${r.attempt}/3 / ${r.durationMs}ms / ${r.error||'—'}`));
 }
 if(tab==='承認待ち'){
  const pending=state.tasks.filter(t=>t.status==='awaiting_approval');const c=card('重要操作の承認');c.append(el('p','Phase 1では本番デプロイ・外部送信などの実行器は未実装です。承認を記録しても実操作は行いません。有効期限15分・対象固定・単回トークンの仕組みを備えています。却下した依頼は終了扱いとなり、監査ログに記録されます。'));if(!pending.length)c.append(el('p','承認待ちはありません。'));for(const t of pending){const item=card(t.instruction,c);details(item,'固定された対象と計画',JSON.stringify({repository:t.repository,steps:t.steps,operationHash:t.operationHash},null,2));button('却下して終了',async()=>{if(!confirm('この依頼を却下し、再実行できない状態で記録します。よろしいですか？'))return;await request('/api/tasks/'+t.id+'/reject',{});},item);const a=[...state.approvals].filter(a=>a.taskId===t.id).sort((x,y)=>y.createdAt.localeCompare(x.createdAt))[0];if(a){item.append(el('p','承認履歴: '+(labels[a.status]||a.status)+' / 期限: '+date(a.expiresAt)));if(a.status==='approved')item.append(el('p','有効な承認記録があります。重複承認はできません。'));if(a.status==='expired')item.append(el('p','期限切れです。内容を再確認してから再承認できます。'));}if(a?.status!=='approved')button('承認を記録（実操作は未対応）',async()=>{if(!confirm('対象と操作を確認し、15分有効の承認を記録します。実操作は行いません。'))return;await request('/api/tasks/'+t.id+'/approve',{operationHash:t.operationHash});},item);}
 }
 if(tab==='連携状況')for(const i of state.integrations){const c=card(i.name);c.append(el('span',i.status,'badge'));if(i.name==='Unity Analytics'){
   c.append(el('p','専用集計APIの読み取りのみ。予約・実参加・PVを区別します。'));
   button('集計データを読み取る',async()=>{const result=await request('/api/analytics/sync',{});if(result.status==='not_configured')throw new Error('読み取り専用キーとAnalytics側のAPI公開が必要です');if(result.status==='cooldown')throw new Error('再取得できるまであと'+result.retryAfterSeconds+'秒です');if(result.followup)$('notice').textContent=result.followup.status==='completed'?'データ取得成功。新規確認タスク '+result.followup.created+'件。':'データ取得成功。確認タスクの作成は完了していません。';},c);
   const a=state.analytics;if(a?.error)c.append(el('p','診断: '+a.error+' / 前回の値を最新と扱わないでください。'));
   if(a?.snapshot){const s=a.snapshot;c.append(el('p','最終取得成功: '+date(a.lastSuccessAt)),el('p','対象期間: '+date(s.period.start)+' 〜 '+date(s.period.end)+'（終了は含まない）'),el('p','同期: '+s.syncStatus+' / 元データ更新: '+(s.sourceUpdatedAt?date(s.sourceUpdatedAt):'不明')));
    for(const [label,m] of [['予約残数（期間内・過去と今後）',s.bookings],['実参加数（過去開催分）',s.attendance],['PV（イベントごとの最新累計）',s.pageviews]])c.append(el('p',label+': '+(m.value===null?'未取得':m.value)+' / 取得できたイベント '+m.knownEvents+' / '+m.totalEvents));
    c.append(el('p','中止イベントは除外。欠損イベントを0として補完していません。'),el('p','収益・リピート率・満足度: 未取得'));
   }else c.append(el('p','実データは未取得です。キー・集計APIの設定後に利用できます。'));
   const findings=a?.snapshot?.findings??[];c.append(el('h3','根拠付きの確認候補'),el('p','最大20件を検出し、取得ごとに未登録の候補から最大3件をタスクにします。基準は仮の確認基準であり、原因の断定ではありません。'));
   if(!findings.length)c.append(el('p','確認候補はありません。既存データは次回の取得後に判定します。'));
   for(const f of findings){const item=card('優先度'+f.priority+' · '+f.title,c);if(f.startsAt)item.append(el('p','開催予定: '+date(f.startsAt)));item.append(el('p','根拠: '+f.evidence),el('p',f.check));const task=state.tasks.find(t=>t.idempotencyKey==='analytics-finding-'+f.key);if(task){item.append(el('span',labels[task.status]||task.status,'badge'));button('タスクを確認',async()=>{tab='タスク';},item);}else item.append(el('small','今回の自動作成対象外。残りの候補は次回の取得時に確認します。'));}
   c.append(el('small','成功後は1時間、失敗後は5分で再取得できます。参加者情報・イベント名は保存しません。'));continue;
  }if(i.name!=='GitHub'){c.append(el('p','インターフェースと未接続モックのみ。'));continue;}c.append(el('p','対象: nyokki519/unity-ai-agents。Issue・CIの状態を読み取ります。既存Unityリポジトリは対象外です。'));button('GitHubを読み取り確認',()=>request('/api/github/sync',{}),c);c.append(el('p','最大3 GET、再確認は5分間隔。Issue/PRの作成・変更は行いません。'));const g=state.github;if(g?.error){c.append(el('p','診断: '+g.error));if(g.diagnostic){const d=g.diagnostic,stage={configuration:'設定確認',transport:'通信開始',http:'HTTP応答',body:'応答本文受信',json:'JSON解析',schema:'データ形式確認'}[d.stage]||d.stage,endpoint={repository:'リポジトリ情報',issues:'Issue一覧',workflow_runs:'CI実行一覧'}[d.endpoint]||d.endpoint;c.append(el('p','失敗段階: '+stage+' / 対象: '+endpoint));if(d.errorName)c.append(el('p','例外種別: '+d.errorName));if(d.causeCode)c.append(el('p','通信コード: '+d.causeCode));c.append(el('p','WorkerのGitHub Secret読み込み: '+(d.tokenConfigured?'あり':'なし')));if(d.httpStatus)c.append(el('p','HTTPステータス: '+d.httpStatus));if(d.responseSource)c.append(el('p','応答元: '+({github_api:'GitHub API',edge_or_proxy:'中継ネットワーク・プロキシ',unknown:'判定不能'}[d.responseSource])));if(d.responseServer)c.append(el('p','応答サーバー: '+({cloudflare:'Cloudflare',github:'GitHub',other:'その他',unknown:'不明'}[d.responseServer])));if(d.responseContentType)c.append(el('p','応答形式: '+({json:'JSON',html:'HTML',text:'テキスト',other:'その他',unknown:'不明'}[d.responseContentType])));if(d.githubRequestIdPresent)c.append(el('p','GitHub request ID: 受信済み'));if(d.cfRayPresent)c.append(el('p','Cloudflare Ray ID: 受信済み'));if(d.cfMitigated)c.append(el('p','Cloudflare Challenge: 検出'));if(d.cfErrorCode)c.append(el('p','Cloudflare Error Code: '+d.cfErrorCode));if(d.edgeReason){const labels={cloudflare_waf:'Cloudflare WAFによる遮断',cloudflare_challenge:'Cloudflare Challenge',cloudflare_access:'Cloudflare Accessによる拒否',cloudflare_ip_block:'CloudflareのIP/DNS保護による拒否',cloudflare_other:'Cloudflare側のその他の拒否',unknown:'Cloudflare応答（詳細不明）'};c.append(el('p','Cloudflare詳細: '+(labels[d.edgeReason]||'未分類')));}if(d.httpReason){const reasons={rate_limit:'GitHub APIの利用上限',secondary_rate_limit:'GitHubの一時的なアクセス制限',token_permission:'トークンの権限または対象リポジトリへのアクセス',sso_required:'GitHub組織のSSO認証',ip_restriction:'GitHub側のIP許可制限',repository_access:'リポジトリへのアクセス権・公開状態',other_forbidden:'GitHub側のアクセス拒否',unknown:'拒否理由を特定できず'};c.append(el('p','GitHub拒否理由: '+(reasons[d.httpReason]||'未分類')));}if(d.rateLimitRemaining!==null)c.append(el('p','GitHub API残り回数: '+d.rateLimitRemaining));if(d.retryAfterSeconds!==null)c.append(el('p','再試行目安: '+d.retryAfterSeconds+'秒'));if(d.requestId)c.append(el('p','GitHub request ID: '+d.requestId));c.append(el('small','認証情報・URL全文・例外メッセージは保存していません。'));}}if(g?.snapshot){const snapshot=g.snapshot;c.append(el('p','最終成功: '+date(g.lastSuccessAt)),el('p',`未解決Issue ${snapshot.issues.length}件 / 確認事項 ${snapshot.findings.length}件`));if(snapshot.truncated)c.append(el('p','取得上限に達しています。全件の集計ではありません。'));for(const f of snapshot.findings.slice(0,20)){const item=card('優先度'+f.priority+' · '+f.summary,c);const link=el('a','GitHubで確認');link.href='https://github.com/nyokki519/unity-ai-agents/'+(f.kind==='ci_failure'?'actions/runs/':'issues/')+f.number;link.target='_blank';link.rel='noopener noreferrer';item.append(link);button('確認タスクとして登録',async()=>{await request('/api/github/tasks',{key:f.key});tab='タスク';},item);}details(c,'読み取りIssue一覧（本文は収集しません）',JSON.stringify(snapshot.issues,null,2));}else c.append(el('p','まだGitHub実データは取得していません。'));}
 if(tab==='監査ログ'){const c=card('操作・エラー・監査ログ');for(const a of [...state.audit].reverse().slice(0,100))c.append(el('p',`${date(a.at)} / ${a.event} / ${a.code||'—'} / ${a.taskId||''}`));if(!state.audit.length)c.append(el('p','操作記録はありません。'));}
 if(tab==='設定'){const c=card('安全な初期設定');c.append(el('p','許可リポジトリ: nyokki519/unity-ai-agents'),el('p','外部接続先: api.github.com / unity-analytics.vercel.app（GETのみ） / 無料推論: 固定Workers AI binding / 有料推論・有料fallbackなし / 定期監視: ダッシュボードで確認'),el('p','追加費用0円の構成です。Cloudflare版はWorkers Free限定で、無料上限時は処理が停止します。'),el('p','GitHub Actions無料枠利用量: 未接続 / クラウド利用量: 未接続'),el('p','認証済みセッションは1時間。管理者トークンはブラウザ保存しません。'),el('p','iPhone対応。クラウド版は設定したHTTPSアドレスで利用できます。ローカル版は端末内でのみ接続できます。'));details(c,'利用状況',JSON.stringify(state.usage,null,2));details(c,'権限レベルと固定ポリシー',JSON.stringify(state.policy,null,2));}
}
$('login-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{const token=$('token').value;$('token').value='';const result=await request('/api/login',{token});csrf=result.csrf;$('login').hidden=true;$('workspace').hidden=false;});});
$('stop').addEventListener('click',()=>perform(async()=>{if(!state.stopped&&!confirm('実行中の結果を中断し、新しい実行を停止します。'))return;await request('/api/stop',{stopped:!state.stopped});}));
$('logout').addEventListener('click',()=>perform(async()=>{await request('/api/logout',{});csrf='';state=null;$('content').replaceChildren();$('workspace').hidden=true;$('login').hidden=false;}));
