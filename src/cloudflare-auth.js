import {requestJson} from './commercial.js';

const encoder=new TextEncoder();
const minute=60_000;
const sessionSeconds=30*24*60*60;
const cookieName='__Host-btc-session';
const ownerCookieName='__Host-btc-owner';
const inviteCookieName='__Host-btc-invite';
const inviteTerm=30*24*60*minute;
const ownerSessionSeconds=12*60*60;
const tokenPattern=/^[a-f0-9]{64}$/;
const formActions=new Set(['signin','trial','support']);
const emailPattern=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const address=value=>typeof value==='string'&&value.length<=254&&emailPattern.test(value.trim())?value.trim().toLowerCase():'';
const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const reply=(data,status=200,cookie)=>Response.json(data,{status,headers:{
  'cache-control':'no-store','x-content-type-options':'nosniff',...(cookie?{'set-cookie':cookie}:{})
}});
const problem=(error,status)=>reply({error},status);
const sessionCookie=(token,age,name=cookieName)=>name+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const sessionToken=(req,name=cookieName)=>{
  const value=req.headers.get('cookie')?.split(';').map(part=>part.trim()).find(part=>part.startsWith(name+'='))?.slice(name.length+1);
  return tokenPattern.test(value??'')?value:null;
};
const ownerKey=env=>typeof env.BTC_OWNER_KEY==='string'&&tokenPattern.test(env.BTC_OWNER_KEY)?env.BTC_OWNER_KEY:null;
const sameHash=(left,right)=>{
  let different=0;
  for(let i=0;i<64;i++)different|=left.charCodeAt(i)^right.charCodeAt(i);
  return different===0;
};
const guestsOnly=env=>env.BTC_GUEST_PREVIEW==='true';
const invitesOn=env=>Boolean(env.BTC_FREE_INVITES==='true'&&ownerKey(env)&&env.DB);
const configured=env=>Boolean(!guestsOnly(env)&&env.DB&&env.TURNSTILE_SITEKEY&&env.TURNSTILE_SECRET&&env.BTC_AUTH_SECRET?.length>=32&&
  address(env.BTC_EMAIL_FROM)&&address(env.OWNER_EMAIL)&&typeof env.EMAIL?.send==='function');
const eligible=(email,env)=>email===address(env.OWNER_EMAIL)||
  String(env.BTC_SIGNIN_EMAILS??'').split(',').some(value=>address(value)===email);

async function digest(key,value){
  const imported=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',imported,encoder.encode(value)));
}
function newCode(){
  const sample=new Uint32Array(1);
  do{crypto.getRandomValues(sample);}while(sample[0]>=4_294_000_000);
  return String(sample[0]%1_000_000).padStart(6,'0');
}
async function take(db,scope,now,limit){
  const result=await statement(db,`INSERT INTO signin_limit (scope,count,expires_at) VALUES (?,1,?)
    ON CONFLICT (scope) DO UPDATE SET count=CASE WHEN signin_limit.expires_at<=? THEN 1 ELSE signin_limit.count+1 END,
    expires_at=CASE WHEN signin_limit.expires_at<=? THEN excluded.expires_at ELSE signin_limit.expires_at END
    WHERE signin_limit.expires_at<=? OR signin_limit.count<?`,scope,now+60*minute,now,now,now,limit).run();
  return result.meta?.changes===1;
}
export async function verifyTurnstile(req,env,token,action,fetcher=fetch){
  if(!env.TURNSTILE_SECRET||!formActions.has(action)||typeof token!=='string'||!token||
    token.length>2048)return false;
  const host=new URL(req.url).hostname;
  try{
    const response=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),
      signal:AbortSignal.timeout(5_000)
    });
    if(!response.ok)return false;
    const data=await response.json();
    return data.success===true&&data.hostname===host&&data.action===action;
  }catch{return false;}
}

