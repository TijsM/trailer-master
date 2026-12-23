import { THREE, loadAssets, MATS } from './kit.js';
import { buildVehicle, buildTrailer } from './models.js';
import { buildWorld, buildCone, envFor, wind, cut } from './world.js';
import { clamp, DEG } from './physics.js';

const V3 = THREE.Vector3;
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.autoClear = false;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, 2); this.dpr = this.maxDpr;
    this.coarse = matchMedia('(pointer: coarse)').matches;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 2, 0.5, 700);
    this.pov = new THREE.PerspectiveCamera(50, 2, 0.06, 700); this.pov.layers.enable(2);
    this.cam.layers.enable(1);

    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true;
    const s = this.sun.shadow, sz = this.coarse ? 2048 : 3072; s.mapSize.set(sz, sz); s.bias = -0.0003; s.normalBias = 0.03; s.radius = 2.2;
    Object.assign(s.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 130 });
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.fxGroup = new THREE.Group(); this.scene.add(this.fxGroup);
    this.buildBay(); this.buildGuide(); this.buildMirrors();
    this.mode = 'top'; this.shake = 0; this.glance = 0; this.glanceTo = 0; this.frame = 0; this.orbit = 0.7;
    this.focus = new V3(); this.dist = 30; this.pitch = 1; this.fov = 30; this.yaw = 0; this.dragYaw = 0; this.dragPitch = 0; this.rich = true; this.snap = true; this.bob = 0;
    this.insets = { l: 0.2, r: 0.16, t: 0.03, b: 0.03 };
    this.slow = 0; this.avg = 16;
    this.resize(); addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight; this.w = w; this.h = h;
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = this.pov.aspect = w / h;
    this.pov.fov = clamp(2 * Math.atan(Math.tan(43 * DEG) / this.pov.aspect) / DEG, 44, 66);
    this.pov.updateProjectionMatrix();
    this.hudCam.left = 0; this.hudCam.right = w; this.hudCam.top = 0; this.hudCam.bottom = -h; this.hudCam.updateProjectionMatrix();
    this.layoutMirrors();
  }

  // ---- level loading -------------------------------------------------------------------------
  load(level, rig, cones) {
    this.clear(this.world); this.clear(this.vehicle?.group); this.clear(this.trailer?.group);
    this.coneMeshes?.forEach((c) => this.clear(c));
    const { group, light: L } = buildWorld(level, this.r, this.rich);
    this.world = group; this.scene.add(group); this.L = L;
    this.scene.environment = envFor(this.r, level.light); this.scene.environmentIntensity = L.env;
    this.scene.fog = new THREE.Fog(L.fog, 60, 260);
    this.sun.color.set(L.sun); this.sun.intensity = L.si; this.sunDir = new V3(...L.dir).normalize();
    this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemi[2];
    this.r.toneMappingExposure = L.exp; this.dragYaw = this.dragPitch = 0; this.level = level;
    this.setRig(rig);
    this.coneMeshes = cones.map((c) => { const m = buildCone(); m.position.set(c.x, 0, c.z); this.scene.add(m); return m; });
    this.setBay(level.bay);
    this.r.setClearColor(L.fog);
    this.snap = true; this.glance = this.glanceTo = 0;
  }
  setRig(rig) {
    this.vehicle = buildVehicle(rig.t.vehicle); this.trailer = buildTrailer(rig.trailerId);
    this.scene.add(this.vehicle.group, this.trailer.group);
    if (this.L.lamps) {                                   // headlights and reversing light do real work after dark
      const v = rig.v, t = rig.t, spot = (g, x, y, tx, col, p, d, a) => { const s = new THREE.SpotLight(col, p * this.L.lamps, d, a, 0.75, 1.6); s.position.set(x, y, 0); s.target.position.set(tx, 0, 0); g.add(s, s.target); return s; };
      spot(this.vehicle.group, v.wb + v.front + 0.1, 0.9, v.wb + v.front + 11, '#fff0d8', 120, 34, 0.62);
      this.revLight = spot(this.trailer.group, -t.box1 - 0.12, 0.95, -t.box1 - 5, '#f4f6ff', 80, 17, 0.95);
    } else this.revLight = null;
    this.aim = [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }];
  }
  clear(o) {
    if (!o) return;
    this.scene.remove(o);
    o.traverse((m) => { if (m.isInstancedMesh) m.dispose(); else if (m.geometry) { m.geometry.dispose(); if (m.material.userData.own) { if (m.material.map?.isCanvasTexture) m.material.map.dispose(); m.material.dispose(); } } if (m.isLight) m.dispose?.(); });
  }

  // ---- target bay ----------------------------------------------------------------------------
  buildBay() {
    this.bay = new THREE.Group(); this.fxGroup.add(this.bay);
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,.34)'; x.fillRect(0, 0, 256, 128);
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 13; x.lineJoin = 'round';
    for (const o of [84, 128, 172]) { x.beginPath(); x.moveTo(o + 14, 40); x.lineTo(o - 14, 64); x.lineTo(o + 14, 88); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    this.bayFill = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    this.bayLine = new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false });
    this.bayWall = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, toneMapped: false, fog: false });
    this.bayOk = 0;
  }
  setBay(b) {
    this.bay.clear(); this.bayData = b;
    if (!b) return;
    const { l, w } = b, H = 0.85;
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(l, w).rotateX(-Math.PI / 2), this.bayFill); fill.position.y = 0.022; fill.renderOrder = 1;
    this.bay.add(fill);
    const strip = (sx, sz, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), this.bayLine); m.position.set(x, 0.03, z); this.bay.add(m); };
    strip(l, 0.13, 0, -w / 2); strip(l, 0.13, 0, w / 2); strip(0.13, w, -l / 2, 0);
    const wall = (len, x, z, ry) => {
      const g = new THREE.PlaneGeometry(len, H), a = new Float32Array(16);
      for (let i = 0; i < 4; i++) { a.fill(1, i * 4, i * 4 + 3); a[i * 4 + 3] = i < 2 ? 0 : 0.75; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 4));
      const m = new THREE.Mesh(g, this.bayWall); m.position.set(x, H / 2, z); m.rotation.y = ry; m.renderOrder = 3; this.bay.add(m);
    };
    wall(l, 0, -w / 2, 0); wall(l, 0, w / 2, 0); wall(w, -l / 2, 0, Math.PI / 2);
    this.bay.position.set(b.x, 0, b.z); this.bay.rotation.y = -b.a * DEG;
  }

  // ---- predicted path ------------------------------------------------------------------------
  buildGuide() {
    const n = 46; this.gn = n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 2 * 4), 4));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2 * 2), 2));
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#fff'; x.fillRect(2, 0, 9, 64); x.fillRect(117, 0, 9, 64); x.fillRect(60, 0, 8, 34);
    const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    this.guide = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.guide.frustumCulled = false; this.guide.renderOrder = 2; this.fxGroup.add(this.guide);
  }
  updateGuide(rig, show) {
    this.guide.visible = show; if (!show) return;
    const pts = rig.predict(9, this.gn - 1), g = this.guide.geometry, P = g.attributes.position, C = g.attributes.color, U = g.attributes.uv, w = rig.t.width / 2;
    const blue = [0.04, 0.32, 1], red = [1, 0.08, 0.05];
    pts.forEach((p, i) => {
      const sx = -Math.sin(p.ph) * w, sz = Math.cos(p.ph) * w, bad = clamp((Math.abs(p.g) / rig.critGamma - 0.72) / 0.28, 0, 1), a = 0.95 * (1 - (i / this.gn) ** 2);
      P.setXYZ(i * 2, p.x - sx, 0.04, p.z - sz); P.setXYZ(i * 2 + 1, p.x + sx, 0.04, p.z + sz);
      for (const j of [0, 1]) { C.setXYZW(i * 2 + j, blue[0] + (red[0] - blue[0]) * bad, blue[1] + (red[1] - blue[1]) * bad, blue[2] + (red[2] - blue[2]) * bad, a); U.setXY(i * 2 + j, j, i * 0.2); }
    });
    g.setDrawRange(0, (pts.length - 1) * 6);
    P.needsUpdate = C.needsUpdate = U.needsUpdate = true;
  }

  // ---- mirrors -------------------------------------------------------------------------------
  // Each mirror is a second camera at the door mirror looking back, drawn left-right reversed.
  buildMirrors() {
    this.hud = new THREE.Scene(); this.hudCam = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
    this.mirrors = [0, 1].map(() => {
      const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
      const cam = new THREE.PerspectiveCamera(33, 1.35, 0.1, 620); cam.layers.enable(1);
      const glass = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: rt.texture, depthTest: false }));
      const shell = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#0c0e10', depthTest: false, toneMapped: false }));
      const rim = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#5b636b', depthTest: false, toneMapped: false }));
      shell.renderOrder = 0; rim.renderOrder = 1; glass.renderOrder = 2;
      this.hud.add(shell, rim, glass);
      return { rt, cam, glass, shell, rim, rect: { x: 0, y: 0, w: 1, h: 1 } };
    });
  }
  layoutMirrors() {
    const w = this.w, h = this.h, css = getComputedStyle(document.documentElement);
    const sl = parseFloat(css.getPropertyValue('--sl')) || 0, sr = parseFloat(css.getPropertyValue('--sr')) || 0;
    const mw = Math.min(w * 0.275, h * 0.56, 460), mh = mw / 1.35, px = 1;
    this.mirrors.forEach((m, i) => {
      const x = i ? w - mw - 12 - sr : 12 + sl, y = 10;
      m.rect = { x, y, w: mw, h: mh };
      const rr = (W, H, r, flip) => {
        const s = new THREE.Shape(); s.moveTo(r, 0); s.lineTo(W - r, 0); s.quadraticCurveTo(W, 0, W, r); s.lineTo(W, H - r); s.quadraticCurveTo(W, H, W - r, H); s.lineTo(r, H); s.quadraticCurveTo(0, H, 0, H - r); s.lineTo(0, r); s.quadraticCurveTo(0, 0, r, 0);
        const g = new THREE.ShapeGeometry(s, 8), p = g.attributes.position, u = g.attributes.uv;
        for (let k = 0; k < p.count; k++) u.setXY(k, flip ? 1 - p.getX(k) / W : 0, p.getY(k) / H);
        return g;
      };
      for (const [mesh, pad, r] of [[m.shell, 6, 24], [m.rim, 1.5, 19], [m.glass, 0, 18]]) {
        mesh.geometry.dispose(); mesh.geometry = rr(mw + pad * 2, mh + pad * 2, r, mesh === m.glass);
        mesh.position.set(x - pad, -(y + mh + pad), 0);
      }
      const q = Math.min(this.dpr, 1.75) * px; m.rt.setSize(Math.round(mw * q), Math.round(mh * q));
    });
  }
  mirrorAt(x, y) { return this.mode === 'pov' ? this.mirrors.findIndex(({ rect: r }) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) : -1; }
  adjustMirror(i, dx, dy) {
    const a = this.aim[i]; a.yaw = clamp(a.yaw + dx * 0.0022, -0.3, 0.45 ); a.pitch = clamp(a.pitch + dy * 0.0018, -0.18, 0.2);
  }
  resetMirror(i) { this.aim[i] = { yaw: 0, pitch: 0 }; }

  // ---- per frame -----------------------------------------------------------------------------
  pose(rig, dt, state) {
    const { vehicle: c, trailer: t } = this;
    c.group.position.set(rig.x, 0, rig.z); c.group.rotation.y = -rig.th;
    if (this.revLight) this.revLight.visible = true, this.revLight.intensity = state.gear < 0 ? 80 * this.L.lamps : 0;
    const target = clamp(-rig.accel * 0.006, -0.02, 0.02); this.bob = ease(this.bob, target, 7, dt);
    c.group.rotation.order = 'YZX'; c.group.rotation.z = -this.bob * 0.6;
    for (const w of c.wheels) { w.spin.rotation.z = -rig.rollCar; if (w.front) w.pivot.rotation.y = -rig.delta; }
    // steering wheel: 1.4 turns lock to lock per side in the cabin
    c.wheel.rotation.z = -state.wheelAngle;
    const s = rig.shapes(); t.group.position.set(s.hitch[0], 0, s.hitch[1]); t.group.rotation.y = -rig.ph;
    for (const w of t.spins) w.rotation.z = -rig.rollTrailer;
    const b = state.braking; for (const m of [c.brake, t.brake]) m.color.set(b ? '#ff3520' : '#5c1210');
    t.reverse.color.set(state.gear < 0 ? '#ffffff' : '#8f9296');
    const hit = this.bayFillTo = state.inBay ? 1 : 0; this.bayOk = ease(this.bayOk, hit, 8, dt);
    const pulse = 0.72 + 0.28 * Math.sin(performance.now() / 420);
    const col = this._col ||= new THREE.Color(); col.set('#1673ff').lerp(this._g ||= new THREE.Color('#18c964'), this.bayOk);
    this.bayFill.color.copy(col); this.bayFill.opacity = 0.62 + 0.3 * pulse; this.bayWall.color.copy(col); this.bayWall.opacity = 0.6 + 0.4 * pulse;
    this.updateGuide(rig, state.guide && state.gear < 0);
    state.cones.forEach((k, i) => {
      if (!k.down) return; const m = this.coneMeshes[i]; k.t = Math.min(1, (k.t || 0) + dt * 2.4);
      const e = 1 - (1 - k.t) ** 2; m.position.set(k.x + k.dx * e * 1.1, 0.13 * e + Math.sin(k.t * Math.PI) * 0.25, k.z + k.dz * e * 1.1);
      m.rotation.set(k.dz * e * 1.5, 0, -k.dx * e * 1.5);
    });
  }
  resetCones(cones) { cones.forEach((c, i) => { this.coneMeshes[i].position.set(c.x, 0, c.z); this.coneMeshes[i].rotation.set(0, 0, 0); }); }

  camera(rig, dt) {
    const sh = rig.shapes(), pts = [];
    for (const o of [sh.car, sh.trailer]) for (const a of [-1, 1]) for (const b of [-1, 1]) pts.push([o.x + o.c * o.hl * a - o.s * o.hw * b, o.z + o.s * o.hl * a + o.c * o.hw * b]);
    // keep the sun's shadow window on the rig, snapped so edges do not crawl
    const q = 0.5, mx = Math.round((sh.car.x + sh.trailer.x) / 2 / q) * q, mz = Math.round((sh.car.z + sh.trailer.z) / 2 / q) * q;
    this.sun.target.position.set(mx, 0, mz); this.sun.position.set(mx, 0, mz).addScaledVector(this.sunDir, 65);

    if (this.mode === 'pov') {
      const e = rig.v.eye, g = this.vehicle.group; g.updateMatrixWorld();
      this.glance = ease(this.glance, this.glanceTo, 9, dt);
      this.pov.position.copy(g.localToWorld(new V3(e.x, e.y, e.z)));
      this.pov.rotation.order = 'YXZ';
      this.pov.rotation.set((rig.t.vehicle === 'truck' ? -0.17 : -0.1) + this.bob, -rig.th - Math.PI / 2 - this.glance, 0);
      this.applyShake(this.pov, 0.35, dt);
      return;
    }
    const cam = this.cam;
    if (this.free) { cam.fov = this.free.fov || 35; cam.near = 0.1; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.position.set(...this.free.pos); cam.up.set(0, 1, 0); cam.lookAt(...this.free.look); return; }
    if (this.mode === 'orbit') {
      this.orbit += dt * 0.05;
      const cx = sh.hitch[0], cz = sh.hitch[1], len = rig.t.box1 + rig.v.wb + 3, R = len * 1.12, a = 0.75 + Math.sin(this.orbit) * 0.55;
      cam.fov = 32; cam.near = 0.3; cam.up.set(0, 1, 0); cam.position.set(cx + Math.cos(a) * R, 2.1 + 0.5 * Math.sin(this.orbit * 0.7), cz + Math.sin(a) * R); cam.lookAt(cx, 1.1, cz); cam.updateProjectionMatrix();
      cam.setViewOffset(this.w, this.h, -this.w * 0.19, 0, this.w, this.h);
      return;
    }
    if (cam.view) cam.clearViewOffset();
    for (const p of pts) p.push(0); const tall = Math.max(rig.v.height, rig.t.height); pts.push(...pts.slice(0, 8).map(([x, z]) => [x, z, tall]));
    if (this.bayData) { const b = this.bayData, c = Math.cos(b.a * DEG), s = Math.sin(b.a * DEG); for (const a of [-1, 1]) for (const d of [-1, 1]) pts.push([b.x + c * b.l / 2 * a - s * b.w / 2 * d, b.z + s * b.l / 2 * a + c * b.w / 2 * d, 0]); }
    // top: a tilted bird's-eye that still shows volume. angled: low three-dimensional view. map: straight down.
    const [P, FV] = { top: [66, 30], angled: [33, 40], map: [89.9, 24], peek: [48, 42] }[this.mode] || [66, 30];
    const pitch = clamp(P * DEG + (this.mode === 'map' ? 0 : this.dragPitch), 14 * DEG, 89.9 * DEG), yaw = this.dragYaw, k = this.snap ? 1e6 : 2.4, I = this.insets, A = this.w / this.h;
    this.pitch = ease(this.pitch, pitch, this.snap ? 1e6 : 5, dt); this.yaw = ease(this.yaw, yaw, this.snap ? 1e6 : 9, dt); this.fov = ease(this.fov, FV, this.snap ? 1e6 : 4, dt);
    // fit: project every corner, then recentre and rescale until everything sits inside the clear part of the screen
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), T = Math.tan(this.fov / 2 * DEG);
    const B = [sy * cp, sp, cy * cp], Rr = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    let fx = this.goal?.[0] ?? sh.hitch[0], fz = this.goal?.[1] ?? sh.hitch[1], d = this.goal?.[2] ?? 30;
    for (let it = 0; it < 7; it++) {
      let l = 9, r = -9, lo = 9, hi = -9;
      for (const [x, z, y] of pts) { const X = x - fx, Z = z - fz, dep = Math.max(1, d - (X * B[0] + y * B[1] + Z * B[2])), u = (X * Rr[0] + Z * Rr[2]) / dep / (T * A), w = (X * U[0] + y * U[1] + Z * U[2]) / dep / T; l = Math.min(l, u); r = Math.max(r, u); lo = Math.min(lo, w); hi = Math.max(hi, w); }
      const ux = 1 - I.l - I.r, uy = 1 - I.t - I.b, ox = (l + r) / 2 - (I.l - I.r), oy = (lo + hi) / 2 - (I.b - I.t), sc = Math.max((r - l) / 2 / ux, (hi - lo) / 2 / uy);
      const mx2 = ox * d * T * A * 0.9, my = oy * d * T / Math.max(0.35, sp) * 0.9; fx += Rr[0] * mx2 - sy * my; fz += Rr[2] * mx2 - cy * my; d = clamp(d * (1 + (sc - 1) * 0.85), 13, 95);
    }
    this.goal = [fx, fz, d];
    this.dist = ease(this.dist, d * 1.05, k, dt); this.focus.x = ease(this.focus.x, fx, k, dt); this.focus.z = ease(this.focus.z, fz, k, dt); this.snap = false;
    cam.fov = this.fov; cam.near = 1; cam.updateProjectionMatrix(); cam.position.set(this.focus.x + B[0] * this.dist, B[1] * this.dist, this.focus.z + B[2] * this.dist); cam.up.set(U[0], U[1], U[2]); cam.lookAt(this.focus.x, 0, this.focus.z);
    this.scene.fog.near = this.dist + 40; this.scene.fog.far = this.dist + 230;
    this.applyShake(cam, 1, dt);
  }
  applyShake(cam, k, dt) {
    if (this.shake < 0.01 || this.calm) return;
    const a = this.shake * 0.12 * k; cam.position.x += (Math.random() - 0.5) * a; cam.position.y += (Math.random() - 0.5) * a; cam.position.z += (Math.random() - 0.5) * a;
    this.shake *= Math.exp(-9 * dt);
  }

  aimMirror(i, rig) {
    const m = this.mirrors[i], v = rig.v, side = i ? 1 : -1, g = this.vehicle.group;
    m.cam.position.copy(g.localToWorld(new V3(v.mirrorX - 0.2, v.mirrorY + 0.04, side * (v.width / 2 + 0.24))));
    // look back, turned slightly outwards so the flank of the car fills the inner edge
    const yaw = side * (0.17 ) + this.aim[i].yaw * -1, pitch = (rig.t.vehicle === 'truck' ? -0.2 : rig.v.height > 1.7 ? -0.15 : -0.115) + this.aim[i].pitch;
    m.cam.rotation.order = 'YXZ'; m.cam.rotation.set(pitch, -rig.th + Math.PI / 2 + yaw, 0);
  }

  render(rig) {
    const r = this.r, pov = this.mode === 'pov'; this.frame++;
    r.info.autoReset = false; r.info.reset();
    r.shadowMap.needsUpdate = true;
    const W = this.world.userData, eye = pov ? this.pov.position : this.cam.position; W.south.visible = pov || this.mode === 'orbit' || !!this.free; W.sky.position.copy(eye);
    wind.value = performance.now() / 1000; if (W.water) { W.water.offset.x = wind.value * 0.012; W.water.offset.y = wind.value * 0.02; }
    for (const c of this.world.children) if (c.userData.rain) c.userData.rain.uniforms.c.value.copy(eye);
    if (pov) {
      this.scene.fog.near = 60; this.scene.fog.far = 250;
      // one mirror per frame keeps phones at 60 fps. Drawn first, because this pass also owns the shadow map:
      // the driver camera cannot see the car's own shell, so its shadow would be missing.
      const which = this.fresh ? [0, 1] : [this.frame & 1]; this.fresh = false;
      for (const i of which) { this.aimMirror(i, rig); r.setRenderTarget(this.mirrors[i].rt); r.clear(); r.render(this.scene, this.mirrors[i].cam); }
      r.setRenderTarget(null);
    }
    cut[0].value.w = cut[1].value.w = 0;
    if (!pov && this.mode !== 'orbit' && !this.free) {
      this.cam.updateMatrixWorld(); const v = this._v ||= new V3(), s = rig.shapes(), set = (c, x, z, w) => { v.set(x, 0.6, z).applyMatrix4(this.cam.matrixWorldInverse); c.value.set(v.x, v.y, v.z, w); };
      set(cut[0], s.trailer.x, s.trailer.z, s.trailer.hl + 1.2); if (this.bayData) set(cut[1], this.bayData.x, this.bayData.z, this.bayData.l / 2 + 0.6);
    }
    r.clear(); r.render(this.scene, pov ? this.pov : this.cam);
    if (pov) { r.clearDepth(); r.render(this.hud, this.hudCam); }
  }

  setMode(m) { if (m === this.mode) return; const was = this.mode; this.mode = m; this.fresh = true; if (was === 'pov' || was === 'orbit') this.snap = true; this.glanceTo = 0; }

  setRich(on) {
    this.rich = on; this.maxDpr = Math.min(window.devicePixelRatio || 1, on ? 2 : 1.25); this.dpr = Math.min(this.maxDpr, this.dpr || 9); MATS.paint.clearcoat = on ? 1 : 0; MATS.paint.needsUpdate = true; if (on) this.dpr = this.maxDpr; this.resize();
  }
  async loadAssets(fn) { await loadAssets(Math.min(8, this.r.capabilities.getMaxAnisotropy()), fn); }

  // Trade resolution for frame rate when the device cannot keep up.
  adapt(ms) {
    if (ms > 100) return;
    this.avg += (ms - this.avg) * 0.04;
    if (this.avg > 20.5 && this.dpr > 1) { if (++this.slow > 50) { this.slow = 0; this.avg = 16; this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); } } else this.slow = 0;
  }
}
