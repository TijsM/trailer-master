import { Rig, TRAILERS, VEHICLES, overlap, bayFit, scoreRun, clamp, DEG } from './physics.js';
import { CHAPTERS, LEVELS, TUTORIAL, YARD, solids, cones as conesOf, bayOf, startOf } from './levels.js';
import { View } from './view.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s), body = document.body;
const LOCK = 200;                       // on-screen wheel: degrees from centre to full lock
const MODES = ['angled', 'pov', 'top', 'map'];

// ---- saved state --------------------------------------------------------------------------------
const store = Object.assign({ best: {}, tut: false }, read());
store.set = Object.assign({ sound: true, rich: true, gauge: true, spring: true, unlock: false }, store.set);
function read() { try { return JSON.parse(localStorage.getItem('trailer-master')) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem('trailer-master', JSON.stringify(store)); } catch { /* private mode */ } }

const view = new View($('#gl')), sound = new Sound();
sound.on = store.set.sound;

const g = {
  level: null, rig: null, solids: [], cones: [], bay: null, screen: 'loading',
  time: 0, started: false, hits: 0, jacks: 0, hold: 0, done: false, guide: true, mode: 'top', peek: 0, msgT: 0, lesson: null,
};
const input = { steer: 0, throttle: 0, brake: 0, gear: 1, keys: new Set(), touchGo: 0 };

// ---- screens ------------------------------------------------------------------------------------
let backTo = 'home';
function show(s) {
  g.screen = s; body.dataset.screen = s;
  if (s !== 'play') { sound.hush(); releaseAll(); }
  if (s === 'levels') { tab = g.mode === 'orbit' ? -1 : g.level?.chapter ?? -1; drawLevels(); }
  if (s === 'yard') drawYard();
  if (s === 'home') $('#h-play').textContent = !store.tut ? 'Start the lesson' : nextOpen() ? 'Continue' : 'Play again';
}
const fade = (fn) => new Promise((ok) => { $('#fade').classList.add('on'); setTimeout(() => { fn(); let n = 0; const go = () => { if (++n < 5) return requestAnimationFrame(go); $('#fade').classList.remove('on'); ok(); }; go(); }, 230); });   // the first frames compile shaders: stay dark until they are drawn
// Inside a chapter levels open one by one. The next chapter opens once half of this one is parked.
const doneIn = (c) => CHAPTERS[c].levels.filter((l) => store.best[l.id]).length;
const chapterOpen = (c) => store.set.unlock || c === 0 || doneIn(c) > 0 || doneIn(c - 1) >= 5;
const isOpen = (L) => { const c = L.chapter, i = CHAPTERS[c].levels.indexOf(L); return store.set.unlock || !!store.best[L.id] || (i === 0 ? chapterOpen(c) : !!store.best[CHAPTERS[c].levels[i - 1].id]); };
const nextOpen = () => { const from = LEVELS.findIndex((l) => l.id === store.last), order = from < 0 ? LEVELS : [...LEVELS.slice(from), ...LEVELS.slice(0, from)]; return order.find((l) => !store.best[l.id] && isOpen(l)); };

function home() {
  load({ ...LEVELS.find((l) => l.id === 'pitch1'), light: 'golden' }); view.setMode('orbit'); g.mode = 'orbit'; view.bay.visible = false; show('home');
}

// ---- level lifecycle ----------------------------------------------------------------------------
function load(level) {
  g.level = level; g.rig = new Rig(level.trailer, ...startOf(level));
  g.solids = solids(level); g.cones = conesOf(level); g.bay = bayOf(level.bay);
  view.load(level, g.rig, g.cones); view.bay.visible = true;
  g.guide = level.guide; g.lesson = null;
  hints(null); setMode(level.cam); resetRun();
  body.classList.toggle('nogauge', !store.set.gauge); drawGauge();
}
function resetRun() {
  const L = g.level; g.rig.reset(...startOf(L));
  Object.assign(g, { time: 0, started: false, hits: 0, jacks: 0, hold: 0, done: false, peek: 0 });
  g.cones.forEach((c) => { c.down = false; c.t = 0; }); view.resetCones(g.cones);
  input.steer = 0; releaseAll(); setGear(L.tutorial ? 1 : -1); view.snap = true; view.fresh = true; view.glanceTo = 0;
  body.classList.remove('peeking'); $('#peek').classList.remove('show'); $('#hold').classList.remove('show');
  marks(); say('');
}
function play(level) {
  goFull();
  return fade(() => {
    load(level); show('play');
    if (level.tutorial) lessonStep(0);
    else if (level.free) say('Roam freely. The camera button cycles through four views. Drag the scene to look around.', '', 5);
    else say(level.brief, '', 7);
  });
}
function restart() { fade(() => { if (g.level.tutorial) { load(TUTORIAL); lessonStep(0); } else { resetRun(); say(g.level.free ? '' : g.level.tip, '', 6); } show('play'); }); }

