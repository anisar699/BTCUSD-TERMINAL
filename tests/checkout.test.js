import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {commercial} from '../src/commercial.js';
import {checkTransfer,nets,normalizeAddress} from '../src/payment-chain.js';

const domain='https://btc.example.test', t=1_795_000_000_000, day=86_400_000;
const owner={id:'owner',email:'owner@example.test'},a={id:'customer_a',email:'a@example.test'},b={id:'customer_b',email:'b@example.test'};
const wallet='0x'+'91'.repeat(20), hash='53'.repeat(32), secondHash='89'.repeat(32);
const token=nets.bep20.contract;
const k='ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
function fixture(){
  const db=new DatabaseSync(':memory:');
  for(const name of ['0000_commercial_foundation','0001_btc_checkout','0002_one_device'])db.exec(readFileSync(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8'));
  const env={OWNER_EMAIL:owner.email,DB:{
    prepare(sql){return {bind(...v){const s=db.prepare(sql);return {first:()=>s.get(...v),all:()=>({results:s.all(...v)}),run:()=>({meta:{changes:s.run(...v).changes}})};}};},
    async batch(statements){db.exec('BEGIN');try{const out=statements.map(x=>x.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}
  }};
  const call=async(path,user,body,now=t,readPayment)=>{
    const req=new Request(domain+path,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),
      headers:{'oai-authenticated-user-id':user.id,'oai-authenticated-user-email':user.email,origin:domain,'content-type':'application/json'}});
    const res=await commercial(req,env,now,readPayment);return {code:res.status,...await res.json()};
  };
  return {env,db,call};
}
async function configure(f){
  const x=await f.call('/api/owner/payment-wallets',owner,{network:'bep20',address:wallet,confirmSeparate:true});
  assert.equal(x.code,200);
}
const activate=f=>Object.assign(f.env,{ENABLE_BTC_CHECKOUT:'true',BTC_COMMERCIAL_DATA_CLEARED:'true',ENABLE_KRAKEN_PREVIEW:'true',BTC_CHECKOUT_VERIFIED:'true'});
const selected={network:'bep20',plan:'monthly',confirm:true};
const receipt=(to=wallet,contract=token,units=10000001n*10n**12n)=>({address:contract,topics:['0x'+k,'0x'+'0'.repeat(64),'0x'+'0'.repeat(24)+to.slice(2)],data:'0x'+units.toString(16).padStart(64,'0')});
function snapshot(log=receipt()){
 const h='0x'+'ab'.repeat(32);
 return {chainId:'0x38',finalized:{number:'0x200'},block:{number:'0x100',hash:h,timestamp:'0x'+(t/1000+60).toString(16)},
   receipt:{blockNumber:'0x100',blockHash:h,transactionHash:'0x'+hash,status:'0x1',logs:[log]}};
}

test('wallet settings are owner-only and saving does not enable checkout or disclose the address to customers',async()=>{
 const f=fixture();
 assert.equal((await f.call('/api/owner/payment-wallets',a,{network:'bep20',address:wallet,confirmSeparate:true})).code,403);
 assert.equal((await f.call('/api/owner/payment-wallets',owner,{network:'bep20',address:wallet})).code,400);
 await configure(f);
 assert.equal((await f.call('/api/payment/order',a,selected)).code,403);
 const view=await f.call('/api/payment',a);
 assert.deepEqual(view,{code:200,mode:'off',enabled:false,settlementEnabled:false,networks:[],orders:[]});
 assert.ok(!JSON.stringify(view).includes(wallet));
});

test('confirmed KYC-independent address formats are canonical and invalid checksums fail',async()=>{
 const x=await normalizeAddress('trc20',nets.trc20.contract);
 assert.equal(x.key,'a614f803b6fd780986a42c78ec9c7f77e6ded13c');
 assert.equal(await normalizeAddress('trc20',nets.trc20.contract.slice(0,-1)+'1'),null);
 assert.equal((await normalizeAddress('bep20',wallet)).key,wallet.slice(2));
 assert.equal(await normalizeAddress('bep20','0x'+'0'.repeat(40)),null);
});

test('open orders are reused and unique amounts are not recycled after expiry',async()=>{
 const f=fixture();await configure(f);activate(f);
 const first=await f.call('/api/payment/order',a,selected);
 assert.equal(first.code,201);assert.equal(first.order.amount,'10.000001');
 const duplicate=await f.call('/api/payment/order',a,selected);
 assert.equal(duplicate.order.id,first.order.id);
 assert.equal(duplicate.reused,true);
 const later=await f.call('/api/payment/order',b,selected,t+3_600_001);
 assert.equal(later.order.amount,'10.000002');assert.notEqual(later.order.id,first.order.id);
 const pause=await f.call('/api/owner/payment-wallets',owner,{network:'bep20',address:wallet,confirmSeparate:true});
 assert.equal(pause.code,409);
});

test('validated BSC payment needs canonical block, finalized height, exact token, address and amount',()=>{
 const o={network:'bep20',created_at:t,expires_at:t+3_600_000,address_key:wallet.slice(2),amount_micros:10000001};
 const s=snapshot();
 assert.equal(checkTransfer(o,s,hash).state,'verified');
 assert.equal(checkTransfer(o,{...s,chainId:'0x1'},hash).state,'unavailable');
 assert.equal(checkTransfer(o,{...s,finalized:{number:'0xfe'}},hash).state,'pending');
 assert.equal(checkTransfer(o,{...s,block:{...s.block,hash:'0xdead'}},hash).state,'pending');
 assert.equal(checkTransfer(o,snapshot(receipt(wallet,token,1n)),hash).state,'mismatch');
 assert.equal(checkTransfer(o,snapshot(receipt('0x'+'22'.repeat(20))),hash).state,'mismatch');
 assert.equal(checkTransfer(o,snapshot(receipt(wallet,'0x'+'33'.repeat(20))),hash).state,'mismatch');
 assert.equal(checkTransfer({...o,created_at:t+60_001},s,hash).state,'mismatch');
});
test('confirmed Tron receipt uses 6 decimals and the expected recipient',async()=>{
 const walletKey='34'.repeat(20), tronToken=(await normalizeAddress('trc20',nets.trc20.contract)).key;
 const log={address:tronToken,topics:[k,'0'.repeat(64),'0'.repeat(24)+walletKey],data:(10000001).toString(16).padStart(64,'0')};
 const o={network:'trc20',created_at:t,expires_at:t+3_600_000,address_key:walletKey,amount_micros:10000001};
 const known={id:hash,receipt:{result:'SUCCESS'},blockTimeStamp:t+60_000,log:[log]};
 assert.equal(checkTransfer(o,{known},hash).state,'verified');
 assert.equal(checkTransfer(o,{known:{...known,receipt:{result:'REVERT'}}},hash).state,'mismatch');
 assert.equal(checkTransfer(o,{known:{}},hash).state,'pending');
});
test('same receipt cannot extend two orders and retry does not extend an already credited order',async()=>{
 const f=fixture();await configure(f);activate(f);
 const trial=await f.call('/api/account/trial',a,{confirm:true});
 const x=await f.call('/api/payment/order',a,selected), y=await f.call('/api/payment/order',b,selected);
 const fake=async()=>({state:'verified',time:t+60_000});
 assert.equal((await f.call('/api/payment/verify',b,{id:x.order.id,hash},t+60_000,fake)).code,404);
 assert.equal((await f.call('/api/payment/verify',a,{id:x.order.id,hash},t+60_000,fake)).status,'paid');
 assert.equal((await f.call('/api/payment/verify',a,{id:x.order.id,hash},t+70_000,fake)).status,'paid');
 const access=await f.call('/api/account',a,undefined,t+80_000);
 assert.equal(access.expiresAt,trial.expiresAt+30*day);
 assert.equal((await f.call('/api/payment/verify',b,{id:y.order.id,hash},t+80_000,fake)).code,409);
 assert.equal((await f.call('/api/account',b,undefined,t+85_000)).state,'demo');
 const good=await f.call('/api/payment/verify',b,{id:y.order.id,hash:secondHash},t+100_000,fake);
 assert.equal(good.status,'paid');
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM payment_receipt').get().n,2);
});
test('provider failures and mismatches leave account and paid state unchanged',async()=>{
 const f=fixture();await configure(f);activate(f);
 const x=await f.call('/api/payment/order',a,selected);
 const first=await f.call('/api/payment/verify',a,{id:x.order.id,hash},t+60_000,async()=>({state:'mismatch'}));
 assert.equal(first.code,422);
 const next=await f.call('/api/payment/verify',a,{id:x.order.id,hash},t+75_000,async()=>{throw new Error('test outage');});
 assert.equal(next.code,503);
 assert.equal((await f.call('/api/account',a,undefined,t+80_000)).state,'demo');
});

test('one-device state can switch only explicitly and rejects the previous cookie after the switch',async()=>{
 const f=fixture();
 const req=(cookie,body)=>new Request(domain+'/api/account/device',{...(body?{method:'POST',body:JSON.stringify(body)}:{}),
   headers:{'oai-authenticated-user-id':a.id,'oai-authenticated-user-email':a.email,origin:domain,'content-type':'application/json',...(cookie?{cookie}:{})}});
 const first=await commercial(req(null,{confirm:true}),f.env,t);
 const c1=first.headers.get('set-cookie').split(';')[0];
 assert.match(first.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);
 assert.equal((await (await commercial(req(c1),f.env,t+1)).json()).active,true);
 assert.equal((await commercial(req(null,{confirm:true}),f.env,t+2)).status,409);
 const next=await commercial(req(null,{confirm:true,replace:true}),f.env,t+3);
 const c2=next.headers.get('set-cookie').split(';')[0];
 assert.equal((await (await commercial(req(c1),f.env,t+4)).json()).active,false);
 assert.equal((await (await commercial(req(c2),f.env,t+4)).json()).active,true);
});
test('checkout with device enforcement needs an activated browser',async()=>{
 const f=fixture();f.env.BTC_SINGLE_DEVICE='true';await configure(f);activate(f);
 const noDevice=await f.call('/api/payment/order',a,selected);
 assert.equal(noDevice.code,409);
 assert.match(noDevice.error,/Activate this browser/);
});

test('market access waits for licensing and active access',async()=>{
 const {marketAllowed}=await import('../src/commercial.js');
 const f=fixture(),req=new Request(domain+'/api/market?frame=1h',{headers:{'oai-authenticated-user-id':a.id,'oai-authenticated-user-email':a.email}});
 await f.call('/api/account/trial',a,{confirm:true});
 assert.equal(await marketAllowed(req,f.env,t),false);
 activate(f);
 assert.equal(await marketAllowed(req,f.env,t+1),true);
 assert.equal(await marketAllowed(req,f.env,t+day+1),false);
 f.env.BTC_SINGLE_DEVICE='true';
 assert.equal(await marketAllowed(req,f.env,t+1),false);
});

test('R4 hard-off hides even an open order and forbids settlement without mutating it',async()=>{
 const f=fixture();await configure(f);activate(f);
 const created=await f.call('/api/payment/order',a,selected);
 f.env.BTC_CHECKOUT_HARD_OFF='true';f.env.BTC_ALLOW_EXISTING_SETTLEMENT='true';
 const state=await f.call('/api/payment',a);
 assert.deepEqual(state,{code:200,mode:'off',enabled:false,settlementEnabled:false,networks:[],orders:[]});
 assert.equal((await f.call('/api/payment/order',a,selected)).code,403);
 assert.equal((await f.call('/api/payment/verify',a,{id:created.order.id,hash},t+60000,()=>assert.fail('Provider must not be called'))).code,403);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM payment_receipt').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM payment_order').get().n,1);
 delete f.env.BTC_CHECKOUT_HARD_OFF;delete f.env.ENABLE_BTC_CHECKOUT;
 const paused=await f.call('/api/payment',a);
 assert.equal(paused.mode,'settlement');assert.equal(paused.orders.length,1);assert.equal(paused.orders[0].address,undefined);
});
