import {test} from 'node:test';
import assert from 'node:assert/strict';
import {alertable,candidate,closedMap,evidence,oiHistory,study} from '../web/confirmation.js';

function fixture(){
  const base=new Map(),oi=new Map(),middle=new Map(),higher=new Map();
  for(let t=0;t<100;t++) {
    base.set(t,{time:t,open:100,high:101,low:99,close:100,volume:10,buy:7,final:true});
    oi.set(t,100+t);
  }
  for(let i=-10;i<50;i++){
    middle.set(i*3,{close:100+i});
    higher.set(i*12,{close:100+i});
  }
  base.get(39).close=102;
  base.get(39).high=103;
  base.get(40).open=103;
  base.get(40).high=110;
  base.get(40).low=99;
  return {base,oi,middle,higher,step:1,midStep:3,highStep:12};
}

test('a confirmed close excludes forming bars, future context and unlagged OI',()=>{
  const c=fixture();
  assert.equal(closedMap([...c.base.values()],1,40).size,40);
  assert.equal(closedMap([{time:5,final:false}],1,10).size,0);
  const original=evidence(c,40);
  assert.equal(original.long.trigger,'Range break');
  assert.equal(original.long.score,6);
  c.base.get(40).close=1;
  c.middle.get(39).close=2;
  c.higher.get(36).close=3;
  c.oi.set(40,1);
  assert.deepEqual(evidence(c,40),original);
  c.oi.delete(39);
  assert.equal(candidate(evidence(c,40),3),undefined);
  c.base.delete(38);
  assert.equal(evidence(c,40),undefined);
});

test('lower price low with higher CVD and sweep is bullish, unknown flow stays unknown',()=>{
  const c=fixture();
  c.base.get(31).low=94;
  Object.assign(c.base.get(39),{low:90,close:100,high:101});
  const e=evidence(c,40);
  assert.equal(e.long.trigger,'Sweep & reclaim');
  assert.equal(e.long.tests[4],true);
  assert.equal(e.short.tests[4],false);
  delete c.base.get(31).buy;
  assert.equal(evidence(c,40).long.tests[4],null);
  c.higher.delete(24);
  assert.equal(evidence(c,40).long.tests[6],null);
});

test('interest only accepts matching exact UTC samples, rejects duplicates and future rows',()=>{
  const row={timestamp:300000,symbol:'BTCUSDT',sumOpenInterest:'10'};
  assert.equal(oiHistory([row],300,310).get(300),10);
  assert.equal(oiHistory([row,row],300,310).get(300),null);
  assert.equal(oiHistory([row],300,290).size,0);
  for(const changes of [{timestamp:299000},{symbol:'X'},{sumOpenInterest:'0'}])
    assert.equal(oiHistory([{...row,...changes}],300,310).size,0);
});

test('alerts require new confirmed input, current quotes and a fresh, unreported trigger',()=>{
  const e=evidence(fixture(),40);
  assert.equal(alertable(e,6,41,39,0,true).d,1);
  for(const args of [[7,41,39,0,true],[6,41,40,0,true],[6,41,39,40,true],[6,140,39,0,true],[6,39,0,0,true],[6,41,0,0,false]])
    assert.equal(alertable(e,...args),undefined);
});

test('study enters next open, charges costs, resolves ambiguous candles conservatively and never validates',()=>{
  const c=fixture();
  const r=study(c,5,10);
  assert.equal(r.trades[0].entry,103);
  assert.equal(r.trades[0].gross,-1);
  assert.equal(r.ambiguous,1);
  assert.ok(r.development.mean<-1);
  assert.equal(r.holdout[0].mean,null);
  assert.equal(r.validated,false);
  assert.throws(()=>study(c,0,0));
});

test('the split is purged and holdout results use both cost scenarios',()=>{
  const c=fixture();
  for(const t of [69,85])Object.assign(c.base.get(t),{high:104,close:103});
  c.base.get(86).high=110;
  const r=study(c,5,10);
  assert.equal(r.split,70);
  assert.equal(r.excluded,1);
  assert.equal(r.holdout[0].count,1);
  assert.ok(r.holdout[0].mean>r.holdout[1].mean);
  c.base.delete(86);
  assert.equal(study(c,5,10).holdout[0].count,0);
});
