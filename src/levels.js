// Level data only. Units: metres. Up on screen is -z; UP is the car's starting heading.
import { obb, DEG, TRAILERS, VEHICLES } from './physics.js';
import PARS from './pars.json' with { type: 'json' };

const UP = -90;
const car = (x, z, a = UP, c = 0) => ({ t: 'car', x, z, a, c });
const van = (x, z, a = UP, c = 0) => ({ t: 'van', x, z, a, c });
const cone = (x, z) => ({ t: 'cone', x, z });
const box = (x, z, a = 0, c = 0) => ({ t: 'container', x, z, a, c });
const lorry = (x, z, a = 0, c = 0) => ({ t: 'lorry', x, z, a, c });
const tree = (x, z) => ({ t: 'tree', x, z });
const hay = (x, z, a = 0) => ({ t: 'hay', x, z, a });
const crate = (x, z, a = 0) => ({ t: 'crate', x, z, a });
const barrier = (x, z, a = 0) => ({ t: 'barrier', x, z, a });
const rect = (t) => (x, z, w, l, h) => ({ t, x, z, w, l, h });                  // w along x, l along z
const hedge = rect('hedge'), fence = rect('fence'), kerb = rect('kerb'), wall = rect('wall');
const house = (x, z, w, l, h, doors = [], style = 'depot') => ({ t: 'building', x, z, w, l, h, doors, style });

const TH = { car: 0.95, van: 1.05, container: 1.25, hay: 0.75, crate: 0.6, lorry: 1.3 };   // half widths, for spacing neighbours
const LN = { car: 4.6, van: 5.4, container: 6.1, hay: 2.4, crate: 1.2, lorry: 9 };
const MK = { car, van, container: box, hay, crate, lorry };
const rig = (id) => { const t = TRAILERS[id], v = VEHICLES[t.vehicle]; return { t, v, tail: v.hitch + t.box1, nose: v.wb + v.front, body: t.box1 - t.box0 }; };

