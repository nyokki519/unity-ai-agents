import {describe,it,expect} from 'vitest';
import {handleDiscordInteraction} from '../src/discord-interactions.js';

const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>[...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
function responseText(payload:any):string{
 const parts:string[]=[];if(typeof payload?.data?.content==='string')parts.push(payload.data.content);
 const visit=(items:unknown)=>{if(!Array.isArray(items))return;for(const item of items){if(!item||typeof item!=='object')continue;const node=item as Record<string,unknown>;if(node.type===10&&typeof node.content==='string')parts.push(node.content);if(Array.isArray(node.components))visit(node.components);if(Array.isArray(node.items))for(const child of node.items)if(child&&typeof child==='object'&&Array.isArray((child as Record<string,unknown>).components))visit((child as Record<string,unknown>).components);}};
 visit(payload?.data?.components);return parts.join('\\n');
}
function responseButtons(payload:any):any[]{
 const found:any[]=[];const visit=(items:unknown)=>{if(!Array.isArray(items))return;for(const item of items){if(!item||typeof item!=='object')continue;const node=item as Record<string,unknown>;if(node.type===2)found.push(node);if(Array.isArray(node.components))visit(node.components);}};visit(payload?.data?.components);return found;
}

async function fixture(){
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey));
 const now=1_798_000_000;
 async function signedBody(body:string,options:{timestamp?:number;signature?:string}={}){
  const timestamp=String(options.timestamp??now);
  const signature=hex(await crypto.subtle.sign({name:'Ed25519'},pair.privateKey,encoder.encode(timestamp+body)));
  return new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{
   'content-type':'application/json',
   'x-signature-ed25519':options.signature??signature,
   'x-signature-timestamp':timestamp,
  },body});
 }
 async function signedBytes(bytes:Uint8Array,options:{timestamp?:number;signature?:string}={}){
  const timestamp=String(options.timestamp??now),prefix=encoder.encode(timestamp),message=new Uint8Array(prefix.length+bytes.length);
  message.set(prefix);message.set(bytes,prefix.length);
  const signature=hex(await crypto.subtle.sign({name:'Ed25519'},pair.privateKey,message));
  const bodyBuffer=new Uint8Array(bytes.byteLength);bodyBuffer.set(bytes);
  return new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json','x-signature-ed25519':options.signature??signature,'x-signature-timestamp':timestamp},body:bodyBuffer.buffer});
 }
 async function signedRequest(payload:unknown,options:{timestamp?:number;signature?:string}={}){
  return signedBody(JSON.stringify(payload),options);
 }
 return {publicKey,now,signedRequest,signedBody,signedBytes};
}

