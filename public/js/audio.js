// Original Web Audio racing mix. Audio is independent of the video frame rate.
// Recorded engine textures are deliberately secondary to an RPM-driven V6 pulse model.
import { TRACK_HALF_WIDTH } from './circuit.js';

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const lerp = (a,b,t) => a + (b-a)*t;
const TAU = Math.PI * 2;
export const MAX_PEER_VOICES = 6, MAX_CROWD_VOICES = 4;

export function powertrain(speed, gear, throttle) {
  const kmh = Math.abs(finite(speed)) * 3.6;
  const g = Number(gear);
  const phase = Number.isInteger(g) && g >= 1 && g <= 8
    ? clamp((kmh - 42*(g-1))/42) : 0;
  const rpm = gear === 'N' ? (throttle ? 8200 : 3900)
    : gear === 'R' ? lerp(4800,8500,clamp(kmh/50))
    : lerp(6400,11800,phase);
  return { rpm, gear, load: throttle ? 1 : .27, firing: rpm/20 };
}
export function surfaceMix(speed, steer, offset, braking, handbrake) {
  const v = clamp(Math.abs(finite(speed))/92);
  const edge = Math.abs(finite(offset));
  const kerb = edge >= TRACK_HALF_WIDTH - .65 && edge <= TRACK_HALF_WIDTH + 1.4;
  const rough = edge > TRACK_HALF_WIDTH + 1.4;
  return {
    wind: Math.pow(v,1.6),
    kerb: kerb ? Math.min(1,v*2.2) : 0,
    rough: rough ? Math.min(1,v*2.8) : 0,
    tyre: clamp(Math.abs(finite(steer))*v*v*1.7 + (braking ? v*.42 : 0) + (handbrake ? v*.95 : 0)),
  };
}
export function relativeAudio(listener, source) {
  const dx = finite(source.x)-finite(listener.x), dz = finite(source.z)-finite(listener.z);
  const distance = Math.hypot(dx,dz);
  const h = finite(listener.heading);
  // The camera looks along +Z at heading 0, so camera-right is world -X.
  const pan = clamp((-dx*Math.cos(h)+dz*Math.sin(h))/Math.max(1,distance),-1,1);
  const lv = finite(listener.speed), sv = finite(source.speed), sh=finite(source.heading);
  const approach = distance < .01 ? 0 :
    ((lv*Math.sin(h)-sv*Math.sin(sh))*dx + (lv*Math.cos(h)-sv*Math.cos(sh))*dz)/distance;
  return { distance, pan, doppler: clamp(343/(343-clamp(approach,-100,100)),.75,1.35) };
}
// Bound automation queues, including browsers with a suspended/stalled audio clock.
const targets = new WeakMap();
const smooth = (parameter,value,t,tau=.07) => {
  if (!Number.isFinite(value) || Math.abs((targets.get(parameter) ?? Infinity)-value)<.0005) return;
  parameter.cancelScheduledValues(t);
  parameter.setTargetAtTime(value,t,tau);
  targets.set(parameter,value);
};
export class GameAudio {
  constructor() {
    this.ctx=null; this.ready=false; this.muted=false; this.master=null;
    this._buffers={}; this.peers=new Map(); this.crowds=new Map();
    this.lastGear=null; this.shiftUntil=0; this.lastRpm=3900; this.lastSpatial=-Infinity;
    this.stands=[]; this._initPromise=null; this.lastUpdate=-Infinity; this.lastAudioClock=-1; this.clockMoving=false;
    this.assets={ engine:0,crowd:false };
  }

