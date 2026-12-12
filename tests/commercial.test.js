import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {commercial,formatAccount} from '../src/commercial.js';

const migrate=readFileSync(new URL('../drizzle/0000_commercial_foundation.sql',import.meta.url),'utf8');
const when=1700000000000;
const origin='https://btc.example.test';
const actor=(id='u1',email='reader@example.test')=>({'oai-authenticated-user-id':id,'oai-authenticated-user-email':email});
const request=(path,who=actor(),body)=>{
  const post=body===undefined?{}:{method:'POST',body:JSON.stringify(body)};
  return new Request(origin+path,{...post,headers:{...who,origin,'content-type':'application/json'}});
};
function fixture(){
  const db=new DatabaseSync(':memory:');db.exec(migrate);
  const DB={
    prepare(sql){return {bind(...args){const s=db.prepare(sql);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:{changes:s.run(...args).changes}})};}};},
    async batch(statements){db.exec('BEGIN');try{const results=statements.map(x=>x.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}
  };
  return {DB,OWNER_EMAIL:'owner@example.test'};
}
test('Demo and unvalidated plan status do not imply real prices or payments',async()=>{
  const x=await commercial(request('/api/plans',{}),{});
  const pro=(await x.json()).pro;
  assert.equal(pro.status,'checkout_disabled');
  assert.equal(pro.currency,'USD');
  assert.deepEqual(pro.offerings.map(({amount,days})=>[amount,days]),[[10,30],[27,90],[90,365]]);
  assert.deepEqual(pro.settlement,{asset:'USDT',networks:['TRC20 (Tron)','BEP20 (BNB Smart Chain)'],enabled:false});
});
test('account data needs hosted identity and owner features need owner authorization',async()=>{
  const db=fixture();
  assert.equal((await commercial(request('/api/account',{}),db)).status,401);
  assert.equal((await commercial(request('/api/owner'),db)).status,403);
  const x=await commercial(request('/api/owner',actor('admin','owner@example.test')),db);
  assert.deepEqual(await x.json(),{marketPublic:false,paymentsEnabled:false,accounts:[],tickets:[],events:[]});
});
test('a trailing slash preserves public plans and hard-off checkout responses',async()=>{
  const plans=await commercial(request('/api/plans/',{}),{});
  assert.equal(plans.status,200);
  assert.equal((await plans.json()).pro.status,'checkout_disabled');
  const checkout=await commercial(request('/api/payment/',{}),{BTC_CHECKOUT_HARD_OFF:'true'});
  assert.equal(checkout.status,200);
  assert.deepEqual(await checkout.json(),{mode:'off',enabled:false,settlementEnabled:false,networks:[],orders:[]});
});
test('single 24-hour trial is durable and duplicate requests do not extend it',async()=>{
  const db=fixture(),path='/api/account/trial';
  const start=await (await commercial(request(path,actor(),{confirm:true}),db,when)).json();
  const next=await (await commercial(request(path,actor(),{confirm:true}),db,when+3600000)).json();
  assert.equal(start.state,'trial');
  assert.equal(start.expiresAt,when+86400000);
  assert.deepEqual(next,start);
  const expired=await (await commercial(request(path,actor(),{confirm:true}),db,when+86400000)).json();
  assert.equal(expired.state,'expired');
  assert.equal(expired.canStart,false);
});
test('support only returns the signed-in customer’s own summaries',async()=>{
  const env=fixture();
  const first=await commercial(request('/api/support',actor(),{subject:'Chart view',body:'The replay needs some help.'}),env,when);
  assert.equal(first.status,201);
  const u1=await (await commercial(request('/api/support'),env,when)).json();
  assert.equal(u1.tickets[0].subject,'Chart view');
  const u2=await (await commercial(request('/api/support',actor('u2')),env,when)).json();
  assert.equal(u2.tickets.length,0);
});
test('owner grant, revoke, audit and export do not change another account',async()=>{
  const env=fixture(), owner=actor('owner','owner@example.test');
  for(const id of ['u1','u2'])await commercial(request('/api/account/trial',actor(id),{confirm:true}),env,when);
  const gov=async action=>(await (await commercial(request('/api/owner/access',owner,
    {id:'u1',action,...(action==='grant'?{days:30}:{})}),env,when)).json());
  assert.equal((await gov('grant')).state,'granted');
  assert.equal((await gov('revoke')).state,'revoked');
  assert.equal((await (await commercial(request('/api/account',actor('u2')),env,when)).json()).state,'trial');
  const ownerData=await (await commercial(request('/api/owner',owner),env,when)).json();
  assert.equal(ownerData.events.length,2);
  assert.match(await (await commercial(request('/api/owner/export.csv',owner),env,when)).text(),/"u1"/);
  assert.equal(formatAccount(null,when).state,'demo');
});
test('ticket validation, rate limit, and owner closure',async()=>{
  const env=fixture(), owner=actor('owner','owner@example.test');let id;
  assert.equal((await commercial(request('/api/support',actor(),{subject:'a',body:'short'}),env,when)).status,400);
  for(let i=0;i<5;i++){
    const r=await commercial(request('/api/support',actor(),{subject:'Chart issue',body:'Testing private support.'}),env,when+i);
    assert.equal(r.status,201);id=(await r.json()).id;
  }
  assert.equal((await commercial(request('/api/support',actor(),{subject:'Extra issue',body:'Testing private support.'}),env,when+60)).status,429);
  const close=await commercial(request('/api/owner/ticket',owner,{id,status:'closed'}),env,when+100);
  assert.equal((await close.json()).status,'closed');
});

