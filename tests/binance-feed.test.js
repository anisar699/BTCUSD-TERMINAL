import test from 'node:test';
import assert from 'node:assert/strict';
import {binanceHistory,binanceMessage,getBinanceHistory} from '../web/binance.js';
import {createChartFeed} from '../web/chart-feed.js';
import {frames} from '../src/market.js';

const now=Date.UTC(2026,1,5,10,5,30);
const bar=(start,step)=>[start,'99','101','95','100','3.5',start+step-1];
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const event={stream:'btcusdt@trade',data:{s:'BTCUSDT',e:'trade',t:21,T:now,p:'105',q:'0.4'}};

test('Binance uses UTC Spot klines on all seven frames and requires evidence of closure',async t=>{
  let frame;
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    assert.equal(url.origin+url.pathname,'https://data-api.binance.vision/api/v3/klines');
    assert.equal(url.searchParams.get('symbol'),'BTCUSDT');
    assert.equal(url.searchParams.get('interval'),frame.toLowerCase());
    const step=frames[frame]*60000, start=now-now%step;
    return Response.json([bar(start-step,step),bar(start,step)]);
  });
  for(frame of Object.keys(frames)){
    const snapshot=await getBinanceHistory(frame,new AbortController(),()=>now);
    assert.equal(snapshot.pair,'BTC/USDT');
    assert.deepEqual(snapshot.bars.map(b=>b.final),[true,false]);
    assert.equal(snapshot.bars[1].volume,3.5);
  }
  const start=now-30000,row=bar(start,60000);
  assert.throws(()=>binanceHistory([row,row],'1m',now));
  assert.throws(()=>binanceHistory([row,bar(start+60000,60000)],'1m',now));
  assert.throws(()=>binanceHistory([bar(start,60000)],'5m',now));
  assert.equal(binanceHistory([row],'1m',now+90000).bars[0].final,false);
});

test('Binance rejects cross-pair, malformed and delayed trades and crossed books',()=>{
  assert.equal(binanceMessage({...event,data:{...event.data,s:'BTCUSD'}},now),undefined);
  for(const changes of [{p:'0'},{q:'-1'},{T:now-16000},{T:now+6000},{t:0.5}]){
    assert.deepEqual(binanceMessage({...event,data:{...event.data,...changes}},now).batch,[]);
  }
  assert.equal(binanceMessage({stream:'btcusdt@bookTicker',data:{s:'BTCUSDT',b:'101',a:'100'}},now),undefined);
});

test('Binance polls without Kraken, promotes actual socket trades once and recovers after disconnect and background',async t=>{
  const sockets=[],requests=[],views=[],events=[];
  class Socket {
    constructor(url){this.url=url;this.readyState=1;sockets.push(this);}
    close(){this.readyState=3;}
    emit(msg){this.onmessage({data:JSON.stringify(msg)});}
  }
  const globals={document:new EventTarget(),window:new EventTarget(),WebSocket:Socket,
    requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame:()=>{}};
  for(const [name,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
  }
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now});
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url);
    if(url.startsWith('/api/config'))return Response.json({liveEnabled:true,serverTime:now,sharedStream:true});
    if(url.includes('/trades?'))return Response.json([{id:21,time:now,price:'105',qty:'0.4'}]);
    if(url.includes('/ticker/'))return Response.json({symbol:'BTCUSDT',bidPrice:'104',askPrice:'106'});
    const step=url.includes('interval=1m&')?60000:900000;
    return Response.json([bar(now-now%step,step)]);
  });
  const feed=createChartFeed({exchange:'binance',onAccess:()=>{},onTrade:t=>events.push(t),onView:v=>views.push(v),monitorBackground:()=>false});
  feed.select('15m');
  await turn();
  const latest=()=>views.at(-1);
  assert.equal(latest().view.state,'Snapshot');
  assert.equal(latest().book.ask,106);
  sockets[0].onopen();
  sockets[0].emit({stream:'btcusdt@bookTicker',data:{s:'BTCUSDT',a:'105',b:'104'}});
  await turn();
  assert.equal(latest().view.state,'Snapshot');
  sockets[0].emit(event);
  sockets[0].emit(event);
  await turn();
  assert.equal(latest().view.state,'Live');
  assert.equal(events.length,1);
  feed.select('1m');
  await turn();
  assert.equal(latest().bars.at(-1).close,105);
  assert.equal(latest().bars.at(-1).final,false);
  assert.equal(sockets.length,1);
  t.mock.timers.tick(2500);
  sockets[0].onerror();
  await turn();
  assert.equal(latest().view.state,'Snapshot');
  t.mock.timers.tick(5500);
  await turn();
  assert.match(sockets[1].url,/stream.binance.com/);
  assert.equal(latest().view.state,'Snapshot');
  sockets[1].emit({...event,data:{...event.data,t:22,p:'108',T:Date.now()}});
  await turn();
  assert.equal(latest().view.quote.last,108);
  assert.equal(latest().bars.at(-1).close,108);
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(sockets[1].readyState,3);
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  await turn();
  assert.equal(sockets.length,3);
  assert.ok(requests.every(u=>u.startsWith('/api/config')||u.startsWith('https://data-api.binance.vision/')));
  assert.ok(sockets.every(s=>s.url.includes('btcusdt@trade')));
});

test('Binance connections are allowed on the Market chart only',async()=>{
  const {createSiteWorker}=await import('../src/site-router.js');
  const worker=createSiteWorker({asset:async()=>new Response('page')});
  for(const path of ['/terminal','/demo','/account','/pay']){
    const response=await worker.fetch(new Request('https://terminal.example'+path),{});
    assert.equal(response.status,200);
    const policy=response.headers.get('content-security-policy');
    for(const host of ['wss://fstream.binance.com','https://fapi.binance.com','https://data-api.binance.vision','wss://data-stream.binance.vision','wss://stream.binance.com'])
      assert.equal(policy.includes(host),path==='/terminal');
  }
});
