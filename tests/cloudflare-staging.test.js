import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createCloudflareAuth} from '../src/cloudflare-auth.js';
import {createCloudflareWorker} from '../src/cloudflare-worker.js';
import {archiveMarket} from '../src/market-history.js';

const origin='https://btc.example.test';
const owner='admin@example.test';
const member='member@example.test';
const now=1_800_000_000_000;
const initialHeaders={'content-type':'application/json',origin};
const migrations=new URL('../drizzle/',import.meta.url);

function fixture(){
  const sqlite=new DatabaseSync(':memory:');
  for(const file of readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort())
    sqlite.exec(readFileSync(new URL(file,migrations),'utf8'));
  const sent=[];
  const challenges=new Map();
  let time=now;
  const auth=createCloudflareAuth({clock:()=>time,fetcher:async(url,{body})=>{
    assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const token=body.get('response');
    const challenge=challenges.get(token);
    challenges.delete(token);
    return Response.json(challenge??{success:false});
  }});
  const worker=createCloudflareWorker(auth);
  const env={
    DB:{
      prepare(sql){return {bind(...args){const statement=sqlite.prepare(sql);return {
        first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>({meta:{changes:statement.run(...args).changes}})
      };}};},
      async batch(statements){
        sqlite.exec('BEGIN');
        try{const results=statements.map(statement=>statement.run());sqlite.exec('COMMIT');return results;}
        catch(error){sqlite.exec('ROLLBACK');throw error;}
      }
    },
    BTC_PUBLISH_ACCOUNT_FEATURES:'true',
    EMAIL:{send:async message=>sent.push(message)},
    OWNER_EMAIL:owner,BTC_EMAIL_FROM:'notify@example.test',BTC_SIGNIN_EMAILS:member,
    BTC_AUTH_SECRET:crypto.randomUUID(),TURNSTILE_SITEKEY:'fixture-site-key',TURNSTILE_SECRET:'fixture-secret',
    ASSETS:{fetch:async req=>new Response(new URL(req.url).pathname)}
  };
  function request(path,body,headers={}){
    return worker.fetch(new Request(origin+path,body===undefined?{headers}:{method:'POST',headers:{...initialHeaders,...headers},body:JSON.stringify(body)}),env);
  }
  function token(action,hostname='btc.example.test'){
    const value=crypto.randomUUID();
    challenges.set(value,{success:true,action,hostname});
    return value;
  }
  async function issue(email){
    const start=await request('/api/auth/start',{email,turnstileToken:token('signin')});
    assert.equal(start.status,202);
    const {challenge}=await start.json();
    const code=sent.at(-1)?.text.match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    return {challenge,code};
  }
  async function signIn(email){
    const input=await issue(email);
    const res=await request('/api/auth/verify',input);
    assert.equal(res.status,200);
    const cookie=res.headers.get('set-cookie');
    assert.match(cookie,/^__Host-btc-session=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Lax;/);
    return {cookie:cookie.split(';')[0]};
  }
  return {env,sent,request,token,issue,signIn,advance:mt=>{time+=mt;}};
}

test('Cloudflare serves its public pages and requires its own session for protected pages',async()=>{
  const f=fixture();
  for(const path of ['/','/terminal','/demo','/login','/help','/plans','/pay']){
    const response=await f.request(path);
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('x-btc-public-market'),null);
    assert.match(response.headers.get('content-security-policy'),/frame-src https:\/\/challenges\.cloudflare\.com/);
  }
  assert.equal(await (await f.request('/login')).text(),'/signin.html');
  const admin=await f.request('/admin');
  assert.equal(admin.status,302);
  assert.equal(admin.headers.get('location'),origin+'/login?return_to=%2Fadmin');
  assert.equal((await f.request('/api/owner')).status,401);
  assert.equal((await f.request('/owner.html')).status,302);
  assert.equal((await f.request('/research.html')).status,302);
  assert.equal((await f.request('/missing.html')).status,404);
  assert.equal((await f.request('/api/account',undefined,{
    'oai-authenticated-user-id':'sites-fixture-user','oai-authenticated-user-email':owner
  })).status,401);
});

