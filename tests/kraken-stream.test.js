import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeStreamBar,normalizeStream,subscription} from '../src/kraken-stream.js';
import {marketAllowed} from '../src/commercial.js';

const now=Date.UTC(2026,11,3,15,12,30),t=Math.floor(now/300_000)*300;
const candle={symbol:'BTC/USD',interval:5,interval_begin:new Date(t*1000).toISOString(),
  open:120,high:130,low:110,close:129,volume:15};
const item=(x={})=>({channel:'ohlc',type:'update',data:[{...candle,...x}]});

test('Kraken stream is pinned to spot USD and the exact selected interval',()=>{
  const config=subscription('5m');
  assert.deepEqual(config[1].params.symbol,['BTC/USD']);assert.equal(config[1].params.interval,5);
  assert.equal(normalizeStream(item({symbol:'BTC/USDT'}),'5m',now),null);
  assert.equal(normalizeStream(item({interval:15}),'5m',now),null);
  assert.equal(normalizeStream(item({interval_begin:new Date((t+300)*1000).toISOString()}),'5m',now),null);
  assert.equal(normalizeStream(item(),'5m',now).bar.final,false);
});
test('forming updates cannot undo confirmed candles or replace newer volume',()=>{
  const row=normalizeStream(item(),'5m',now).bar;
  const closed=[{...row,final:true}];
  assert.strictEqual(mergeStreamBar(closed,row),closed);
  const open=[{...row,volume:17}];
  assert.strictEqual(mergeStreamBar(open,row),open);
  assert.equal(mergeStreamBar(open,{...row,volume:20})[0].volume,20);
  assert.deepEqual(mergeStreamBar(closed,{...row,time:t+300},1),[{...row,time:t+300}]);
  assert.strictEqual(mergeStreamBar(closed,{...row,time:t-300}),closed);
});
test('ticker rejects wrong asset, malformed prices, and crossed quotes',()=>{
  const q=(data)=>({channel:'ticker',type:'snapshot',data:[data]});
  assert.equal(normalizeStream(q({symbol:'BTC/USD',last:120,bid:125,ask:124}),'5m',now),null);
  assert.equal(normalizeStream(q({symbol:'BTC/USDT',last:120,bid:120,ask:121}),'5m',now),null);
  assert.equal(normalizeStream(q({symbol:'BTC/USD',last:120,bid:120,ask:121}),'5m',now).last,120);
});
test('explicit public Kraken feed leaves public access off until all flags are set',async()=>{
  const req=new Request('https://btc.example.test/api/market');
  assert.equal(await marketAllowed(req,{BTC_PUBLIC_KRAKEN_FEED:'true',ENABLE_KRAKEN_PREVIEW:'true'}),false);
  assert.equal(await marketAllowed(req,{BTC_PUBLIC_KRAKEN_FEED:'true',ENABLE_KRAKEN_PREVIEW:'true',BTC_COMMERCIAL_DATA_CLEARED:'true'}),true);
});
