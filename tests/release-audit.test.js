import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saTrack,saStats,spreadState} from '../src/setup-lifecycle.js';
import {dayStats,swingMarks} from '../src/chart-data.js';
import {trimFairValueGap,overlayMeaning} from '../src/chart-overlays.js';

test('missing execution candles leave targets, stops and pending entries unknown until backfill',()=>{
  const setup={d:1,entry:100,sl:90,sp:0,i:0,t:300,tps:[110,120,130]};
  const cfg={split:[100,0,0],hold:12,pend:3,be:false};
  const bar={t:0,o:100,c:100,h:101,l:99};
  for(const [extreme,expected] of [[{h:111},'TP1'],[{l:88},'SL']]){
    const last={...bar,...extreme,t:900};
    for(const limit of [false,true]){
      const interrupted=saTrack({...setup,limit},[bar,last],300,cfg);
      assert.equal(interrupted.status,'UNKNOWN');
      assert.deepEqual(saStats([{...interrupted,fill:1}]),[]);
      assert.equal(interrupted.ev.some(e=>e.k==='TP_HIT'||e.k==='SL_HIT'),false);
    }
    const repaired=saTrack(setup,[bar,{...bar,t:300},{...bar,t:600},last],300,cfg);
    assert.equal(repaired.status,expected);
    assert.equal(saStats([{...repaired,fill:repaired.fillI}])[0].n,1);
  }
});

test('live spread cap is absolute and an unavailable or inverted book waits',()=>{
  for(const value of [NaN,undefined,null,-1,Infinity])assert.equal(spreadState(value,25),'waiting');
  for(const value of [0,24.99,25])assert.equal(spreadState(value,25),'allowed');
  for(const value of [25.01,30])assert.equal(spreadState(value,25),'above');
});

test('day range incorporates executions between history refreshes, suppresses gaps and resets at UTC midnight',()=>{
  const bars=[{t:86400,h:103,l:97},{t:86700,h:101,l:98}];
  const range={day:1,high:108,low:93};
  assert.deepEqual(dayStats(bars,86701000,range),{high:108,low:93});
  assert.deepEqual(dayStats(bars.slice(1),86701000,range),{});
  assert.deepEqual(dayStats([{t:172800,h:101,l:99}],172801000,range),{high:101,low:99});
});

test('an untouched gap persists through ATR changes and a thin residual retires',()=>{
  const gap={top:102,bot:100};
  for(const dir of [1,-1]){
    const untouched=dir===1?{l:104}:{h:98};
    for(const atr of [10,20,10])assert.equal(trimFairValueGap({...gap,dir},[untouched],0,atr*.15).filled,0);
    assert.equal(trimFairValueGap({...gap,dir},[{h:101,l:101}],0,1.5),null);
  }
});

test('swing marks compare six prior same-side points and major breaks have explanations',()=>{
  const highs=[120,105,110,111,114,116,119,121].map(p=>({p,type:'H'}));
  assert.deepEqual(swingMarks(highs),['','LH','LH','LH','LH','LH','LH','HH']);
  assert.deepEqual(swingMarks([{type:'L',p:11},...highs,{type:'L',p:9}]).at(-1),'LL');
  assert.match(overlayMeaning('msM:CHoCH:1'),/Major swing.*reversed/);
});
