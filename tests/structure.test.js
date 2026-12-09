import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStructure,ema,replayLength,riskSize} from '../src/structure.js';
const t=Date.UTC(2026,0,3)/1000, step=300;
const b=(i,h,l,c,final=true,o=c)=>({time:t+i*step,open:o,high:h,low:l,close:c,final});
const pivot=[b(0,100,95,98),b(1,102,97,100),b(2,106,100,103),b(3,104,97,99),b(4,103,96,98)];
test('pivot is not marked until both right-side candles are final; BOS uses a later close',()=>{
 assert.equal(analyzeStructure(pivot.slice(0,4),5).events.length,0);
 const x=analyzeStructure([...pivot,b(5,108,100,107,false)],5);
 assert.equal(x.events.at(-1).label,'Swing high');
 assert.equal(x.events.at(-1).confirmedAt,t+5*step);
 const y=analyzeStructure([...pivot,b(5,108,100,107)],5);
 assert.equal(y.events.at(-1).label,'BOS');
 assert.equal(y.events.at(-1).price,106);
});
test('wick sweep is not a close break and is not duplicated',()=>{
 const x=analyzeStructure([...pivot,b(5,108,99,104),b(6,110,100,103)],5);
 assert.equal(x.events.filter(e=>e.type==='sweeps').length,1);
 assert.equal(x.events.filter(e=>e.type==='breaks').length,0);
});
test('a gap resets swing structure before a subsequent apparent break',()=>{
 const x=analyzeStructure([...pivot,b(6,110,108,109)],5);
 assert.equal(x.events.filter(e=>e.type==='breaks').length,0);
 assert.equal(x.zones.length,0);
});
test('bullish FVG is born only at candle three close and is later filled',()=>{
 const bars=[b(0,100,94,97),b(1,107,99,104),b(2,110,104,108),b(3,108,99,104)];
 const x=analyzeStructure(bars.slice(0,3),5).zones[0];
 assert.deepEqual([x.low,x.high,x.confirmedAt,x.closedAt],[100,104,t+3*step,undefined]);
 assert.equal(analyzeStructure(bars,5).zones[0].closedAt,t+3*step);
});
test('UTC prior day includes Saturday and excludes incomplete coverage',()=>{
 const bars=Array.from({length:288},(_,i)=>b(i,105+i,90,100));
 assert.equal(analyzeStructure(bars,5).prior.find(x=>x.label==='PDH').price,392);
 bars.splice(55,1);
 assert.equal(analyzeStructure(bars,5).prior.find(x=>x.label==='PDH'),undefined);
});
test('weekly levels roll on Monday at UTC midnight',()=>{
 const monday=Date.UTC(2026,0,5)/1000;
 const bars=Array.from({length:7},(_,i)=>({time:monday+i*86400,open:90,high:115+i,low:85,close:100,final:true}));
 assert.equal(analyzeStructure(bars,1440).prior.find(x=>x.label==='PWH').price,121);
});
test('order-block origin stays inside a contiguous segment',()=>{
 const afterGap=pivot.map((x,i)=>({...x,time:t+(i+3)*step}));
 const x=analyzeStructure([b(0,99,90,92,true,98),...afterGap,b(8,110,105,109)],5);
 assert.equal(x.zones.filter(z=>z.type==='blocks').length,0);
 afterGap[3]={...afterGap[3],open:102};
 assert.equal(analyzeStructure([...afterGap,b(8,110,105,109)],5).zones.find(z=>z.type==='blocks').originTime,t+6*step);
});
test('replay cursor bounds, EMA, and exact 1 BTC position maths',()=>{
 assert.deepEqual([replayLength(4,100),replayLength(50,2),replayLength(100),replayLength(0,4)],[4,2,55,0]);
 assert.deepEqual([replayLength(5,0),replayLength(5,1),replayLength(5,2),replayLength(5,5)],[1,1,2,5]);
 assert.equal(ema(pivot,2)[0].value,98);
 assert.deepEqual(riskSize({entry:100000,stop:99510,equity:10000,riskPct:1,cost:10}),{size:.2,risk:100,perBtc:500});
 assert.equal(riskSize({entry:10,stop:10,equity:10000,riskPct:1}),null);
});

test('UTC VWAP resets on midnight and Bollinger waits for a complete window',async()=>{
 const {overlays,crossed}=await import('../src/indicators.js');
 const vals=[{time:86340,close:10,high:10,low:10,volume:2},{time:86400,close:30,high:30,low:30,volume:10}];
 const x=overlays(vals,2);
 assert.deepEqual(x.vwap.map(q=>q.value),[10,30]);
 assert.deepEqual(x.middle.map(q=>q.value),[20]);
 assert.deepEqual(x.upper.map(q=>q.value),[40]);
 assert.ok(crossed(10,20,20));assert.ok(!crossed(20,21,20));assert.ok(!crossed(null,20,15));
});
test('a forming tail cannot retire a zone or produce a confirmed event',()=>{
 const x=analyzeStructure([b(0,100,94,97),b(1,107,99,104),b(2,110,104,108),b(3,108,99,104,false)],5);
 assert.equal(x.zones[0].closedAt,undefined);
 assert.ok(x.events.every(e=>e.time<t+3*step));
});

test('momentum metrics wait for warm-up and give neutral results on flat prices',async()=>{
 const {rsi,macd}=await import('../src/momentum.js');
 const rows=Array.from({length:40},(_,i)=>b(i,105,95,100));
 assert.equal(rsi(rows.slice(0,14)).length,0);
 assert.equal(rsi(rows)[0].value,50);
 assert.equal(macd(rows.slice(0,33)).length,0);
 assert.equal(macd(rows).at(-1).hist,0);
 assert.equal(rsi(rows.map((x,i)=>({...x,close:100+i}))).at(-1).value,100);
});
