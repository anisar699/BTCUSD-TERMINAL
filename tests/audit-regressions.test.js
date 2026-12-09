import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestJsonWithDeadline,marketDisplay,nextWatch,parseRecording} from '../src/market-display.js';
import {groupPriceLevels,structureDrawings,upsertManual} from '../src/level-render.js';
import {paymentPolicy} from '../src/checkout-policy.js';
import {completedPrior} from '../src/structure.js';
import {handleMarket} from '../src/api.js';
const monday=Date.UTC(2026,10,30)/1000, t=monday+3600, now=t*1000+2000;
const row=(time,fields={})=>({time,open:100,high:115,low:95,close:108,volume:2,final:true,...fields});

test('R1 stalled fetch or stalled response decode has a deadline and releases a later request',async()=>{
  let attempts=0;
  await assert.rejects(requestJsonWithDeadline('/market',new AbortController(),{timeout:10,fetcher:()=>{attempts++;return new Promise(()=>{});}}),{name:'TimeoutError'});
  await assert.rejects(requestJsonWithDeadline('/market',new AbortController(),{timeout:10,fetcher:async()=>({ok:true,json:()=>new Promise(()=>{})})}),{name:'TimeoutError'});
  const x=await requestJsonWithDeadline('/market',new AbortController(),{fetcher:async()=>{attempts++;return Response.json({ok:true});}});
  assert.equal(attempts,2);assert.deepEqual(x,{ok:true});
});
test('R2 ticker and candle delivery retain independent provenance and honest fallback',()=>{
  const snapshot={frame:'1h',bars:[row(t,{final:false})],checkedAt:now-1000,ohlcAt:now-1000,tickerAt:now-4000,last:108,bid:107,ask:108};
  const ticker={at:now,last:112,channel:'trade',transport:'direct',executionAt:now-50};
  const options={snapshot,ticker,tickerConnected:true,ohlcConnected:true,now};
  const quoteOnly=marketDisplay(options);
  assert.equal(quoteOnly.state,'Live');assert.equal(quoteOnly.quote.source,'stream');assert.equal(quoteOnly.candleKind,'snapshot');
  assert.equal(marketDisplay({...options,candle:{at:now,time:t}}).state,'Live');
  const reconnect=marketDisplay({...options,tickerConnected:false,ohlcConnected:false});
  assert.equal(reconnect.state,'Snapshot');assert.equal(reconnect.quote.source,'snapshot');assert.equal(reconnect.quote.last,108);
  const cold=marketDisplay({now,error:true});assert.equal(cold.state,'Unavailable');assert.equal(cold.quote,null);
  const tickerOnly=marketDisplay({ticker,now,error:true,tickerConnected:true});
  assert.equal(tickerOnly.state,'Live');assert.equal(tickerOnly.candleKind,'unavailable');
  const delayed=marketDisplay({...options,now:now+46_000});
  assert.equal(delayed.state,'Stale');assert.equal(delayed.quote.fresh,false);assert.equal(delayed.historyFresh,false);
  const oldPlot=marketDisplay({...options,candle:{at:now-17_000,time:t}});
  assert.equal(oldPlot.candleKind,'delayed');
});
test('R2 watch only compares new fresh quotes from the same source',()=>{
  const stream={last:102,at:now,source:'stream',fresh:true};
  const rest={last:110,at:now+1,source:'snapshot',fresh:true};
  assert.equal(nextWatch(stream,rest,106).crossed,false);
  assert.equal(nextWatch(stream,{...stream,last:110},106).crossed,false);
  assert.equal(nextWatch(stream,{...stream,last:110,at:now+1},106).crossed,true);
  assert.equal(nextWatch(stream,{...stream,last:110,at:now+1,fresh:false},106).previous,undefined);
});
test('R3 accepts only closed candles and reports the row; legacy files allowed',()=>{
  const safe={pair:'BTC/USD',frame:'5m',bars:Array.from({length:5},(_,i)=>row(t-1800+i*300))};
  const variant=extra=>({...safe,bars:safe.bars.map((x,i)=>i===4?{...x,...extra}:x)});
  assert.equal(parseRecording(safe,now).bars.length,5);
  const legacy={...safe,bars:safe.bars.map(({final,...x})=>x)};
  assert.ok(parseRecording(legacy,now).bars.every(x=>x.final));
  assert.throws(()=>parseRecording(variant({final:false}),now),/Row 5.*closed/);
  assert.throws(()=>parseRecording(variant({isOpen:true}),now),/Row 5.*open/);
  assert.throws(()=>parseRecording(variant({time:t}),now),/Row 5.*later/);
  assert.throws(()=>parseRecording(variant({time:t-600+1}),now),/Row 5.*unaligned/);
  assert.throws(()=>parseRecording(variant({time:safe.bars[3].time}),now),/Row 5.*increasing/);
});
test('R4 hard off overrides explicit settlement, and pause never allows new orders',()=>{
  const base={BTC_CHECKOUT_VERIFIED:'true',BTC_ALLOW_EXISTING_SETTLEMENT:'true'};
  assert.deepEqual(paymentPolicy(base),{mode:'settlement',enabled:false,settlementEnabled:true});
  assert.deepEqual(paymentPolicy({...base,BTC_CHECKOUT_HARD_OFF:'true'}),{mode:'off',enabled:false,settlementEnabled:false});
});
test('R5 price-anchored structure and zones keep finite bar-time spans',()=>{
  const event={type:'breaks',time:t,originTime:t-600,price:104,side:'up',label:'BOS'};
  const zone={time:t,originTime:t-300,low:102,high:104,side:'up',label:'Bullish FVG'};
  const x=structureDrawings([event],[zone],t+300);
  assert.ok(x.markers.some(m=>m.price===104&&m.time===t&&m.label==='BOS'));
  assert.ok(x.segments.some(s=>s.from===t-300&&s.to===t&&s.style==='dashed'));
  assert.ok(x.segments.some(s=>s.from===t&&s.to===t+300&&s.style==='solid'));
  assert.deepEqual(structureDrawings([event],[zone],t-300),{segments:[],markers:[]});
});
test('R6 groups display-price collisions and merges repeated manual marks',()=>{
  const group=groupPriceLevels([{price:110.0001,label:'PWL',source:'weekly'},{price:110.0002,label:'Swing low',source:'intraday'}]);
  assert.equal(group.length,1);assert.equal(group[0].price,110);
  assert.deepEqual(group[0].sources,['weekly','intraday']);
  const x=upsertManual([],{label:'Manual',price:110.00001,watch:false});
  const y=upsertManual(x.items,{label:'Repeat',price:110,watch:true});
  assert.equal(y.status,'existing');assert.deepEqual(y.items,[{label:'Manual',price:110,watch:true}]);
});
test('R7 prior week uses an independent complete daily series anchored to Monday',()=>{
  const prev=Array.from({length:7},(_,i)=>row(monday-(7-i)*86400,{high:120+i,low:80+i}));
  const utc=completedPrior(prev,1440,monday);
  assert.equal(utc.find(x=>x.label==='PWH').price,126);
  assert.equal(utc.find(x=>x.label==='PWL').price,80);
  assert.equal(completedPrior(prev.slice(1),1440,monday).some(x=>x.label==='PWH'),false);
  assert.equal(completedPrior(prev,1440,monday+86400).some(x=>x.label==='PDH'),false);
});
test('R7 public levels API consumes Kraken daily closed bars instead of 1m history',async()=>{
 const today=Math.floor(Date.now()/86_400_000)*86400;
 const rows=Array.from({length:16},(_,i)=>[today-(15-i)*86400,'100','110','95','105','100','12',13]);
 const request=new Request('https://btc.example.test/api/levels');
 assert.equal((await handleMarket(request,false)).status,403);
 const response=await handleMarket(request,true,async url=>{
   assert.match(url,/pair=XBTUSD&interval=1440$/);
   return Response.json({error:[],result:{XXBTZUSD:rows}});
 });
 const result=await response.json();
 assert.equal(response.status,200);assert.equal(result.asOfDay,today);
 assert.deepEqual(result.prior.map(x=>x.label),['PDH','PDL','PWH','PWL']);
});