describe('Discord HTTP interactions',()=>{

 it('opens a private button-driven operations dashboard for managers',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'ops-panel'}}),f.publicKey,f.now,{operations:async(action)=>{calls++;if(action==='overview')return {openInquiries:2,unassignedInquiries:1,activeEventPlans:3,overdueEventPlans:0};throw new Error('unexpected');}});
  const payload=await response.json();expect(payload).toMatchObject({type:4,data:{flags:32832}});expect(payload.data.content).toBeUndefined();expect(payload.data.components[0].components[0]).toMatchObject({type:9,accessory:{type:25}});expect(payload.data.components[0].components[0].components[0]).toMatchObject({type:10,content:expect.stringContaining('UNITY / 運営ホーム')});expect(payload.data.components[0].components[1]).toMatchObject({type:14,divider:true});expect(payload.data.components[0].components[2]).toMatchObject({type:24,items:[{label:'詳細・補足',expanded:false}]});expect(payload.data.components[0].components[3].components).toHaveLength(2);expect(calls).toBe(1);
 });
 it('updates the private operations dashboard when a manager selects a view',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:inquiries'}}),f.publicKey,f.now,{operations:async(action)=>{calls++;expect(action).toBe('inquiry_list');return {total:1,counts:{open:1,inProgress:0,followUp:0},items:[{id:'AB12CD34',category:'event',status:'open'}]};}});
  const payload=await response.json();expect(payload).toMatchObject({type:7,data:{flags:32768}});expect(payload.data.content).toBeUndefined();expect(payload.data.components[0].components[0]).toMatchObject({type:9,accessory:{type:25}});expect(payload.data.components[0].components[2]).toMatchObject({type:24,items:[{components:[{type:10,content:expect.stringContaining('AB12CD34')}]}]});expect(payload.data.components[0].components[3].components).toHaveLength(2);expect(calls).toBe(2);
 });
 it('renders navigation inside an overflow menu and routes its action IDs through the existing manager gate',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'ops-panel'}}),f.publicKey,f.now,{operations:async(action)=>{calls++;if(action==='overview')return {openInquiries:0,unassignedInquiries:0,activeEventPlans:0,overdueEventPlans:0};throw new Error('unexpected');}});
  const payload=await response.json(),menu=payload.data.components[0].components[0].accessory;
  expect(menu).toMatchObject({type:25,groups:[{label:'画面を開く'},{label:'管理・診断'}]});
  const ids=menu.groups.flatMap((group:any)=>group.components.map((item:any)=>item.custom_id));
  expect(ids).toEqual(['unity_ops_menu:home','unity_ops_menu:events','unity_ops_menu:inquiries','unity_ops_menu:metrics','unity_ops_menu:system','unity_ops_menu:tasks','unity_ops_menu:deadlines']);
  expect(ids.every((id:string)=>!responseButtons(payload).some(button=>button.custom_id===id))).toBe(true);
  const selected=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops_menu:metrics'}}),f.publicKey,f.now,{operations:async(action)=>{calls++;expect(action).toBe('event_metrics');return {available:false};}});
  expect((await selected.json()).data.flags).toBe(32768);expect(calls).toBe(2);
 });
 it('denies dashboard buttons to non-managers without reading operations data',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{custom_id:'unity_ops:home'}}),f.publicKey,f.now,{operations:async()=>{calls++;return {};}});
  expect((await response.json()).data.content).toContain('運営メンバーのみ');expect(calls).toBe(0);
 });

 it('fails closed until the public key is configured',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:1}),undefined,f.now);
  expect(response.status).toBe(503);
 });
 it('answers Discord PING with PONG after verifying the Ed25519 signature',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:1}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:1});
 });
 it('returns an ephemeral read-only agent summary to a Unity server manager',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'agent-status'}}),f.publicKey,f.now,{
   agentStatus:async()=>{calls++;return {stopped:false,tasks:{open:4,failed:1,awaitingHuman:2,awaitingApproval:1,approvalExpired:2,overdue:1,stalled:3},roadmap:{open:3,overdue:1},experiments:{total:5,planned:2,implemented:1,evaluated:2},daily:{status:'success',created:2,startedAt:'2026-12-25T00:00:00.000Z'},integrations:{analytics:true,github:false}};}
  });
  const payload=await response.json();
  expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('未完了 4');expect(payload.data.content).toContain('期限超過 1');expect(payload.data.content).toContain('重要操作の承認待ち 1');expect(payload.data.content).toContain('承認期限切れ履歴 2');expect(payload.data.content).toContain('改善ロードマップ: 未完了 3 / 期限超過 1');
  expect(payload.data.content).toContain('実施前 2');expect(payload.data.content).toContain('Analytics 接続確認済み');
  expect(payload.data.content).toContain('タスク名・依頼内容・参加者情報は表示しません');
  expect(calls).toBe(1);
 });
 it('returns the latest saved weekly report privately to a manager without triggering new work',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'agent-report'}}),f.publicKey,f.now,{
   weeklyReport:async()=>{calls++;return {report:{week:{start:'2026-12-21',end:'2026-12-27'},status:'posted',aiStatus:'succeeded',updatedAt:'2026-12-28T00:35:00.000Z',content:'予約合計: 5\\n実参加合計: 2'}};}
  });
  const payload=await response.json();expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('対象期間：2026-12-21〜2026-12-27');expect(payload.data.content).toContain('Discord投稿済み');expect(payload.data.content).toContain('予約合計: 5');
  expect(payload.data.content).toContain('再分析・再投稿は行いません');expect(calls).toBe(1);
 });
 it('denies weekly report access to non-managers without calling the report service',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'agent-report'}}),f.publicKey,f.now,{weeklyReport:async()=>{calls++;return {report:null};}});
  expect((await response.json()).data.content).toContain('運営メンバーのみ');expect(calls).toBe(0);
 });
 it('returns a private incident summary with metadata only to a manager',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'incident'}}),f.publicKey,f.now,{
   incidentSummary:async()=>{calls++;return {total:2,unresolved:1,items:[{key:'discord',status:'warning',occurrenceCount:3,lastSeenAt:'2026-12-25T10:00:00.000Z',resolved:false}]};}
  });
  const payload=await response.json();expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('記録 2件 / 未解決 1件');expect(payload.data.content).toContain('discord');expect(payload.data.content).toContain('3回');
  expect(payload.data.content).not.toContain('participant');expect(payload.data.content).toContain('自由記述は含みません');expect(calls).toBe(1);
 });
 it('denies incident history to non-managers',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'incident'}}),f.publicKey,f.now,{incidentSummary:async()=>{calls++;return {total:0,unresolved:0,items:[]};}});
  expect((await response.json()).data.content).toContain('運営メンバーのみ');expect(calls).toBe(0);
 });
 it('returns a private approval queue with minimal metadata to a manager',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'approval-queue'}}),f.publicKey,f.now,{
   approvalQueue:async()=>{calls++;return {total:1,items:[{id:'ab12cd34',priority:1,createdAt:'2026-12-25T10:00:00.000Z'}]};}
  });
  const payload=await response.json();expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('承認待ち 1件');expect(payload.data.content).toContain('ab12cd34');expect(payload.data.content).toContain('優先度 P1');
  expect(payload.data.content).not.toContain('instruction');expect(payload.data.content).toContain('承認や実行はできません');expect(calls).toBe(1);
 });
 it('denies approval queue access to non-managers and outside the Unity guild',async()=>{
  const f=await fixture();let calls=0;
  const service={approvalQueue:async()=>{calls++;return {total:0,items:[]};}};
  const denied=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'approval-queue'}}),f.publicKey,f.now,service);
  expect((await denied.json()).data.content).toContain('運営メンバーのみ');
  const wrongGuild=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'111111111111111111',member:{permissions:'8'},data:{name:'approval-queue'}}),f.publicKey,f.now,service);
  expect((await wrongGuild.json()).data.content).toContain('運営メンバーのみ');expect(calls).toBe(0);
 });
 it('denies agent status to non-managers and never calls the status service',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'agent-status'}}),f.publicKey,f.now,{agentStatus:async()=>{calls++;throw new Error('must not run');}});
  const payload=await response.json();expect(payload).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('管理者')}});
  expect(calls).toBe(0);
 });
 it('rejects agent status outside the Unity guild',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'111111111111111111',member:{permissions:'8'},data:{name:'agent-status'}}),f.publicKey,f.now,{agentStatus:async()=>{calls++;throw new Error('must not run');}});
  expect((await response.json()).data.content).toContain('Unityサーバー内');expect(calls).toBe(0);
 });
 it('answers the ping application command ephemerally',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'ping'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:4,data:{content:'Unity Botは正常に接続されています。',flags:64}});
 });
 it('answers the serverid command with the signed guild ID privately',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,guild_id:'123456789012345678',data:{name:'serverid'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:4,data:{content:'このサーバーのID：\n123456789012345678\n\nこの数字をコピーしてね。',flags:64}});
 });
 it('answers the intro command with a private self-introduction template',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'intro'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('自己紹介テンプレート');
  expect(payload.data.content).toContain('呼ばれたい名前');
 });
 it('answers the guide command privately',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'guide'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('Unity Discord ガイド')}});
 });
 it('rejects missing, malformed, and invalid signatures',async()=>{
  const f=await fixture();
  const unsigned=new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json'},body:'{"type":1}'});
  expect((await handleDiscordInteraction(unsigned,f.publicKey,f.now)).status).toBe(401);
  expect((await handleDiscordInteraction(await f.signedRequest({type:1},{signature:'00'.repeat(64)}),f.publicKey,f.now)).status).toBe(401);
 });
 it('rejects stale and future timestamps',async()=>{
  const f=await fixture();
  expect((await handleDiscordInteraction(await f.signedRequest({type:1},{timestamp:f.now-301}),f.publicKey,f.now)).status).toBe(401);
  expect((await handleDiscordInteraction(await f.signedRequest({type:1},{timestamp:f.now+301}),f.publicKey,f.now)).status).toBe(401);
 });
 it('rejects non-POST and non-JSON requests',async()=>{
  const f=await fixture();
  const get=new Request('https://unity.example/api/discord/interactions',{method:'GET'});
  expect((await handleDiscordInteraction(get,f.publicKey,f.now)).status).toBe(405);
  const signed=await f.signedRequest({type:1}),headers=new Headers(signed.headers);headers.set('content-type','text/plain');
  const nonJson=new Request(signed.url,{method:'POST',headers,body:'{"type":1}'});
  expect((await handleDiscordInteraction(nonJson,f.publicKey,f.now)).status).toBe(415);
 });
 it('rejects invalid UTF-8 bodies',async()=>{
  const f=await fixture();
  expect((await handleDiscordInteraction(await f.signedBytes(Uint8Array.from([0xff])),f.publicKey,f.now)).status).toBe(400);
 });
 it('rejects oversized request bodies',async()=>{
  const f=await fixture();
  const request=await f.signedRequest({type:1});
  const headers=new Headers(request.headers);headers.set('content-length','64001');
  const oversized=new Request(request.url,{method:'POST',headers,body:'{"type":1}'});
  expect((await handleDiscordInteraction(oversized,f.publicKey,f.now)).status).toBe(413);
 });
 it('rejects malformed JSON and unsupported interaction types',async()=>{
  const f=await fixture();
  const body='{"type":';
  const malformed=await f.signedBody(body);
  expect((await handleDiscordInteraction(malformed,f.publicKey,f.now)).status).toBe(400);
  expect((await handleDiscordInteraction(await f.signedRequest({type:99}),f.publicKey,f.now)).status).toBe(400);
 });
 it('answers the help command privately with the supported commands',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'help'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  for(const command of ['/help','/about','/faq','/channels','/contact','/ask','/ops-panel','/agent-status','/start','/weekend','/event-channel-setup','/icebreaker','/ops-help','/event-checklist','/event-retro','/event-ops-digest','/event-reminder-draft','/inquiry-log','/inquiry-queue','/inquiry-update','/event-create','/event-board','/event-step','/event-metrics','/announcement-status','/intro','/guide','/rules','/ping','/serverid']) expect(payload.data.content).toContain(command);
 });
 it('puts the button-driven operations dashboard first in manager help',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'ops-help'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('/ops-panel');
  expect(payload.data.content).toContain('ボタンで概要・イベント・問い合わせ・Analytics・システムを確認');
  expect(payload.data.content).toContain('/event-ops-digest');
  expect(payload.data.content).toContain('/event-reminder-draft');
 });
 it('keeps inquiry and event operations commands manager-only',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'inquiry-queue'}}),f.publicKey,f.now,{operations:async()=>({total:0,items:[]})});
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営メンバーのみ')}});
 });
 it('creates a private anonymized inquiry case through the operations service',async()=>{
  const f=await fixture();let received:unknown;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'inquiry-log',options:[{name:'category',type:3,value:'event'}]}}),f.publicKey,f.now,{operations:async(action,input)=>{received={action,input};return {id:'AB12CD34',category:'event',status:'open'};}});
  const payload=await response.json();
  expect(received).toEqual({action:'inquiry_create',input:{category:'event'}});
  expect(payload.data.content).toContain('AB12CD34');
  expect(payload.data.content).toContain('相談本文・DiscordユーザーID・連絡先は保存していません');
 });
 it('creates event preparation plans without publishing participant-facing messages',async()=>{
  const f=await fixture();let received:unknown;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-create',options:[{name:'title',type:3,value:'Unity Cafe'},{name:'date',type:3,value:'2027-01-10'},{name:'activity',type:3,value:'cafe'}]}}),f.publicKey,f.now,{operations:async(action,input)=>{received={action,input};return {id:'EF56GH78',title:'Unity Cafe',date:'2027-01-10'};}});
  expect(received).toEqual({action:'event_create',input:{title:'Unity Cafe',date:'2027-01-10',activity:'cafe'}});
  expect((await response.json()).data.content).toContain('準備項目：6件');
 });
 it('shows aggregate Analytics data through the private manager command',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-metrics'}}),f.publicKey,f.now,{operations:async()=>({available:true,observedAt:'2026-12-25T10:00:00Z',syncStatus:'complete',events:3,pastEvents:1,upcomingEvents:2,bookings:{value:9,knownEvents:2,totalEvents:3},attendance:{value:7,knownEvents:1,totalEvents:3},pageviews:{value:90,knownEvents:3,totalEvents:3},findings:[]})});
  const payload=await response.json();
  expect(payload.data.content).toContain('予約中：9');
  expect(payload.data.content).toContain('参加：7');
  expect(payload.data.content).toContain('PV：90');
 });
 it('answers the rules command privately with Unity-specific community boundaries',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'rules'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('普通のコミュニティ');
  expect(payload.data.content).toContain('無断DM');
  expect(payload.data.content).toContain('自分のペース');
 });

 it('answers the about command with the Unity community concept',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'about'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});expect(payload.data.content).toContain('一生ものの仲間と成長する');
  expect(payload.data.content).toContain('初参加・ひとり参加も歓迎');
 });
 it('answers the FAQ command without inventing event-specific details',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'faq'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});expect(payload.data.content).toContain('公式申込ページ');
  expect(payload.data.content).toContain('Discordでの発言だけでは参加確定になりません');
 });
 it('answers the channels command with the planned public channels',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'channels'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});expect(payload.data.content).toContain('#カフェ・グルメ');
  expect(payload.data.content).toContain('#イベント情報');expect(payload.data.content).toContain('#ルール・ガイド');
  expect(payload.data.content).toContain('#参加者交流');
 });
 it('shows the official live event list without inventing dates or availability',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'events'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.components[0].components[0]).toMatchObject({style:5,url:'https://tunagate.com/circle/93279'});
  expect(payload.data.content).toContain('空席');
  expect(payload.data.content).toContain('Discordでの発言だけでは申込・参加確定になりません');
  expect(payload.data.content).not.toContain('12/26');
 });
 it('allows managers to register only the exact event channel for weekly announcements',async()=>{
  const f=await fixture();let received:unknown;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',channel_id:'123456789012345678',member:{permissions:'32'},data:{name:'event-channel-setup'}}),f.publicKey,f.now,{
   operations:async(action,input)=>{received={action,input};return {configured:true,channelName:'イベント情報'};}
  });
  expect(received).toEqual({action:'event_channel_set',input:{channelId:'123456789012345678'}});
  expect((await response.json()).data.content).toContain('毎週月曜09:00');
 });
 it('denies event channel setup to ordinary members',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',channel_id:'123456789012345678',member:{permissions:'0'},data:{name:'event-channel-setup'}}),f.publicKey,f.now,{operations:async()=>{throw new Error('must not run');}});
  expect((await response.json()).data.content).toContain('運営メンバーのみ');
 });
 it('shows fresh upcoming events and a one-tap official signup link',async()=>{
  const f=await fixture(),observedAt=new Date(f.now*1000).toISOString();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'events'}}),f.publicKey,f.now,{
   operations:async()=>({sourceSyncStatus:'complete',sourceObservedAt:observedAt,sourceUpdatedAt:observedAt,sourceEvents:[
    {title:'Unity 昼カフェ会',startsAt:'2026-12-25T14:00:00+09:00',status:'open'},
    {title:'Unity ボードゲーム会',startsAt:'2026-12-26T15:00:00+09:00',status:'scheduled'}
   ]})
  });
  const payload=await response.json();
  expect(payload.data.content).toContain('Unity 昼カフェ会');
  expect(payload.data.content).toContain('Unity ボードゲーム会');
  expect(payload.data.components[0].components[0]).toMatchObject({style:5,url:'https://tunagate.com/circle/93279'});
  expect(payload.data.allowed_mentions).toEqual({parse:[]});
 });
 it('shows only this weekend events with /weekend',async()=>{
  const f=await fixture(),observedAt=new Date(f.now*1000).toISOString();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'weekend'}}),f.publicKey,f.now,{
   operations:async()=>({sourceSyncStatus:'complete',sourceObservedAt:observedAt,sourceUpdatedAt:observedAt,sourceEvents:[
    {title:'Unity 昼カフェ会',startsAt:'2026-12-25T14:00:00+09:00',status:'open'},
    {title:'Unity ボードゲーム会',startsAt:'2026-12-26T15:00:00+09:00',status:'scheduled'},
    {title:'来週のイベント',startsAt:'2027-01-02T15:00:00+09:00',status:'open'}
   ]})
  });
  const payload=await response.json();
  expect(payload.data.content).toContain('Unity 昼カフェ会');
  expect(payload.data.content).toContain('Unity ボードゲーム会');
  expect(payload.data.content).not.toContain('来週のイベント');
  expect(payload.data.content).toContain('今週末のUnityイベント');
 });
 it('keeps the event list shortcut inside the Unity guild',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'111111111111111111',data:{name:'events'}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('Unityサーバー内')}});
 });
 it('answers the contact command with official private support routes and no bot-side intake',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'contact'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});expect(payload.data.content).toContain('#質問・お問い合わせ');
  expect(payload.data.content).toContain('https://unity-analytics.vercel.app/report');expect(payload.data.content).toContain('https://lin.ee/Srq0w9s');expect(payload.data.content).toContain('自動収集・保存しません');
 });

 it('defers an opt-in AI question and completes it privately',async()=>{
  const f=await fixture(),tasks:Promise<unknown>[]=[],replies:string[]=[];
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,id:'123456789012345678',application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{user:{id:'123456789012345678'}},token:'opaque-token',data:{name:'ask',options:[{name:'question',type:3,value:'初参加でも大丈夫？'}]}}),f.publicKey,f.now,{
   ai:{run:async(model,input)=>{expect(model).toBe('@cf/meta/llama-3.1-8b-instruct-fp8-fast');expect(input.max_tokens).toBe(256);return {response:'もちろん歓迎です！'}}},
   freeConfirmed:true,claimAsk:async(_interactionId,userId)=>{expect(userId).toBe('123456789012345678');return true;},completeAsk:async(_token,_app,content)=>{replies.push(content);},waitUntil:promise=>{tasks.push(promise);}
  });
  expect(await response.json()).toEqual({type:5,data:{flags:64}});
  await Promise.all(tasks);
  expect(replies).toEqual(['もちろん歓迎です！']);
 });
 it('does not call AI when the daily Discord quota is exhausted',async()=>{
  const f=await fixture(),tasks:Promise<unknown>[]=[],replies:string[]=[];
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,id:'123456789012345679',application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{user:{id:'123456789012345678'}},token:'opaque-token',data:{name:'ask',options:[{name:'question',type:3,value:'イベントはいつ？'}]}}),f.publicKey,f.now,{
   ai:{run:async()=>{throw new Error('AI must not run');}},freeConfirmed:true,claimAsk:async(_interactionId,userId)=>{expect(userId).toBe('123456789012345678');return false;},
   completeAsk:async(_token,_app,content)=>{replies.push(content);},waitUntil:promise=>{tasks.push(promise);}
  });
  expect(await response.json()).toEqual({type:5,data:{flags:64}});
  await Promise.all(tasks);
  expect(replies[0]).toContain('上限');
 });
 it('does not send AI questions when the free AI feature is unavailable',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,id:'123456789012345680',application_id:'1585587756849958944',guild_id:'1585593468904931341',token:'opaque-token',data:{name:'ask',options:[{name:'question',type:3,value:'こんにちは'}]}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('準備中')}});
 });

 it('rejects AI questions from another guild before scheduling any work',async()=>{
  const f=await fixture(),scheduled:Promise<unknown>[]=[];
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,id:'123456789012345681',application_id:'1585587756849958944',guild_id:'111111111111111111',token:'opaque-token',data:{name:'ask',options:[{name:'question',type:3,value:'Unityについて教えて'}]}}),f.publicKey,f.now,{
   ai:{run:async()=>{throw new Error('must not run');}},freeConfirmed:true,claimAsk:async()=>true,
   completeAsk:async()=>{},waitUntil:promise=>{scheduled.push(promise);}
  });
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('Unityサーバー内')}});
  expect(scheduled).toHaveLength(0);
 });
 it('rejects an unexpected application ID and overlong AI questions',async()=>{
  const f=await fixture();
  const base={type:2,id:'123456789012345682',guild_id:'1585593468904931341',token:'opaque-token',data:{name:'ask',options:[{name:'question',type:3,value:'x'.repeat(1001)}]}};
  const tooLong=await handleDiscordInteraction(await f.signedRequest({...base,application_id:'1585587756849958944'}),f.publicKey,f.now);
  expect(await tooLong.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('1〜1000文字')}});
  const wrongApp=await handleDiscordInteraction(await f.signedRequest({...base,application_id:'1585587756849958999',data:{name:'ask',options:[{name:'question',type:3,value:'Unityについて教えて'}]}}),f.publicKey,f.now);
  expect(await wrongApp.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('処理できません')}});
 });

 it('provides a private button-driven, low-pressure first-visit path',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'start'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:32832}});
  expect(payload.data.components[0].type).toBe(17);
  expect(payload.data.components[0].components[0].type).toBe(10);
  expect(payload.data.content).toBeUndefined();
  expect(payload.data.components[0].components).toContainEqual(expect.objectContaining({type:1,components:expect.any(Array)}));
  const ids=payload.data.components[0].components.filter((child:any)=>child.type===1).flatMap((row:any)=>row.components).map((button:any)=>button.custom_id);
  expect(ids).toEqual(['unity_start:events','unity_start:flow','unity_start:channels','unity_start:faq','unity_start:intro']);
 });
 it('explains the official event signup journey without implying Discord signup',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{custom_id:'unity_start:flow'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:7,data:{flags:32768}});
  expect(payload.data.components[0].components[0].content).toContain('公式ページから申し込む');
  expect(payload.data.components[0].components[0].content).toContain('Discordでの発言だけでは申込・参加確定になりません');
  expect(payload.data.components[0].components[1]).toMatchObject({type:14,divider:true,spacing:1});
  expect(payload.data.components[0].components[2].components[0]).toMatchObject({label:'最初の案内に戻る',custom_id:'unity_start:home'});
 });
 it('lets ordinary Unity members navigate the private start guide without manager permissions',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{custom_id:'unity_start:channels'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:7,data:{flags:32768}});
  expect(payload.data.components[0].type).toBe(17);
  expect(payload.data.components[0].components[0].content).toContain('#カフェ・グルメ');
  expect(payload.data.components[0].components[1]).toMatchObject({type:14,divider:true,spacing:1});
  expect(payload.data.components[0].components[2].components[0]).toMatchObject({label:'最初の案内に戻る',custom_id:'unity_start:home'});
 });
 it('shows only fresh official events in the participant start guide and preserves the signup link',async()=>{
  const f=await fixture(),observedAt=new Date(f.now*1000).toISOString();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{custom_id:'unity_start:events'}}),f.publicKey,f.now,{
   operations:async(action)=>{calls++;expect(action).toBe('event_list');return {sourceSyncStatus:'complete',sourceObservedAt:observedAt,sourceUpdatedAt:observedAt,sourceEvents:[{title:'Unity カフェ会',startsAt:'2026-12-26T15:00:00+09:00',status:'open'}]};}
  });
  const payload=await response.json();
  expect(payload.data.components[0].type).toBe(17);
  expect(payload.data.components[0].components[0].content).toContain('Unity カフェ会');
  expect(payload.data.components[0].components[1]).toMatchObject({type:14,divider:true,spacing:1});
  expect(payload.data.components[0].components[2].components[0]).toMatchObject({style:5,url:'https://tunagate.com/circle/93279'});
  expect(payload.data.allowed_mentions).toEqual({parse:[]});expect(calls).toBe(1);
 });
 it('keeps participant start buttons inside the Unity guild',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'111111111111111111',member:{permissions:'32'},data:{custom_id:'unity_start:events'}}),f.publicKey,f.now,{operations:async()=>{calls++;return {};}});
  const payload=await response.json();
  expect(payload.data.components[0].type).toBe(17);
  expect(payload.data.components[0].components[0].content).toContain('Unityサーバー内');
  expect(calls).toBe(0);
 });
 it('posts an optional public conversation prompt without mentions',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'icebreaker'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{allowed_mentions:{parse:[]}}});
  expect(payload.data.flags).toBeUndefined();
  expect(payload.data.content).toContain('答えたい人だけ');
 });
 it('keeps conversation prompts inside the Unity guild',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'111111111111111111',data:{name:'icebreaker'}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('Unityサーバー内')}});
 });
 it('returns a cafe event preparation checklist only to managers',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-checklist',options:[{name:'activity',type:3,value:'cafe'}]}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('イベント準備チェックリスト：カフェ会');
  expect(payload.data.content).toContain('集合場所・終了時刻');
  expect(payload.data.content).toContain('予約可否');
  expect(payload.data.content).toContain('申込・決済・参加確定・告知送信は行いません');
 });
 it('denies event preparation checklists to ordinary members',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'event-checklist',options:[{name:'activity',type:3,value:'cafe'}]}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営メンバーのみ')}});
 });
 it('returns a private event retrospective template only to managers',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-retro'}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('Unity イベント振り返りテンプレート');
  expect(payload.data.content).toContain('申込人数／実参加人数');
  expect(payload.data.content).toContain('次回アクション');
  expect(payload.data.content).toContain('記録保存や投稿は行いません');
 });
 it('denies event retrospective templates to ordinary members',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'event-retro'}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営メンバーのみ')}});
 });
 it('shows weekly announcement configuration and delivery status only to managers',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'announcement-status'}}),f.publicKey,f.now,{
   operations:async(action)=>{expect(action).toBe('event_announcement_status');return {channelConfigured:true,currentWeekKey:'2026-12-25',lastAttempt:{weekKey:'2026-12-25',status:'sent',startedAt:'2026-12-21T00:00:00.000Z',sentAt:'2026-12-21T00:00:03.000Z'}};}
  });
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('告知先：設定済み');
  expect(payload.data.content).toContain('投稿完了');
  expect(payload.data.content).toContain('確認専用');
 });
 it('denies weekly announcement status to ordinary members',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'announcement-status'}}),f.publicKey,f.now,{operations:async()=>{throw new Error('must not run');}});
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営メンバーのみ')}});
 });
 it('returns operations guidance only to managers',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'8'},data:{name:'ops-help'}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営コマンド案内')}});
 });
 it('creates a private event announcement draft for a Unity manager without posting it',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-draft',options:[
   {name:'title',type:3,value:'昼カフェ交流会'},{name:'date',type:3,value:'1/10（土）'},{name:'time',type:3,value:'14:00〜16:00'},{name:'venue',type:3,value:'大井町駅周辺'},{name:'fee',type:3,value:'1,500円'},{name:'signup_url',type:3,value:'https://example.com/signup'},{name:'notes',type:3,value:'初参加歓迎'}
  ]}}),f.publicKey,f.now);
  const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64,allowed_mentions:{parse:[]}}});
  expect(payload.data.content).toContain('昼カフェ交流会');expect(payload.data.content).toContain('https://example.com/signup');
  expect(payload.data.content).toContain('投稿前に日時');
 });
 it('denies event announcement drafts to non-managers',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'event-draft'}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('運営メンバーのみ')}});
 });
 it('rejects non-HTTPS event signup links',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'event-draft',options:[
   {name:'title',type:3,value:'イベント'},{name:'date',type:3,value:'1/10'},{name:'time',type:3,value:'14:00'},{name:'venue',type:3,value:'大井町'},{name:'fee',type:3,value:'無料'},{name:'signup_url',type:3,value:'http://example.com'}
  ]}}),f.publicKey,f.now);
  expect(await response.json()).toMatchObject({type:4,data:{flags:64,content:expect.stringContaining('HTTPSリンク')}});
 });
 it('shows event boards and a create button in the interactive operations panel',async()=>{
  const f=await fixture();
  const services={operations:async(action:string)=>action==='event_list'?{items:[{id:'AB12CD34',title:'Unity Cafe',date:'2027-01-10',progress:1,totalSteps:6,steps:[]}],sourceEvents:[]}:{}};
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:events'}}),f.publicKey,f.now,services);
  const payload=await response.json();expect(payload.type).toBe(7);
  expect(responseText(payload)).toContain('Unity Cafe');
  const ids=responseButtons(payload).map((button:any)=>button.custom_id);
  expect(ids).toContain('unity_ops:event_new');expect(ids).toContain('unity_ops:event:AB12CD34');
 });
 it('offers clear in-progress/completed/not-started controls for event checklist items',async()=>{
  const f=await fixture();const updates:unknown[]=[];
  const event={id:'AB12CD34',title:'Unity Cafe',date:'2027-01-10',progress:0,totalSteps:1,steps:[{id:'venue',label:'会場確認',status:'todo'}]};
  const services={operations:async(action:string,input?:Record<string,string>)=>{
   if(action==='event_list')return {items:[event]};
   if(action==='event_step'){updates.push({action,input});event.steps[0]!.status=input?.status??'todo';event.progress=event.steps[0]!.status==='done'?1:0;return {};}
   return {};
  }};
  const open=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:event:AB12CD34'}}),f.publicKey,f.now,services);
  const opened=await open.json();expect(responseText(opened)).toContain('会場確認');expect(responseText(opened)).toContain('実際に確認・対応できた項目だけ');
  const controls=responseButtons(opened);
  expect(controls.map((button:any)=>button.label)).toContain('1 対応中');
  expect(controls.map((button:any)=>button.label)).toContain('1 完了');
  const progress=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:step:AB12CD34:venue:in_progress'}}),f.publicKey,f.now,services);
  expect(updates[0]).toEqual({action:'event_step',input:{eventId:'AB12CD34',stepId:'venue',status:'in_progress'}});
  expect(responseText(await progress.json())).toContain('進行中');
  const done=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:step:AB12CD34:venue:done'}}),f.publicKey,f.now,services);
  expect(updates[1]).toEqual({action:'event_step',input:{eventId:'AB12CD34',stepId:'venue',status:'done'}});
  expect(responseText(await done.json())).toContain('1/1');
 });
 it('updates an inquiry status from the private dashboard',async()=>{
  const f=await fixture();let updated:unknown;
  const services={operations:async(action:string,input?:Record<string,string>)=>{
   if(action==='inquiry_list')return {total:1,counts:{open:1,inProgress:0,followUp:0},items:[{id:'AB12CD34',category:'event',status:'open',createdAt:'2026-12-26T00:00:00.000Z'}]};
   if(action==='inquiry_update'){updated={action,input};return {id:'AB12CD34',status:'in_progress'};}
   return {};
  }};
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:inquiry_status:AB12CD34:in_progress'}}),f.publicKey,f.now,services);
  const payload=await response.json();expect(updated).toEqual({action:'inquiry_update',input:{caseId:'AB12CD34',status:'in_progress'}});
  expect(responseText(payload)).toContain('AB12CD34 の状態を更新しました');
 });
 it('opens a modal and creates an event board from its submitted fields',async()=>{
  const f=await fixture();let received:unknown;
  const open=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:event_new'}}),f.publicKey,f.now);
  const modal=await open.json();expect(modal.type).toBe(9);expect(modal.data.custom_id).toBe('unity_ops:create_event');
  const submit=await handleDiscordInteraction(await f.signedRequest({type:5,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:create_event',components:[
   {type:1,components:[{type:4,custom_id:'title',value:'Unity Cafe'}]},
   {type:1,components:[{type:4,custom_id:'date',value:'2027-01-10'}]},
   {type:1,components:[{type:4,custom_id:'activity',value:'cafe'}]}
  ]}}),f.publicKey,f.now,{operations:async(action,input)=>{received={action,input};return {title:'Unity Cafe',date:'2027-01-10'};}});
  const payload=await submit.json();expect(received).toEqual({action:'event_create',input:{title:'Unity Cafe',date:'2027-01-10',activity:'cafe'}});
  expect(payload.data.content).toContain('イベント準備ボードを作成しました');
 });
 it('shows task details and changes priority without executing the task',async()=>{
  const f=await fixture();let changed:unknown;
  const services={operations:async(action:string,input?:Record<string,string>)=>{
   if(action==='task_priority'){changed={action,input};return {};}
   if(action==='task_detail')return {id:'12345678-1234-1234-1234-123456789012',priority:1,status:'queued',createdAt:'2026-12-25',updatedAt:'2026-12-26',attempts:0,error:null,steps:[{agent:'Research',action:'local.report',status:'pending'}]};
   return {total:1,items:[]};
  }};
  const response=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:task_priority:12345678-1234-1234-1234-123456789012:1'}}),f.publicKey,f.now,services);
  const payload=await response.json();expect(changed).toEqual({action:'task_priority',input:{taskId:'12345678-1234-1234-1234-123456789012',priority:'1'}});
  expect(responseText(payload)).toContain('優先順位を P1 に更新しました');expect(responseText(payload)).toContain('local.report');
 });

 it('shows scheduled event deadline checks and opens a manual reminder draft',async()=>{
  const f=await fixture();const calls:string[]=[];
  const services={operations:async(action:string,input?:Record<string,string>)=>{
   calls.push(action);
   if(action==='event_deadline_digest')return {pending:1,lastScanAt:'2026-12-27T13:00:00.000Z',items:[{id:'AB12CD34',title:'Unity Cafe',date:'2026-12-28',daysUntil:1,remaining:[{id:'venue',label:'会場確認',status:'todo'}]}]};
   if(action==='event_reminder_draft')return {content:'📢 Unity Cafe 開催前のご案内'};
   return {};
  }};
  const view=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:deadlines'}}),f.publicKey,f.now,services);
  const panel=await view.json();expect(panel.data.flags).toBe(32768);expect(responseText(panel)).toContain('Unity Cafe');expect(responseText(panel)).toContain('開催まで1日');
  expect(responseButtons(panel).map((button:any)=>button.custom_id)).toContain('unity_ops:deadline:AB12CD34');
  const draft=await handleDiscordInteraction(await f.signedRequest({type:3,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{custom_id:'unity_ops:deadline:AB12CD34'}}),f.publicKey,f.now,services);
  expect(responseText(await draft.json())).toContain('Unity Cafe 開催前のご案内');
  expect(calls).toEqual(['event_deadline_digest','event_deadline_digest','event_reminder_draft']);
 });

});
