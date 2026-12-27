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
 it('reports Discord readiness only when the public key, AI binding, Free fence and cloud credentials are configured',async()=>{
  const readyEnv={DISCORD_PUBLIC_KEY:'a'.repeat(64),UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(32),UNITY_PUBLIC_ORIGIN:'https://unity.example',AI:{run:vi.fn()},CONSOLE:{idFromName:vi.fn(),get:vi.fn()},ASSETS:{fetch:vi.fn()}};
  const ready=await worker.fetch(new Request('https://unity.example/api/discord/health'),readyEnv as never);
  expect(ready.status).toBe(200);
  expect(await ready.json()).toEqual({status:'discord_ready'});
  const missing=await worker.fetch(new Request('https://unity.example/api/discord/health'),{...readyEnv,DISCORD_PUBLIC_KEY:undefined} as never);
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({status:'discord_not_ready'});
 });
 it('routes the independent 08:15 JST watchdog cron to the read-only watchdog endpoint',async()=>{
  const calls:Request[]=[];
  const forward=vi.fn(async(request:Request)=>{calls.push(request);return new Response(JSON.stringify({status:'watchdog_checked'}));});
  const env={UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(40),UNITY_PUBLIC_ORIGIN:'https://unity.example',CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))}} as never;
  await worker.scheduled({cron:'15 23 * * *'},env);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe('https://unity.example/_internal/daily-watchdog');
  expect(calls[0]!.method).toBe('POST');
 });

 it('runs the daily deadline scan after the existing 07:40 JST job without adding a cron trigger',async()=>{
  const calls:Request[]=[];
  const forward=vi.fn(async(request:Request)=>{calls.push(request);return new Response(JSON.stringify({status:'ok'}));});
  const env={UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(40),UNITY_PUBLIC_ORIGIN:'https://unity.example',CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))}} as never;
  await worker.scheduled({cron:'40 22 * * *'},env);
  expect(calls).toHaveLength(2);
  expect(calls[0]!.url).toBe('https://unity.example/_internal/daily');
  expect(calls[1]!.url).toBe('https://unity.example/_internal/event-deadline-watch');
  expect(calls.every(request=>request.method==='POST')).toBe(true);
  expect(calls[1]!.headers.get('Authorization')).toBe('Bearer '+'x'.repeat(40));
 });

});
