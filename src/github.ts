import {z} from 'zod';import {randomUUID} from 'node:crypto';import {REPOSITORY,audit} from './model.js';import type {StateStore} from './state-store.js';import {GitHubSnapshot,type GitHubSnapshotData} from './github-model.js';
const iso=z.iso.datetime({offset:true});
const issueSchema=z.object({number:z.number().int().positive(),title:z.string().max(2000),updated_at:iso,comments:z.number().int().nonnegative(),assignees:z.array(z.unknown()).max(100),labels:z.array(z.unknown()).max(100),state:z.literal('open'),pull_request:z.unknown().optional()});
const runSchema=z.object({id:z.number().int().positive(),workflow_id:z.number().int().positive(),head_branch:z.string().max(300).nullable(),status:z.literal('completed'),conclusion:z.string().max(50).nullable(),created_at:iso});
const Endpoint=z.enum(['repository','issues','workflow_runs']);
const HttpReason=z.enum(['rate_limit','secondary_rate_limit','token_permission','sso_required','ip_restriction','repository_access','other_forbidden','unknown']);
const Diagnostic=z.object({stage:z.enum(['configuration','transport','http','body','json','schema']),tokenConfigured:z.boolean(),httpReason:HttpReason.nullable().default(null),responseSource:z.enum(['github_api','edge_or_proxy','unknown']).nullable().default(null),responseServer:z.enum(['cloudflare','github','other','unknown']).nullable().default(null),responseContentType:z.enum(['json','html','text','other','unknown']).nullable().default(null),githubRequestIdPresent:z.boolean().default(false),cfRayPresent:z.boolean().default(false),cfMitigated:z.boolean().default(false),cfErrorCode:z.string().regex(/^\d{3,5}$/).nullable().default(null),edgeReason:z.enum(['cloudflare_waf','cloudflare_challenge','cloudflare_access','cloudflare_ip_block','cloudflare_other','unknown']).nullable().default(null),endpoint:Endpoint,errorName:z.string().max(40).nullable(),causeCode:z.string().max(50).nullable(),httpStatus:z.number().int().min(100).max(599).nullable(),requestId:z.string().max(80).nullable(),rateLimitRemaining:z.number().int().nonnegative().nullable(),retryAfterSeconds:z.number().int().nonnegative().nullable(),observedAt:z.string().datetime()}).strict();
export type GitHubDiagnosticData=z.infer<typeof Diagnostic>;
const safeCauseCodes=new Set(['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH','UND_ERR_SOCKET','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
const safeErrorName=(error:unknown)=>error instanceof Error&&['TypeError','Error','TimeoutError','AbortError'].includes(error.name)?error.name:'Error';
const safeCauseCode=(error:unknown)=>{const cause=error instanceof Error?(error as Error&{cause?:{code?:unknown}}).cause:null;return typeof cause?.code==='string'&&safeCauseCodes.has(cause.code)?cause.code:null;};
const fetchFailureCode=(error:unknown)=>{const cause=safeCauseCode(error),name=error instanceof Error?error.name:'';if(name==='TimeoutError'||name==='AbortError'||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(cause??''))return 'github_timeout';if(['ENOTFOUND','EAI_AGAIN'].includes(cause??''))return 'github_dns_failed';if(['ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH','UND_ERR_SOCKET'].includes(cause??''))return 'github_connection_reset';if((cause??'').startsWith('CERT_')||['DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(cause??''))return 'github_tls_failed';return 'github_network_error';};
const title=(text:string)=>text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[非公開]').replace(/(?:sk-[a-zA-Z0-9_-]{16,}|gh[pousr]_[a-zA-Z0-9_]{20,}|github_pat_[a-zA-Z0-9_]{20,}|Bearer\s+\S+)/g,'[非公開]').replace(/[\r\n\0<>]/g,' ').slice(0,240);
export class GitHubReader{
 apiCalls=0;private remaining:number|null=null;private endpoint: z.infer<typeof Endpoint>='repository';private cfErrorCodeFromBody:string|null=null;diagnostic:GitHubDiagnosticData|null=null;
 constructor(private transport:typeof fetch=fetch,private clock=()=>new Date(),private token=process.env.UNITY_GITHUB_TOKEN??process.env.GITHUB_TOKEN??process.env.GH_TOKEN??''){}
 private record(stage:GitHubDiagnosticData['stage'],endpoint:z.infer<typeof Endpoint>,error:unknown=null,httpStatus:number|null=null,response?:Response,httpReason:z.infer<typeof HttpReason>|null=null){
  const header=(name:string)=>{const value=response?.headers.get(name);return value&&/^[a-zA-Z0-9:-]{1,80}$/.test(value)?value:null;};
  const rawServer=response?.headers.get('server')?.toLowerCase()??'',rawType=response?.headers.get('content-type')?.toLowerCase()??'',hasRequestId=!!response?.headers.get('x-github-request-id'),cfRayPresent=!!response?.headers.get('cf-ray'),cfMitigated=(response?.headers.get('cf-mitigated')??'').toLowerCase()==='challenge',cfErrorHeader=response?.headers.get('cf-error-code')??null,cfErrorType=response?.headers.get('cf-error-type')??null;
  const responseServer: 'cloudflare'|'github'|'other'|'unknown'=!response?'unknown':rawServer.includes('cloudflare')?'cloudflare':rawServer.includes('github')?'github':rawServer?'other':'unknown';
  const responseContentType: 'json'|'html'|'text'|'other'|'unknown'=!response?'unknown':rawType.includes('json')?'json':rawType.includes('html')?'html':rawType.startsWith('text/')?'text':rawType?'other':'unknown';
  const responseSource: 'github_api'|'edge_or_proxy'|'unknown'=!response?'unknown':hasRequestId||responseServer==='github'?'github_api':responseServer==='cloudflare'||responseContentType==='html'||!!cfErrorType?'edge_or_proxy':'unknown';
  const remaining=response?.headers.get('x-ratelimit-remaining'),retry=response?.headers.get('retry-after');
  const parsedRemaining=remaining!==null&&Number.isSafeInteger(Number(remaining))&&Number(remaining)>=0?Number(remaining):null;
  const parsedRetry=retry!==null&&Number.isSafeInteger(Number(retry))&&Number(retry)>=0?Math.min(86400,Number(retry)):null;
  this.diagnostic=Diagnostic.parse({stage,tokenConfigured:this.token.trim().length>0,httpReason,responseSource:response?responseSource:null,responseServer:response?responseServer:null,responseContentType:response?responseContentType:null,githubRequestIdPresent:hasRequestId,cfRayPresent,cfMitigated,cfErrorCode:cfErrorHeader&&/^\d{3,5}$/.test(cfErrorHeader)?cfErrorHeader:cfErrorType&&/^\d{3,5}$/.test(cfErrorType)?cfErrorType:this.cfErrorCodeFromBody,edgeReason:response?this.edgeReason(response):null,endpoint,errorName:error?safeErrorName(error):null,causeCode:error?safeCauseCode(error):null,httpStatus,requestId:header('x-github-request-id'),rateLimitRemaining:parsedRemaining,retryAfterSeconds:parsedRetry,observedAt:this.clock().toISOString()});
 }
 private edgeReason(response:Response):'cloudflare_waf'|'cloudflare_challenge'|'cloudflare_access'|'cloudflare_ip_block'|'cloudflare_other'|'unknown'{
  const server=(response.headers.get('server')??'').toLowerCase();if(!server.includes('cloudflare')&&!response.headers.has('cf-ray'))return 'unknown';
  const code=response.headers.get('cf-error-code')??response.headers.get('cf-error-type')??this.cfErrorCodeFromBody??'';if(code==='1020')return 'cloudflare_waf';if(code==='1003'||code==='1016'||code==='1024')return 'cloudflare_ip_block';if((response.headers.get('cf-mitigated')??'').toLowerCase()==='challenge')return 'cloudflare_challenge';
  const title=(response.headers.get('content-type')??'').toLowerCase();if(!title.includes('html'))return 'cloudflare_other';
  return 'cloudflare_other';
 }
 private extractCloudflareErrorCode(body:string):string|null{const candidates:string[]=[];try{const parsed=JSON.parse(body) as {title?:unknown;type?:unknown};if(typeof parsed.title==='string')candidates.push(parsed.title);if(typeof parsed.type==='string')candidates.push(parsed.type);}catch{/* HTML or plain text response. */}candidates.push(body.slice(0,8192));for(const value of candidates){const match=value.match(/\berror\s*(?:code\s*)?[:#]?\s*(1\d{3}|52[0-6])\b/i)??value.match(/\/errors\/(1\d{3}|52[0-6])\b/i);if(match)return match[1]??null;}return null;}
 private async classifyHttp(response:Response):Promise<z.infer<typeof HttpReason>>{
  let body='';
  try{const reader=response.clone().body?.getReader();if(reader){let size=0;while(true){const part=await reader.read();if(part.done)break;const left=8192-size;body+=new TextDecoder().decode(part.value.subarray(0,Math.max(0,left)),{stream:true});size+=part.value.byteLength;if(size>=8192){await reader.cancel();break;}}}}
  catch{/* Never let diagnostic parsing mask the original HTTP status. */}
  this.cfErrorCodeFromBody=this.extractCloudflareErrorCode(body);const message=body.toLowerCase(),remaining=response.headers.get('x-ratelimit-remaining');
  if(response.headers.has('x-github-sso')||message.includes('saml single sign-on')||message.includes('sso authorization'))return 'sso_required';
  if(message.includes('ip allow list')||message.includes('ip address is not allowed')||message.includes('blocked by your organization'))return 'ip_restriction';
  if(message.includes('secondary rate limit')||message.includes('abuse detection')||message.includes('temporarily rate limited'))return 'secondary_rate_limit';
  if(remaining==='0'||message.includes('api rate limit exceeded'))return 'rate_limit';
  if(message.includes('resource not accessible by personal access token')||message.includes('resource not accessible by integration')||message.includes('personal access token')||message.includes('bad credentials')||message.includes('requires authentication')||message.includes('must have admin rights to repository'))return 'token_permission';
  if(message.includes('repository access blocked')||message.includes('not found'))return 'repository_access';
  if(response.status===403)return 'other_forbidden';
  return 'unknown';
 }
 private async get(endpoint:z.infer<typeof Endpoint>,suffix:string){
  this.endpoint=endpoint;
  if(this.apiCalls>=3){this.record('configuration',endpoint);throw new Error('github_request_budget');}
  if(this.transport===fetch&&(process.env.HTTPS_PROXY||process.env.HTTP_PROXY)&&process.env.NODE_USE_ENV_PROXY!=='1'&&!process.execArgv.includes('--use-env-proxy')){this.record('configuration',endpoint);throw new Error('github_proxy_configuration_required');}
  this.apiCalls++;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  let response:Response;try{response=await this.transport(`https://api.github.com/repos/${REPOSITORY}${suffix}`,{method:'GET',redirect:'manual',headers:{Accept:'application/json, application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'Unity-AI-Agents/1.0',...this.token?{Authorization:'Bearer '+this.token}:{}},signal:controller.signal});}catch(error){this.record('transport',endpoint,error);throw new Error(fetchFailureCode(error));}finally{clearTimeout(timeout);}
  const remaining=response.headers.get('x-ratelimit-remaining');if(remaining!==null&&/^\d+$/.test(remaining))this.remaining=Number(remaining);
  if(!response.ok||response.status<200||response.status>=300){const httpReason=await this.classifyHttp(response);this.record('http',endpoint,null,response.status,response,httpReason);throw new Error(response.status>=300&&response.status<400?'github_redirect_rejected':'github_http_'+response.status);}
  const reader=response.body?.getReader();if(!reader){this.record('body',endpoint);throw new Error('github_response_invalid');}
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const result=await reader.read();if(result.done)break;size+=result.value.byteLength;if(size>1_000_000){await reader.cancel();this.record('body',endpoint);throw new Error('github_response_too_large');}chunks.push(result.value);}}catch(error){if(error instanceof Error&&error.message==='github_response_too_large')throw error;this.record('body',endpoint,error);throw new Error('github_response_invalid');}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;}catch(error){this.record('json',endpoint,error);throw new Error('github_schema_invalid');}
 }
 async scan():Promise<GitHubSnapshotData>{
  this.apiCalls=0;this.diagnostic=null;this.remaining=null;this.cfErrorCodeFromBody=null;
  try{
   const repo=z.object({full_name:z.literal(REPOSITORY),private:z.boolean()}).parse(await this.get('repository',''));if(repo.private)throw new Error('github_repository_not_public');
   const rawIssues=z.array(issueSchema).max(100).parse(await this.get('issues','/issues?state=open&per_page=100&sort=updated&direction=desc'));
   const rawRuns=z.object({workflow_runs:z.array(runSchema).max(100)}).parse(await this.get('workflow_runs','/actions/runs?status=completed&per_page=100'));
   const issues=rawIssues.filter(x=>!x.pull_request).map(x=>({number:x.number,title:title(x.title),updatedAt:x.updated_at,comments:x.comments,assigned:x.assignees.length>0,labelCount:x.labels.length})),findings:GitHubSnapshotData['findings']=[];
   for(const issue of issues){const days=Math.max(0,Math.floor((this.clock().getTime()-Date.parse(issue.updatedAt))/86400000));if(days>=7)findings.push({key:'issue:'+issue.number,kind:'stalled_issue',priority:2,number:issue.number,summary:`Issue #${issue.number}: 最終更新から${days}日。担当・次の作業を確認。`});else if(!issue.assigned||!issue.labelCount)findings.push({key:'issue:'+issue.number,kind:'untriaged_issue',priority:3,number:issue.number,summary:`Issue #${issue.number}: 担当または分類が未設定。対応状況を確認。`});}
   const seen=new Set<string>();for(const run of [...rawRuns.workflow_runs].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))){const key=JSON.stringify([run.workflow_id,run.head_branch]);if(seen.has(key))continue;seen.add(key);if(['failure','timed_out','action_required','startup_failure'].includes(run.conclusion??''))findings.push({key:'ci:'+run.id,kind:'ci_failure',priority:1,number:run.id,summary:`CI run #${run.id}: ${run.conclusion}。実行ログを読み取り確認。`});}
   findings.sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key));
   return GitHubSnapshot.parse({repository:REPOSITORY,observedAt:this.clock().toISOString(),issues,findings,workflowRunsRead:rawRuns.workflow_runs.length,truncated:rawIssues.length===100||rawRuns.workflow_runs.length===100,rateLimitRemaining:this.remaining});
  }catch(error){if(error instanceof z.ZodError){this.record('schema',this.endpoint,error);throw new Error('github_schema_invalid');}throw error;}
 }
}
export async function syncGitHub(store:StateStore,client=new GitHubReader(),clock=()=>new Date()){
 const claim=await store.transaction(state=>{const now=clock();if(state.stopped)return {status:'stopped' as const};if(state.github?.leaseUntil&&Date.parse(state.github.leaseUntil)>now.getTime())return {status:'busy' as const};if(state.github&&now.getTime()-Date.parse(state.github.lastAttemptAt)<300000)return {status:'cooldown' as const};if(state.audit.length>998)throw new Error('audit_capacity_exceeded');const lease=randomUUID();state.github={lastAttemptAt:now.toISOString(),lastSuccessAt:state.github?.lastSuccessAt??null,error:null,diagnostic:null,lease,leaseUntil:new Date(now.getTime()+45000).toISOString(),snapshot:state.github?.snapshot??null};audit(state,'github_scan_started',now.toISOString());return {status:'claimed' as const,lease};});
 if(claim.status!=='claimed')return claim;
 let snapshot:GitHubSnapshotData|undefined,error:string|null=null;
 try{snapshot=await client.scan();}catch(e){const code=e instanceof Error?e.message:'';error=/^github_(?:http_\d{3}|repository_not_public|schema_invalid|connection_failed|timeout|dns_failed|connection_reset|network_error|tls_failed|proxy_configuration_required|redirect_rejected|response_invalid|response_too_large|request_budget)$/.test(code)?code:'github_scan_failed';}
 return store.transaction(state=>{state.usage.externalApiCalls+=client.apiCalls;const current=state.github;if(!current||current.lease!==claim.lease)return {status:'interrupted',apiCalls:client.apiCalls};current.lease=null;current.leaseUntil=null;if(state.stopped)error='github_scan_interrupted';current.error=error;current.diagnostic=error?client.diagnostic:null;if(snapshot&&!error){current.snapshot=snapshot;current.lastSuccessAt=clock().toISOString();}if(state.audit.length<1000)audit(state,'github_scan_finished',clock().toISOString(),undefined,error??'success');return {status:error?'failed':'success',error,diagnostic:current.diagnostic,apiCalls:client.apiCalls,issueCount:snapshot?.issues.length??null,findingCount:snapshot?.findings.length??null};});
}