function setMode(m) {
  g.mode = m; view.setMode(m); body.classList.toggle('pov', m === 'pov');
  body.style.setProperty('--mw', view.mirrors[0].rect.w + 'px');
  const pov = m === 'pov' && !g.level?.free; $('#cam-ico').setAttribute('href', pov ? '#i-look' : '#i-cam');
  $('#b-cam').setAttribute('aria-label', pov ? 'Get out and look' : 'Change camera');
}
function cameraButton() {
  if (g.level.free) return setMode(MODES[(MODES.indexOf(g.mode) + 1) % 4]);
  if (g.level.cam !== 'pov') return setMode({ top: 'angled', angled: 'map', map: 'top' }[g.mode] || 'top');
  // Get out and look: the clock keeps running, so it costs exactly what it costs in real life.
  if (g.peek > 0 || g.done) return;
  if (Math.abs(g.rig.speed) > 0.05) return say('Stop first, then get out and look.', 'warn', 2.5);
  g.peek = 4; releaseAll(); view.setMode('peek'); view.snap = true; body.classList.add('peeking'); $('#peek').classList.add('show');
}

// ---- messages -----------------------------------------------------------------------------------
let lastMsg = '';
function say(text, kind = '', secs = 0, ask = false) {
  const c = $('#coach'), k = text + kind + ask;
  g.msgT = secs; if (k === lastMsg) return; lastMsg = k;
  if (text) { $('#coach-t').textContent = text; c.className = 'show ' + kind + (ask ? ' ask' : ''); } else c.classList.remove('show', 'ask');
}
function marks() {
  const m = $('#marks'), p = []; if (g.hits) p.push(g.hits + (g.hits > 1 ? ' hits' : ' hit')); if (g.jacks) p.push(g.jacks + (g.jacks > 1 ? ' folds' : ' fold'));
  m.textContent = g.level?.tutorial ? `Step ${(g.lesson?.i ?? 0) + 1} of ${STEPS.length}` : p.join(', ') || (g.level?.free ? 'Free' : 'Clean'); m.classList.toggle('bad', p.length > 0 && !g.level.tutorial);
}

// Live coaching while reversing. The rule is always the same: steer towards the trailer.
function coach(dt) {
  const r = g.rig, a = r.gamma, ab = Math.abs(a), back = r.speed < -0.05;
  if (g.msgT > 0) { g.msgT -= dt; if (g.msgT <= 0) say(''); }
  if (g.lesson) return;
  if (r.jack) return say('Jackknifed. Slide the lever up to pull forward and open the fold.', 'bad', 0.4);
  if (back && ab > r.critGamma * 0.96) return say('Too tight to save in reverse. Stop and pull forward.', 'bad', 0.7);
  const fix = Math.sign(a);
  if (back && ab > r.critGamma * 0.62 && r.steer * fix < 0.35) return say(`Fold is tightening. Steer ${fix > 0 ? 'right' : 'left'}, towards the trailer.`, 'warn', 0.8);
}