async function start(req,env,data,now,fetcher){
  const email=address(data.email);
  if(!email)return problem('Enter a valid email address.',400);
  if(!await verifyTurnstile(req,env,data.turnstileToken,'signin',fetcher))return problem('Complete the security check again.',400);
  const challenge=random();
  if(!eligible(email,env))return reply({challenge},202);
  const ip=req.headers.get('cf-connecting-ip')||'local';
  const ipScope=await digest(env.BTC_AUTH_SECRET,'ip:'+ip);
  const emailScope=await digest(env.BTC_AUTH_SECRET,'email:'+email);
  if(!await take(env.DB,ipScope,now,20)||!await take(env.DB,emailScope,now,5))
    return problem('Too many requests. Try again in an hour.',429);
  const code=newCode();
  const codeHash=await digest(env.BTC_AUTH_SECRET,challenge+':'+code);
  await env.DB.batch([
    statement(env.DB,'DELETE FROM signin_limit WHERE expires_at<=?',now),
    statement(env.DB,'DELETE FROM signin_code WHERE expires_at<=?',now),
    statement(env.DB,'INSERT INTO signin_code (id,email,code_hash,expires_at) VALUES (?,?,?,?)',
      challenge,email,codeHash,now+10*minute)
  ]);
  try{
    await env.EMAIL.send({from:address(env.BTC_EMAIL_FROM),to:email,
      subject:'BTC/USD Terminal sign-in code',text:'Your sign-in code is '+code+'. It expires in 10 minutes. If you did not request it, ignore this email.'});
  }catch{
    await statement(env.DB,'DELETE FROM signin_code WHERE id=?',challenge).run();
    return problem('Could not send the sign-in code. Try again later.',503);
  }
  return reply({challenge},202);
}
async function finish(env,data,now){
  const {challenge,code}=data;
  if(typeof challenge!=='string'||!/^[a-f0-9]{64}$/.test(challenge)||
    typeof code!=='string'||!/^\d{6}$/.test(code))return problem('Enter the six-digit code.',400);
  const candidate=await digest(env.BTC_AUTH_SECRET,challenge+':'+code);
  const token=random();
  const tokenHash=await hash(token);
  const [,account]=await env.DB.batch([
    statement(env.DB,`UPDATE signin_code SET attempts=attempts+1, used_token=CASE WHEN code_hash=? THEN ? END
      WHERE id=? AND expires_at>? AND attempts<5 AND used_token IS NULL`,candidate,tokenHash,challenge,now),
    statement(env.DB,`INSERT INTO signin_account (id,email,token_hash,expires_at)
      SELECT ?,email,?,? FROM signin_code WHERE id=? AND used_token=? AND expires_at>?
      ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`,
    crypto.randomUUID(),tokenHash,now+sessionSeconds*1000,challenge,tokenHash,now)
  ]);
  if(account.meta?.changes!==1)return problem('The code is incorrect or expired.',401);
  return reply({signedIn:true},200,sessionCookie(token,sessionSeconds));
}

async function loginOwner(req,env,data,now){
  const key=ownerKey(env);
  if(!env.DB||!key)return problem('Set the owner access key in the BTC Worker settings first.',503);
  if(typeof data.key!=='string'||!tokenPattern.test(data.key))return problem('Enter the 64-character owner key.',400);
  const ip=req.headers.get('cf-connecting-ip')||'local';
  const scope=await digest(key,'owner:'+ip);
  if(!await take(env.DB,scope,now,12))return problem('Too many requests. Try again in an hour.',429);
  const keyHash=await hash(key);
  if(!sameHash(keyHash,await hash(data.key)))return problem('Owner key did not match.',401);
  const token=random();
  await statement(env.DB,`INSERT INTO btc_owner_session(singleton,token_hash,key_hash,expires_at) VALUES (1,?,?,?)
    ON CONFLICT(singleton) DO UPDATE SET token_hash=excluded.token_hash,key_hash=excluded.key_hash,expires_at=excluded.expires_at`,
    await hash(token),keyHash,now+ownerSessionSeconds*1000).run();
  await statement(env.DB,'DELETE FROM signin_limit WHERE expires_at<=?',now).run();
  const response=reply({signedIn:true,owner:true},200,sessionCookie(token,ownerSessionSeconds,ownerCookieName));
  response.headers.append('set-cookie',sessionCookie('',0,inviteCookieName));
  response.headers.append('set-cookie',sessionCookie('',0));
  return response;
}

