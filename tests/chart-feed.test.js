import assert from 'node:assert/strict';
import test from 'node:test';
import {createKrakenChartFeed} from '../web/chart-feed.js';

const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('Market recovers after a failed config request and exposes a later candle failure separately',async t=>{
  const globals={document:new EventTarget(),window:new EventTarget(),EventSource:undefined};
  const originals=Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  t.after(()=>{
    for(const [key,descriptor] of Object.entries(originals)){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  let configurations=0, histories=0;
  const clock=Date.now(), time=Math.floor(clock/900_000)*900;
  const bar={time,open:50000,high:50100,low:49900,close:50020,volume:3,final:false};
  const snapshot={frame:'15m',pair:'BTC/USD',source:'Kraken Spot',checkedAt:clock,bars:[bar],last:50020};
  t.mock.method(globalThis,'fetch',async path=>{
    if(path.startsWith('/api/config')){
      if(++configurations===1)return new Response(null,{status:503});
      return Response.json({liveEnabled:true,serverTime:clock});
    }
    if(path.startsWith('/api/market?')){
      if(++histories===1)return new Response(null,{status:502});
      return Response.json(snapshot);
    }
    return Response.json({channel:'trade',type:'update',data:[]});
  });
  const views=[],access=[];
  const feed=createKrakenChartFeed({onView:value=>views.push(value),onAccess:value=>access.push(value),onTrade:()=>{},
    preferRelay:true,monitorBackground:()=>false});
  feed.select('15m');
  await turn();
  assert.equal(configurations,1);
  assert.deepEqual(access,[]);
  assert.equal(views.at(-1).error,true);
  t.mock.timers.tick(12_000);
  await turn();
  assert.deepEqual(access,[true]);
  assert.equal(histories,1);
  assert.equal(views.at(-1).error,true);
  assert.deepEqual(views.at(-1).bars,[]);
  await feed.refresh();
  assert.equal(views.at(-1).error,false);
  assert.equal(views.at(-1).bars[0].close,bar.close);
});

test('WebSocket promotes polled trades once, survives timeframe changes and fails over after a disconnect',async t=>{
  const sockets=[], events=[], views=[];
  class Socket {
    constructor(url){this.url=url;this.readyState=1;this.messages=[];sockets.push(this);}
    send(raw){this.messages.push(JSON.parse(raw));}
    close(){this.readyState=3;}
    emit(msg){this.onmessage({data:JSON.stringify(msg)});}
  }
  const globals={document:new EventTarget(),window:new EventTarget(),WebSocket:Socket,EventSource:undefined,
    requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame:()=>{}};
  for(const [name,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
  }
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const now=Date.now();
  const trade={symbol:'BTC/USD',price:50100,qty:0.1,trade_id:5,timestamp:new Date(now).toISOString()};
  const batch={channel:'trade',type:'update',data:[trade]};
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.startsWith('/api/config'))return Response.json({liveEnabled:true,serverTime:now});
    if(url==='/api/market/trades')return Response.json(batch);
    const frame=new URL(url,'https://example.test').searchParams.get('frame');
    const step=frame==='15m'?900:60, time=Math.floor(now/1000/step)*step;
    return Response.json({frame,source:'Kraken Spot',pair:'BTC/USD',checkedAt:now,last:50000,
      bars:[{time,open:50000,high:50010,low:49990,close:50000,volume:10,final:false}]});
  });
  const feed=createKrakenChartFeed({onAccess:()=>{},onTrade:trade=>events.push(trade),onView:state=>views.push(state),monitorBackground:()=>false});
  feed.select('15m');
  await turn();
  assert.equal(views.at(-1).view.state,'Snapshot');
  sockets[0].onopen();
  sockets[0].emit(batch);
  await turn();
  assert.equal(views.at(-1).view.state,'Live');
  assert.equal(events.length,1);
  feed.select('1m');
  await turn();
  assert.equal(sockets.length,1);
  assert.deepEqual(sockets[0].messages.slice(-2).map(x=>[x.method,x.params.interval]),[['unsubscribe',15],['subscribe',1]]);
  assert.equal(views.at(-1).view.state,'Live');
  assert.equal(views.at(-1).bars.at(-1).close,50100);
  assert.equal(sockets[0].url,'wss://ws.kraken.com/v2');
  sockets[0].onerror();
  await turn();
  assert.equal(sockets[0].readyState,3);
  assert.equal(views.at(-1).view.state,'Snapshot');
  t.mock.timers.tick(5_500);
  assert.equal(sockets[1].url,'wss://beta-ws.kraken.com/v2');
  sockets[1].onopen();
  sockets[1].emit({channel:'heartbeat'});
  await turn();
  assert.equal(views.at(-1).view.state,'Snapshot');
  sockets[1].emit(batch);
  await turn();
  assert.equal(views.at(-1).view.state,'Live');
  assert.equal(events.length,1);
});

test('history deadline shows a retryable failure, switching cancels silently and retry recovers',async t=>{
  const globals={document:new EventTarget(),window:new EventTarget(),EventSource:undefined,WebSocket:undefined};
  for(const [key,value] of Object.entries(globals)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key]);
  }
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  let stalled=true;
  const views=[];
  t.mock.method(globalThis,'fetch',async path=>{
    if(path.startsWith('/api/config'))return Response.json({liveEnabled:true,serverTime:Date.now()});
    if(!path.startsWith('/api/market?'))return Response.json({data:[]});
    if(stalled)return new Promise(()=>{});
    return Response.json({pair:'BTC/USD',source:'Kraken Spot',frame:'5m',checkedAt:Date.now(),last:100,
      bars:[{time:Math.floor(Date.now()/300000)*300,close:100,final:false}]});
  });
  const feed=createKrakenChartFeed({onView:x=>views.push(x),onAccess:()=>{},onTrade:()=>{},
    monitorBackground:()=>false,preferRelay:true});
  feed.select('15m');
  await turn();
  feed.select('5m');
  await turn();
  assert.equal(views.some(x=>x.error),false);
  t.mock.timers.tick(10000);
  await turn();
  assert.equal(views.at(-1).error,true);
  assert.equal(views.at(-1).view.state,'Unavailable');
  stalled=false;
  await feed.refresh();
  assert.equal(views.at(-1).error,false);
  assert.equal(views.at(-1).view.state,'Snapshot');
});
