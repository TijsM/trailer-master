// Articulated vehicle model. No rendering in here, so it runs in Node for the tests too.
//
// Frame: x = right, z = down/south, headings measured so that
//   forward = (cos a, sin a) in (x, z), and a growing heading turns the vehicle to its RIGHT.
//
// At parking speed tyres roll without slipping, so both bodies obey rolling constraints:
//   car      th' = v * tan(delta) / wheelbase
//   trailer  ph' = (v * sin(g) - h * th' * cos(g)) / L        with g = th - ph
// where h is the distance rear axle -> hitch and L is hitch -> trailer axle. The classic
// "steer the wrong way" behaviour, the tail swing and the jackknife all fall out of these
// equations; nothing is scripted.

export const VEHICLES = {
  suv: {
    name: 'SUV', wb: 2.85, front: 0.9, rear: 0.95, width: 1.88, hitch: 1.12,
    maxSteer: 0.6, wheelR: 0.37, height: 1.68,
    eye: { x: 1.42, y: 1.42, z: -0.38 }, mirrorX: 2.12, mirrorY: 1.16,
  },
  pickup: {
    name: 'Pickup', wb: 3.45, front: 0.95, rear: 1.2, width: 2.0, hitch: -0.08,
    maxSteer: 0.63, wheelR: 0.41, height: 1.86,
    eye: { x: 1.95, y: 1.6, z: -0.4 }, mirrorX: 2.72, mirrorY: 1.32,
  },
  truck: {
    name: 'Tractor unit', wb: 3.7, front: 1.38, rear: 0.85, width: 2.5, hitch: -0.55,
    maxSteer: 0.76, wheelR: 0.5, height: 3.55,
    eye: { x: 3.75, y: 2.5, z: -0.68 }, mirrorX: 4.72, mirrorY: 2.3,
  },
};

// len = hitch -> axle. box0/box1 = start/end of the body behind the hitch.
export const TRAILERS = {
  utility: {
    name: 'Utility', note: 'Short. Reacts instantly, folds fast.', hitchType: 'Ball hitch',
    vehicle: 'suv', len: 2.35, box0: 1.05, box1: 3.55, width: 1.75, height: 0.95, wheelR: 0.29, axles: 1,
  },
  box: {
    name: 'Cargo box', note: 'Medium. The all-rounder.', hitchType: 'Ball hitch',
    vehicle: 'suv', len: 3.35, box0: 1.25, box1: 5.05, width: 2.04, height: 2.25, wheelR: 0.32, axles: 1,
  },
  caravan: {
    name: 'Caravan', note: 'Long. Slow to turn, forgiving.', hitchType: 'Ball hitch',
    vehicle: 'suv', len: 4.45, box0: 1.3, box1: 7.0, width: 2.24, height: 2.5, wheelR: 0.33, axles: 2,
  },
  horse: {
    name: 'Horse trailer', note: 'Tall and short. The passenger is judging you.', hitchType: 'Ball hitch',
    vehicle: 'suv', len: 2.85, box0: 1.2, box1: 4.35, width: 1.96, height: 2.35, wheelR: 0.32, axles: 2,
  },
  boat: {
    name: 'Boat', note: 'Axles far back, long nose, wide middle.', hitchType: 'Ball hitch',
    vehicle: 'pickupBall', len: 5.1, box0: 1.1, box1: 7.6, width: 2.3, height: 2.3, wheelR: 0.33, axles: 2,
  },
  gooseneck: {
    name: 'Fifth wheel', note: 'Pivots over the truck axle, not behind it.', hitchType: 'Fifth wheel',
    vehicle: 'pickup', len: 6.5, box0: 2.35, box1: 8.7, width: 2.36, height: 2.75, wheelR: 0.38, axles: 2,
  },
  semi: {
    name: 'Articulated lorry', note: 'Thirteen metres. Everything happens slowly, then all at once.', hitchType: 'Fifth wheel',
    vehicle: 'truck', len: 7.7, box0: -1.15, box1: 12.1, width: 2.55, height: 3.95, wheelR: 0.5, axles: 3, maxFold: 84,
  },
};

VEHICLES.pickupBall = { ...VEHICLES.pickup, hitch: 1.38 };

