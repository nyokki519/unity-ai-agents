import {afterEach,it,expect,vi} from 'vitest';
import {fetchDiscord,notifyOperationsFailure} from '../src/discord-delivery.js';
import worker from '../src/worker.js';

const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;vi.restoreAllMocks();vi.useRealTimers();});

it('honors Discord retry_after on 429 before retrying',async()=>{
 let calls=0;const waits:number[]=[];
 globalThis.fetch=vi.fn(async()=>{
  calls++;
  if(calls===1)return new Response(JSON.stringify({retry_after:0.25}),{status:429,headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({id:'123456789012345678'}),{status:200});
 }) as typeof fetch;
 const response=await fetchDiscord('https://discord.com/api/v10/channels/1/messages',{method:'POST'},{sleep:async ms=>{waits.push(ms);}});
 expect(response.ok).toBe(true);
 expect(calls).toBe(2);
 expect(waits).toEqual([250]);
});

it('retries server errors with backoff and gives up after bounded attempts',async()=>{
 let calls=0;const waits:number[]=[];
 globalThis.fetch=vi.fn(async()=>{calls++;return new Response('{}',{status:503});}) as typeof fetch;
 const response=await fetchDiscord('https://discord.com/api/v10/guilds/1/channels',{},{sleep:async ms=>{waits.push(ms);}});
 expect(response.status).toBe(503);
 expect(calls).toBe(3);
 expect(waits).toEqual([1000,2000]);
});

it('aborts a hung Discord request at the timeout',async()=>{
 vi.useFakeTimers();
 globalThis.fetch=vi.fn((_url:RequestInfo|URL,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
  init?.signal?.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')));
 })) as typeof fetch;
 const pending=fetchDiscord('https://discord.com/api/v10/guilds/1/channels',{},{attempts:1});
 const assertion=expect(pending).rejects.toThrow('aborted');
 await vi.advanceTimersByTimeAsync(10000);
 await assertion;
});

it('posts a fixed-text failure notice only to the private operations channel',async()=>{
 const posts:Record<string,unknown>[]=[];
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);
  if(url.includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'bot・障害通知',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'1024'}]}]),{status:200});
  posts.push(JSON.parse(String(init?.body)) as Record<string,unknown>);
  return new Response(JSON.stringify({id:'987654321098765432'}),{status:200});
 }) as typeof fetch;
 expect(await notifyOperationsFailure('test-discord-bot-token-1234567890','weekly-report','discord_weekly_post_failed',new Date('2026-12-28T00:30:00.000Z'))).toBe(true);
 expect(posts).toHaveLength(1);
 expect(posts[0]).toMatchObject({allowed_mentions:{parse:[]},enforce_nonce:true});
 expect(String(posts[0]?.content)).toContain('weekly-report');
 expect(String(posts[0]?.content)).not.toContain('test-discord-bot-token');
});

it('does not notify when the operations channel is public',async()=>{
 let posts=0;
 globalThis.fetch=vi.fn(async(input:RequestInfo|URL)=>{
  if(String(input).includes('/guilds/'))return new Response(JSON.stringify([{id:'123456789012345678',name:'bot・障害通知',type:0,guild_id:'1585593468904931341',permission_overwrites:[{id:'1585593468904931341',type:0,allow:'0',deny:'0'}]}]),{status:200});
  posts++;return new Response('{}');
 }) as typeof fetch;
 expect(await notifyOperationsFailure('test-discord-bot-token-1234567890','weekly-report','discord_weekly_post_failed')).toBe(false);
 expect(posts).toBe(0);
});

it('fails closed on an unknown cron instead of running the daily job',async()=>{
 const forward=vi.fn(async()=>new Response('{}'));
 const env={UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(40),UNITY_PUBLIC_ORIGIN:'https://unity.example',CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))}} as never;
 await expect(worker.scheduled({cron:'0 12 * * *'},env)).rejects.toThrow('unknown_cron_schedule');
 await expect(worker.scheduled({},env)).rejects.toThrow('unknown_cron_schedule');
 expect(forward).not.toHaveBeenCalled();
});

it('retries the weekly announcement from the daily cron on Tuesday JST without a fifth cron trigger',async()=>{
 const calls:Request[]=[];
 const forward=vi.fn(async(request:Request)=>{calls.push(request);return new Response(JSON.stringify({status:'already_processed_or_in_progress'}));});
 const env={UNITY_FREE_CLOUD_CONFIRMED:'true',UNITY_ADMIN_TOKEN:'x'.repeat(40),UNITY_PUBLIC_ORIGIN:'https://unity.example',CONSOLE:{idFromName:vi.fn(()=> 'fixed'),get:vi.fn(()=>({fetch:forward}))}} as never;
 // 2026-12-28 22:40 UTC is Tuesday 07:40 JST.
 await worker.scheduled({cron:'40 22 * * *',scheduledTime:Date.UTC(2026,11,28,22,40)},env);
 expect(calls.map(c=>c.url)).toEqual(['https://unity.example/_internal/daily','https://unity.example/_internal/event-deadline-watch','https://unity.example/_internal/weekly-event-announcement']);
});