// ---- the driving lesson ---------------------------------------------------------------------------
const START = [0, 0, -Math.PI / 2];
const STEPS = [
  { text: 'Slide the lever up and hold it. Let go to stop. Forwards, the trailer simply follows.', gear: 1, hl: ['lv-f'], done: (r) => r.travelled > 5, ok: 'Easy. Now the interesting direction.' },
  { text: 'Turn the wheel right, then slide the lever down to reverse. Watch which way the trailer goes.', gear: 1, hl: ['lv-r'], turn: 'r', done: (r) => r.gamma < -15 * DEG, bad: (r) => r.gamma > 12 * DEG, ok: 'You steered right. The trailer went left. In reverse, it is always opposite.' },
  { text: 'Now send it the other way. Turn left and reverse until the trailer swings right.', gear: -1, turn: 'l', done: (r) => r.gamma > 15 * DEG, bad: (r) => r.gamma < -12 * DEG, ok: 'The trick: hold the wheel at the bottom. Your hand now moves the way the trailer goes.' },
  { text: 'It is folded to the right. Steer right, towards the trailer, and reverse until it is straight.', gear: -1, gamma: 26, turn: 'r', done: (r) => Math.abs(r.gamma) < 3.5 * DEG && r.travelled > 0.8, bad: (r) => r.gamma > 45 * DEG, ok: 'That is the whole skill: start a turn, then chase the trailer to stop it folding.' },
  { text: 'Break it on purpose. Full lock, either way, and keep reversing until it stops.', gear: -1, done: (r) => r.jack, ok: 'Jackknifed. The car is pushing against its own trailer. Reverse will not fix this.' },
  { keep: true, text: 'Forward is the only way out. Let the wheel straighten and slide the lever up until the trailer is straight.', gear: -1, hl: ['lv-f'], done: (r) => !r.jack && Math.abs(r.gamma) < 9 * DEG, ok: 'Recovered. Pulling forward resets any mess, and it never costs you points.' },
  { text: 'Put it together. Reverse into the blue bay with small corrections. The blue path shows where you are heading.', gear: -1, bay: { x: -1.6, z: 15.5, a: -90, l: 5.4, w: 3.8 }, park: true, ok: 'Parked. You are ready for the real jobs.' },
];
function lessonStep(i) {
  const s = STEPS[i]; g.lesson = { i, s, wait: false };
  const r = g.rig;
  if (!s.keep) { r.reset(...START, (s.gamma || 0) * DEG); input.steer = 0; view.snap = true; }
  r.travelled = 0; setGear(s.gear); g.level = { ...TUTORIAL, bay: s.bay || null }; g.bay = bayOf(s.bay); view.setBay(s.bay || null); g.done = false; g.hold = 0;
  hints(s); say(s.text); marks();
}
function hints(s) {
  document.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
  s?.hl?.forEach((id) => $('#' + id).classList.add('hl'));
  $('#steer').classList.toggle('wantr', s?.turn === 'r'); $('#steer').classList.toggle('wantl', s?.turn === 'l');
}
function lessonTick() {
  const l = g.lesson, r = g.rig; if (l.wait) return;
  if (l.s.hl?.includes('lv-r') && input.gear < 0) $('#lv-r').classList.remove('hl');
  if (l.s.done?.(r)) return lessonDone();
  if (l.s.bad?.(r) || (r.jack && l.i !== 4 && l.i !== 5)) {
    l.wait = true; releaseAll(); say(l.i === 6 ? 'It folded. Have another go, with smaller turns of the wheel.' : 'Other way! Follow the arrow on the steering wheel.', 'warn', 0, true); l.retry = true; hints(null);
  }
}
function lessonDone() { const l = g.lesson; l.wait = true; releaseAll(); sound.good(); hints(null); say(l.s.ok, 'ok', 0, true); }
function lessonNext() {
  const l = g.lesson; if (!l?.wait) return; sound.click();
  const n = l.retry ? l.i : l.i + 1;
  if (n >= STEPS.length) { store.tut = true; save(); return play(LEVELS[0]); }
  l.wait = false; if (STEPS[n].keep) lessonStep(n); else { l.wait = true; fade(() => lessonStep(n)); }
}

// ---- finishing ------------------------------------------------------------------------------------
function finish(fit) {
  g.done = true; releaseAll(); $('#hold').classList.remove('show');
  if (g.lesson) return lessonDone();
  if (g.level.free) { sound.good(); say('Parked. Pull out and try it again.', 'ok', 4); return; }
  const L = g.level, s = scoreRun({ fit, time: g.time, par: L.par, hits: g.hits, jacks: g.jacks }), old = store.best[L.id];
  if (!old || s.total > old.total || s.stars > old.stars) store.best[L.id] = { total: Math.max(s.total, old?.total || 0), stars: Math.max(s.stars, old?.stars || 0) };
  store.last = L.id; save(); sound.win(); navigator.vibrate?.([30, 60, 30]);
  g.result = s;
  $('#r-stars').innerHTML = stars(s.stars);
  $('#r-title').textContent = s.stars === 3 ? 'Textbook parking' : s.stars === 2 ? 'Good job' : 'It is in';
  const cm = Math.round(Math.abs(fit.lat) * 100), dg = Math.abs(fit.ang / DEG).toFixed(1);
  $('#r-tip').textContent = g.jacks ? 'You folded it. Start correcting while the angle is still small, and pull forward sooner.'
    : g.hits ? 'Contact costs you the third star. Stop, look, and take another pull-up instead.'
      : s.accuracy < 36 ? `You were ${cm} cm off centre and ${dg}° crooked. Pull forward and straighten before you settle.` : s.speed < 10 ? 'Clean and accurate. Now try it a little quicker.' : L.tip;
  const row = (a, b, c = '') => `<dt class="${c}">${a}</dt><dd class="${c}">${b}</dd>`;
  $('#r-rows').innerHTML = row(`Accuracy, ${cm} cm and ${dg}° off`, `${s.accuracy} / 50`) + row(`Time, ${clock(g.time)}`, `${s.speed} / 20`)
    + row(`Clean driving${g.hits || g.jacks ? `, ${g.hits} hit${g.hits === 1 ? '' : 's'}, ${g.jacks} fold${g.jacks === 1 ? '' : 's'}` : ''}`, `${s.clean} / 30`) + row('Score', s.total, 't');
  const nx = LEVELS[LEVELS.indexOf(L) + 1]; $('#r-next').textContent = !nx ? 'Practice yard' : nx.chapter !== L.chapter ? `Next: ${CHAPTERS[nx.chapter].name}` : 'Next level';
  setTimeout(() => { if (g.done && g.screen === 'play' && g.level === L) show('result'); }, 700);
}
function nextLevel() { const nx = LEVELS[LEVELS.indexOf(g.level) + 1]; if (!nx) show('yard'); else if (isOpen(nx)) play(nx); else show('levels'); }
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const stars = (n) => [0, 1, 2].map((i) => `<svg class="${i < n ? 'on' : ''}"><use href="#i-star"/></svg>`).join('');

