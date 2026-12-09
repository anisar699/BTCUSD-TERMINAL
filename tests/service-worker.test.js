import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../cloudflare/sw.js',import.meta.url),'utf8');
const origin='https://btc.example.test';
const path='/api/market?frame=15m';
const bar={time:1796814000,open:50000,high:50100,low:49900,close:50020,volume:3,final:true};

function serviceWorker({storage=true,unavailablePage}={}){
  const callbacks=new Map(),entries=new Map();
  let network;
  const cache={
    match:async key=>entries.get(key)?.clone(),
    put:async (key,value)=>entries.set(key,value),
    delete:async key=>entries.delete(key),
    add:async key=>{
      if(key===unavailablePage)throw Error('Page unavailable');
      entries.set(key,new Response('Page'));
    },
    async addAll(keys){await Promise.all(keys.map(key=>this.add(key)));}
  };
  runInNewContext(source,{URL,Response,Date,self:{location:{origin},skipWaiting(){},addEventListener:(name,fn)=>callbacks.set(name,fn)},
    fetch:()=>network(),caches:{open:async()=>{if(!storage)throw Error('Storage unavailable');return cache;}}});
  return {entries,install(){
    let ready;
    callbacks.get('install')({waitUntil:value=>{ready=value;}});
    return ready;
  },request(callback){
    network=callback;
    let result;
    callbacks.get('fetch')({request:new Request(origin+path),respondWith:value=>{result=value;}});
    return result;
  }};
}

const publicSnapshot=({checkedAt=Date.now(),bars=[bar,{...bar,final:false}]}={})=>Response.json({checkedAt,bars},
  {headers:{'x-btc-public-market':'true'}});

test('public Kraken snapshots fall back to saved closed bars on HTTP failures or network loss',async()=>{
  const worker=serviceWorker();
  assert.equal((await worker.request(publicSnapshot)).status,200);
  const outage=await worker.request(()=>new Response('Upstream unavailable',{status:502}));
  const saved=await outage.json();
  assert.equal(saved.offlineSaved,true);
  assert.deepEqual(saved.bars,[bar]);
  const offline=await worker.request(()=>{throw Error('Offline');});
  assert.deepEqual(await offline.json(),saved);
});

test('permission responses clear saved public data and never serve it as fallback',async()=>{
  const worker=serviceWorker();
  await worker.request(publicSnapshot);
  const denied=await worker.request(()=>new Response('Denied',{status:403}));
  assert.equal(denied.status,403);
  assert.equal(worker.entries.has(path),false);
  assert.equal((await worker.request(()=>new Response(null,{status:502}))).status,502);
});

test('expired cache and blocked storage leave the network response intact',async()=>{
  const worker=serviceWorker();
  await worker.request(()=>publicSnapshot({checkedAt:Date.now()-49*3600_000}));
  assert.equal((await worker.request(()=>new Response(null,{status:502}))).status,502);
  const blocked=serviceWorker({storage:false});
  assert.equal((await (await blocked.request(publicSnapshot)).json()).bars.length,2);
});

test('an unavailable Guide does not block installation of offline Market support',async()=>{
  const worker=serviceWorker({unavailablePage:'/guide'});
  await worker.install();
  assert.ok(worker.entries.has('/demo'));
  assert.ok(worker.entries.has('/home.css'));
  assert.ok(!worker.entries.has('/guide'));
});
