import {describe,it,expect,vi} from 'vitest';
import worker from '../src/worker.js';

const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>[...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
async function signedPing(){
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey));
 const timestamp=String(Math.floor(Date.now()/1000)),body='{"type":1}';
 const signature=hex(await crypto.subtle.sign({name:'Ed25519'},pair.privateKey,encoder.encode(timestamp+body)));
 return {publicKey,request:new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json','x-signature-ed25519':signature,'x-signature-timestamp':timestamp},body})};
}

async function signedEventsCommand(guildId='1585593468904931341',command='events'){
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey));
 const timestamp=String(Math.floor(Date.now()/1000));
 const body=JSON.stringify({type:2,application_id:'1585587756849958944',guild_id:guildId,data:{name:command}});
 const signature=hex(await crypto.subtle.sign({name:'Ed25519'},pair.privateKey,encoder.encode(timestamp+body)));
 return {publicKey,request:new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json','x-signature-ed25519':signature,'x-signature-timestamp':timestamp},body})};
}

describe('Discord Worker route integration',()=>{
 it('fails closed without a public key and does not forward to the admin API',async()=>{
  const forward=vi.fn(async()=>new Response('admin api'));
  const env={CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward})),},ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}} as never;
  const response=await worker.fetch(new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json'},body:'{"type":1}'}),env);
  expect(response.status).toBe(503);
  expect(forward).not.toHaveBeenCalled();
 });
 it('routes a correctly signed Discord PING to the handler',async()=>{
  const fixture=await signedPing();
  const forward=vi.fn(async()=>new Response('admin api'));
  const env={DISCORD_PUBLIC_KEY:fixture.publicKey,CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))},ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}} as never;
  const response=await worker.fetch(fixture.request,env);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:1});
  expect(forward).not.toHaveBeenCalled();
 });
 it('leaves unrelated API routes on the existing Durable Object path',async()=>{
  const forward=vi.fn(async()=>new Response('existing admin route',{status:401}));
  const idFromName=vi.fn(()=> 'fixed-object');
  const env={DISCORD_PUBLIC_KEY:'a'.repeat(64),CONSOLE:{idFromName,get:vi.fn(()=>({fetch:forward}))},ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}} as never;
  const response=await worker.fetch(new Request('https://unity.example/api/state'),env);
  expect(response.status).toBe(401);
  expect(await response.text()).toBe('existing admin route');
  expect(idFromName).toHaveBeenCalledWith('unity-console-v1');
  expect(forward).toHaveBeenCalledTimes(1);
 });
 it('does not capture similarly prefixed non-Discord paths',async()=>{
  const forward=vi.fn(async()=>new Response('existing route'));
  const env={DISCORD_PUBLIC_KEY:'a'.repeat(64),CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))},ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}} as never;
  const response=await worker.fetch(new Request('https://unity.example/api/discord/interactions-extra'),env);
  expect(await response.text()).toBe('existing route');
  expect(forward).toHaveBeenCalledTimes(1);
 });
 it('fetches only the public upcoming-event feed and rejects untrusted signup URLs',async()=>{
  const fixture=await signedEventsCommand();
  const fetchMock=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(url)).toBe('https://unity-analytics.vercel.app/api/public/registration-events');
   expect(init?.redirect).toBe('error');
   expect(new Headers(init?.headers).has('Authorization')).toBe(false);
   return Response.json({version:1,timeZone:'Asia/Tokyo',events:[
    {id:'private-event-id',title:'Unity カフェ会',startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:null,category:'カフェ',location:'品川エリア',url:'https://tunagate.com/event/123456/',participantNames:['private']},
    {id:'other',title:'不正リンクイベント',startsAt:new Date(Date.now()+172800000).toISOString(),category:'交流会',url:'https://example.com/fake'}
   ]});
  });
  vi.stubGlobal('fetch',fetchMock);
  try{
   const env={DISCORD_PUBLIC_KEY:fixture.publicKey,CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}} as never;
   const response=await worker.fetch(fixture.request,env);
   const payload=await response.json() as {data:{content:string;flags:number}};
   expect(payload.data.flags).toBe(64);expect(payload.data.content).toContain('Unity カフェ会');
   expect(payload.data.content).toContain('https://tunagate.com/event/123456/');
   expect(payload.data.content).toContain('不正リンクイベント');
   expect(payload.data.content).not.toContain('example.com');
   expect(payload.data.content).not.toContain('private-event-id');
   expect(payload.data.content).not.toContain('participantNames');
   expect(fetchMock).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllGlobals();}
 });
 it('serves a safe public event list to the management UI without exposing internal event IDs',async()=>{
  const fetchMock=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(url)).toBe('https://unity-analytics.vercel.app/api/public/registration-events');
   expect(init?.redirect).toBe('error');
   return Response.json({version:1,timeZone:'Asia/Tokyo',events:[
    {id:'internal-id',title:'Unity カフェ交流会',startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:null,category:'カフェ',location:'品川エリア',url:'https://tunagate.com/event/123456/',participantNames:['private']},
    {id:'hidden-id',title:'不正リンク',startsAt:new Date(Date.now()+172800000).toISOString(),category:'交流会',url:'https://example.com/fake'}
   ]});
  });
  vi.stubGlobal('fetch',fetchMock);
  try{
   const env={CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}} as never;
   const response=await worker.fetch(new Request('https://unity.example/api/public/events'),env);
   const payload=await response.json() as {events:Array<Record<string,unknown>>;timeZone:string};
   expect(response.status).toBe(200);expect(payload.timeZone).toBe('Asia/Tokyo');expect(payload.events).toHaveLength(2);
   expect(payload.events[0]).toMatchObject({title:'Unity カフェ交流会',location:'品川エリア',url:'https://tunagate.com/event/123456/'});
   expect(payload.events[1].url).toBeNull();
   expect(JSON.stringify(payload)).not.toContain('internal-id');
   expect(JSON.stringify(payload)).not.toContain('participantNames');
   expect(fetchMock).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllGlobals();}
 });
 it('fails closed when the public event feed is unavailable',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('unavailable',{status:503})));
  try{
   const env={CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}} as never;
   const response=await worker.fetch(new Request('https://unity.example/api/public/events'),env);
   expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'events_unavailable'});
  }finally{vi.unstubAllGlobals();}
 });
 it('sends only the allowlisted command name to Analytics in the background',async()=>{
  const fixture=await signedEventsCommand('1585593468904931341','help');
  const fetchMock=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(url)).toBe('https://unity-analytics.vercel.app/api/agent/discord-usage');
   expect(init?.method).toBe('POST');
   expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer '+ 'w'.repeat(32));
   expect(JSON.parse(String(init?.body))).toEqual({command:'help'});
   return Response.json({recorded:true});
  });
  vi.stubGlobal('fetch',fetchMock);
  const tasks:Promise<unknown>[]=[];
  try{
   const env={DISCORD_PUBLIC_KEY:fixture.publicKey,UNITY_ANALYTICS_WRITE_TOKEN:'w'.repeat(32),CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}} as never;
   const response=await worker.fetch(fixture.request,env,{waitUntil:(task)=>tasks.push(task)});
   expect(response.status).toBe(200);
   await Promise.all(tasks);
   expect(fetchMock).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllGlobals();}
 });
 it('does not send usage for a different Discord guild',async()=>{
  const fixture=await signedEventsCommand('999999999999999999');
  const fetchMock=vi.fn(async()=>Response.json({recorded:true}));
  vi.stubGlobal('fetch',fetchMock);
  const tasks:Promise<unknown>[]=[];
  try{
   const env={DISCORD_PUBLIC_KEY:fixture.publicKey,UNITY_ANALYTICS_WRITE_TOKEN:'w'.repeat(32),CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}} as never;
   await worker.fetch(fixture.request,env,{waitUntil:(task)=>tasks.push(task)});
   await Promise.all(tasks);
   expect(fetchMock).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });
 it('reports Discord readiness only when the public key, AI binding, Free fence and cloud credentials are configured',async()=>{
  const readyEnv={DISCORD_PUBLIC_KEY:'a'.repeat(64),UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(32),UNITY_PUBLIC_ORIGIN:'https://unity.example',AI:{run:vi.fn()},CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}};
  const ready=await worker.fetch(new Request('https://unity.example/api/discord/health'),readyEnv as never);
  expect(ready.status).toBe(200);
  expect(await ready.json()).toEqual({status:'discord_ready'});
  const missing=await worker.fetch(new Request('https://unity.example/api/discord/health'),{...readyEnv,DISCORD_PUBLIC_KEY:undefined} as never);
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({status:'discord_not_ready'});
 });
});
