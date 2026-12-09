import test from 'node:test';
import assert from 'node:assert/strict';
import {barsAt, closedPrefix, completePeriod, terminalBars, utcDay, utcWeek} from '../src/chart-data.js';

const start = Date.UTC(2026, 11, 5) / 1000;
const bar = (time, final) => ({time, open:50000, high:50300, low:49800, close:50100, volume:12, final});

test('Kraken candles keep their timestamps and volume, and provisional updates cannot confirm structure', () => {
  const view = terminalBars([bar(start, true), bar(start+60, false), bar(start+180, false)]);
  assert.deepEqual(view[0], {t:start, o:50000, h:50300, l:49800, c:50100, v:12, open:false});
  assert.deepEqual(view.map(row => row.t), [start, start+60, start+180]);
  assert.deepEqual(closedPrefix(view), [view[0]]);
  assert.equal(terminalBars([bar(start, undefined)])[0].open, true);
});

test('replay exposes only confirmed closes up to the same cutoff across timeframes', () => {
  const minute = [bar(start, true), bar(start+60, true), bar(start+120, false)];
  const hourly = [bar(start-3600, true), bar(start, true)];
  assert.deepEqual(barsAt(minute, '1m', start+90), [minute[0]]);
  assert.deepEqual(barsAt(hourly, '1h', start+90), [hourly[0]]);
  assert.deepEqual(barsAt(hourly, '1h', start+3600), hourly);
  assert.deepEqual(barsAt(minute, '1m', Infinity), minute.slice(0,2));
});

test('BTC uses seven-day UTC weeks and suppresses prior levels from incomplete periods', () => {
  const day = 86400, monday = start + 2*day;
  assert.equal(utcDay(start+day), utcDay(start)+1);
  assert.equal(utcWeek(start+day), utcWeek(start));
  assert.equal(utcWeek(monday), utcWeek(start)+1);
  const first = monday-7*day;
  const complete = terminalBars(Array.from({length:7},(_,i) => bar(first+i*day,true)));
  assert.equal(completePeriod(complete,first,monday,day), true);
  assert.equal(completePeriod(complete.filter((_,i)=>i!==5),first,monday,day), false);
  assert.equal(completePeriod([...complete.slice(0,-1), {...complete.at(-1),open:true}],first,monday,day), false);
});

test('market regime uses closed candle inputs and waits for enough ATR history',async()=>{
  const {marketRegime}=await import('../src/chart-data.js');
  const candles=Array.from({length:125},(_,i)=>({c:1000+i,open:false}));
  const atr=Array.from({length:125},(_,i)=>i+1);
  assert.equal(marketRegime(candles.slice(0,20),atr),null);
  assert.equal(marketRegime(candles.slice(0,100),atr).volatility,null);
  assert.deepEqual(marketRegime(candles,[...atr,99999]),
    {kind:'Trending up',efficiency:1,percentile:100,volatility:'High'});
});
