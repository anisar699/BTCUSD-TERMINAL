import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TradeHub} from '../src/trade-hub.js';
import {createCloudflareWorker} from '../src/cloudflare-worker.js';

class Socket extends EventTarget {
  sent=[];
  accept(){}
  send(data){this.sent.push(JSON.parse(data));}
  close(){this.closed=true;this.dispatchEvent(new Event('close'));}
  emit(data){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));}
}
const turn=()=>new Promise(r=>setImmediate(r));

test('one Kraken subscription fans out fresh, unique BTC/USD trades and shuts down when idle',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:1800000000000});
  const upstream=new Socket(),a=new Socket(),b=new Socket(),hub=new TradeHub();
  hub.poll=async()=>{};
  const calls=t.mock.method(globalThis,'fetch',async()=>({status:101,webSocket:upstream}));
  hub.join(a);hub.join(b);await turn();
  assert.equal(calls.mock.callCount(),1);
  assert.deepEqual(upstream.sent,[{method:'subscribe',params:{channel:'trade',symbol:['BTC/USD'],snapshot:false}}]);
  const trade={symbol:'BTC/USD',price:50100,qty:1,timestamp:new Date().toISOString(),trade_id:1};
  const batch={channel:'trade',type:'update',data:[trade,{...trade,symbol:'BTC/USDT',trade_id:2},
    {...trade,trade_id:3,timestamp:new Date(Date.now()-30000).toISOString()}]};
  upstream.emit({...batch,type:'snapshot'});upstream.emit(batch);upstream.emit(batch);
  for(const ws of [a,b])assert.deepEqual(ws.sent.filter(x=>x.channel==='trade'),[{...batch,data:[trade]}]);
  a.close();b.close();t.mock.timers.tick(22000);
  assert.equal(upstream.closed,true);assert.equal(hub.timer,null);
});

test('hub honors upstream Retry-After, uses backup, and ignores a retired socket',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:1800000000000});
  const upstream=new Socket(),hub=new TradeHub(),client=new Socket(),urls=[];
  hub.poll=async()=>{};
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    return urls.length===1?new Response('',{status:429,headers:{'retry-after':'300'}}):{status:101,webSocket:upstream};
  });
  hub.join(client);await turn();
  assert.equal(hub.retryAt[0],Date.now()+300000);
  t.mock.timers.tick(2000);await turn();
  assert.deepEqual(urls,['https://ws.kraken.com/v2','https://beta-ws.kraken.com/v2']);
  upstream.close();
  upstream.emit({channel:'trade',type:'update',data:[{symbol:'BTC/USD',price:1,qty:1,trade_id:1,timestamp:new Date().toISOString()}]});
  assert.equal(client.sent.some(x=>x.channel==='trade'),false);
  client.close();t.mock.timers.tick(22000);
});

test('hub route checks market access and origin, and forwards no browser credentials',async()=>{
  const worker=createCloudflareWorker(),url='https://example.test/api/market/ws';
  const env={BTC_STREAM:{getByName(name){
    assert.equal(name,'kraken-btc-usd-v1');
    return {fetch(u,opts){assert.deepEqual(opts.headers,{Upgrade:'websocket'});return new Response('fixture');}};
  }}};
  const req=origin=>new Request(url,{headers:{origin,upgrade:'websocket',cookie:'test=fixture'}});
  assert.equal((await worker.fetch(req('https://example.test'),env)).status,403);
  Object.assign(env,{ENABLE_KRAKEN_PREVIEW:'true',BTC_FREE_KRAKEN_PREVIEW:'true'});
  assert.equal((await worker.fetch(req('https://other.test'),env)).status,403);
  assert.equal((await worker.fetch(new Request(url),env)).status,426);
  assert.equal(await (await worker.fetch(req('https://example.test'),env)).text(),'fixture');
});

test('shared REST backup stays marked poll and cannot suppress a later genuine stream update',async t=>{
  const hub=new TradeHub(),client=new Socket();
  hub.clients.add(client);
  const trade={symbol:'BTC/USD',price:50100,qty:1,timestamp:new Date().toISOString(),trade_id:25};
  t.mock.method(globalThis,'fetch',async()=>Response.json({error:[],result:{XXBTZUSD:[
    ['50100','1',Date.parse(trade.timestamp)/1000,'b','m','',25]
  ]}}));
  await hub.poll();await hub.poll();
  assert.equal(client.sent.length,1);
  assert.equal(client.sent[0].transport,'poll');
  assert.equal(client.sent[0].type,'poll');
  assert.deepEqual(client.sent[0].data,[trade]);
  hub.socket=new Socket();
  hub.receive(hub.socket,JSON.stringify({channel:'trade',type:'update',data:[trade]}));
  assert.equal(client.sent.length,2);
  assert.equal(client.sent[1].transport,undefined);
  assert.deepEqual(client.sent[1].data,[trade]);
});
