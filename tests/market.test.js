import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBar, normalizeKraken, swingLevels, demoBars, feedState} from '../src/market.js';
import {handleMarket,loadMarket} from '../src/api.js';

const t=Date.UTC(2026,0,1)/1000, now=(t+7*300)*1000;
const raw = (time,price=100)=>[time,''+price,''+(price+2),''+(price-2),''+price,'99','7',10];

test('rejects off-grid, non-numeric, missing and inverted bars',()=>{
  assert.equal(parseBar([t+1,100,102,98,100,1],300),null);
  assert.equal(parseBar([t,100,102,98,100,null],300),null);
  assert.equal(parseBar([t,100,99,98,100,0],300),null);
  assert.ok(parseBar([t,100,102,98,100,0],300));
});

test('Kraken final row stays unfinished even beyond its scheduled close',()=>{
  const rows=normalizeKraken({XXBTZUSD:[raw(t),raw(t+300)]},5,now);
  assert.deepEqual(rows.map(x=>x.final),[true,false]);
  assert.equal(rows[0].volume,7);
});

test('rejects duplicates, reverse order and unexpected symbol; preserves gaps',()=>{
  const normalized=normalizeKraken({XXBTZUSD:[raw(t),raw(t+600)]},5,now);
  assert.equal(normalized[1].time-normalized[0].time,600);
  for(const result of [{XXBTZUSD:[raw(t),raw(t)]},{XXBTZUSD:[raw(t+300),raw(t)]},{XBTUSDT:[raw(t)]}]){
    assert.throws(()=>normalizeKraken(result,5,now));
  }
});

test('pivots never confirm with an unfinished right-hand bar or across a missing candle',()=>{
  const bars=[100,101,106,104,103].map((p,i)=>({time:t+i*300,high:p,low:p-2,final:true}));
  assert.equal(swingLevels(bars,5,105)[0].confirmedAt,t+1500);
  assert.equal(swingLevels(bars.map((b,i)=>({...b,final:i!==4})),5,105).length,0);
  assert.equal(swingLevels(bars.map((b,i)=>({...b,time:b.time+(i===4?300:0)})),5,105).length,0);
});

test('demo is deterministic and has UTC-aligned timestamps for each frame',()=>{
  for (const [frame,step] of [['5m',300],['15m',900],['1h',3600],['4h',14400],['1D',86400]]){
    const a=demoBars(frame);
    assert.deepEqual(a,demoBars(frame));
    assert.equal(a.length,160);
    assert.ok(a.every((x,i)=>x.final&&x.time%step===0&&(!i||x.time-a[i-1].time===step)));
  }
});

test('freshness distinguishes connecting, unavailable, serving stale candles and failed snapshots',()=>{
  const snapshot={frame:'5m',checkedAt:now,bars:[{time:now/1000}]};
  assert.equal(feedState(snapshot,now),'Near-live');
  assert.equal(feedState(snapshot,now+45_001),'Delayed');
  assert.equal(feedState(snapshot,now,true),'Delayed');
  assert.equal(feedState({...snapshot,bars:[{time:t}]},now),'Delayed');
  assert.equal(feedState(null,now),'Connecting');
  assert.equal(feedState(null,now,true),'Unavailable');
});

test('API enforces production opt-in without contacting provider, and validates method and timeframe',async()=>{
  const http=(path,options)=>new Request('http://localhost'+path,options);
  let calls=0;
  const no=async()=>{calls++;throw Error('Unexpected');};
  assert.deepEqual(await (await handleMarket(http('/api/config'),false,no)).json(),{liveEnabled:false});
  const config=await (await handleMarket(http('/api/config/?clock=1'),true,no)).json();
  assert.equal(config.liveEnabled,true);
  assert.ok(Number.isFinite(config.serverTime));
  assert.equal((await handleMarket(http('/api/market?frame=5m'),false,no)).status,403);
  assert.equal((await handleMarket(http('/api/market/?frame=5m'),false,no)).status,403);
  assert.equal((await handleMarket(http('/api/market?frame=__proto__'),true,no)).status,400);
  assert.equal((await handleMarket(http('/api/market',{method:'POST'}),true,no)).status,405);
  assert.equal(calls,0);
});

test('official USD endpoints, timestamps and quote stats are explicit',async()=>{
  const seen=[];
  const mock=async url=>{
    seen.push(url);
    return Response.json({error:[],result:url.includes('/OHLC')?
      {XXBTZUSD:[raw(t),raw(t+300)]}:{XXBTZUSD:{a:['102'],b:['100'],c:['101'],o:'100'}}});
  };
  const x=await loadMarket('5m',mock,()=>now);
  assert.deepEqual(seen,['https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=5','https://api.kraken.com/0/public/Ticker?pair=XBTUSD']);
  assert.equal(x.pair,'BTC/USD');
  assert.ok(Math.abs(x.dayChange-1)<1e-8);
  assert.equal(x.checkedAt,now);
});

test('invalid quote and upstream error are not reported as live',async()=>{
  const errorResponse=await handleMarket(new Request('http://localhost/api/market?frame=4h'),true,async()=>Response.json({error:['EGeneral:Internal error']}));
  assert.equal(errorResponse.status,502);
  await assert.rejects(loadMarket('5m',async url=>Response.json({error:[],result:url.includes('/OHLC')?
    {XXBTZUSD:[raw(t),raw(t+300)]}:{XXBTZUSD:{a:['99'],b:['100'],c:['101'],o:'100'}}}),()=>now),/Crossed/);
});

test('all synthetic timeframes describe the same closing price',()=>{
  const close=demoBars('5m').at(-1).close;
  for(const frame of ['15m','1h','4h','1D']) assert.equal(demoBars(frame).at(-1).close,close);
});
