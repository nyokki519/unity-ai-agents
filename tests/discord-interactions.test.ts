import {describe,it,expect} from 'vitest';
import {handleDiscordInteraction} from '../src/discord-interactions.js';

const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>[...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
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
   agentStatus:async()=>{calls++;return {stopped:false,tasks:{open:4,failed:1,awaitingHuman:2,overdue:1,stalled:3},experiments:{total:5,planned:2,implemented:1,evaluated:2},daily:{status:'success',created:2,startedAt:'2026-12-25T00:00:00.000Z'},integrations:{analytics:true,github:false}};}
  });
  const payload=await response.json();
  expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('未完了 4');expect(payload.data.content).toContain('期限超過 1');
  expect(payload.data.content).toContain('実施前 2');expect(payload.data.content).toContain('Analytics 接続確認済み');
  expect(payload.data.content).toContain('タスク名・依頼内容・参加者情報は表示しません');
  expect(calls).toBe(1);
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
 it('returns private aggregate Analytics figures to Unity managers without participant or event details',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'32'},data:{name:'analytics'}}),f.publicKey,f.now,{
   agentStatus:async()=>{calls++;return {stopped:false,tasks:{open:0,failed:0,awaitingHuman:0,overdue:0,stalled:0},experiments:{total:0,planned:0,implemented:0,evaluated:0},daily:null,integrations:{analytics:true,github:false},analytics:{observedAt:'2026-12-25T00:00:00.000Z',sourceUpdatedAt:'2026-12-24T23:00:00.000Z',lastSuccessAt:'2026-12-25T00:01:00.000Z',stale:false,syncStatus:'partial',events:8,pastEvents:5,upcomingEvents:3,bookings:{value:24,knownEvents:7,totalEvents:8},attendance:{value:18,knownEvents:4,totalEvents:5},pageviews:{value:null,knownEvents:0,totalEvents:8}}};}
  });
  const payload=await response.json();
  expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('申込: 24（既知 7/8開催）');
  expect(payload.data.content).toContain('実参加: 18（既知 4/5開催）');
  expect(payload.data.content).toContain('ページビュー: 未取得');
  expect(payload.data.content).toContain('申込と実参加は別指標');
  expect(payload.data.content).not.toContain('event_id');
  expect(calls).toBe(1);
 });
 it('denies Analytics summaries to non-managers and does not query stored metrics',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'0'},data:{name:'analytics'}}),f.publicKey,f.now,{agentStatus:async()=>{calls++;throw new Error('must not run');}});
  expect((await response.json()).data.content).toContain('管理者');expect(calls).toBe(0);
 });
 it('shows a clear not-yet-synced state when Analytics has no snapshot',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',member:{permissions:'8'},data:{name:'analytics'}}),f.publicKey,f.now,{agentStatus:async()=>({stopped:false,tasks:{open:0,failed:0,awaitingHuman:0,overdue:0,stalled:0},experiments:{total:0,planned:0,implemented:0,evaluated:0},daily:null,integrations:{analytics:false,github:false},analytics:null})});
  expect((await response.json()).data.content).toContain('まだ集計データがありません');
 });
 it('answers the ping application command ephemerally',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'ping'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:4,data:{content:'Pong! Unity Discord integration is connected.',flags:64}});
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
  for(const command of ['/help','/about','/faq','/channels','/contact','/ask','/agent-status','/analytics','/events','/intro','/guide','/rules','/ping','/serverid']) expect(payload.data.content).toContain(command);
 });
 it('shows upcoming public events and only verified official signup links',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'events'}}),f.publicKey,f.now,{
   upcomingEvents:async()=>[{title:'Unity カフェ交流会',startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:null,category:'カフェ',location:'品川エリア',url:'https://tunagate.com/event/123456/'}]
  });
  const payload=await response.json();
  expect(response.status).toBe(200);expect(payload).toMatchObject({type:4,data:{flags:64}});
  expect(payload.data.content).toContain('Unity カフェ交流会');expect(payload.data.content).toContain('品川エリア');
  expect(payload.data.content).toContain('https://tunagate.com/event/123456/');
  expect(payload.data.content).toContain('Discord上の発言だけでは参加申込になりません');
 });
 it('does not invent a signup URL when the public event has no official link',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'1585593468904931341',data:{name:'events'}}),f.publicKey,f.now,{
   upcomingEvents:async()=>[{title:'Unity 読書会',startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:null,category:'読書会',location:null,url:null}]
  });
  const payload=await response.json();expect(payload.data.content).toContain('公式ページ未掲載');
  expect(payload.data.content).not.toContain('https://');
 });
 it('keeps the events command inside the Unity server',async()=>{
  const f=await fixture();let calls=0;
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,application_id:'1585587756849958944',guild_id:'111111111111111111',data:{name:'events'}}),f.publicKey,f.now,{upcomingEvents:async()=>{calls++;return [];}});
  expect((await response.json()).data.content).toContain('Unityサーバー内');expect(calls).toBe(0);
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
 it('answers the contact command with a safe support route',async()=>{
  const f=await fixture();const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'contact'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);const payload=await response.json();
  expect(payload).toMatchObject({type:4,data:{flags:64}});expect(payload.data.content).toContain('#質問・お問い合わせ');
  expect(payload.data.content).toContain('自動収集することはありません');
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

});