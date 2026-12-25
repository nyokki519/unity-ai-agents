import {afterEach,it,expect,vi} from 'vitest';
import {emptyState,type StateData} from '../src/model.js';
import {runOperationsAlert} from '../src/operations-alert.js';
import type {StateStore} from '../src/state-store.js';
import type {StoragePort} from '../src/cloud.js';
const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;vi.restoreAllMocks();});
function fixture(){
 const data=new Map<string,unknown>(),state=emptyState() as StateData;
 const store={async read(){return structuredClone(state);},async transaction<T>(fn:(s:StateData)=>T|Promise<T>){return fn(state);}} as unknown as StateStore;
 const storage={async get<T>(key:string){return data.get(key) as T|undefined;},async put(key:string,value:unknown){data.set(key,structuredClone(value));},async delete(key:string){data.delete(key);},async transaction<T>(fn:(s:StoragePort)=>Promise<T>){return fn(this as unknown as StoragePort);}} as StoragePort;
 return {state,store,storage,data};
}
it('sends one deduplicated metadata-only alert to the exact private staff channel',async()=>{
 const f=fixture(),calls:string[]=[];
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);calls.push(url);
  if(url.includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'bot・障害通知',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'1024'}]}]),{status:200});
  const body=JSON.parse(String(init?.body));expect(body.allowed_mentions).toEqual({parse:[]});expect(body.enforce_nonce).toBe(true);expect(body.content).toContain('Unity 自動運営チェック');expect(body.content).toContain('Discord連携');expect(body.content).not.toContain('member-id');
  return new Response(JSON.stringify({id:'987654321098765432'}),{status:200});
 }) as typeof fetch;
 const now=new Date('2026-12-25T01:00:00.000Z');
 expect(await runOperationsAlert(f.store,f.storage,null,'test-discord-bot-token-1234567890',true,false,now)).toMatchObject({status:'posted',day:'2026-12-25'});
 expect(await runOperationsAlert(f.store,f.storage,null,'test-discord-bot-token-1234567890',true,false,now)).toMatchObject({status:'already_posted'});
 expect(calls).toHaveLength(2);
});
it('refuses to post to a channel unless @everyone is denied view access',async()=>{
 const f=fixture();let posts=0;
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL)=>{
  if(String(input).includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'bot・障害通知',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'0'}]}]),{status:200});
  posts++;return new Response('{}');
 }) as typeof fetch;
 await expect(runOperationsAlert(f.store,f.storage,null,'test-discord-bot-token-1234567890',true,false,new Date('2026-12-25T01:00:00.000Z'))).rejects.toThrow('discord_alert_channel_not_private');
 expect(posts).toBe(0);
});
it('does not call Discord without a configured bot token',async()=>{
 const f=fixture();let calls=0;globalThis.fetch=vi.fn(async()=>{calls++;return new Response('{}');}) as typeof fetch;
 expect(await runOperationsAlert(f.store,f.storage,null,'',true,false,new Date('2026-12-25T01:00:00.000Z'))).toMatchObject({status:'discord_not_configured'});
 expect(calls).toBe(0);
});
