import test from 'node:test';
import assert from 'node:assert/strict';
import {binanceHistory,binanceMessage,pollBinance} from '../web/binance.js';
import {closedFlow,createTape,futureValue} from '../web/flow.js';

const now = Date.UTC(2026,11,14,12);
const symbol = 'BTCUSDT';

test('closed CVD excludes forming volume and resets after missing or invalid taker data',()=>{
  const row = (i,buy)=>[now+i*60000,'11','12','10','11','10',now+(i+1)*60000-1,'110',2,buy];
  const flow = rows=>closedFlow(binanceHistory(rows,'1m',now+600000).bars,60);
  assert.deepEqual(flow([row(0,'7'),row(1,'3'),row(2,'10')]),[
    {time:now/1000,delta:4,cvd:4},{time:now/1000+60,delta:-4,cvd:0}
  ]);
  for(const bad of [null,'','-1','11','NaN']) assert.deepEqual(flow([row(0,'7'),row(1,bad),row(2,'7')]),[]);
  assert.deepEqual(flow([row(0,'7'),row(2,'3'),row(3,'1')]),[{time:now/1000+120,delta:-4,cvd:-4}]);
});

test('buyer-maker indicates sell and socket/poll overlap counts only once',async t=>{
  const tape = createTape();
  const trade = {s:symbol,e:'trade',t:21,T:now,p:'50000',q:'1',m:true};
  const socket = binanceMessage({stream:'btcusdt@trade',data:trade},now).batch[0];
  t.mock.method(globalThis,'fetch',async()=>Response.json([
    {id:21,time:now,price:'50000',qty:'1',isBuyerMaker:true},
    {id:22,time:now,price:'50000',qty:'0.25',isBuyerMaker:false}
  ]));
  assert.equal(tape.accept(socket,'direct').value,50000);
  for(const t of await pollBinance(new AbortController(),()=>now)) tape.accept(t,'poll');
  const sample = tape.read(now);
  assert.equal(sample.partial,true);
  assert.equal(sample.buy,0.25);
  assert.equal(sample.sell,1);
  assert.equal(sample.prints.length,1);
  assert.equal(tape.read(now+60000).sell,0);
  assert.equal(tape.read(now+3600001).prints.length,0);
});

test('missing maker side or gaps never invent buying',()=>{
  const tape = createTape();
  tape.accept({id:2,time:now,qty:9,price:50000},'direct');
  assert.deepEqual(tape.read(now),{buy:0,sell:0,partial:true,prints:[]});
});

test('perpetual snapshots handle signed rates, mismatched pairs, stale and malformed responses',()=>{
  const base = {symbol,time:now,openInterest:'123',lastFundingRate:'-0.0001'};
  assert.equal(futureValue('oi',base,now).value,123);
  assert.equal(futureValue('funding',base,now).value,-0.0001);
  for(const bad of [{symbol:'ETHUSDT'},{time:now-121000},{time:now+6000},{openInterest:'Infinity'}])
    assert.equal(futureValue('oi',{...base,...bad},now),undefined);
  const row = {symbol,timestamp:now-300000,longAccount:'0.75',shortAccount:'0.25'};
  assert.equal(futureValue('accounts',[row],now).value,3);
  assert.equal(futureValue('accounts',[{...row,shortAccount:'0.5'}],now),undefined);
  assert.equal(futureValue('accounts',[row],now+500000),undefined);
});
