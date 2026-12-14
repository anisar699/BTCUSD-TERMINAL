import test from 'node:test';
import assert from 'node:assert/strict';
import {flowPressure} from '../web/flow.js';

test('quick read uses observed buy/sell volume shares rather than signal counts',()=>{
  assert.deepEqual(flowPressure(3,1,true),{buy:75,sell:25});
  assert.deepEqual(flowPressure(0,5,true),{buy:0,sell:100});
  assert.equal(flowPressure(1.6,2.2,true).buy+flowPressure(1.6,2.2,true).sell,100);
});
test('quick read hides percentages for a stale feed or no observed volume',()=>{
  assert.equal(flowPressure(10,4,false),null);
  assert.equal(flowPressure(0,0,true),null);
  assert.equal(flowPressure(NaN,4,true),null);
});
