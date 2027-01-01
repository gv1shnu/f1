import { COMMAND_STEPS, inputMask, inputFromMask, RESET } from './wire.js';

// Each input command represents three 60 Hz physics steps. The server may
// acknowledge a command before all of its local visual steps have elapsed.
// Reapply only unacknowledged steps when reconciling, never an acked command.
export class Prediction {
  constructor(car, send) {
    this.car = car;
    this.send = send;
    this.reset();
  }
  reset() { this.pending=[]; this.current=null; this.flags=0; this.ready=false; this.ack=-1; }
  requestReset() { this.flags |= RESET; }
  step(input, dt) {
    if (!this.ready) return null;
    if (!this.current || this.current.steps >= COMMAND_STEPS) {
      const mask = inputMask(input) | this.flags;
      const seq = this.send(mask);
      if (seq === null) return null;
      this.flags=0;
      this.current={seq,mask,steps:0};
      this.pending.push(this.current);
      if (this.pending.length>16) this.pending.shift();
    }
    const cmd=this.current;
    if (cmd.steps===0 && cmd.seq>this.ack && (cmd.mask&RESET)) this.car.respawn();
    cmd.steps++;
    if (cmd.seq <= this.ack) return null;
    return this.car.update(dt,inputFromMask(cmd.mask));
  }
  reconcile(state) {
    if (!state || state.seq < this.ack) return;
    this.ready=true; this.ack=state.seq;
    this.pending=this.pending.filter(c=>c.seq>state.seq);
    this.car.restorePose(state);
    // Client lap bookkeeping is never used as the official online timer.
    this.car.race.resetAt(this.car.trackIndex);
    for (const c of this.pending) {
      if (c.steps && (c.mask&RESET)) this.car.respawn();
      for (let i=0;i<c.steps;i++) this.car.update(1/60,inputFromMask(c.mask));
    }
  }
}