test('market journal scope is opaque, stable per account and distinct between members',async()=>{
  const env=fixture();
  const scope=async id=>(await (await commercial(request('/api/account',actor(id)),env)).json()).journalScope;
  const a=await scope('memberA');
  assert.match(a,/^[a-f0-9]{64}$/);
  assert.equal(a,await scope('memberA'));
  assert.notEqual(a,await scope('memberB'));
});

test('owner cursor handles timestamp ties, filtered tickets, older events and a complete 5001-row export',async()=>{
  const env=fixture(),owner=actor('admin','owner@example.test');
  const get=async path=>(await commercial(request('/api/owner?'+path,owner),env)).json();
  const seed=(count,sql)=>env.DB.prepare('WITH RECURSIVE series(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM series WHERE n < ?) '+sql).bind(count).run();
  seed(5001,"INSERT INTO account_access(user_id,created_at) SELECT printf('user%05d',n),100 FROM series");
  seed(101,"INSERT INTO support_ticket(id,user_id,subject,body,created_at,status) SELECT printf('t%03d',n),'u','hi','body',100,CASE WHEN n=1 THEN 'open' ELSE 'closed' END FROM series");
  seed(31,"INSERT INTO owner_event SELECT printf('e%03d',n),'admin','grant','u',100 FROM series");
  const first=await get('dashboard=1');
  assert.deepEqual(first.totals,{accounts:5001,open:1});
  for(const [list,id] of [['tickets','t001'],['events','e001'],['accounts','user04901']]){
    const page=await get(new URLSearchParams({list,...first.next[list]}));
    assert.equal(page.rows[0].id??page.rows[0].user_id,id);
    if(list!=='accounts')assert.equal(page.next,null);
  }
  assert.equal((await get('list=tickets&open=1')).rows[0].id,'t001');
  assert.equal((await get('list=accounts&search=USER00001')).rows.length,1);
  for(const path of ['/api/owner?list=tickets','/api/owner/export.csv'])
    assert.equal((await commercial(request(path),env)).status,403);
  const csv=await commercial(request('/api/owner/export.csv',owner),env);
  assert.equal(csv.headers.get('x-total-rows'),'5001');
  const lines=(await csv.text()).split('\r\n');
  assert.equal(lines.length,5002);
  assert.equal(new Set(lines.slice(1)).size,5001);
  assert.match(lines.at(-1),/^"user00001"/);
});