  init(stands=[]) {
    if (this._initPromise) { this.resume(); return this._initPromise; }
    this.stands=stands.map((s,i)=>({id:i,x:s.group.position.x,z:s.group.position.z,count:s.fans.length}));
    this._initPromise=this._start();
    return this._initPromise;
  }
  resume() { if(this.ctx && this.ctx.state!=='running' && this.ctx.state!=='closed') this.ctx.resume().catch(()=>{}); }
  async _start() {
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return;
    const c=this.ctx=new AC();
    // Resume during the user gesture, before fetching.
    c.resume().catch(()=>{});
    this.master=c.createGain();this.master.gain.value=this.muted?0:.75;
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-16;limiter.knee.value=14;limiter.ratio.value=6;
    limiter.attack.value=.004;limiter.release.value=.15;
    this.master.connect(limiter);limiter.connect(c.destination);
    this.cabin=c.createBiquadFilter();this.cabin.type='lowpass';this.cabin.frequency.value=4800;this.cabin.connect(this.master);
    const real=new Float32Array(9), imag=new Float32Array([0,1,.46,.3,.18,.12,.09,.06,.04]);
    this.pulseWave=c.createPeriodicWave(real,imag);
    this.engine=this._pulse(this.cabin);
    this.engine.osc.frequency.value=195;this.engine.gain.gain.value=.055;
    this.textureBus=c.createGain();this.textureBus.connect(this.cabin);
    this.engineLayers=[];
    this.noiseBuffer=this._noiseBuffer();
    this.wind=this._noiseLayer('lowpass',800,this.cabin);
    this.tyre=this._noiseLayer('bandpass',1250,this.cabin,2);
    this.rough=this._noiseLayer('bandpass',480,this.cabin,.65);
    this.kerb=this._noiseLayer('lowpass',250,this.cabin);
    // Tremolo at tyre/kerb strike frequency.
    this.kerbMod=c.createOscillator();this.kerbMod.type='square';this.kerbMod.frequency.value=12;
    const mod=c.createGain();mod.gain.value=.45;const depth=c.createGain();depth.gain.value=.5;
    this.kerb.filter.disconnect();this.kerb.filter.connect(depth);depth.connect(this.cabin);
    this.kerbMod.connect(mod);mod.connect(depth.gain);this.kerbMod.start();
    this.turbo=c.createOscillator();this.turbo.type='sine';this.turbo.frequency.value=1300;
    this.turboGain=c.createGain();this.turboGain.gain.value=0;this.turbo.connect(this.turboGain);this.turboGain.connect(this.cabin);this.turbo.start();
    this.ready=true;
    // Playback works even when an optional clip is missing. No autoplay until the grid gesture.
    const loaded=await Promise.allSettled([
      this._load('audio/engine.ogg'),this._load('audio/engine_hi.ogg'),this._load('audio/hybrid-engine.mp3'),this._load('audio/crowd.mp3')
    ]);
    for(let i=0;i<3;i++) if(loaded[i].status==='fulfilled'){
      const layer=this._loop(loaded[i].value,this.textureBus,0);this.engineLayers.push({ ...layer,index:i });this.assets.engine++;
    }
    if(loaded[3].status==='fulfilled'){this.crowdBuffer=loaded[3].value;this.assets.crowd=true;}
    else this.crowdBuffer=this._crowdFallback();
  }
  async _load(url) {
    if(this._buffers[url])return this._buffers[url];
    const r=await fetch(url);if(!r.ok)throw Error('Audio HTTP '+r.status);
    const decoded=await this.ctx.decodeAudioData(await r.arrayBuffer());
    // Crossfade the wrap in decoded PCM so long recording loops do not click.
    const n=Math.min(Math.floor(decoded.sampleRate*.12),Math.floor(decoded.length/4));
    const loop=this.ctx.createBuffer(decoded.numberOfChannels,decoded.length-n,decoded.sampleRate);
    for(let k=0;k<decoded.numberOfChannels;k++){
      const x=decoded.getChannelData(k),y=loop.getChannelData(k);
      y.set(x.subarray(0,y.length));
      for(let j=0;j<n;j++) { const u=j/n; y[j]=x[y.length+j]*(1-u)+x[j]*u; }
    }
    return this._buffers[url]=loop;
  }
  _noiseBuffer() {
    const c=this.ctx,b=c.createBuffer(1,c.sampleRate*3,c.sampleRate),d=b.getChannelData(0);
    let f=0;for(let i=0;i<d.length;i++){const w=Math.random()*2-1;f=.91*f+.09*w;d[i]=.56*w+f*.85;}
    return b;
  }
  _crowdFallback() {
    // Diffuse crowd-like murmur, used only if the original ambience file cannot load.
    const c=this.ctx,b=c.createBuffer(1,c.sampleRate*4,c.sampleRate),d=b.getChannelData(0);
    let x=0,y=0;for(let i=0;i<d.length;i++){let w=Math.random()*2-1;x=.98*x+.02*w;y=.91*y+.09*w;
      d[i]=(y-x)*2*(.65+.23*Math.sin(TAU*i/d.length)+.09*Math.sin(5*TAU*i/d.length));}
    return b;
  }
  _loop(buffer,destination,volume=0,offset=0) {
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=volume;source.connect(gain);gain.connect(destination);
    source.start(0,offset%buffer.duration);return {source,gain};
  }
  _pulse(destination) {
    const c=this.ctx,osc=c.createOscillator(),gain=c.createGain(),filter=c.createBiquadFilter();
    osc.setPeriodicWave(this.pulseWave);gain.gain.value=0;filter.type='lowpass';filter.frequency.value=1700;
    osc.connect(filter);filter.connect(gain);gain.connect(destination);osc.start();
    return {osc,filter,gain};
  }
  _noiseLayer(type,frequency,destination,q=.7) {
    const f=this.ctx.createBiquadFilter();f.type=type;f.frequency.value=frequency;f.Q.value=q;
    f.connect(destination);return {...this._loop(this.noiseBuffer,f),filter:f};
  }
  _panner() {
    const c=this.ctx;
    if(c.createStereoPanner)return c.createStereoPanner();
    return c.createGain();
  }
  _spatialVoice(kind,id) {
    const c=this.ctx,pan=this._panner(),filter=c.createBiquadFilter();filter.type='lowpass';
    filter.frequency.value=2200;filter.connect(pan);pan.connect(this.master);
    const voice=kind==='peer'?this._pulse(filter):this._loop(this.crowdBuffer,filter,0,id*.71);
    return {...voice,pan,air:filter};
  }
  _disposeVoice(v) {
    const t=this.ctx.currentTime,source=v.osc||v.source;
    const cleanup=()=>{for(const n of [v.osc,v.source,v.filter,v.gain,v.air,v.pan])n?.disconnect();};
    // A headless device may have no advancing audio clock: do not accumulate dormant graphs.
    if(!this.clockMoving || this.ctx.state!=='running'){
      try{source.stop();}catch{} cleanup(); return;
    }
    smooth(v.gain.gain,0,t,.025);
    source.onended=cleanup;
    try{source.stop(t+.12);}catch{cleanup();}
  }
  _reconcile(map, candidates, kind, listener,t) {
    const keep=new Set(candidates.map(o=>o.id));
    for(const [id,v] of map)if(!keep.has(id)){this._disposeVoice(v);map.delete(id);}
    for(const o of candidates){
      let v=map.get(o.id);if(!v){v=this._spatialVoice(kind,o.id);map.set(o.id,v);}
      const {distance,pan,doppler}=relativeAudio(listener,o);
      if(v.pan.pan)smooth(v.pan.pan,pan,t,.12);
      if(kind==='peer'){
        const p=powertrain(o.speed,o.gear,false);
        smooth(v.osc.frequency,p.firing*doppler,t,.075);
        smooth(v.filter.frequency,1400+clamp(Math.abs(o.speed)/92)*1400,t);
        smooth(v.gain.gain,.23*(1/(1+(distance/9)**1.5)),t,.12);
        smooth(v.air.frequency,lerp(950,4500,1-clamp(distance/100)),t,.12);
      }else{
        const amount=clamp(o.count/280,.3,1.2);
        smooth(v.gain.gain,.24*amount/(1+(distance/28)**1.7),t,.22);
        smooth(v.air.frequency,lerp(650,3100,1-clamp(distance/125)),t,.25);
      }
    }
  }
  _shift(t,down) {
    this.shiftUntil=t+.12;
    const c=this.ctx, f=c.createBiquadFilter();f.type='bandpass';f.frequency.value=down?660:330;f.Q.value=.9;
    const src=c.createBufferSource(),g=c.createGain();src.buffer=this.noiseBuffer;
    src.connect(f);f.connect(g);g.connect(this.cabin);g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.001,t+.13);
    src.start(t,Math.random());src.stop(t+.14);src.onended=()=>{src.disconnect();f.disconnect();g.disconnect();};
  }
  update(state,peers=[],now=performance.now()) {
    if(!this.ready||this.muted||!state||now-this.lastUpdate<40)return;
    this.lastUpdate=now;
    const t=this.ctx.currentTime,p=powertrain(state.speed,state.gear,state.throttle);
    this.clockMoving=t>this.lastAudioClock;
    this.lastAudioClock=t;
    const s=surfaceMix(state.speed,state.steer,state.offset,state.brake,state.handbrake);
    const numeric=Number(state.gear),prev=Number(this.lastGear);
    if(this.clockMoving&&this.ctx.state==='running'&&Number.isInteger(numeric)&&Number.isInteger(prev)&&numeric!==prev)this._shift(t,numeric<prev);
    this.lastGear=state.gear;
    const cut=t<this.shiftUntil? .20:1;
    const load=p.load;
    this.lastRpm=lerp(this.lastRpm,p.rpm,.35);
    const rev=clamp((this.lastRpm-3900)/7900);
    smooth(this.engine.osc.frequency,this.lastRpm/20,t,.045);
    smooth(this.engine.filter.frequency,900+rev*3300+load*900,t);
    smooth(this.engine.gain.gain,(.06+rev*.11+load*.065)*cut,t,.035);
    // Equal-power recording crossfade; synthesized firing pulses retain the V6 character.
    for(const layer of this.engineLayers){
      const cross=layer.index===0?Math.cos(rev*Math.PI/2):layer.index===1?Math.sin(rev*Math.PI/2):lerp(.35,1,rev);
      smooth(layer.source.playbackRate,clamp(this.lastRpm/([7200,10500,10000][layer.index]),.48,1.7),t,.06);
      const weight=layer.index===2?(.16+load*.20):(.035+load*.055);
      smooth(layer.gain.gain,cross*weight*cut,t,.055);
    }
    smooth(this.wind.gain.gain,s.wind*.35,t,.18);smooth(this.wind.filter.frequency,550+s.wind*2100,t,.2);
    smooth(this.tyre.gain.gain,s.tyre*.18,t,.055);smooth(this.tyre.filter.frequency,900+s.tyre*1000,t);
    smooth(this.rough.gain.gain,s.rough*.32,t,.08);smooth(this.rough.source.playbackRate,.6+Math.abs(state.speed)/35,t,.12);
    smooth(this.kerb.gain.gain,s.kerb*.36,t,.06);smooth(this.kerbMod.frequency,8+Math.abs(state.speed)*.55,t,.1);
    smooth(this.turbo.frequency,900+rev*1700,t,.13);smooth(this.turboGain.gain,load*rev*.017*cut,t,.12);
    smooth(this.cabin.frequency,state.mode==='cockpit'?4600:8500,t,.18);
    if(now-this.lastSpatial>=100){
      this.lastSpatial=now;
      const nearest=(list,limit,radius)=>list.map(o=>({...o,d:Math.hypot(o.x-state.x,o.z-state.z)}))
        .filter(o=>o.d<radius).sort((a,b)=>a.d-b.d).slice(0,limit);
      this._reconcile(this.peers,nearest(typeof peers==='function'?peers():peers,MAX_PEER_VOICES,120),'peer',state,t);
      if(this.crowdBuffer)this._reconcile(this.crowds,nearest(this.stands,MAX_CROWD_VOICES,145),'crowd',state,t);
    }
  }
  removePeer(id) {const v=this.peers.get(id);if(v){this._disposeVoice(v);this.peers.delete(id);}}
  toggleMute() {
    this.muted=!this.muted;
    this.lastGear=null;
    if(!this.muted)this.resume();
    if(this.master)smooth(this.master.gain,this.muted?0:.75,this.ctx.currentTime,.035);
    return this.muted;
  }
}