async function loginInvite(req,env,data,now){
  if(!invitesOn(env))return problem('Free access keys are unavailable.',503);
  if(typeof data.key!=='string'||!tokenPattern.test(data.key))return problem('Enter the 64-character access key.',400);
  const ip=req.headers.get('cf-connecting-ip')||'local';
  const scope=await digest(ownerKey(env),'invite:'+ip);
  if(!await take(env.DB,scope,now,30))return problem('Too many requests. Try again in an hour.',429);
  const token=random();
  const ttl=ownerSessionSeconds*1000;
  const result=await statement(env.DB,`UPDATE btc_access_key SET token_hash=?,session_ends=MIN(expires_at,?)
    WHERE access_hash=? AND disabled=0 AND expires_at>?`,await hash(token),now+ttl,await hash(data.key),now).run();
  if(result.meta?.changes!==1)return problem('This access key is invalid, disabled, or expired.',401);
  const response=reply({signedIn:true},200,sessionCookie(token,ownerSessionSeconds,inviteCookieName));
  response.headers.append('set-cookie',sessionCookie('',0,ownerCookieName));
  response.headers.append('set-cookie',sessionCookie('',0));
  return response;
}

async function ownerInvites(req,env,ownerId,now){
  if(!invitesOn(env))return problem('Free access keys are unavailable.',503);
  if(req.method==='GET'){
    const rows=await statement(env.DB,`SELECT user_id,label,created_at,expires_at,disabled
      FROM btc_access_key ORDER BY created_at DESC LIMIT ?`,100).all();
    return reply({keys:rows.results});
  }
  if(req.method!=='POST')return problem('Use GET or POST.',405);
  if(!sameOrigin(req))return problem('Use the form on this site.',403);
  const data=await requestJson(req);
  if(!data)return problem('Invalid form.',400);
  if(data.action==='disable'){
    if(typeof data.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id))return problem('Invalid account.',400);
    const existing=await statement(env.DB,'SELECT user_id FROM btc_access_key WHERE user_id=?',data.id).first();
    if(!existing)return problem('Account not found.',404);
    await env.DB.batch([
      statement(env.DB,'UPDATE btc_access_key SET disabled=1,token_hash=NULL,session_ends=NULL WHERE user_id=?',data.id),
      statement(env.DB,'UPDATE account_access SET revoked=1,manual_until=NULL WHERE user_id=?',data.id),
      statement(env.DB,'INSERT INTO owner_event(id,admin_id,action,object_id,created_at) VALUES(?,?,?,?,?)',
        crypto.randomUUID(),ownerId,'key_disabled',data.id,now)
    ]);
    return reply({disabled:true});
  }
  const label=typeof data.label==='string'?data.label.trim():'';
  if(data.action!=='create'||label.length<2||label.length>64)return problem('Enter a label of 2–64 characters.',400);
  if(!await take(env.DB,'owner-issue',now,30))return problem('Hourly access-key limit reached.',429);
  const key=random(),id=crypto.randomUUID(),expiresAt=now+inviteTerm;
  await env.DB.batch([
    statement(env.DB,'INSERT INTO btc_access_key(user_id,label,access_hash,created_at,expires_at) VALUES(?,?,?,?,?)',
      id,label,await hash(key),now,expiresAt),
    statement(env.DB,'INSERT INTO account_access(user_id,created_at) VALUES(?,?)',id,now),
    statement(env.DB,'INSERT INTO owner_event(id,admin_id,action,object_id,created_at) VALUES(?,?,?,?,?)',
      crypto.randomUUID(),ownerId,'key_created',id,now)
  ]);
  return reply({id,key,expiresAt},201);
}

const sameOrigin=req=>req.headers.get('origin')===new URL(req.url).origin&&
  (!req.headers.has('sec-fetch-site')||req.headers.get('sec-fetch-site')==='same-origin');

