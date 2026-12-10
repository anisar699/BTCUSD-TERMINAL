import test from 'node:test';
import assert from 'node:assert/strict';
import {closedPrefix,swings,trueRange,wilder} from '../src/chart-data.js';
import {chartPatterns,closedChartShapes,patTri,tlAt,trendLines} from '../src/chart-patterns.js';

const step=900;
const start=1796904000;
const turns=(prices,width=8)=>{
  const bars=[];
  for(let i=1;i<prices.length;i++)for(let k=1;k<=width;k++){
    const c=prices[i-1]+(prices[i]-prices[i-1])*k/width, o=bars.at(-1)?.c??prices[0];
    bars.push({t:start+bars.length*step,o,h:Math.max(o,c)+0.2,l:Math.min(o,c)-0.2,c,v:100,open:false});
  }
  return bars;
};
const mirror=prices=>prices.map(value=>230-value);
const atr=bars=>wilder(trueRange(bars),14);
const detect=bars=>closedChartShapes(bars,swings(closedPrefix(bars),4,step),atr(bars),step);
const tops=[100,100,110,100,110.2,95,94];
const shoulders=[100,100,110,103,118,104,110.3,98,97];
const ascending=[100,100,110,101,110.1,104.5,110,107,109.8];
const closeEnough=(actual,expected)=>assert.ok(Math.abs(actual-expected)<0.011,actual+' should be near '+expected);

const cases=[
  ['dtop',tops,'broken',89.3],
  ['dbot',mirror(tops),'broken',140.7],
  ['hs',shoulders,'broken',89.65],
  ['ihs',mirror(shoulders),'broken',140.35],
  ['asc',[...ascending,115],'broken',116.044],
  ['desc',[120,120,110,119,110.1,115.5,110,113,110.2],'forming',null],
  ['sym',[100,100,112,101,110,103,108.5,104.5,107.2,105.5],'broken',100.65],
  ['bflag',[100,100,112,109,116],'broken',124.6],
  ['rflag',[120,120,108,111,104],'broken',95.4]
];

for(const [kind,prices,state,target] of cases)test('detects the '+kind+' pattern with the expected state and target',()=>{
  const bars=turns(prices);
  const shape=chartPatterns(bars,swings(bars,4,step),atr(bars),true).find(x=>x.kind===kind);
  assert.ok(shape,kind);
  assert.equal(shape.state,state);
  if(target===null)assert.equal(shape.target,null);
  else closeEnough(shape.target,target);
  if(patTri(shape))assert.equal(shape.area[0].i,Math.max(shape.lines[0].i0,shape.lines[1].i0));
});

test('replay confirms a break on a close and invalidates its target on a later failed break',()=>{
  const bars=turns(tops), found=detect(bars).patterns.find(x=>x.kind==='dtop');
  assert.equal(found.brk,37);
  const before=detect(bars.slice(0,found.brk));
  const open={...bars[found.brk],open:true};
  assert.deepEqual(detect([...bars.slice(0,found.brk),open]),before);
  assert.ok(!before.patterns.some(shape=>shape.kind==='dtop'&&shape.state==='broken'));
  const later=[100,105,110.1,110.5].map((c,i)=>({t:bars.at(-1).t+(i+1)*step,o:c,h:c+0.2,l:c-0.2,c,v:100,open:false}));
  const failed=detect([...bars,...later]).patterns.find(x=>x.kind==='dtop');
  assert.equal(failed.state,'failed');
  assert.equal(failed.brk,found.brk);
  assert.equal(failed.fail,51);
});

test('a gap discards cross-gap shapes and keeps logical indexes correct for later shapes',()=>{
  const bars=turns(tops), gapAt=29;
  const gapped=bars.map((bar,i)=>i<gapAt?bar:{...bar,t:bar.t+step});
  assert.ok(!detect(gapped).patterns.some(shape=>shape.kind==='dtop'));
  const old=bars.slice(0,12), next=bars.map(bar=>({...bar,t:bar.t+13*step}));
  const found=detect([...old,...next]).patterns.find(x=>x.kind==='dtop');
  assert.equal(found.start,27);
  assert.equal(found.brk,49);
  assert.equal(found.pts[0].i,27);
  assert.equal(found.lines[0].i1,49);
});

test('trend lines follow confirmed swings and report breaks on either side',()=>{
  const prices=[100,100,106,103,110,107,114,111,118];
  const up=detect(turns(prices)).lines.find(line=>line.kind==='up');
  const down=detect(turns(mirror(prices))).lines.find(line=>line.kind==='down');
  assert.deepEqual([up.i0,up.i1,up.touches,up.state],[23,55,3,'intact']);
  assert.ok(down.slope<0);
  closeEnough(tlAt(up,39),106.8);
  const bars=turns([...prices,100,99]);
  const broken=trendLines(bars,swings(bars,4,step),atr(bars)).find(line=>line.kind==='up');
  assert.equal(broken.state,'broken');
  assert.ok(broken.brk>broken.i1);
});