// ---- simulation -----------------------------------------------------------------------------------
function blocked(s) {
  for (const o of g.solids) if (overlap(o, s.car) || overlap(o, s.trailer)) return o;
  for (const c of g.cones) if (!c.down && (overlap(c, s.car) || overlap(c, s.trailer))) {
    const dir = g.rig.speed < 0 ? -1 : 1; c.down = true; c.dx = Math.cos(g.rig.ph) * dir; c.dz = Math.sin(g.rig.ph) * dir;
    g.hits++; marks(); sound.cone(); navigator.vibrate?.(25); say('Cone down.', 'warn', 1.6);
  }
  return null;
}
const NAMES = { car: 'a parked car', container: 'the container', tree: 'a tree', wall: 'the wall', kerb: 'the kerb', edge: 'the edge', building: 'the building', van: 'a parked van', lorry: 'a lorry', hay: 'a hay bale', crate: 'the crates', hedge: 'the hedge', fence: 'the fence', barrier: 'the barrier' };
const portrait = matchMedia('(orientation:portrait) and (max-width:820px)');
const H = 1 / 120; let acc = 0, last = 0;
function simulate(dt) {
  const r = g.rig, frozen = g.done && !g.level.free || g.lesson?.wait || g.peek > 0;
  keySteer(dt, frozen);
  if (g.peek > 0) { g.peek -= dt; if (g.peek <= 0) { view.setMode('pov'); body.classList.remove('peeking'); $('#peek').classList.remove('show'); } }
  // Let go and the wheel springs back to centre. With that turned off, only rolling forward straightens it.
  if (!wheel.held && !steerKey()) {
    const k = store.set.spring ? 4 : r.speed > 0.4 ? Math.min(1, r.speed / 3) * 1.1 : 0;
    if (k) { const s = Math.abs(input.steer) * Math.exp(-k * dt) - (store.set.spring ? 0.35 * dt : 0); input.steer = s < 0.004 ? 0 : Math.sign(input.steer) * s; }
  }
  const go = Math.max(input.touchGo, input.keys.has('go') ? 0.85 : 0);
  const ctl = frozen ? { steer: input.steer, throttle: 0, brake: 1, gear: input.gear }
    : { steer: input.steer, throttle: go, brake: input.keys.has('brake') ? 1 : go ? 0 : 0.6, gear: input.gear };
  input.throttle = ctl.throttle; input.brake = ctl.brake;
  acc = Math.min(acc + dt, 0.1);
  while (acc >= H) {
    acc -= H;
    const e = r.step(H, ctl, blocked);
    if (e.jackknife) { if (!g.lesson) g.jacks++; marks(); sound.jack(); view.shake = 1.4; navigator.vibrate?.([60, 40, 60]); }
    if (e.hit) { if (!g.lesson) g.hits++; marks(); sound.hit(e.hit.speed); view.shake = 0.6 + e.hit.speed; navigator.vibrate?.(70); say(`You touched ${NAMES[e.hit.with.kind]}. Drive the other way to clear it.`, 'bad', 2.6); }
  }
  if (!g.started && Math.abs(r.speed) > 0.05) g.started = true;
  if (g.started && !g.done) g.time += dt;
  if (g.lesson) lessonTick();
  coach(dt);

  // parked?
  g.inBay = false;
  if (g.bay) {
    const f = bayFit(r.shapes().trailer, r.ph, g.bay); g.inBay = f.inside;
    const still = Math.abs(r.speed) < 0.03 && ctl.throttle === 0;
    if (!f.inside && g.level.free) g.done = false;
    if (f.inside && !g.done && !g.lesson?.wait) {
      g.hold = still ? g.hold + dt : 0; $('#hold').classList.toggle('show', true);
      $('#hold span').textContent = still ? 'Hold still' : 'You are in. Stop'; $('#hold').style.setProperty('--p', Math.min(100, g.hold / 1.1 * 100));
      if (g.hold > 1.1) finish(f);
    } else { g.hold = 0; $('#hold').classList.remove('show'); }
  }
  sound.drive({ throttle: ctl.throttle, speed: r.speed, gear: input.gear, active: true }, dt);
}