export function createCloudflareAuth({fetcher=fetch,clock=Date.now}={}){
  async function viewer(req,env){
    if(!env.DB)return null;
    const adminToken=sessionToken(req,ownerCookieName),key=ownerKey(env);
    const token=sessionToken(req);
    try{
      if(adminToken&&key){
        const admin=await statement(env.DB,`SELECT singleton FROM btc_owner_session
          WHERE singleton=1 AND token_hash=? AND key_hash=? AND expires_at>?`,await hash(adminToken),await hash(key),clock()).first();
        if(admin)return {id:'btc-owner',owner:true};
      }
      const invited=sessionToken(req,inviteCookieName);
      if(invited&&invitesOn(env)){
        const row=await statement(env.DB,`SELECT user_id FROM btc_access_key WHERE token_hash=?
          AND disabled=0 AND expires_at>? AND session_ends>?`,await hash(invited),clock(),clock()).first();
        if(row)return {id:row.user_id,invite:true};
      }
      if(!token||guestsOnly(env))return null;
      const row=await statement(env.DB,'SELECT id,email FROM signin_account WHERE token_hash=? AND expires_at>?',
        await hash(token),clock()).first();
      return row&&eligible(row.email,env)?{id:row.id,email:row.email}:null;
    }catch{return null;}
  }
  return {
    viewer,
    async ownerInvites(req,env,ownerId){
      try{return await ownerInvites(req,env,ownerId,clock());}
      catch{return problem('Access keys are temporarily unavailable.',503);}
    },
    verify:(req,env,token,action)=>verifyTurnstile(req,env,token,action,fetcher),
    async handle(req,env,path){
      if(path==='/api/auth/config'&&req.method==='GET')
        return reply(guestsOnly(env)?{ready:false,guest:true,siteKey:null,ownerReady:Boolean(ownerKey(env)&&env.DB),inviteEnabled:invitesOn(env)}:
          {ready:configured(env),siteKey:env.TURNSTILE_SITEKEY??null,ownerReady:Boolean(ownerKey(env)&&env.DB),inviteEnabled:invitesOn(env)});
      if(!['/api/auth/start','/api/auth/verify','/api/auth/logout','/api/auth/owner','/api/auth/invite'].includes(path))return problem('Not found.',404);
      if(req.method!=='POST')return problem('Use POST.',405);
      if(!sameOrigin(req))
        return problem('Use the form on this site.',403);
      if(['/api/auth/start','/api/auth/verify'].includes(path)&&!configured(env))return problem('Email sign-in is not configured yet.',503);
      try{
        if(path==='/api/auth/logout'){
          const admin=sessionToken(req,ownerCookieName),invited=sessionToken(req,inviteCookieName),token=sessionToken(req);
          if(admin&&env.DB)await statement(env.DB,'DELETE FROM btc_owner_session WHERE singleton=1 AND token_hash=?',await hash(admin)).run();
          if(invited&&env.DB)await statement(env.DB,'UPDATE btc_access_key SET token_hash=NULL,session_ends=NULL WHERE token_hash=?',await hash(invited)).run();
          if(token&&env.DB)await statement(env.DB,'UPDATE signin_account SET token_hash=NULL,expires_at=NULL WHERE token_hash=?',await hash(token)).run();
          const response=reply({signedIn:false},200,sessionCookie('',0));
          response.headers.append('set-cookie',sessionCookie('',0,ownerCookieName));
          response.headers.append('set-cookie',sessionCookie('',0,inviteCookieName));
          return response;
        }
        const data=await requestJson(req);
        if(!data)return problem('Invalid form.',400);
        if(path==='/api/auth/owner')return await loginOwner(req,env,data,clock());
        if(path==='/api/auth/invite')return await loginInvite(req,env,data,clock());
        return path==='/api/auth/start'?await start(req,env,data,clock(),fetcher):await finish(env,data,clock());
      }catch{
        return problem('Sign-in is temporarily unavailable.',503);
      }
    }
  };
}
