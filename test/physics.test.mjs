import assert from 'node:assert';
import { Rig, TRAILERS, DEG } from '../src/physics.js';
const run = (r, input, secs, blocked) => { const evs = []; for (let i = 0; i < secs * 120; i++) { const e = r.step(1 / 120, input, blocked); if (e.jackknife || e.hit) evs.push(e); } return evs; };
for (const id of Object.keys(TRAILERS)) {
  const r = new Rig(id);
  console.log(id.padEnd(10), 'no-return', (r.critGamma / DEG).toFixed(0) + '°', 'contact', (r.maxGamma / DEG).toFixed(0) + '°');
  // reverse, wheel right -> tail swings to the driver's left (gamma < 0), and vice versa
  run(r, { steer: 0.5, throttle: 1, brake: 0, gear: -1 }, 2.5);
  assert(r.gamma < -3 * DEG, id + ' opposite steering');
  r.reset(0, 0, -Math.PI / 2, 0); for (let i = 0; i < 1200 && r.gamma < r.critGamma * 0.5; i++) r.step(1 / 120, { steer: -0.5, throttle: 1, brake: 0, gear: -1 });
  assert(r.gamma > 3 * DEG);
  // at full reverse speed, a trailer folded halfway to the point of no return can still be caught by steering towards it
  let least = r.gamma; for (let i = 0; i < 600 && !r.jack; i++) { r.step(1 / 120, { steer: 1, throttle: 1, brake: 0, gear: -1 }); least = Math.min(least, r.gamma); if (r.gamma < 3 * DEG) break; }
  assert(least < 3 * DEG, id + ' chase');
  // hold lock in reverse -> jackknife once, stuck in reverse, recovers going forward
  r.reset(0, 0, -Math.PI / 2, 0);
  const ev = run(r, { steer: 1, throttle: 1, brake: 0, gear: -1 }, 25);
  assert.equal(ev.filter(e => e.jackknife).length, 1, id + ' jackknife'); assert(r.jack);
  const p = [r.x, r.z]; run(r, { steer: 1, throttle: 1, brake: 0, gear: -1 }, 1); assert(Math.hypot(r.x - p[0], r.z - p[1]) < 1e-6);
  run(r, { steer: 0, throttle: 1, brake: 0, gear: 1 }, 7); assert(!r.jack && Math.abs(r.gamma) < 25 * DEG, id + ' recovery ' + r.gamma / DEG);
  // reversing dead straight is unstable, forward is stable
  r.reset(0, 0, 0, 1 * DEG); run(r, { steer: 0, throttle: 1, brake: 0, gear: -1 }, 5); assert(Math.abs(r.gamma) > 1.8 * DEG);
  // hitch constraint: trailer axle velocity has no sideways part
  r.reset(0, 0, 0, 20 * DEG); r.steer = 0.4; r.speed = -1;
  const a = r.shapes().axle, ph = r.ph; r.step(1e-4, { steer: 0.4, throttle: 0.6, brake: 0, gear: -1 }); const b = r.shapes().axle;
  assert(Math.abs(-(b[0] - a[0]) * Math.sin(ph) + (b[1] - a[1]) * Math.cos(ph)) < 1e-8, 'no slip');
}
console.log('physics ok');