function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.1) || 0;
  if (!g.rig || body.dataset.screen === 'loading') return;
  if (portrait.matches) { if (g.screen === 'play') show('pause'); return; }
  if (['levels', 'yard'].includes(g.screen)) return;             // fully covered, save the battery
  if (g.screen === 'play') simulate(dt);
  view.pose(g.rig, dt, { wheelAngle: input.steerShown * 2.4 * Math.PI, braking: input.brake > 0 || (Math.abs(g.rig.speed) < 0.02 && !input.throttle), gear: input.gear, guide: g.guide && g.screen !== 'home' && !(g.lesson?.i < 1), inBay: g.inBay, cones: g.cones });
  view.camera(g.rig, dt); view.render(g.rig); view.adapt(ms);
  if (g.screen === 'play') hud(dt);
}
function hud() {
  $('#time').textContent = clock(g.time);
  $('#wheel').style.transform = `rotate(${input.steer * LOCK}deg)`; input.steerShown = g.rig.steer;
  $('#centre').classList.toggle('show', !store.set.spring && Math.abs(input.steer) > 0.03);
  const lv = $('#lever'), v = lever.id >= 0 ? lever.v : input.throttle * input.gear; lv.style.setProperty('--v', v.toFixed(3)); lv.setAttribute('aria-valuenow', Math.round(v * 100));
  lv.classList.toggle('held', lever.id >= 0); lv.classList.toggle('fwd', input.throttle > 0 && input.gear > 0); lv.classList.toggle('back', input.throttle > 0 && input.gear < 0);
  $('#needle').setAttribute('transform', `rotate(${-g.rig.gamma / DEG})`);
  $('#b-guide').classList.toggle('on', g.guide);
}
input.steerShown = 0;
function drawGauge() {
  const r = g.rig, R = 54, p = (d) => `${(Math.sin(d) * R).toFixed(1)} ${(Math.cos(d) * R).toFixed(1)}`;
  const arc = (a, b, c) => `<path d="M${p(a)}A${R} ${R} 0 0 ${a < b ? 0 : 1} ${p(b)}" stroke="${c}"/>`;
  const a = r.critGamma * 0.55, b = r.critGamma * 0.95, c = Math.max(r.maxGamma, b + 0.12); let s = arc(-a, a, '#2bd576');
  for (const k of [1, -1]) s += arc(a * k + 0.04 * k, b * k, '#ffb21a') + arc(b * k + 0.04 * k, c * k + 0.04 * k, '#ff5140');
  $('#arcs').innerHTML = s;
}

// ---- controls ---------------------------------------------------------------------------------------
function setGear(n) { input.gear = n; body.classList.toggle('rev', n < 0); }
function releaseAll() { input.touchGo = 0; input.keys.clear(); wheel.held = false; lever.id = -1; lever.v = 0; }

// Grab the wheel anywhere and turn it round its hub, exactly like a real one.
const wheel = { held: false, id: -1, a: 0 };
{
  const el = $('#steer'), ang = (e) => { const b = el.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) / DEG; };
  const rad = (e) => { const b = el.getBoundingClientRect(); return Math.hypot(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) / b.width; };
  el.addEventListener('pointerdown', (e) => { if (wheel.held) return; e.preventDefault(); el.setPointerCapture(e.pointerId); Object.assign(wheel, { held: true, id: e.pointerId, a: ang(e) }); });
  el.addEventListener('pointermove', (e) => {
    if (!wheel.held || e.pointerId !== wheel.id) return; const a = ang(e); let d = a - wheel.a; if (d > 180) d -= 360; if (d < -180) d += 360; wheel.a = a;
    if (rad(e) < 0.1) return;           // too close to the hub to mean anything
    input.steer = clamp(input.steer + d / LOCK, -1, 1);
  });
  const up = (e) => { if (e.pointerId === wheel.id) { wheel.held = false; wheel.id = -1; } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}
