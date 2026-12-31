const GUILD_ID='1585593468904931341';
const ALERT_CHANNEL_NAME='bot・障害通知';
const RETRYABLE=new Set([429,500,502,503,504]);
const MAX_RETRY_WAIT_MS=15000;

export interface DiscordFetchOptions{timeoutMs?:number;attempts?:number;sleep?:(ms:number)=>Promise<void>}

const defaultSleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));

async function retryWaitMs(response:Response,attempt:number):Promise<number>{
 if(response.status===429){
  const header=Number(response.headers.get('retry-after'));
  if(Number.isFinite(header)&&header>0)return Math.min(header*1000,MAX_RETRY_WAIT_MS);
  try{
   const body=await response.clone().json() as {retry_after?:unknown};
   const seconds=Number(body.retry_after);
   if(Number.isFinite(seconds)&&seconds>0)return Math.min(seconds*1000,MAX_RETRY_WAIT_MS);
  }catch{/* fall through to backoff */}
 }
 return Math.min(1000*2**attempt,MAX_RETRY_WAIT_MS);
}

/**
 * Discord API fetch with a hard per-attempt timeout and bounded retries.
 * Retries only rate limits, server errors, and transport failures, and
 * honors Discord's retry_after guidance. Uses an explicit AbortController
 * timer (AbortSignal.timeout needs an active request context in Workers).
 * Message posts must carry an enforce_nonce body so a retry after an
 * ambiguous failure cannot double-post.
 */
export async function fetchDiscord(url:string,init:RequestInit={},options:DiscordFetchOptions={}):Promise<Response>{
 const timeoutMs=options.timeoutMs??10000,attempts=Math.max(1,options.attempts??3),sleep=options.sleep??defaultSleep;
 let lastError:unknown;
 for(let attempt=0;attempt<attempts;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  let response:Response;
  try{
   response=await fetch(url,{...init,signal:controller.signal});
  }catch(error){
   lastError=error;
   if(attempt+1>=attempts)throw error;
   await sleep(Math.min(1000*2**attempt,MAX_RETRY_WAIT_MS));
   continue;
  }finally{clearTimeout(timer);}
  if(response.ok||!RETRYABLE.has(response.status)||attempt+1>=attempts)return response;
  await sleep(await retryWaitMs(response,attempt));
 }
 throw lastError instanceof Error?lastError:new Error('discord_fetch_failed');
}

type Channel={id:string;name:string;type:number;guild_id?:string;parent_id?:string|null;permission_overwrites?:Array<{id:string;type:number;allow:string;deny:string}>};

function isPrivateStaffChannel(channels:Channel[],channel:Channel):boolean{
 const direct=channel.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 const parent=channel.parent_id?channels.find(c=>c.id===channel.parent_id&&c.type===4):undefined;
 const everyone=direct??parent?.permission_overwrites?.find(o=>o.type===0&&o.id===GUILD_ID);
 return !!everyone&&((BigInt(everyone.deny)&1024n)!==0n)&&((BigInt(everyone.allow)&1024n)===0n);
}

/**
 * Best-effort failure notice to the private operations channel.
 * Fixed text only: no error bodies, tokens, IDs, or member data.
 * Deduplicated per job and JST day via enforce_nonce. Never throws.
 */
export async function notifyOperationsFailure(botToken:string,jobLabel:string,errorCode:string,now=new Date()):Promise<boolean>{
 if(!botToken||botToken.length<20)return false;
 const safeLabel=/^[a-z0-9_-]{1,40}$/.test(jobLabel)?jobLabel:'scheduled_job';
 const safeCode=/^[a-z0-9_]{1,64}$/.test(errorCode)?errorCode:'unknown_failure';
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 try{
  const headers={Authorization:'Bot '+botToken};
  const channelResponse=await fetchDiscord('https://discord.com/api/v10/guilds/'+GUILD_ID+'/channels',{headers},{attempts:2});
  if(!channelResponse.ok)return false;
  const channels=await channelResponse.json() as Channel[];
  const matches=channels.filter(c=>c.name===ALERT_CHANNEL_NAME&&c.type===0&&(!c.guild_id||c.guild_id===GUILD_ID));
  if(matches.length!==1||!isPrivateStaffChannel(channels,matches[0]!))return false;
  const content=['⚠️ **Unity 自動化ジョブ失敗**','ジョブ：'+safeLabel,'エラーコード：'+safeCode,'確認日：'+day+'（日本時間）','','自動リトライ後も完了しませんでした。管理画面とDiscordの状態を確認してください。'].join('\n');
  const nonce='unityfail'+safeLabel.replaceAll('-','').replaceAll('_','')+day.replaceAll('-','');
  const posted=await fetchDiscord('https://discord.com/api/v10/channels/'+matches[0]!.id+'/messages',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({content,nonce,enforce_nonce:true,allowed_mentions:{parse:[]}})},{attempts:2});
  return posted.ok;
 }catch{return false;}
}
