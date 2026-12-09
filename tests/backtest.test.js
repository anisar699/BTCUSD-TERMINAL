import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBacktestCsv,runBacktest} from '../src/backtest.js';
const start=Date.UTC(2025,0,1)/1000;
const make=(length)=>'time,open,high,low,close,volume\n'+Array.from({length},(_,i)=>{
 const p=10000+Math.sin(i/8)*300+i/3;
 return [start+i*300,p,p+1,p-1,p,50].join(',');
}).join('\n');
test('rejects duplicate timestamps and files whose columns misidentify candles',()=>{
 const csv=make(105);
 assert.throws(()=>parseBacktestCsv(csv.replace(/time,open/,'timestamp,open')),/Expected/);
 const parts=csv.split('\n');parts[3]=parts[2];
 assert.throws(()=>parseBacktestCsv(parts.join('\n')),/out-of-order/);
});
test('short data cannot satisfy the holdout or set a validated badge',()=>{
 const r=runBacktest(parseBacktestCsv(make(600)),[1,2]);
 assert.equal(r.fullHistory,false);
 assert.equal(r.validated,false);
 assert.equal(r.rows.length,2);
 assert.ok(r.rows.every(x=>!x.meetsNumericalRule));
 assert.throws(()=>runBacktest(parseBacktestCsv(make(300)),[3,1]),/increasing/);
});
test('research rejects open and future rows until the exact candle close',()=>{
 const csv=make(100), last=(start+99*300)*1000, closed=last+300_000;
 assert.throws(()=>parseBacktestCsv(csv,last),/row 101 has not closed yet/);
 assert.throws(()=>parseBacktestCsv(csv,closed-1),/row 101 has not closed yet/);
 assert.equal(parseBacktestCsv(csv,closed).length,100);
});