export const wrap = (a) => {
  a = (a + Math.PI) % (2 * Math.PI);
  return a < 0 ? a + Math.PI : a - Math.PI;
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const DEG = Math.PI / 180;

export const obb = (x, z, a, hl, hw) => ({ x, z, c: Math.cos(a), s: Math.sin(a), hl, hw, r: Math.hypot(hl, hw) });

export function overlap(A, B) {
  const dx = B.x - A.x, dz = B.z - A.z, rr = A.r + B.r;
  if (dx * dx + dz * dz > rr * rr) return false;
  const cc = Math.abs(A.c * B.c + A.s * B.s), ss = Math.abs(A.c * B.s - A.s * B.c);
  if (Math.abs(dx * A.c + dz * A.s) > A.hl + B.hl * cc + B.hw * ss) return false;
  if (Math.abs(-dx * A.s + dz * A.c) > A.hw + B.hl * ss + B.hw * cc) return false;
  if (Math.abs(dx * B.c + dz * B.s) > B.hl + A.hl * cc + A.hw * ss) return false;
  if (Math.abs(-dx * B.s + dz * B.c) > B.hw + A.hl * ss + A.hw * cc) return false;
  return true;
}

export function corners(o) {
  const out = [];
  for (const [l, w] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    out.push([o.x + o.c * o.hl * l - o.s * o.hw * w, o.z + o.s * o.hl * l + o.c * o.hw * w]);
  }
  return out;
}

const MAX_FWD = 3.4, MAX_REV = 1.75;

export class Rig {
  constructor(trailerId, x = 0, z = 0, heading = -Math.PI / 2, gamma = 0) {
    this.trailerId = trailerId;
    this.t = TRAILERS[trailerId];
    this.v = VEHICLES[this.t.vehicle];
    this.limits();
    this.reset(x, z, heading, gamma);
  }

  reset(x, z, heading, gamma = 0) {
    this.x = x; this.z = z;            // rear axle centre
    this.th = heading; this.ph = heading - gamma;
    this.speed = 0; this.steer = 0; this.accel = 0;
    this.jack = false; this.contact = 0;
    this.rollCar = 0; this.rollTrailer = 0;
    this.travelled = 0;
  }

  get gamma() { return wrap(this.th - this.ph); }
  get delta() { return this.steer * this.v.maxSteer; }

  limits() {
    const { v, t } = this;
    // Contact angle: first articulation at which trailer body or drawbar meets the car.
    let g = t.maxFold ? 84 * DEG : 20 * DEG;
    const save = { x: this.x, z: this.z, th: this.th, ph: this.ph };
    this.x = this.z = this.th = 0;
    for (; g < 72 * DEG; g += 0.5 * DEG) {
      this.ph = -g;
      const s = this.shapes();
      if (overlap(s.car, s.trailer)) break;
    }
    Object.assign(this, save);
    this.maxGamma = g - 1.5 * DEG;
    // Point of no return: beyond this, full lock in reverse can no longer open the fold.
    const k = Math.tan(v.maxSteer) / v.wb;
    let c = 0;
    for (; c < this.maxGamma; c += 0.5 * DEG) {
      if (Math.sin(c) - v.hitch * k * Math.cos(c) >= t.len * k) break;
    }
    this.critGamma = Math.min(c, this.maxGamma);
  }

  shapes(x = this.x, z = this.z, th = this.th, ph = this.ph) {
    const { v, t } = this;
    const c = Math.cos(th), s = Math.sin(th), ct = Math.cos(ph), st = Math.sin(ph);
    const mid = (v.wb + v.front - v.rear) / 2;
    const hx = x - c * v.hitch, hz = z - s * v.hitch;
    const bm = (t.box0 + t.box1) / 2;
    return {
      car: obb(x + c * mid, z + s * mid, th, (v.wb + v.front + v.rear) / 2, v.width / 2),
      trailer: obb(hx - ct * bm, hz - st * bm, ph, (t.box1 - t.box0) / 2, t.width / 2),
      hitch: [hx, hz],
      axle: [hx - ct * t.len, hz - st * t.len],
    };
  }

  // Exact rolling step of `ds` metres (negative = reverse), RK2 midpoint.
  static roll(q, ds, k, h, L) {
    const f = (th, ph) => {
      const g = th - ph;
      return [Math.cos(th), Math.sin(th), k, (Math.sin(g) - h * k * Math.cos(g)) / L];
    };
    const a = f(q.th, q.ph);
    const b = f(q.th + a[2] * ds / 2, q.ph + a[3] * ds / 2);
    return { x: q.x + b[0] * ds, z: q.z + b[1] * ds, th: q.th + b[2] * ds, ph: q.ph + b[3] * ds };
  }

  curvature(steer = this.steer) { return Math.tan(steer * this.v.maxSteer) / this.v.wb; }

  // input: { steer:-1..1, throttle:0..1, brake:0..1, gear:1|-1 }
  // blocked(shapes) -> truthy if the pose hits something solid.
  // Returns an event object: { jackknife, hit }.
  step(dt, input, blocked) {
    const ev = {};
    const rate = 1.9 * dt;
    this.steer += clamp(input.steer - this.steer, -rate, rate);

    // longitudinal: soft automatic gearbox feel, engine braking, brake
    const v0 = this.speed, vmax = input.gear > 0 ? MAX_FWD : MAX_REV;
    let sp = v0;
    const against = sp * input.gear < -0.02;
    if (input.brake > 0) sp = toward(sp, 0, 5.5 * input.brake * dt);
    else if (input.throttle > 0) {
      if (against) sp = toward(sp, 0, 4 * dt);
      else {
        const want = input.gear * vmax * input.throttle;
        sp = Math.abs(want) > Math.abs(sp)
          ? toward(sp, want, (input.gear > 0 ? 1.5 : 1.15) * (1.15 - Math.abs(sp) / vmax) * dt)
          : toward(sp, want, 1.6 * dt);
      }
    } else sp = toward(sp, 0, (1.3 + Math.abs(sp) * 0.5) * dt);
    this.speed = sp;
    this.contact = Math.max(0, this.contact - dt);

    if (sp !== 0) {
      const ds = sp * dt;
      const n = Rig.roll(this, ds, this.curvature(), this.v.hitch, this.t.len);
      const g = wrap(n.th - n.ph);
      if (Math.abs(g) >= this.maxGamma && Math.abs(g) > Math.abs(this.gamma)) {
        // Drawbar is hard against the bumper: metal on metal, nothing moves.
        if (!this.jack) ev.jackknife = Math.abs(sp);
        this.jack = true;
        this.speed = 0;
      } else {
        const hit = blocked && blocked(this.shapes(n.x, n.z, n.th, n.ph));
        if (hit) {
          if (this.contact <= 0) ev.hit = { speed: Math.abs(sp), with: hit };
          this.contact = 0.9;
          this.speed = 0;
        } else {
          this.x = n.x; this.z = n.z; this.th = n.th; this.ph = n.ph;
          this.rollCar += ds / this.v.wheelR;
          this.rollTrailer += (ds * Math.cos(g)) / this.t.wheelR;
          this.travelled += Math.abs(ds);
        }
      }
    }
    if (this.jack && Math.abs(this.gamma) < this.critGamma * 0.6) this.jack = false;
    this.accel = (this.speed - v0) / dt;
    return ev;
  }

  // Where the back of the trailer goes if the wheel is held where it is now.
  predict(dist = 9, n = 45) {
    const out = [];
    let q = { x: this.x, z: this.z, th: this.th, ph: this.ph };
    const k = this.curvature(), { t, v } = this;
    for (let i = 0; i <= n; i++) {
      const g = wrap(q.th - q.ph);
      const hx = q.x - Math.cos(q.th) * v.hitch, hz = q.z - Math.sin(q.th) * v.hitch;
      out.push({ x: hx - Math.cos(q.ph) * t.box1, z: hz - Math.sin(q.ph) * t.box1, ph: q.ph, g });
      if (Math.abs(g) > this.maxGamma) break;
      q = Rig.roll(q, -dist / n, k, v.hitch, t.len);
    }
    return out;
  }
}

function toward(a, b, d) { return a < b ? Math.min(b, a + d) : Math.max(b, a - d); }

// How well the trailer body sits in the bay. b = { x, z, a, l, w }, a = trailer's forward heading.
export function bayFit(trailer, ph, b) {
  const c = Math.cos(b.a), s = Math.sin(b.a);
  let over = -Infinity;
  for (const [x, z] of corners(trailer)) {
    const dx = x - b.x, dz = z - b.z;
    over = Math.max(over, Math.abs(dx * c + dz * s) - b.l / 2, Math.abs(-dx * s + dz * c) - b.w / 2);
  }
  const dx = trailer.x - b.x, dz = trailer.z - b.z;
  return {
    inside: over <= 0.04,
    over,
    lat: -dx * s + dz * c,
    lon: dx * c + dz * s,
    ang: wrap(ph - b.a),
    dist: Math.hypot(dx, dz),
  };
}

export function scoreRun({ fit, time, par, hits, jacks }) {
  const lat = clamp(1 - (Math.abs(fit.lat) - 0.08) / 0.7, 0, 1);
  const ang = clamp(1 - (Math.abs(fit.ang) - 1 * DEG) / (9 * DEG), 0, 1);
  const lon = clamp(1 - (Math.abs(fit.lon) - 0.25) / 1.1, 0, 1);
  const accuracy = Math.round(50 * (0.45 * lat + 0.35 * ang + 0.2 * lon));
  const speed = Math.round(20 * clamp(1 - (time - par) / (par * 1.6), 0, 1));
  const clean = Math.max(0, 30 - hits * 10 - jacks * 10);
  const total = accuracy + speed + clean;
  const stars = total >= 82 && hits === 0 ? 3 : total >= 60 ? 2 : 1;
  return { accuracy, speed, clean, total, stars };
}
