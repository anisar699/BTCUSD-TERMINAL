import test from 'node:test';
import assert from 'node:assert/strict';
import {closedPrefix} from '../src/chart-data.js';
import {mergeOverlayLabels,nearestOverlayZones,overlayMeaning,smartLayers,trimFairValueGap} from '../src/chart-overlays.js';
import {marketDisplay} from '../src/market-display.js';

test('Smart adapts to screen size and timeframe while keeping the setup history preference',()=>{
  assert.ok(smartLayers('1m',false,false).includes('ms'));
  assert.ok(smartLayers('1m',true,false).includes('ms'));
  assert.ok(smartLayers('1m',false,false).includes('fvg'));
  assert.ok(smartLayers('15m',false,false).includes('sess'));
  assert.ok(smartLayers('15m',true,false).includes('sess'));
  assert.ok(!smartLayers('1D',false,false).includes('conf'));
  assert.ok(smartLayers('4H',false,false).includes('conf'));
  for(const frame of ['1m','5m','15m','30m','1H','4H','1D']){
    assert.deepEqual(smartLayers(frame,true,false),smartLayers(frame,false,false));
    assert.deepEqual(smartLayers(frame,true,true),[...smartLayers(frame,true,false),'seth']);
    assert.ok(smartLayers(frame,true,false).includes('piv'));
  }
});

test('fast Smart chart shows the containing zones and the closest zone on each side',()=>{
  const zones=[{bot:90,top:94},{bot:94,top:97},{bot:99,top:101},{bot:103,top:106},{bot:108,top:111}];
  assert.deepEqual(nearestOverlayZones(zones,100),[zones[1],zones[2],zones[3]]);
  assert.deepEqual(nearestOverlayZones(zones,120),[zones[4]]);
  assert.match(overlayMeaning('pat:dtop:failed'),/target no longer applies/);
  assert.match(overlayMeaning('tl:up:3:b'),/3 touches.*quarter ATR below/);
});

test('same-price label groups use the highest priority and preserve unique reasons',()=>{
  const confluence={text:'Confluence',price:98.121,pr:1,key:'conf'};
  const pivot={text:'PDH',price:98.12,pr:2,key:'piv:PDH:D'};
  const support={text:'Support',price:98.124,pr:0,key:'sr:S'};
  const distinct={text:'VAL',price:98.13,pr:2,key:'vp:VAL'};
  const originals=[pivot,confluence,support,pivot,distinct];
  const grouped=mergeOverlayLabels(originals);
  assert.deepEqual(grouped.map(item=>item.text),['Support','VAL']);
  assert.deepEqual(grouped[0].also.map(item=>item.text),['Confluence','PDH']);
  assert.match(overlayMeaning(pivot.key),/previous complete UTC day/);
  assert.match(overlayMeaning('sw:HL'),/confirmed swing low/);
  assert.ok(!('also' in confluence));
});

test('a forming wick cannot fill a gap and closed bars retire it at the retest threshold',()=>{
  const bull={dir:1,top:110,bot:100}, bear={...bull,dir:-1};
  const bars=closedPrefix([{l:106,h:104,open:false},{l:90,h:120,open:true}]);
  assert.deepEqual(trimFairValueGap(bull,bars,0,1),{...bull,top:106,top0:110,bot0:100,filled:0.4});
  assert.deepEqual(trimFairValueGap(bear,bars,0,1),{...bear,bot:104,top0:110,bot0:100,filled:0.4});
  assert.equal(trimFairValueGap(bull,[{l:102}],0,1),null);
  assert.equal(trimFairValueGap(bear,[{h:110}],0,1),null);
  assert.equal(trimFairValueGap(bull,bars,0,7),null);
});

test('saved Kraken candles and quote stay stale even immediately after disconnect',()=>{
  const now=Date.UTC(2026,11,9,9,30), time=now/1000-60;
  const snapshot={frame:'1m',checkedAt:now-1000,last:90000,bars:[{time}],offlineSaved:true};
  const saved=marketDisplay({snapshot,now});
  assert.equal(saved.state,'Stale');
  assert.equal(saved.quote.fresh,false);
  assert.equal(saved.historyFresh,false);
  assert.equal(saved.candleKind,'delayed');
  const trade={last:90001,at:now,executionAt:now-500,channel:'trade',transport:'direct'};
  const reconnected=marketDisplay({snapshot,ticker:trade,tickerConnected:true,now});
  assert.equal(reconnected.state,'Live');
  assert.equal(reconnected.quote.last,trade.last);
  assert.equal(reconnected.historyFresh,false);
});

import {asiaRanges, mergeSweeps, zoneInputs} from '../src/chart-data.js';

test('partial Asia needs a continuous closed 5m replacement from the same UTC day',()=>{
  const bars=Array.from({length:72},(_,i)=>({t:i*300,h:100-i,l:i,open:false}));
  const tail=[{t:19080,h:50,l:45,open:false},{t:21600,open:true}];
  assert.equal(asiaRanges(tail,60).last,null);
  assert.equal(asiaRanges(tail,60,bars.slice(1)).last,null);
  assert.equal(asiaRanges(tail,60,bars.map(b=>({...b,t:b.t-86400}))).last,null);
  assert.deepEqual(asiaRanges(tail,60,bars).last,{from:0,start:0,hi:100,lo:0,forming:false});
  assert.equal(asiaRanges(bars,300).last.forming,false);
  bars[71].open=true;
  assert.equal(asiaRanges(bars,300).last.forming,true);
  assert.equal(asiaRanges(tail,60,bars).last,null);
  assert.equal(asiaRanges(bars.filter((_,i)=>i!==10),300).last,null);
});
test('same candle can sweep two levels but a shared major pivot appears only once',()=>{
  const a={i:20,p:12,side:'buy'},b={...a,p:13},c={...a,i:15};
  assert.deepEqual(mergeSweeps([a],[c,{...a},b]),[c,a,b]);
});
test('forming price and volatility cannot move confirmed zone inputs',()=>{
  const bars=[{open:false,c:20},{open:true,c:56}];
  assert.deepEqual(zoneInputs(closedPrefix(bars),[2,39]),{price:20,atr:2});
  bars[1].open=false;
  assert.deepEqual(zoneInputs(closedPrefix(bars),[2,39]),{price:56,atr:39});
});
