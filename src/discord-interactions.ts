const MAX_BODY_BYTES = 64_000;
const MAX_TIMESTAMP_SKEW_SECONDS = 300;
const DISCORD_PING_TYPE = 1;
const DISCORD_APPLICATION_COMMAND_TYPE = 2;
const DISCORD_PONG_RESPONSE_TYPE = 1;
const DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE = 4;
const EPHEMERAL_FLAG = 64;

function json(data: unknown, status = 200): Response {
 return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'no-referrer'}});
}

function fromHex(value: string): Uint8Array {
 const bytes=new Uint8Array(value.length/2);
 for(let index=0;index<bytes.length;index+=1)bytes[index]=Number.parseInt(value.slice(index*2,index*2+2),16);
 return bytes;
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
 const copy=new Uint8Array(bytes.byteLength);
 copy.set(bytes);
 return copy.buffer;
}

async function readBody(request: Request): Promise<string> {
 const contentLength=Number(request.headers.get('content-length')??0);
 if(Number.isFinite(contentLength)&&contentLength>MAX_BODY_BYTES)throw new Error('body_too_large');
 const reader=request.body?.getReader();
 if(!reader)throw new Error('body_invalid');
 const chunks:Uint8Array[]=[];let size=0;
 while(true){
  const part=await reader.read();if(part.done)break;
  size+=part.value.byteLength;
  if(size>MAX_BODY_BYTES){await reader.cancel();throw new Error('body_too_large');}
  chunks.push(part.value);
 }
 const bytes=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new Error('body_invalid');}
}

function isRecord(value: unknown): value is Record<string,unknown> {
 return typeof value==='object'&&value!==null&&!Array.isArray(value);
}

/** Handles Discord HTTP Interactions without a Gateway connection or Bot token. */
export async function handleDiscordInteraction(
 request: Request,
 publicKeyHex: string|undefined,
 nowSeconds=Math.floor(Date.now()/1000),
): Promise<Response> {
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 if(!publicKeyHex||!/^[0-9a-f]{64}$/i.test(publicKeyHex))return json({error:'discord_not_configured'},503);
 const contentType=(request.headers.get('content-type')??'').split(';',1)[0]?.trim().toLowerCase();
 if(contentType!=='application/json')return json({error:'content_type_invalid'},415);
 const signatureHex=request.headers.get('x-signature-ed25519')??'';
 const timestamp=request.headers.get('x-signature-timestamp')??'';
 if(!/^[0-9a-f]{128}$/i.test(signatureHex)||!/^\d{1,12}$/.test(timestamp))return json({error:'signature_invalid'},401);
 const timestampSeconds=Number(timestamp);
 if(!Number.isSafeInteger(timestampSeconds)||Math.abs(nowSeconds-timestampSeconds)>MAX_TIMESTAMP_SKEW_SECONDS)return json({error:'timestamp_invalid'},401);
 let body:string;
 try{body=await readBody(request);}catch(error){
  const tooLarge=error instanceof Error&&error.message==='body_too_large';
  return json({error:tooLarge?'body_too_large':'body_invalid'},tooLarge?413:400);
 }
 let verified=false;
 try{
  const key=await crypto.subtle.importKey('raw',asArrayBuffer(fromHex(publicKeyHex)),{name:'Ed25519'},false,['verify']);
  verified=await crypto.subtle.verify({name:'Ed25519'},key,asArrayBuffer(fromHex(signatureHex)),asArrayBuffer(new TextEncoder().encode(timestamp+body)));
 }catch{verified=false;}
 if(!verified)return json({error:'signature_invalid'},401);
 let payload:unknown;
 try{payload=JSON.parse(body);}catch{return json({error:'payload_invalid'},400);}
 if(!isRecord(payload)||typeof payload.type!=='number')return json({error:'payload_invalid'},400);
 if(payload.type===DISCORD_PING_TYPE)return json({type:DISCORD_PONG_RESPONSE_TYPE});
 if(payload.type===DISCORD_APPLICATION_COMMAND_TYPE){
  const data=isRecord(payload.data)?payload.data:{};
  if(data.name==='ping')return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'Pong! Unity Discord integration is connected.',flags:EPHEMERAL_FLAG}});
  if(data.name==='serverid'){
   const guildId=typeof payload.guild_id==='string'?payload.guild_id:null;
   return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:guildId?'このサーバーのID：\n'+guildId+'\n\nこの数字をコピーしてね。':'サーバー内でこのコマンドを実行してね。',flags:EPHEMERAL_FLAG}});
  }
  if(data.name==='intro')return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'🌱 **Unityへようこそ！**\n\nまずは、話せる範囲で自己紹介してみよう。\n\n**自己紹介テンプレート**\n・呼ばれたい名前：\n・好きなこと／趣味：\n・参加してみたい活動：\n・ひとこと：\n\n全部埋めなくても大丈夫。書けるところだけでOK！',flags:EPHEMERAL_FLAG}});
  if(data.name==='guide')return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'**Unity Discord ガイド**\n\n1. まずは自己紹介してみよう：/intro\n2. イベントや交流の案内は、各チャンネルの投稿を確認してね。\n3. 困ったときは運営メンバーに声をかけてね。\n\n初参加・ひとり参加も歓迎！自分のペースで楽しんでね。',flags:EPHEMERAL_FLAG}});
  if(data.name==='help')return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'**Unity Discord コマンド一覧**\n\n・/help — コマンド一覧を表示\n・/intro — 自己紹介テンプレートを表示\n・/guide — サーバーの使い方を確認\n・/rules — 安心して交流するためのルール\n・/ping — Botの接続確認\n・/serverid — このサーバーのIDを表示\n\nUnityはカフェや趣味を楽しむ普通のコミュニティです。初参加・ひとり参加も歓迎！',flags:EPHEMERAL_FLAG}});
  if(data.name==='rules')return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'**Unityのルール**\n\n1. 相手を尊重し、誹謗中傷・嫌がらせ・差別をしない。\n2. Unityはカフェや趣味を楽しむ普通のコミュニティです。勧誘・営業目的の利用はご遠慮ください。\n3. 無断DM、しつこい誘い、無断の宣伝・営業をしない。\n4. 他の人の名前・連絡先・写真などを、本人の許可なく外部へ共有しない。\n5. イベントの申込・支払・キャンセルは公式案内に従う。Discord上の会話だけで参加確定にはなりません。\n6. 困ったことがあれば公開の場で責め合わず、運営へ個別に相談する。\n7. 参加や発言を強制しない。自分のペースで楽しむ。\n\n安心して長くつながれる場所を、みんなでつくっていきましょう。',flags:EPHEMERAL_FLAG}});
  return json({type:DISCORD_CHANNEL_MESSAGE_RESPONSE_TYPE,data:{content:'このコマンドはまだ利用できません。',flags:EPHEMERAL_FLAG}});
 }
 return json({error:'interaction_type_unsupported'},400);
}