test('email sign-in validates request origin, Turnstile hostname and action, and invite eligibility',async()=>{
  const f=fixture();
  const data={email:owner,turnstileToken:f.token('signin')};
  assert.equal((await f.request('/api/auth/start',data,{origin:'https://other.example.test'})).status,403);
  assert.equal((await f.request('/api/auth/start',{email:owner,turnstileToken:f.token('support')})).status,400);
  assert.equal((await f.request('/api/auth/start',{email:owner,turnstileToken:f.token('signin','other.example.test')})).status,400);
  const uninvited=await f.request('/api/auth/start',{email:'guest@example.test',turnstileToken:f.token('signin')});
  assert.equal(uninvited.status,202);
  assert.equal(f.sent.length,0);
  delete f.env.TURNSTILE_SECRET;
  assert.equal((await (await f.request('/api/auth/config')).json()).ready,false);
  assert.equal((await f.request('/api/auth/start',data)).status,503);
});

test('codes expire, can be used once and have bounded attempts',async()=>{
  const f=fixture();
  const expired=await f.issue(owner);
  f.advance(10*60_000);
  assert.equal((await f.request('/api/auth/verify',expired)).status,401);
  const limited=await f.issue(owner);
  const wrong=limited.code==='123456'?'123457':'123456';
  for(let attempt=0;attempt<5;attempt++)
    assert.equal((await f.request('/api/auth/verify',{...limited,code:wrong})).status,401);
  assert.equal((await f.request('/api/auth/verify',limited)).status,401);
  const valid=await f.issue(owner);
  const results=await Promise.all([f.request('/api/auth/verify',valid),f.request('/api/auth/verify',valid)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
});

test('approved owner and member flows use verified sessions, enforce one device, and protect trial and support',async()=>{
  const f=fixture();
  const original=await f.signIn(member);
  const active=await f.signIn(member);
  assert.equal((await f.request('/api/account',undefined,original)).status,401);
  assert.equal((await f.request('/api/owner',undefined,active)).status,403);
  assert.equal((await f.request('/api/account/trial',{confirm:true},active)).status,400);
  const trial=await f.request('/api/account/trial',{confirm:true,turnstileToken:f.token('trial')},active);
  assert.equal((await trial.json()).state,'trial');
  const ticket={subject:'Chart question',body:'How do I import a recording?'};
  assert.equal((await f.request('/api/support',ticket,active)).status,400);
  assert.equal((await f.request('/api/support',{...ticket,turnstileToken:f.token('support')},active)).status,201);
  const admin=await f.signIn(owner);
  const inbox=await (await f.request('/api/owner',undefined,admin)).json();
  assert.equal(inbox.accounts.length,1);
  assert.equal(inbox.tickets[0].subject,ticket.subject);
  assert.equal((await f.request('/admin',undefined,admin)).status,200);
  assert.equal((await f.request('/api/auth/logout',{},active)).status,200);
  assert.equal((await f.request('/api/account',undefined,active)).status,401);
  f.advance(30*24*60*60_000);
  assert.equal((await f.request('/api/owner',undefined,admin)).status,401);
});

test('Cloudflare staging keeps checkout and settlement off even when opt-in flags conflict',async()=>{
  const f=fixture();
  Object.assign(f.env,{
    ENABLE_BTC_CHECKOUT:'true',BTC_CHECKOUT_VERIFIED:'true',BTC_ALLOW_EXISTING_SETTLEMENT:'true',
    ENABLE_KRAKEN_PREVIEW:'true',BTC_COMMERCIAL_DATA_CLEARED:'true',BTC_PUBLIC_KRAKEN_FEED:'true'
  });
  assert.deepEqual(await (await f.request('/api/payment')).json(),
    {mode:'off',enabled:false,settlementEnabled:false,networks:[],orders:[]});
  assert.equal((await f.request('/api/payment/order',{})).status,403);
  assert.equal((await f.request('/api/payment/verify',{})).status,403);
  assert.equal((await (await f.request('/api/config')).json()).liveEnabled,false);
});

test('guest mode closes account routes without relying on mail or Turnstile settings',async()=>{
  const f=fixture();
  const session=await f.signIn(owner);
  f.env.BTC_GUEST_PREVIEW='true';
  const auth=await (await f.request('/api/auth/config')).json();
  assert.deepEqual(auth,{ready:false,guest:true,siteKey:null,ownerReady:false,inviteEnabled:false});
  assert.equal((await f.request('/api/auth/start',{email:owner,turnstileToken:f.token('signin')})).status,503);
  assert.equal(f.sent.length,1);
  assert.equal((await f.request('/api/owner',undefined,session)).status,401);
  assert.equal((await f.request('/api/account/trial',{confirm:true},session)).status,401);
  assert.equal((await f.request('/demo')).status,200);
});

test('the free Worker preview can enable market data without enabling accounts or checkout',async()=>{
  const f=fixture();
  Object.assign(f.env,{BTC_GUEST_PREVIEW:'true',ENABLE_KRAKEN_PREVIEW:'true',BTC_FREE_KRAKEN_PREVIEW:'true'});
  assert.equal((await (await f.request('/api/config')).json()).liveEnabled,true);
  assert.equal((await f.request('/terminal?tf=1m')).headers.get('x-btc-public-market'),'true');
  assert.equal((await f.request('/account')).headers.get('x-btc-public-market'),null);
  assert.equal((await (await f.request('/api/plans')).json()).marketData,'public');
  assert.equal((await f.request('/api/account')).status,401);
  assert.equal((await (await f.request('/api/payment')).json()).mode,'off');
});

test('a Free Worker owner can sign in without email, rotate the key, and access only owner routes',async()=>{
  const f=fixture();
  f.env.BTC_GUEST_PREVIEW='true';
  delete f.env.EMAIL;
  delete f.env.TURNSTILE_SECRET;
  const secret=()=>crypto.randomUUID().replaceAll('-','').repeat(2);
  const key=f.env.BTC_OWNER_KEY=secret();
  assert.equal((await (await f.request('/api/auth/config')).json()).ownerReady,true);
  assert.equal((await f.request('/api/auth/owner',{key:secret()})).status,401);
  const signIn=async credential=>{
    const response=await f.request('/api/auth/owner',{key:credential});
    assert.equal(response.status,200);
    assert.match(response.headers.get('set-cookie'),/^__Host-btc-owner=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Lax;/);
    return {cookie:response.headers.get('set-cookie').split(';')[0]};
  };
  const first=await signIn(key);
  assert.equal((await f.request('/admin',undefined,first)).status,200);
  assert.equal((await f.request('/research',undefined,first)).status,200);
  assert.equal((await f.request('/api/owner/export.csv',undefined,first)).status,200);
  assert.equal((await f.request('/api/owner/history',undefined,first)).status,200);
  assert.equal((await f.request('/api/owner/payment-wallets',undefined,first)).status,403);
  const second=await signIn(key);
  assert.equal((await f.request('/api/owner',undefined,first)).status,401);
  f.env.BTC_OWNER_KEY=secret();
  assert.equal((await f.request('/api/owner',undefined,second)).status,401);
  const third=await signIn(f.env.BTC_OWNER_KEY);
  assert.equal((await f.request('/api/auth/logout',{},third)).status,200);
  assert.equal((await f.request('/api/owner',undefined,third)).status,401);
  assert.equal(f.sent.length,0);
});

test('the scheduled Kraken archive preserves closed candles and supports private CSV export',async()=>{
  const f=fixture();
  const scheduled=Math.floor(now/(5*60_000*7))*5*60_000*7;
  const start=scheduled/1000-120;
  const candle={time:start,open:100,high:103,low:99,close:102,volume:0.125,final:true};
  const other={...candle,time:start+60,final:false};
  const load=async frame=>{assert.equal(frame,'1m');return [candle,other];};
  assert.deepEqual(await archiveMarket(f.env.DB,scheduled,{load}),{frame:'1m',written:1});
  assert.deepEqual(await archiveMarket(f.env.DB,scheduled,{load}),{frame:'1m',written:0});
  assert.deepEqual(await archiveMarket(f.env.DB,scheduled,{load:async(_,opts)=>{
    assert.equal(opts.since,start-120);
    return [{...candle,volume:0.5}];
  }}),{frame:'1m',written:1});
  assert.equal((await f.request('/api/owner/history.csv?frame=1m')).status,401);
  const ownerSession=await f.signIn(owner);
  const csv=await f.request('/api/owner/history.csv?frame=1m',undefined,ownerSession);
  assert.equal(await csv.text(),`time,open,high,low,close,volume\n${start},100,103,99,102,0.5`);
});

test('owner-issued free keys enable regular accounts without email or payments, and can be disabled',async()=>{
  const f=fixture();
  delete f.env.EMAIL;
  delete f.env.TURNSTILE_SECRET;
  const ownerKey=crypto.randomUUID().replaceAll('-','').repeat(2);
  Object.assign(f.env,{BTC_GUEST_PREVIEW:'true',BTC_FREE_INVITES:'true',BTC_OWNER_KEY:ownerKey});
  const session=response=>({cookie:response.headers.get('set-cookie').split(';')[0]});
  const ownerSession=session(await f.request('/api/auth/owner',{key:ownerKey}));
  const path='/api/owner/invites';
  assert.equal((await f.request(path,{action:'create',label:'Tester'},{})).status,401);
  assert.equal((await f.request(path,{action:'create',label:'Tester'},{...ownerSession,origin:'https://other.example.test'})).status,403);
  const created=await f.request(path,{action:'create',label:'Test reader'},ownerSession);
  assert.equal(created.status,201);
  const {key,id}=await created.json();
  assert.match(key,/^[a-f0-9]{64}$/);
  const list=(await (await f.request(path,undefined,ownerSession)).json()).keys;
  assert.equal(list[0].label,'Test reader');
  assert.equal(list[0].user_id,id);
  assert.equal('access_hash' in list[0],false);
  const before=session(await f.request('/api/auth/invite',{key}));
  const tester=session(await f.request('/api/auth/invite',{key}));
  assert.equal((await f.request('/api/account',undefined,before)).status,401);
  assert.equal((await f.request(path,undefined,tester)).status,403);
  const trial=await f.request('/api/account/trial',{confirm:true},tester);
  assert.equal((await trial.json()).state,'trial');
  const ticket={subject:'Replay question',body:'How can I import a recording?'};
  assert.equal((await f.request('/api/support',ticket,tester)).status,201);
  assert.equal((await (await f.request('/api/owner',undefined,ownerSession)).json()).tickets[0].subject,ticket.subject);
  assert.equal((await f.request(path,{action:'disable',id},ownerSession)).status,200);
  assert.equal((await f.request('/api/account',undefined,tester)).status,401);
  assert.equal((await f.request('/api/auth/invite',{key})).status,401);
  assert.equal((await (await f.request('/api/payment')).json()).mode,'off');
  assert.equal(f.sent.length,0);
});

test('the free public release unpublishes account features and restores them from a runtime variable',async()=>{
  const f=fixture();
  Object.assign(f.env,{BTC_GUEST_PREVIEW:'true',ENABLE_KRAKEN_PREVIEW:'true',BTC_FREE_KRAKEN_PREVIEW:'true'});
  delete f.env.BTC_PUBLISH_ACCOUNT_FEATURES;

  for(const path of ['/help','/support/','/support.html','/login?return_to=/admin','/signin.html',
    '/signin-with-chatgpt','/account.html','/trial','/plans','/pay','/checkout.html','/admin','/research.html']){
    const response=await f.request(path);
    assert.equal(response.status,404,path);
    assert.equal(response.headers.get('cache-control'),'no-store');
  }
  for(const path of ['/api/account','/api/auth/config','/api/owner/invites','/api/plans','/api/payment'])
    assert.equal((await f.request(path)).status,404,path);
  for(const path of ['/api/auth/owner','/api/support','/api/payment/order'])
    assert.equal((await f.request(path,{})).status,404,path);

  for(const path of ['/','/terminal','/demo','/guide','/legal'])
    assert.equal((await f.request(path)).status,200,path);
  assert.equal((await (await f.request('/api/config')).json()).liveEnabled,true);
  assert.doesNotMatch(await (await f.request('/sitemap.xml')).text(),/\/help</);

  f.env.BTC_PUBLISH_ACCOUNT_FEATURES='true';
  for(const path of ['/login','/help','/support','/plans','/account','/trial','/pay'])
    assert.equal((await f.request(path)).status,200,path);
  assert.equal((await f.request('/admin')).status,302);
  assert.equal((await (await f.request('/api/payment')).json()).mode,'off');
  assert.match(await (await f.request('/sitemap.xml')).text(),/\/help</);
});
