import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readTradeBatch,accumulateTrades,displayTradeBars} from '../src/kraken-trades.js';
import {nextWatch,marketDisplay} from '../src/market-display.js';
import {subscription} from '../src/kraken-stream.js';

const now=Date.UTC(2026,11,3,14,25,24), time=Math.floor(now/300_000)*300;
const trade=(id,price,options={})=>({symbol:'BTC/USD',trade_id:id,price,qty:.2,timestamp:new Date(now-50).toISOString(),...options});
const update=data=>({channel:'trade',type:'update',data});
const raw=({time:t=time,final=false,...data}={})=>({time:t,open:100,high:105,low:94,close:103,volume:5,final,...data});
test('Kraken subscription uses BTC/USD individual trade updates, not historical trade snapshots',()=>{
 const out=subscription('5m');
 assert.equal(out.find(x=>x.params.channel==='trade').params.snapshot,false);
 assert.deepEqual(out.find(x=>x.params.channel==='trade').params.symbol,['BTC/USD']);
 assert.equal(out.find(x=>x.params.channel==='ticker').params.event_trigger,'bbo');
 assert.deepEqual(readTradeBatch({channel:'trade',type:'snapshot',data:[trade(1,100)]},now),[]);
});
test('filters malformed, stale and other symbols, sorts a same-message batch, then deduplicates',()=>{
 const x=readTradeBatch(update([trade(3,101),trade(2,110),trade(1,95),
   trade(4,200,{symbol:'BTC/USDT'}),trade(5,90,{qty:0}),trade(6,20,{timestamp:new Date(now-20_000).toISOString()})]),now);
 assert.deepEqual(x.map(t=>t.id),[1,2,3]);
 const state=accumulateTrades(null,x,'5m',now);
 assert.equal(state.last.price,101);assert.equal(state.forming.high,110);assert.equal(state.forming.low,95);
 const next=accumulateTrades(state,x,'5m',now);
 assert.deepEqual(next.accepted,[]);assert.equal(next.last.id,3);
});
test('one batch moves the forming candle but never changes a confirmed candle or adds volume twice',()=>{
 const x=accumulateTrades(null,readTradeBatch(update([trade(1,111),trade(2,93),trade(3,107)]),now),'5m',now);
 const past=raw({time:time-300,final:true}), canonical=raw();
 const overlay=displayTradeBars([past,canonical],null,x,{frame:'5m',now});
 assert.equal(overlay.source.channel,'trade');assert.strictEqual(overlay.bars[0],past);
 assert.deepEqual(overlay.bars[1],{...canonical,high:111,low:93,close:107});
 const locked=raw({final:true});
 assert.strictEqual(displayTradeBars([past,locked],null,x,{frame:'5m',now}).bars[1],locked);
 assert.strictEqual(displayTradeBars([canonical],null,x,{frame:'5m',now:now+15_000}).bars[0],canonical);
});
test('new intervals are provisional and do not finalize the preceding bar',()=>{
 const x=accumulateTrades(null,readTradeBatch(update([trade(1,111)]),now),'5m',now);
 const past=raw({time:time-300,final:false});
 const out=displayTradeBars([past],null,x,{frame:'5m',now});
 assert.strictEqual(out.bars[0],past);
 assert.equal(out.bars.at(-1).time,time);assert.equal(out.bars.at(-1).volume,0);assert.equal(out.bars.at(-1).final,false);
});
test('watch sees a crossing mid-batch when all ticks share the same receipt timestamp',()=>{
 const items=readTradeBatch(update([trade(1,99),trade(2,103),trade(3,98)]),now);
 let previous,crossings=0;
 for(const x of items){
   const out=nextWatch(previous,{source:'stream',channel:'trade',tradeId:x.id,at:x.at,last:x.price,fresh:true},102);
   previous=out.previous;if(out.crossed)crossings++;
 }
 assert.equal(crossings,2);assert.equal(previous.last,98);
});
test('disconnect falls back to an actual REST quote rather than a stale trade disguised as live',()=>{
 const snapshot={frame:'5m',last:100,tickerAt:now-1000,checkedAt:now-1000,bars:[raw()]};
 const quote={last:107,at:now,channel:'trade',tradeId:8,executionAt:now-20};
 const online=marketDisplay({snapshot,ticker:quote,tickerConnected:true,ohlcConnected:true,candle:{time,at:now},now});
 assert.equal(online.state,'Live');assert.equal(online.quote.channel,'trade');assert.equal(online.quote.tradeId,8);
 const fallback=marketDisplay({snapshot,ticker:quote,tickerConnected:false,ohlcConnected:false,now});
 assert.equal(fallback.state,'Snapshot');assert.equal(fallback.quote.source,'snapshot');assert.equal(fallback.quote.last,100);
});
test('execution time ages out a buffered trade even while its connection and receipt are fresh',()=>{
 const tick=trade(7,111,{timestamp:new Date(now-14_000).toISOString()});
 const state=accumulateTrades(null,readTradeBatch(update([tick]),now),'5m',now);
 const canonical=raw();
 const ticker={last:state.last.price,at:state.last.at,executionAt:state.last.time,channel:'trade',transport:'poll'};
 const connected={ticker,tickerConnected:true,ohlcConnected:true};
 const fresh=displayTradeBars([canonical],null,state,{frame:'5m',now});
 assert.equal(fresh.bars[0].close,111);
 assert.equal(fresh.source.at,now-14_000);
 assert.equal(marketDisplay({...connected,now}).state,'Snapshot');
 const later=now+1000;
 assert.strictEqual(displayTradeBars([canonical],null,state,{frame:'5m',now:later}).bars[0],canonical);
 assert.equal(marketDisplay({...connected,now:later}).state,'Stale');
});