// One lever for everything: up is forward, down is reverse, further is faster. Centre, or letting go, stops the car.
const lever = { id: -1, v: 0 }, DEAD = 0.16;
{
  const el = $('#lever');
  const put = (e) => {
    const b = el.getBoundingClientRect(), v = clamp((b.top + b.height / 2 - e.clientY) / (b.height / 2 - 28), -1, 1), a = Math.abs(v), was = input.touchGo > 0;
    lever.v = v; input.touchGo = a < DEAD ? 0 : 0.18 + 0.82 * (a - DEAD) / (1 - DEAD);
    if (input.touchGo && input.gear !== Math.sign(v)) setGear(Math.sign(v));
    if (was !== input.touchGo > 0) navigator.vibrate?.(8);
  };
  el.addEventListener('pointerdown', (e) => { if (lever.id >= 0) return; e.preventDefault(); lever.id = e.pointerId; el.setPointerCapture(e.pointerId); put(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === lever.id) put(e); });
  const up = (e) => { if (e.pointerId === lever.id) { lever.id = -1; lever.v = input.touchGo = 0; } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}
$('#centre').addEventListener('click', () => { input.steer = 0; });

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'brake' };
const steerKey = () => input.keys.has('left') || input.keys.has('right');
function keySteer(dt, frozen) {
  const d = (input.keys.has('right') ? 1 : 0) - (input.keys.has('left') ? 1 : 0); if (d) input.steer = clamp(input.steer + d * dt * 1.05, -1, 1);
  const u = input.keys.has('up'), n = input.keys.has('down'); if (frozen) return;
  if (u !== n) { const want = u ? 1 : -1; if (input.gear !== want) setGear(want); input.keys.add('go'); } else input.keys.delete('go');
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') { if (g.screen === 'play') show('pause'); else if (g.screen === 'pause') show('play'); else if (g.screen === 'set') closeSettings(); else if (['levels', 'yard'].includes(g.screen)) home(); return; }
  if (g.screen !== 'play') return;
  if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) sound.start(); input.keys.add(KEYS[e.code]); return; }
  if (e.repeat) return;
  if (e.code === 'Enter' && document.activeElement?.id !== 'coach-ok') lessonNext(); else if (e.code === 'KeyR') restart(); else if (e.code === 'KeyG') toggleGuide(); else if (e.code === 'KeyC') cameraButton(); else if (e.code === 'KeyX') input.steer = 0;
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) input.keys.delete(KEYS[e.code]); });
addEventListener('blur', releaseAll);

// Canvas drag: aim a mirror, or glance sideways from the driver's seat.
{
  const c = $('#gl'); let d = null, tap = 0;
  c.addEventListener('pointerdown', (e) => {
    if (g.screen !== 'play' || d) return; if (g.mode !== 'pov') { d = { id: e.pointerId, x: e.clientX, y: e.clientY, orbit: true, yaw: view.dragYaw, pitch: view.dragPitch }; c.setPointerCapture(e.pointerId); return; } const m = view.mirrorAt(e.clientX, e.clientY), t = performance.now();
    if (m >= 0 && t - tap < 320) view.resetMirror(m); tap = m >= 0 ? t : 0;
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, m, g: view.glanceTo }; c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (d.orbit) { view.dragYaw = clamp(d.yaw - (e.clientX - d.x) * 0.006, -1.1, 1.1); view.dragPitch = clamp(d.pitch + (e.clientY - d.y) * 0.004, -0.7, 0.6); return; }
    if (d.m >= 0) { view.adjustMirror(d.m, e.clientX - d.x, e.clientY - d.y); d.x = e.clientX; d.y = e.clientY; } else view.glanceTo = clamp(-(e.clientX - d.x) / innerWidth * 4, -1.25, 1.25);
  });
  const up = (e) => { if (d && e.pointerId === d.id) { d = null; view.glanceTo = 0; } };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}
function toggleGuide() { g.guide = !g.guide; if (g.guide && input.gear > 0) say('The path appears when you are in reverse.', '', 2.5); }

// ---- menus --------------------------------------------------------------------------------------------
const on = (id, fn) => $(id).addEventListener('click', () => { sound.start(); sound.click(); fn(); });
on('#b-pause', () => show('pause')); on('#b-restart', restart); on('#b-guide', toggleGuide); on('#b-cam', cameraButton);
$('#coach-ok').addEventListener('click', lessonNext);
on('#h-play', () => play(!store.tut ? TUTORIAL : nextOpen() || LEVELS[0])); on('#h-levels', () => show('levels')); on('#h-yard', () => show('yard'));
on('#p-go', () => show('play')); on('#p-restart', restart); on('#p-levels', () => show('levels'));
on('#r-next', nextLevel); on('#r-again', restart); on('#r-levels', () => show('levels'));
on('#h-set', () => openSettings('home')); on('#p-set', () => openSettings('pause')); on('#set-ok', () => closeSettings());
document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => { sound.click(); home(); }));
function pauseInfo() { $('#p-name').textContent = g.level.name; $('#p-brief').textContent = g.lesson ? g.lesson.s.text : g.level.free ? 'Keys: arrows drive and steer, Space brakes, X centres the wheel, G path, C camera.' : `${g.level.brief} ${g.level.tip}`; }
new MutationObserver(() => { if (g.screen === 'pause') pauseInfo(); }).observe(body, { attributes: true, attributeFilter: ['data-screen'] });

