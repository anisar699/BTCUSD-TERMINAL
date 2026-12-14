import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionTrades,profile,depthStats,liquidation,comparison,clusters} from '../web/microstructure.js';

test('footprint uses half-open time bounds, signed taker sides and observed bins only',()=>{
  const fills=[[0,10,5],[1,10.25,1],[2,10.5,3],[3,16,1],[4,35,1],[5,25,99]]
    .map(([time,price,qty])=>({time,price,qty,side:time===2?'sell':'buy'}));
  const p=profile(fills,1,5,5);
  assert.equal(p.total,6);
  assert.equal(p.poc.p,10);
  assert.equal(p.val,10);
  assert.equal(p.vah,20);
  assert.equal(p.poc.imbalance,'sell');
  assert.equal(p.poc.absorption,true);
  assert.equal(profile(fills,1,3,5).poc.absorption,false);
  assert.equal(profile(fills,9,12,5),null);
});

test('observed session deduplicates, flags missing IDs and removes old prints',()=>{
  const tape=sessionTrades();
  for(const id of [1,1,3])tape.add({id,time:1,side:'buy'},'direct');
  assert.equal(tape.read(2).rows.length,2);
  assert.ok(tape.read(2).partial);
  assert.equal(tape.read(3600002).rows.length,0);
});

test('pulling excludes book edges outside shared prices',()=>{
  const bids=[{p:10,v:1},{p:9,v:3},{p:8,v:8}];
  const asks=[{p:11,v:10},{p:12,v:1},{p:13,v:1},{p:14,v:1},{p:15,v:1}];
  const s=depthStats({bids:[{p:10.5,v:100},{p:10,v:2},{p:9,v:1}],asks},{bids,asks});
  assert.equal(s.bid.added,1);
  assert.equal(s.bid.removed,2);
  assert.equal(s.ask.wall,true);
});

test('forced order is mapped from filled quantity and average price, rejecting stale and foreign events',()=>{
  const o={s:'BTCUSDT',T:1000,S:'BUY',z:'2',ap:'51000',q:'40'};
  const event={e:'forceOrder',o};
  const sample=liquidation(event,2000);
  assert.equal(sample.side,'short');
  assert.equal(sample.value,102000);
  assert.equal(liquidation({...event,o:{...o,S:'SELL'}},2000).side,'long');
  for(const bad of [{s:'ETHUSDT'},{z:'0'},{ap:'NaN'},{S:'?'}])
    assert.equal(liquidation({...event,o:{...o,...bad}},2000),undefined);
  assert.equal(liquidation(event,32000),undefined);
  const group=clusters([sample,{...sample,time:2000}],2000,0.21);
  assert.equal(group.groups[0].count,2);
  assert.equal(group.squeeze,'Short');
  assert.equal(clusters([sample],2000,null).squeeze,null);
  assert.equal(clusters([sample],62000,0.3).spike,false);
  assert.equal(clusters([sample,sample],302000,0).groups.length,0);
});

test('cross-venue price conversion uses quoted USD per USDT, stale quotes suppressed',()=>{
  const q=price=>({price,time:100});
  const result=comparison(q(100),q(101),q(98),q(0.99),200);
  assert.equal(result.spread,1);
  assert.ok(Math.abs(result.basis-1)<1e-9);
  assert.equal(comparison(q(100),q(101),q(98),null,200).spread,undefined);
  assert.deepEqual(comparison(q(100),q(101),q(98),q(1),16100),{});
});
