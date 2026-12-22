import {CloudConsole,type CloudEnv,type StoragePort} from './cloud.js';
import {handleDiscordInteraction} from './discord-interactions.js';
interface Context {storage:StoragePort;blockConcurrencyWhile<T>(fn:()=>Promise<T>):Promise<T>}
interface Env extends CloudEnv {
 CONSOLE:{idFromName(name:string):unknown;get(id:unknown):{fetch(req:Request):Promise<Response>}};
 ASSETS:{fetch(req:Request):Promise<Response>};
 DISCORD_PUBLIC_KEY?:string;
}
/** One object per installation; no user-controlled namespace/object selection. */
export class UnityConsole {
 private console:CloudConsole;
 constructor(private ctx:Context,env:CloudEnv){this.console=new CloudConsole(ctx.storage,env);}
 fetch(request:Request){if(new URL(request.url).pathname==='/_internal/daily')return this.console.fetch(request);return this.ctx.blockConcurrencyWhile(()=>this.console.fetch(request));}
}
export default {
 async scheduled(_event:unknown,env:Env):Promise<void>{
  if(env.UNITY_FREE_CLOUD_CONFIRMED!=='true'||(env.UNITY_ADMIN_TOKEN?.length??0)<32||!env.UNITY_PUBLIC_ORIGIN?.startsWith('https://'))return;
  const req=new Request(env.UNITY_PUBLIC_ORIGIN+'/_internal/daily',{method:'POST',headers:{Origin:env.UNITY_PUBLIC_ORIGIN,Authorization:'Bearer '+env.UNITY_ADMIN_TOKEN}});
  const response=await env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(req);if(!response.ok)throw new Error('daily_run_failed');
 },
 async fetch(request:Request,env:Env):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname==='/api/discord/interactions')return handleDiscordInteraction(request,env.DISCORD_PUBLIC_KEY);
  if(request.method==='GET'&&['/','/app.js','/style.css'].includes(url.pathname)){
   const result=await env.ASSETS.fetch(request),response=new Response(result.body,result);
   response.headers.set('Cache-Control','no-store');response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('Referrer-Policy','no-referrer');response.headers.set('Strict-Transport-Security','max-age=31536000');
   response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");return response;
  }
  if(!url.pathname.startsWith('/api/'))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  return env.CONSOLE.get(env.CONSOLE.idFromName('unity-console-v1')).fetch(request);
 }
};
