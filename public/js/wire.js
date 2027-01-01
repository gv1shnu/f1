// Version 2: compact, fixed-width little-endian authoritative snapshots.
// A complete room snapshot is independently decodable (no delta dependency).
export const VERSION = 2;
export const COMMAND_STEPS = 3;
export const INPUT_KEYS = ['throttle', 'brake', 'left', 'right', 'handbrake'];
export const RESET = 32, PAUSE = 64;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const HEADER = 14, RECORD = 45, NULL_TIME = 0xffffffff;
export function inputMask(input) {
  return INPUT_KEYS.reduce((mask, key, i) => mask | (input[key] ? 1 << i : 0), 0);
}
export function inputFromMask(mask) {
  return Object.fromEntries(INPUT_KEYS.map((key, i) => [key, !!(mask & (1 << i))]));
}
export function validCommand(msg) {
  return !!msg && msg.type === 'input' && Number.isInteger(msg.seq) && msg.seq >= 0 &&
    msg.seq < 0x7fffffff && Number.isInteger(msg.mask) && msg.mask >= 0 && msg.mask < 128;
}
const q = (x, scale) => Math.round(x * scale);
const timeValue = x => x == null ? NULL_TIME : Math.min(NULL_TIME - 1, Math.max(0, Math.round(x)));
export function encodeSnapshot(tick, time, players) {
  const names = players.map(p => encoder.encode(p.name));
  const bytes = new Uint8Array(HEADER + players.length * RECORD + names.reduce((n, x) => n + x.length, 0));
  const d = new DataView(bytes.buffer);
  d.setUint8(0, VERSION); d.setUint8(1, players.length);
  d.setUint32(2, tick, true); d.setFloat64(6, time, true);
  let at = HEADER;
  players.forEach((p, i) => {
    const s = p.state, name = names[i], color = parseInt(p.color.slice(1), 16);
    d.setUint32(at, p.id, true); d.setUint8(at+4, color>>16); d.setUint8(at+5, color>>8); d.setUint8(at+6, color);
    d.setUint8(at+7, name.length);
    d.setInt32(at+8, q(s.x, 100), true); d.setInt32(at+12, q(s.z, 100), true);
    d.setInt16(at+16, q(s.h / Math.PI, 32767), true);
    d.setInt8(at+18, q(s.s, 127)); d.setInt16(at+19, q(s.speed, 100), true);
    d.setInt32(at+21, s.seq, true); d.setUint32(at+25, s.reset, true);
    d.setUint16(at+29, Math.min(65535,s.lap), true);
    d.setUint16(at+31, q(s.progress, 65535), true);
    d.setUint8(at+33, (s.active ? 1 : 0) | (s.valid ? 2 : 0));
    d.setUint32(at+34, timeValue(s.elapsed), true);
    d.setUint32(at+38, timeValue(s.bestLap), true);
    // Last lap is only needed for a completion notification; use a 24-bit ms value.
    const last = s.lastLap == null ? 0xffffff : Math.min(0xfffffe, Math.round(s.lastLap));
    d.setUint8(at+42,last);d.setUint8(at+43,last>>8);d.setUint8(at+44,last>>16);
    bytes.set(name, at+RECORD); at += RECORD+name.length;
  });
  return bytes;
}
export function decodeSnapshot(data) {
  try {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < HEADER || d.getUint8(0) !== VERSION) return null;
    const count = d.getUint8(1), tick = d.getUint32(2,true), time = d.getFloat64(6,true);
    if (count > 32 || !Number.isFinite(time)) return null;
    let at = HEADER; const players = [], ids = new Set();
    for (let i=0;i<count;i++) {
      if (at+RECORD>bytes.length) return null;
      const id=d.getUint32(at,true), len=d.getUint8(at+7);
      if (!id || ids.has(id) || len>48 || at+RECORD+len>bytes.length) return null;
      ids.add(id);
      const color='#'+[4,5,6].map(n=>d.getUint8(at+n).toString(16).padStart(2,'0')).join('');
      const name=decoder.decode(bytes.subarray(at+RECORD,at+RECORD+len));
      const speed=d.getInt16(at+19,true)/100, best=d.getUint32(at+38,true);
      const last=d.getUint8(at+42)|(d.getUint8(at+43)<<8)|(d.getUint8(at+44)<<16);
      const flags=d.getUint8(at+33);
      const state={x:d.getInt32(at+8,true)/100,z:d.getInt32(at+12,true)/100,
        h:d.getInt16(at+16,true)*Math.PI/32767,s:d.getInt8(at+18)/127,speed,v:Math.round(Math.abs(speed)*3.6),
        seq:d.getInt32(at+21,true),reset:d.getUint32(at+25,true),lap:d.getUint16(at+29,true),
        progress:d.getUint16(at+31,true)/65535,active:!!(flags&1),valid:!!(flags&2),
        elapsed:d.getUint32(at+34,true),bestLap:best===NULL_TIME?null:best,lastLap:last===0xffffff?null:last};
      if (name.length>16 || !name.length || Math.abs(state.x)>2000 || Math.abs(state.z)>2000 ||
          Math.abs(state.s)>1 || speed < -14.01 || speed > 92.01 || state.seq < -1 || state.lap < 1 ||
          Math.abs(state.h)>Math.PI || flags>3) return null;
      players.push({id,color,name,state});at+=RECORD+len;
    }
    return at===bytes.length ? {type:'snapshot',tick,time,players} : null;
  } catch { return null; }
}