const OPTS = [['rich', 'Detailed graphics', 'Turn off if your phone runs hot'], ['sound', 'Sound', 'Engine, reverse beeper, impacts'], ['gauge', 'Hitch angle gauge', 'Shows how far the trailer is folded'], ['spring', 'Self-centring wheel', 'Turn off to keep the wheel where you leave it'], ['unlock', 'Unlock all levels', 'Skip ahead whenever you like']];
function openSettings(from) { backTo = from; drawOpts(); show('set'); }
function closeSettings() { show(backTo); }
function drawOpts() {
  $('#opts').innerHTML = OPTS.map(([k, a, b]) => `<button class="opt" role="switch" aria-checked="${store.set[k]}" data-k="${k}"><span>${a}<small>${b}</small></span><i></i></button>`).join('');
}
$('#opts').addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (!b) return; const k = b.dataset.k; store.set[k] = !store.set[k]; b.setAttribute('aria-checked', store.set[k]); save(); if (k === 'rich') view.setRich(store.set.rich); if (k === 'sound') sound.toggle(store.set.sound); if (k === 'gauge') body.classList.toggle('nogauge', !store.set.gauge); sound.click(); });
let armed = 0;
on('#set-reset', () => { const b = $('#set-reset'); if (performance.now() - armed > 3000) { armed = performance.now(); b.textContent = 'Tap again to erase'; setTimeout(() => { b.textContent = 'Reset progress'; }, 3000); return; } store.best = {}; store.tut = false; save(); b.textContent = 'Progress erased'; armed = 0; });

// Card art is drawn from the same data the level is built from.
function miniMap(L) {
  const s = L.start, T = TRAILERS[L.trailer], V = VEHICLES[T.vehicle], b = L.bay;
  const y0 = Math.min(s.z - V.wb - 2, b ? b.z - 4 : 0), y1 = Math.max(b ? b.z + 5 : 12, 12), h = y1 - y0, w = h * 0.62, x = (s.x + (b ? b.x : 0)) / 2 - w / 2;
  const R = (x, y, l, w, a, f, r = 0.4) => `<rect x="${-l / 2}" y="${-w / 2}" width="${l}" height="${w}" rx="${r}" transform="translate(${x} ${y}) rotate(${a})" fill="${f}"/>`;
  let o = ''; const size = { car: [4.5, 1.8], van: [5.3, 2], container: [6, 2.4], lorry: [9, 2.5], hay: [2.4, 1.2], crate: [1.2, 1.2], barrier: [3, 0.6] };
  for (const q of L.obs) o += q.t === 'cone' ? `<circle cx="${q.x}" cy="${q.z}" r=".45" fill="#ff9a5c"/>` : q.t === 'tree' ? `<circle cx="${q.x}" cy="${q.z}" r="1.3" fill="#9fd3a0"/>` : size[q.t] ? R(q.x, q.z, ...size[q.t], q.a || 0, '#ffffff66') : q.t === 'hedge' ? R(q.x, q.z, q.w, q.l, 0, '#8fce93', 0.3) : R(q.x, q.z, q.w, q.l, 0, '#ffffff66', 0);
  if (b) o += `<rect x="${-b.l / 2}" y="${-b.w / 2}" width="${b.l}" height="${b.w}" transform="translate(${b.x} ${b.z}) rotate(${b.a})" fill="#ffffff30" stroke="#fff" stroke-width=".4"/>`;
  const mid = (V.wb + V.front - V.rear) / 2; o += R(s.x, s.z - mid, V.wb + V.front + V.rear, V.width, -90, '#ffb21a') + R(s.x, s.z + V.hitch + (T.box0 + T.box1) / 2, T.box1 - T.box0, T.width, -90, '#fff');
  return `<svg class="map" viewBox="${x} ${y0} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${o}</svg>`;
}
let tab = -1;
function drawLevels() {
  const now = nextOpen(); if (tab < 0) tab = now ? now.chapter : 0;
  const C = CHAPTERS[tab], got = (c) => c.levels.reduce((a, l) => a + (store.best[l.id]?.stars || 0), 0);
  $('#tabs').innerHTML = CHAPTERS.map((c, i) => `<button role="tab" aria-selected="${i === tab}" data-c="${i}" class="${chapterOpen(i) ? '' : 'shut'}">${c.name}<small>${chapterOpen(i) ? `${got(c)}/${c.levels.length * 3}` : '<svg><use href="#i-lock"/></svg>'}</small></button>`).join('');
  $('#tabs [aria-selected=true]').scrollIntoView({ inline: 'center', block: 'nearest' });
  const card = (L, i) => {
    const les = i < 0, open = les || isOpen(L), b = store.best[L.id];
    return `<button class="card ${open ? '' : 'lock'} ${(les ? !store.tut : store.tut && L === now) ? 'now' : ''}" data-i="${les ? -1 : LEVELS.indexOf(L)}" ${open ? '' : 'disabled'}><em>${les ? 'Start here' : 'Level ' + (LEVELS.indexOf(L) + 1)}</em><b>${L.name}</b><span class="meta">${!open ? '<svg><use href="#i-lock"/></svg>' : les ? (store.tut ? 'Done' : '3 minutes') : `<span class="st">${stars(b?.stars || 0)}</span>`}${L.cam === 'pov' ? '<svg aria-label="Driver view"><use href="#i-mirror"/></svg>' : ''}</span>${miniMap(L)}</button>`;
  };
  $('#note').textContent = chapterOpen(tab) ? C.note : `Finish five levels in ${CHAPTERS[tab - 1].name} to open this chapter`;
  $('#grid').innerHTML = (tab === 0 ? card(TUTORIAL, -1) : '') + C.levels.map(card).join('');
  $('#total').textContent = `${CHAPTERS.reduce((a, c) => a + got(c), 0)} of ${LEVELS.length * 3} stars`;
  $('#grid').scrollLeft = 0; $('#grid .now')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; sound.click(); tab = +b.dataset.c; drawLevels(); });
