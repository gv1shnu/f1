import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeSnapshot, decodeSnapshot, validCommand, VERSION, RESET, PAUSE } from '../public/js/wire.js';
import { Circuit } from '../public/js/circuit.js';
import { Car } from '../public/js/car.js';
import { Prediction } from '../public/js/prediction.js';
import { opponentDetail } from '../public/js/opponent-lod.js';
const peer=(id=1)=>({id,color:'#aabbcc',name:'Räcer 🏎️',state:{x:-19.123,z:192.99,h:-2.6,s:-.69,speed:-13.21,seq:788,reset:3,lap:9,progress:.1234,elapsed:23455,bestLap:65320,lastLap:67000,active:true,valid:true}});
test('binary snapshots round-trip control state and unicode with small bounded payload',()=>{
  const ps=Array.from({length:16},(_,i)=>peer(i+1));
  const data=encodeSnapshot(102,Date.now(),ps), decoded=decodeSnapshot(data);
  assert.equal(decoded.players.length,16);assert.equal(decoded.tick,102);
  const a=ps[0], b=decoded.players[0];
  assert.equal(a.name,b.name);assert.equal(a.color,b.color);assert.equal(b.state.speed,-13.21);
  assert.ok(Math.abs(a.state.x-b.state.x)<.006);assert.ok(Math.abs(a.state.h-b.state.h)<.0001);
  assert.equal(b.state.bestLap,65320);assert.equal(b.state.lastLap,67000);
  assert.ok(data.length<JSON.stringify({type:'snapshot',players:ps}).length*.35);
  assert.equal(decodeSnapshot(data.subarray(0,data.length-1)),null);
  const copy=data.slice();copy[0]=VERSION+1;assert.equal(decodeSnapshot(copy),null);
  assert.equal(decodeSnapshot(encodeSnapshot(1,0,[peer(),peer()])),null);
});
test('command validation rejects illegal flags, sequence and position-only state',()=>{
  assert.ok(validCommand({type:'input',seq:0,mask:RESET|PAUSE}));
  for(const msg of [{type:'state',x:100},{type:'input',seq:-1,mask:0},{type:'input',seq:1,mask:128},{type:'input',seq:1,mask:NaN}]) assert.ok(!validCommand(msg));
});
test('prediction replays only unacknowledged steps, not an already acked command',()=>{
  const track=new Circuit(), client=new Car(track), server=new Car(track);
  let seq=0;const prediction=new Prediction(client,()=>seq++);
  prediction.reconcile(server.authoritativeState(-1));
  prediction.step({throttle:true},1/60);
  for(let i=0;i<3;i++) server.update(1/60,{throttle:true});
  prediction.reconcile(server.authoritativeState(0));
  prediction.step({throttle:true},1/60);prediction.step({throttle:true},1/60);
  assert.ok(Math.abs(client.speed-server.speed)<1e-8);
  prediction.step({throttle:true},1/60);
  prediction.reconcile(server.authoritativeState(0));
  assert.ok(Math.abs(client.speed-server.speed-34/60)<1e-8);
});
test('LOD thresholds include hysteresis and cull distant cars',()=>{
  assert.equal(opponentDetail(96,'near'),'far');assert.equal(opponentDetail(80,'far'),'far');
  assert.equal(opponentDetail(74,'far'),'near');assert.equal(opponentDetail(261),'hidden');
  assert.equal(opponentDetail(240,'hidden'),'hidden');assert.equal(opponentDetail(234,'hidden'),'far');
});