// ---- shapes of job --------------------------------------------------------------------------------
// Reverse in a line, optionally shifted sideways, optionally down a lane between obstacles.
function lane({ trailer, off = 0, run = 10, g = 0, room = 1.4, lead = 9, side = 9, lining, laneW = 5, extra = [] }) {
  const r = rig(trailer), l = r.body + 1.4, w = r.t.width + room, z = r.tail + run + l / 2, obs = [...extra];
  if (lining) for (const s of [-1, 1]) for (let q = r.tail + 2; q < z + l / 2; q += LN[lining] + 0.5) obs.push(MK[lining](off / 2 + s * (laneW / 2 + Math.abs(off) / 2 + TH[lining]), q, UP, Math.round(q + s) & 3));
  return { trailer, start: { x: 0, z: 0, a: UP, g }, bay: { x: off, z, a: UP, l, w }, bounds: [Math.min(0, off) - side, Math.max(0, off) + side, -r.nose - lead, z + l / 2 + 1.3], obs };
}
// Reverse round a corner into a bay on the driver's side (-1) or the blind side (1).
function corner({ trailer, side = -1, room = 1.6, aisle = 14, by, by2, gap = 0.7, deep = 0, back = 1.4, run = 3.6, lead = 10, below = 9, count = 2, extra = () => [], building }) {
  const r = rig(trailer), s = side, l = r.body + 1.6, w = r.t.width + room, bx = s * (l / 2 + deep), bz = r.tail + run, obs = [];
  for (const [d, k] of [[-1, by], [1, by2 === undefined ? by : by2]]) if (k) {
    if (k === 'hedge' || k === 'fence' || k === 'wall') obs.push(({ hedge, fence, wall })[k](s * ((l + deep + back) / 2), bz + d * (w / 2 + gap + 0.45), l + deep + back, 0.9));
    else if (k === 'tree') obs.push(tree(s * (deep + 0.9), bz + d * (w / 2 + gap)), tree(s * (deep + l - 0.6), bz + d * (w / 2 + gap)));
    else for (let i = 0; i < count; i++) { const z = bz + d * (w / 2 + gap + TH[k] + i * (TH[k] * 2 + 0.9)); obs.push(MK[k](s * (deep + Math.max(LN[k] / 2, l / 2 - 0.3)), z, i % 2 ? 180 : 0, (i * 3 + d + 4) % 6)); }
  }
  if (building === 'home') for (const d of [-1, 1]) { const a = bz + d * (w / 2 + gap + 0.9), b = d < 0 ? -r.nose - lead : bz + w / 2 + below; obs.push(hedge(s * 0.45, (a + b) / 2, 0.8, Math.abs(b - a), 1)); }
  const x1 = s * (l + deep + back), x0 = -s * aisle, z0 = -r.nose - lead, z1 = bz + w / 2 + below;
  if (building) obs.push(house(x1 + s * 3.6, (z0 + z1) / 2 + 2, 7.2, z1 - z0 + 6, building === 'depot' ? 6.8 : 5.4, [bz - w - 4.6, bz, bz + w + 4.6].filter((z) => z > z0 + 3 && z < z1 + 2), building));
  const L = { trailer, start: { x: -s * Math.min(aisle * 0.42, aisle - r.v.width), z: 0, a: UP, g: 0 }, bay: { x: bx, z: bz, a: s < 0 ? 0 : 180, l, w }, bounds: [Math.min(x0, x1), Math.max(x0, x1), z0, z1], obs };
  obs.push(...extra(L)); return L;
}
// Parallel park at the kerb.
function kerbside({ trailer, side = 1, slack = 2.6, room = 0.9, road = 11, run = 3.5, with: k = 'car', oncoming = true }) {
  const r = rig(trailer), s = side, l = r.body + slack, w = r.t.width + room, x = s * (road / 2 - w / 2 - 0.15), z = r.tail + run + l / 2, nx = s * (road / 2 - TH[k] - 0.3), obs = [];
  const f = z - l / 2 - 0.5 - Math.max(r.t.box0, 0) - r.v.hitch - r.nose - 0.6;
  obs.push(MK[k](nx, z + l / 2 + 0.5 + LN[k] / 2, UP, 2), car(nx + (k === 'car' ? 0 : s * 0.1), z + l / 2 + 1.4 + LN[k] * 1.5, UP, 0), car(s * (road / 2 - 1.25), Math.min(f, -2) - 2.3, UP, 1), car(s * (road / 2 - 1.25), Math.min(f, -2) - 7.8, UP, 4));
  if (oncoming) obs.push(car(-s * (road / 2 - 1.2), 2, 90, 3), car(-s * (road / 2 - 1.2), 12.5, 90, 5), van(-s * (road / 2 - 1.25), -9, 90, 1));
  return { trailer, start: { x: -s * 0.4, z: 0, a: UP, g: 0 }, bay: { x, z, a: UP, l, w }, bounds: [-road / 2, road / 2, -r.nose - 15, z + l / 2 + 14], obs };
}

const L = (id, name, look, geo, brief, tip) => ({ id, name, ...look, ...geo, obs: geo.obs.concat(look.obs || []), brief, tip, par: PARS[id] || 60 });
const lot = (light = 'day', cam = 'top', guide = true) => ({ theme: 'lot', light, cam, guide });
const at = (theme, light = 'day', cam = 'angled', guide = cam !== 'pov') => ({ theme, light, cam, guide });

