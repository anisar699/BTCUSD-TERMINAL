import test from 'node:test';
import assert from 'node:assert/strict';
import {flickVelocity,radiansPerPixel,spinStep,MAX_SPIN} from '../web/coin-spin.js';

test('coin follows drag direction and a faster swipe gives a faster bounded spin',()=>{
  assert.ok(Math.abs(radiansPerPixel(100)*118-Math.PI*2)<1e-9);
  assert.equal(flickVelocity(20,100,100),-flickVelocity(-20,100,100));
  assert.ok(flickVelocity(40,45,110)>flickVelocity(40,180,110));
  assert.equal(flickVelocity(1000,1,100),MAX_SPIN);
  assert.equal(flickVelocity(NaN,80,100),0);
  assert.equal(flickVelocity(10,0,100),0);
});
test('inertia can make full revolutions and settles with consistent friction',()=>{
  const one=spinStep(0,MAX_SPIN,1);
  const q=spinStep(0,MAX_SPIN,.5);
  const two=spinStep(q.angle,q.velocity,.5);
  assert.ok(one.angle>Math.PI*2);
  assert.ok(Math.abs(one.angle-two.angle)<1e-10);
  assert.ok(Math.abs(one.velocity-two.velocity)<1e-10);
  const stopped=spinStep(0,-MAX_SPIN,4);
  assert.equal(stopped.velocity,0);
  assert.ok(stopped.angle<-Math.PI*2);
});
