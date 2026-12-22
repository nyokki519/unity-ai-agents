import {describe,it,expect} from 'vitest';
import {handleDiscordInteraction} from '../src/discord-interactions.js';

const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>[...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
async function fixture(){
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey));
 const now=1_798_000_000;
 async function signedRequest(payload:unknown,options:{timestamp?:number;signature?:string}={}){
  const body=JSON.stringify(payload),timestamp=String(options.timestamp??now);
  const signature=hex(await crypto.subtle.sign({name:'Ed25519'},pair.privateKey,encoder.encode(timestamp+body)));
  return new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{
   'content-type':'application/json',
   'x-signature-ed25519':options.signature??signature,
   'x-signature-timestamp':timestamp,
  },body});
 }
 return {publicKey,now,signedRequest};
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
 it('answers the ping application command ephemerally',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:2,data:{name:'ping'}}),f.publicKey,f.now);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({type:4,data:{content:'Pong! Unity Discord integration is connected.',flags:64}});
 });
 it('rejects missing, malformed, and invalid signatures',async()=>{
  const f=await fixture();
  const unsigned=new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json'},body:'{"type":1}'});
  expect((await handleDiscordInteraction(unsigned,f.publicKey,f.now)).status).toBe(401);
  expect((await handleDiscordInteraction(await f.signedRequest({type:1},{signature:'00'.repeat(64)}),f.publicKey,f.now)).status).toBe(401);
 });
 it('rejects stale timestamps',async()=>{
  const f=await fixture();
  const response=await handleDiscordInteraction(await f.signedRequest({type:1},{timestamp:f.now-301}),f.publicKey,f.now);
  expect(response.status).toBe(401);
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
  const timestamp=String(f.now);
  const signature=hex(await crypto.subtle.sign({name:'Ed25519'},(await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify'])).privateKey,encoder.encode(timestamp+body)));
  const malformed=new Request('https://unity.example/api/discord/interactions',{method:'POST',headers:{'content-type':'application/json','x-signature-ed25519':signature,'x-signature-timestamp':timestamp},body});
  expect((await handleDiscordInteraction(malformed,f.publicKey,f.now)).status).toBe(401);
  expect((await handleDiscordInteraction(await f.signedRequest({type:99}),f.publicKey,f.now)).status).toBe(400);
 });
});