// ---- the campaign -----------------------------------------------------------------------------------
export const CHAPTERS = [
  { id: 'park', name: 'Car park', note: 'Learn the angles from above', levels: [
    L('straight', 'Straight back', lot(), lane({ trailer: 'box', g: 5, run: 8, room: 1.5 }), 'Your trailer is slightly crooked. Reverse into the bay and keep it straight.', 'Tiny corrections, early. Big ones, late, are how trailers fold.'),
    L('shift', 'Lane change', lot('morning'), lane({ trailer: 'box', off: -3.6, run: 9 }), 'The bay is one lane over. Swing out, then swing back.', 'Steer to start the turn, then steer the other way to follow the trailer round.'),
    L('shiftr', 'The other way', lot(), lane({ trailer: 'box', off: 4.2, run: 9 }), 'Same idea, mirrored. The bay is to your right.', 'To send the trailer right, start by steering left.'),
    L('longway', 'The long way back', lot('golden'), lane({ trailer: 'box', run: 20, g: -3, lining: 'car', laneW: 5.4 }), 'Twenty metres in a straight line between parked cars. Harder than it sounds.', 'Look at the gap on each side of the trailer. Keep the two gaps equal.'),
    L('corner', 'First corner', lot('golden'), corner({ trailer: 'box', room: 1.8 }), 'Back round the corner into the bay on your driver’s side.', 'Turn the wheel away from the bay first. That folds the trailer towards it.'),
    L('cornerr', 'Passenger corner', lot(), corner({ trailer: 'box', side: 1, room: 1.8 }), 'Now into a bay on the passenger side.', 'Everything mirrors: steer left to fold right, then chase it in.'),
    L('row', 'Between cars', { ...lot('day', 'angled') }, corner({ trailer: 'box', by: 'car', gap: 0.75, room: 1.5 }), 'Same corner, but now there are neighbours. Pull forward whenever you need to.', 'A pull-up costs you nothing. A dented door does.'),
    L('twitchy', 'Short and twitchy', { ...lot('morning', 'angled') }, lane({ trailer: 'utility', off: 3.4, run: 11, room: 1.2, extra: [cone(-1.9, 6.5), cone(1.9, 6.5), cone(-1.9, 8.5), cone(1.9, 8.5)] }), 'A short trailer answers instantly. Thread it past the cones.', 'Shorter trailers need less wheel. Think fingertips.'),
    L('rowr', 'Weekend shopping', { ...lot('overcast', 'angled') }, corner({ trailer: 'utility', side: 1, by: 'car', gap: 0.65, room: 1.2, aisle: 11 }), 'Wet Saturday, full car park, one bay left. It is on the passenger side.', 'Short trailers turn in late and fast. Start the turn when the hitch passes the bay.'),
    L('mirrors', 'Mirror school', lot('day', 'pov'), lane({ trailer: 'box', g: -4, run: 8, room: 1.7, extra: [car(3.6, 14.8, UP, 1), car(-6.6, 14.8, 90, 4)] }), 'You are in the driver’s seat now. Reverse straight using only your mirrors.', 'See more trailer in one mirror? Steer towards that mirror.'),
  ] },
  { id: 'town', name: 'In town', note: 'Kerbs, driveways and an audience', levels: [
    L('parallel', 'Kerbside', at('street'), kerbside({ trailer: 'utility' }), 'Parallel park the trailer at the kerb, between the parked cars.', 'Angle in at about 35°, then steer after it before the tail reaches the kerb.'),
    L('parallell', 'Wrong side of the road', at('street', 'morning'), kerbside({ trailer: 'utility', side: -1 }), 'One-way street, space on the left. Same move, mirrored.', 'Your driver’s side now faces the kerb. Use it, it is the easy side.'),
    L('drive', 'Home driveway', at('street', 'golden'), corner({ trailer: 'box', by: 'hedge', gap: 0.35, room: 1.5, aisle: 10, building: 'home', back: 0.9 }), 'Put the trailer on the drive, between the hedges. The neighbours are at the window.', 'Use the full width of the street before you start to turn.'),
    L('kerbbox', 'Delivery slot', at('street', 'overcast'), kerbside({ trailer: 'box', slack: 3 }), 'The shop needs its delivery and the only gap is between two cars.', 'If the tail hits the kerb while you are still angled, pull forward and start again.'),
    L('fuel', 'Fuel stop', at('fuel'), corner({ trailer: 'utility', by: 'crate', gap: 0.6, room: 1.3, aisle: 12, building: 'shop', count: 1, extra: (l) => [van(3.4, l.bay.z + 5.5, UP, 0)] }), 'Back up next to the shop, clear of the stacked stock.', 'Obstacles close to the bay mouth matter most. Clear those first.'),
    L('driver', 'Blind driveway', at('street', 'day'), corner({ trailer: 'horse', side: 1, by: 'hedge', gap: 0.35, room: 1.5, aisle: 10, building: 'home', back: 0.9 }), 'A driveway on the passenger side, and a passenger with hooves.', 'Slow hands. Tall trailers look closer than they are.'),
    L('kerbvan', 'Tight squeeze', at('street', 'golden'), kerbside({ trailer: 'utility', slack: 1.7, with: 'van' }), 'Same kerb, smaller gap, bigger vans.', 'Get the rear corner past the front vehicle, then swing hard.'),
    L('townpov', 'Rush hour', at('street', 'overcast', 'pov'), kerbside({ trailer: 'utility', slack: 3.4 }), 'Parallel park from the driver’s seat, in the rain.', 'When the kerb appears under the trailer in your right mirror, start chasing.'),
    L('drivepov', 'Home after dark', at('street', 'night', 'pov'), corner({ trailer: 'box', by: 'hedge', gap: 0.5, room: 1.9, aisle: 10, building: 'home', back: 0.9 }), 'Your own driveway at night. The reversing lights are all you have.', 'Go slower than feels necessary. You can only see what the lamps reach.'),
    L('kerbcaravan', 'Holiday Monday', at('street', 'morning', 'pov'), kerbside({ trailer: 'caravan', slack: 3.6, road: 12 }), 'Seven metres of caravan, one gap, plenty of spectators.', 'Long trailer: start earlier, use less wheel, wait for it.'),
  ] },
  { id: 'camp', name: 'Campsite', note: 'Long caravans, soft ground, trees', levels: [
    L('mirrorshift', 'Drift across', at('camp', 'golden', 'pov', true), lane({ trailer: 'caravan', off: -3.8, run: 10, room: 1.5, extra: [tree(-7.6, 16), tree(1.8, 20.5)] }), 'Bring the caravan over onto the pitch, one lane to your left.', 'Long trailers react late. Start the turn earlier and wait for it.'),
    L('pitch1', 'Easy pitch', at('camp', 'day'), corner({ trailer: 'caravan', by: 'tree', gap: 1.4, room: 2, aisle: 16 }), 'A generous pitch between four trees, seen from above.', 'The further you are from the pitch, the gentler the fold.'),
    L('pitch2', 'Shady side', at('camp', 'morning'), corner({ trailer: 'caravan', side: 1, by: 'tree', gap: 1.1, room: 1.8, aisle: 15 }), 'The good pitch is on the passenger side.', 'Watch the front corner of the caravan too. It swings wide.'),
    L('horsebox', 'Pony club', at('camp', 'day'), corner({ trailer: 'horse', by: 'hay', gap: 0.6, room: 1.4, aisle: 12 }), 'Park the horse trailer between the bales.', 'Short wheelbase, tall body. Small inputs.'),
    L('hedgepitch', 'Behind the hedge', at('camp', 'golden'), corner({ trailer: 'caravan', by: 'hedge', gap: 0.5, room: 1.7, aisle: 15, deep: 1 }), 'Hedges on both sides. Once you are in, you are committed.', 'Get straight before the hedge. There is no room to fix it inside.'),
    L('pitch', 'Pitch 14', at('camp', 'golden', 'pov'), corner({ trailer: 'caravan', by: 'tree', gap: 1.1, room: 1.9, aisle: 16 }), 'Back the caravan between the trees onto your pitch. The whole campsite is watching.', 'Set up wide. Keep the caravan’s tail in your left mirror.'),
    L('latearrival', 'Late arrival', at('camp', 'night', 'pov'), lane({ trailer: 'caravan', off: 3.6, run: 11, room: 1.7, extra: [tree(7.4, 15), tree(-2, 21)] }), 'Everyone is asleep. Slide the caravan one pitch to the right without waking them.', 'The reversing beeper is louder at night. Get it done in one go.'),
    L('wetfield', 'Rain on canvas', at('camp', 'overcast', 'pov'), corner({ trailer: 'caravan', by: 'car', gap: 1, room: 2, aisle: 16 }), 'It is raining, it is always raining. Pitch between two parked cars.', 'Get out and look. You are wet already.'),
    L('blindpitch', 'Blind pitch', at('camp', 'morning', 'pov'), corner({ trailer: 'caravan', side: 1, by: 'tree', gap: 1.3, room: 2.1, aisle: 16 }), 'Passenger side, long caravan, trees. The full exam.', 'Lose sight of the tail? Pull forward until you find it again.'),
    L('threadneedle', 'Between the oaks', at('camp', 'dusk', 'pov'), lane({ trailer: 'caravan', run: 16, g: 4, room: 1.3, extra: [tree(-2.5, 13), tree(2.5, 13), tree(-2.5, 19), tree(2.5, 19)] }), 'Straight back through two pairs of trees as the light goes.', 'Equal gaps in both mirrors. Correct the moment one side shrinks.'),
  ] },
  { id: 'farm', name: 'Farm and marina', note: 'Mud, hay and your first boat', levels: [
    L('barn', 'Barn door', at('farm', 'day'), corner({ trailer: 'horse', by: 'hay', gap: 0.5, room: 1.3, aisle: 12, building: 'barn' }), 'Back the horse trailer up to the barn, between the hay bales.', 'Bales forgive more than walls, but they still count.'),
    L('haystack', 'Bale alley', at('farm', 'golden'), lane({ trailer: 'utility', run: 18, g: 6, lining: 'hay', laneW: 4, room: 1.1 }), 'A long alley of bales and a very short trailer.', 'Short trailer, long distance: never stop correcting.'),
    L('gate', 'Field gate', at('farm', 'morning'), corner({ trailer: 'box', side: 1, by: 'fence', gap: 0.35, room: 1.3, aisle: 12, deep: 1.5 }), 'Through the gate on the passenger side.', 'Aim the middle of the axle at the middle of the gate.'),
    L('slip1', 'First launch', at('harbour', 'day'), lane({ trailer: 'boat', run: 12, off: 2.2, room: 1.7 }), 'Line the boat up with the slipway.', 'The wheels sit far back, so the boat reacts slowly and then keeps going.'),
    L('dryStore', 'Dry storage', at('harbour', 'morning'), corner({ trailer: 'boat', by: 'crate', gap: 0.8, room: 1.8, aisle: 16, count: 1 }), 'Put the boat to bed between the crates.', 'The hull is widest in the middle. That is what hits things.'),
    L('yardcorner', 'Tractor’s spot', at('farm', 'overcast'), corner({ trailer: 'box', by: 'hay', by2: 'van', gap: 0.6, room: 1.2, aisle: 11 }), 'Mud, rain, and a van that is parked a little too close.', 'Tight aisle: fold early, unfold early.'),
    L('barnpov', 'Early start', at('farm', 'dusk', 'pov'), corner({ trailer: 'horse', by: 'hay', gap: 0.7, room: 1.6, aisle: 13, building: 'barn' }), 'Back to the barn door before sunrise, from the cab.', 'Pick a mark on the barn and drive the inside corner to it.'),
    L('slip2', 'Slipway', at('harbour', 'golden', 'pov'), lane({ trailer: 'boat', run: 14, off: -3, room: 1.8 }), 'From the driver’s seat now, with a queue behind you.', 'The boat blocks half your view. Use both mirrors, always.'),
    L('gatepov', 'Gate in the rain', at('farm', 'overcast', 'pov'), corner({ trailer: 'box', by: 'fence', gap: 0.5, room: 1.7, aisle: 13, deep: 1.5 }), 'Gate on your side, rain on the mirrors.', 'Inside gatepost first. The outside one usually looks after itself.'),
    L('boatblind', 'Harbour master', at('harbour', 'dusk', 'pov'), corner({ trailer: 'boat', side: 1, by: 'container', gap: 1, room: 2.1, aisle: 17, count: 1 }), 'Boat, blind side, containers. Good luck.', 'Take it in three bites. Nobody does this in one.'),
  ] },
  { id: 'depot', name: 'Depot', note: 'Loading docks from the driver’s seat', levels: [
    L('dock1', 'Loading bay', at('depot'), corner({ trailer: 'box', by: 'container', gap: 0.9, room: 1.6, aisle: 14, building: 'depot', count: 1 }), 'Your first dock, still with a view from above.', 'Finish square to the door. Crooked trailers do not get unloaded.'),
    L('dock', 'Alley dock', at('depot', 'day', 'pov'), corner({ trailer: 'box', by: 'container', by2: 'car', gap: 0.9, room: 1.6, aisle: 14, building: 'depot', count: 1 }), 'Dock 2 is on your driver’s side. Keep the trailer in your left mirror all the way in.', 'Watch the inside rear corner. If it clears, the rest follows.'),
    L('blind', 'Blind side', at('depot', 'dusk', 'pov'), corner({ trailer: 'box', side: 1, by: 'container', gap: 1, room: 1.8, aisle: 14, building: 'depot', count: 1 }), 'Same move, wrong side. The trailer disappears from your left mirror, so trust the right one.', 'Stuck? Stop and use Get out and look. Professionals do.'),
    L('goose1', 'Gooseneck', at('yard', 'morning'), lane({ trailer: 'gooseneck', off: -3.4, run: 12, room: 1.7 }), 'Eight metres of trailer that pivots over your rear axle. Get to know it.', 'A fifth wheel folds without swinging your tail. It feels calmer, and slower.'),
    L('stack', 'Container row', at('yard', 'day'), corner({ trailer: 'gooseneck', by: 'container', gap: 0.8, room: 1.7, aisle: 18, count: 2 }), 'A slot in the container stack, just wide enough.', 'Start further away than you think. This trailer needs the run-up.'),
    L('fifth', 'Fifth wheel', at('depot', 'dusk', 'pov'), corner({ trailer: 'gooseneck', by: 'container', gap: 1, room: 1.9, aisle: 18, building: 'depot', count: 1 }), 'The gooseneck, at the dock, from the cab.', 'It turns later but tighter. Pull up as often as you like.'),
    L('wetdock', 'Wet dock', at('depot', 'overcast', 'pov'), corner({ trailer: 'box', by: 'lorry', gap: 0.9, room: 1.5, aisle: 13, building: 'depot', count: 1 }), 'Rain, reflections, and a lorry on either side.', 'Line up on the painted lines. They are the only thing that is straight.'),
    L('alley', 'Service alley', at('yard', 'golden', 'pov'), lane({ trailer: 'box', run: 24, g: -5, room: 1.3, lining: 'container', laneW: 4.6 }), 'Twenty-four metres straight back between containers.', 'Small and early. If you see the correction working, it was already too big.'),
    L('gooseblind', 'Wrong dock', at('depot', 'morning', 'pov'), corner({ trailer: 'gooseneck', side: 1, by: 'container', gap: 1.1, room: 2.1, aisle: 19, building: 'depot', count: 1 }), 'They gave you the blind-side dock. Again.', 'Fold gently and early. Late means very late with this one.'),
    L('nightdock', 'Last delivery', at('depot', 'night', 'pov'), corner({ trailer: 'box', by: 'container', gap: 0.8, room: 1.5, aisle: 13, building: 'depot', count: 1 }), 'Midnight. One dock lit, one box to deliver.', 'The dock lamp shows you the door. Your job is the corners.'),
  ] },
  { id: 'freight', name: 'Heavy freight', note: 'The full articulated lorry', levels: [
    L('semi1', 'Eighteen wheels', at('yard', 'day'), lane({ trailer: 'semi', run: 12, g: 3, room: 1.8, side: 11, lead: 14 }), 'Seventeen metres from bumper to doors. Just go straight.', 'The trailer takes seconds to answer. Steer, wait, look, then decide.'),
    L('semi2', 'Change lanes', at('harbour', 'morning'), lane({ trailer: 'semi', run: 20, off: -4.2, room: 1.8, side: 11, lead: 14 }), 'Over one lane, between the ship and the crane.', 'Half the steering, twice the patience.'),
    L('semi3', 'Quayside corner', at('harbour', 'golden'), corner({ trailer: 'semi', by: 'container', gap: 1.1, room: 2, aisle: 24, lead: 16, below: 13, count: 1 }), 'Ninety degrees with a full-size trailer.', 'Get the trailer turning before the cab turns.'),
    L('semidock', 'Distribution centre', at('depot', 'day'), corner({ trailer: 'semi', by: 'lorry', gap: 1, room: 1.9, aisle: 24, lead: 16, below: 13, building: 'depot', count: 1 }), 'Between two lorries, square on the door.', 'Your cab has to end up in front of the trailer. Leave it room to swing.'),
    L('semipov', 'In the cab', at('yard', 'morning', 'pov', true), lane({ trailer: 'semi', run: 14, g: -3, room: 1.9, side: 11, lead: 14, extra: [box(5.2, 20, 90, 1), box(-5.2, 20, 90, 2)] }), 'Climb in. You sit two and a half metres up, and the mirrors are all you get.', 'Same rule as day one: more trailer in a mirror, steer towards that mirror.'),
    L('semishift', 'Crane lane', at('harbour', 'overcast', 'pov'), lane({ trailer: 'semi', run: 21, off: 4, room: 2, side: 12, lead: 14 }), 'Slide across to the lane under the crane, in the wet.', 'Fold it a little, hold it, then unfold. Three separate moves.'),
    L('semidockpov', 'Dock 2', at('depot', 'day', 'pov'), corner({ trailer: 'semi', by: 'lorry', gap: 1.2, room: 2.1, aisle: 25, lead: 16, below: 13, building: 'depot', count: 1 }), 'The real job: alley dock an artic on your driver’s side.', 'Follow the trailer’s rear wheels in the mirror, not the doors.'),
    L('semiblind', 'The one they talk about', at('depot', 'dusk', 'pov'), corner({ trailer: 'semi', side: 1, by: 'container', gap: 1.4, room: 2.3, aisle: 26, lead: 16, below: 14, building: 'depot', count: 1 }), 'Blind-side dock in an artic. Most drivers refuse this.', 'Get out and look. Then get out and look again.'),
    L('seminight', 'Night freight', at('depot', 'night', 'pov'), corner({ trailer: 'semi', by: 'lorry', gap: 1.1, room: 2, aisle: 25, lead: 16, below: 13, building: 'depot', count: 1 }), 'Two in the morning, dock 2, between two parked lorries.', 'Trust the lit side. Let the lines on the ground guide the wheels.'),
    L('master', 'Trailer Master', at('harbour', 'golden', 'pov'), corner({ trailer: 'semi', by: 'container', gap: 0.8, room: 1.6, aisle: 23, lead: 15, below: 12, count: 2 }), 'Tight slot, long trailer, no help. Park this and the name is yours.', 'You know everything you need. Take your time.'),
  ] },
];
CHAPTERS.forEach((c, i) => c.levels.forEach((l) => { l.chapter = i; }));
export const LEVELS = CHAPTERS.flatMap((c) => c.levels);

