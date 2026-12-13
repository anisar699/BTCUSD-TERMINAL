import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDepth,bidShare} from '../web/overview.js';

test('Overview reads each exchange book separately and keeps BTC quantities',()=>{
  const raw={asks:[['102','0.3'],['104','0.2']],bids:[['101','1.3'],['100','2']]};
  const kraken={result:{XXBTZUSD:raw}};
  assert.deepEqual(parseDepth(raw,'binance'),parseDepth(kraken,'kraken'));
  assert.deepEqual(parseDepth(raw,'binance').asks[0],{p:102,v:0.3});
  assert.throws(()=>parseDepth(kraken,'binance'));
  assert.throws(()=>parseDepth(raw,'kraken'));
});
test('Overview rejects empty, crossed, invalid or unsorted books',()=>{
  for(const bids of [[],[[102,2]],[[100,0]],[[99,1],[100,1]],[[98,'NaN']]])
    assert.throws(()=>parseDepth({asks:[[102,1]],bids},'binance'));
});

test('depth percentages use BTC size on the nearest twenty levels per side',()=>{
  const {bids,asks}=parseDepth({
    bids:Array.from({length:21},(_,i)=>[100-i,i===20?1000:3]),
    asks:Array.from({length:20},(_,i)=>[101+i,1])
  },'binance');
  assert.equal(bidShare(bids,asks),75);
  assert.equal(bidShare(asks,bids),25);
});
