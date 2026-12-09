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