export const TUTORIAL = {
  id: 'tutorial', name: 'Driving lesson', cam: 'top', trailer: 'box', theme: 'lot', light: 'day', guide: true, tutorial: true,
  start: { x: 0, z: 0, a: UP, g: 0 }, bay: null, par: 60, bounds: [-40, 40, -40, 40], obs: [],
};

export const YARD = {
  id: 'yard', name: 'Practice yard', cam: 'angled', trailer: 'box', theme: 'yard', light: 'day', guide: true, free: true,
  start: { x: 4, z: -6, a: UP, g: 0 }, bay: { x: -17, z: 16, a: 0, l: 14.4, w: 4.4 }, par: 60, bounds: [-26, 26, -36, 36],
  obs: [box(-16, 10.6, 0, 1), box(-16, 21.4, 0, 2), car(20, 4, 180, 1), car(20, 7.4, 180, 3), van(20, 16, 180, 0), cone(8, 18), cone(11, 18), cone(8, 24), cone(11, 24)],
};

// Footprints used for collision (half length, half width). Cones are handled separately: they fall over instead of stopping you.
const SIZE = { car: [2.3, 0.93], van: [2.7, 1.0], container: [3.03, 1.22], tree: [0.24, 0.24], hay: [1.2, 0.62], crate: [0.6, 0.6], barrier: [1.5, 0.3], lorry: [4.5, 1.27] };
export function solids(level) {
  const out = [];
  for (const o of level.obs) {
    if (o.t === 'cone') continue;
    const s = SIZE[o.t];
    out.push(Object.assign(s ? obb(o.x, o.z, (o.a || 0) * DEG, s[0], s[1]) : obb(o.x, o.z, 0, o.w / 2, o.l / 2), { kind: o.t }));
  }
  const [x0, x1, z0, z1] = level.bounds, T = 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = (x1 - x0) / 2, l = (z1 - z0) / 2;
  for (const [x, z, hw, hl] of [[x0 - T, cz, T, l + 4], [x1 + T, cz, T, l + 4], [cx, z0 - T, w + 4, T], [cx, z1 + T, w + 4, T]]) {
    out.push(Object.assign(obb(x, z, 0, hw, hl), { kind: 'edge' }));
  }
  return out;
}
export const cones = (level) => level.obs.filter((o) => o.t === 'cone').map((o) => Object.assign(obb(o.x, o.z, 0, 0.16, 0.16), { down: false }));
export const bayOf = (b) => b && { ...b, a: b.a * DEG };
export const startOf = (l) => [l.start.x, l.start.z, l.start.a * DEG, l.start.g * DEG];