$('#grid').addEventListener('click', (e) => { const b = e.target.closest('.card'); if (!b || b.disabled) return; sound.start(); sound.click(); play(+b.dataset.i < 0 ? TUTORIAL : LEVELS[+b.dataset.i]); });
function drawYard() {
  $('#rigs').innerHTML = Object.entries(TRAILERS).map(([id, t]) => {
    const v = VEHICLES[t.vehicle], x = -v.hitch, F = v.wb + v.front;
    return `<button class="card" data-t="${id}"><svg viewBox="${x - t.box1 - 0.3} -2.200 ${F - x + t.box1 + 0.6} 4.400"><rect x="${x - t.box1}" y="${-t.width / 2}" width="${t.box1 - t.box0}" height="${t.width}" rx=".2" fill="#fff"/><path d="M${x - t.box0} -.5L${x} 0L${x - t.box0} .5" fill="none" stroke="#fff" stroke-width=".18"/><rect x="${-v.rear}" y="${-v.width / 2}" width="${F + v.rear}" height="${v.width}" rx=".5" fill="#ffb21a"/><circle cx="${x}" r=".24" fill="#14181c"/></svg><em>${t.hitchType}, ${t.len.toFixed(1)} m to axle</em><b>${t.name}</b><span>${t.note}</span></button>`;
  }).join('');
}
$('#rigs').addEventListener('click', (e) => { const b = e.target.closest('.card'); if (!b) return; sound.start(); sound.click(); play({ ...YARD, trailer: b.dataset.t }); });

// ---- platform -----------------------------------------------------------------------------------------
async function goFull() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try { if (!document.fullscreenElement && !matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* not allowed */ }
  try { await screen.orientation?.lock?.('landscape'); } catch { /* iOS: the rotate screen covers this */ }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (g.screen === 'play') show('pause'); sound.ctx?.suspend(); } else sound.ctx?.resume(); });
for (const t of ['touchmove', 'gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, (e) => { if (!e.target.closest?.('#grid,#rigs,#tabs,.sign')) e.preventDefault(); }, { passive: false });
let prompt; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; $('#h-install').hidden = false; });
on('#h-install', async () => { if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; $('#h-install').hidden = true; } });
if (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone) { const b = $('#h-install'); b.hidden = false; b.textContent = 'Install: tap Share, then Add to Home Screen'; }
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

if (new URLSearchParams(location.search).has('debug')) window.__tm = { g, input, view, store, play, LEVELS, YARD, TUTORIAL, Rig, setMode, lessonNext, simulate, STEPS, CHAPTERS, load, show };

Promise.all([(document.fonts?.load('900 20px Overpass') ?? Promise.resolve()).catch(() => {}), view.loadAssets((p) => { $('#load i').style.width = p * 100 + '%'; })])
  .then(() => { if (!store.set.rich) view.setRich(false); home(); requestAnimationFrame(frame); });
