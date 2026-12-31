import test from 'node:test';
import assert from 'node:assert/strict';
import { powertrain, surfaceMix, relativeAudio, MAX_PEER_VOICES, MAX_CROWD_VOICES } from '../public/js/audio.js';

test('V6 four-stroke firing rate follows RPM, not just road speed',()=>{
  const idle=powertrain(0,'N',false),rev=powertrain(0,'N',true);
  assert.equal(idle.firing,idle.rpm/20);
  assert.ok(rev.rpm>idle.rpm);
  const before=powertrain(41.9/3.6,'1',true),after=powertrain(42.1/3.6,'2',true);
  assert.ok(before.rpm>11000);assert.ok(after.rpm<7000);
  assert.ok(powertrain(-10,'R',true).firing>0);
});
test('surface events are speed and location sensitive',()=>{
  const idle=surfaceMix(0,0,0,false,false);
  assert.deepEqual(idle,{wind:0,kerb:0,rough:0,tyre:0});
  const road=surfaceMix(60,0,0,false,false);
  const kerb=surfaceMix(60,0,8.7,false,false);
  const runoff=surfaceMix(60,0,12,false,false);
  assert.equal(road.kerb,0);assert.ok(kerb.kerb>0);assert.equal(kerb.rough,0);
  assert.ok(runoff.rough>0);assert.equal(runoff.kerb,0);
  assert.ok(surfaceMix(60,1,0,true,true).tyre>road.tyre);
});
test('opponents pan relative to driver heading and Doppler changes as they pass',()=>{
  const driver={x:0,z:0,heading:0,speed:0};
  assert.equal(relativeAudio(driver,{x:12,z:0}).pan,1);
  assert.equal(relativeAudio(driver,{x:-12,z:0}).pan,-1);
  assert.ok(relativeAudio(driver,{x:0,z:20,speed:80,heading:Math.PI}).doppler>1);
  assert.ok(relativeAudio(driver,{x:0,z:20,speed:80,heading:0}).doppler<1);
  assert.ok(relativeAudio({...driver,heading:Math.PI},{x:12,z:0}).pan<0);
  assert.ok(Number.isFinite(relativeAudio(driver,{x:0,z:0,speed:0}).doppler));
  assert.equal(MAX_PEER_VOICES,6);assert.equal(MAX_CROWD_VOICES,4);
});
