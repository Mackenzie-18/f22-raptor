// Landing gear legs, wheels and brakes, modelled down and locked with the tyres on the ground plane.
// noseGear(ctx) / mainGear(ctx) return { root: [objects], swing(k) } with k = 1 down .. 0 stowed. Doors and bays live in mechanical-bays.js.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
const { Mesh3, add3, mad3, norm3, sub3, mul3, DEG } = G;
const { rod, ring, lathe, bolt, boltCircle, slab, block, link, pipe, sweepRect, tyre, wheel, tag, put } = K;

// ---- shared layout: where the wheels are, down and stowed (the bays are cut from the same numbers)
// Weight on the wheel: the kit presses the tyre onto the ground but keeps its foot round. Here the foot goes flat over 2 x half metres, blends back into the round tread, and the
// wall above it bulges by a few millimetres. The lowest point stays at the ground line and the axle where it was.
function loaded(ty, { c, R, W, ground, half, bulge }) {
  const h = W / 2, q = Math.max(0, ground - (c[1] - R)), k = .09 / (.09 + q); // k: squeeze of the kit's own deformation
  for (const p of ty.V) { const x = p[0] - c[0], z = (p[2] - c[2]) / h, y = p[1] - ground; if (y > .15 || Math.abs(x) > half * 3.4) continue;
    const arc = (R - Math.sqrt(R * R - x * x)) * k, cap = (R - Math.sqrt(R * R - half * half)) * k, u = Math.max(0, Math.abs(x) / half - 1) / 2.4, away = 1 - G.smoothstep(0, 1, u), side = Math.min(1, Math.abs(z) / .62), drop = .010 * k * side * side * (1 - G.smoothstep(.62, .74, Math.abs(z)));
    const fade = 1 - G.smoothstep(.02, .15, y); p[1] -= Math.min(y, (Math.min(arc, cap) + drop) * away * fade); if (Math.abs(z) > .74) p[2] += Math.sign(z) * bulge * away * Math.sin(Math.PI * Math.min(1, y / .12)) ; }
  for (const t of ty.T) if (t) t.n = null; return ty.smooth(38);
}
export function gearLayout(ref) {
  const D = ref.dimensions, g = D.groundY.value, rn = D.noseTyreDiameter.value / 2, rm = D.mainTyreDiameter.value / 2;
  const nose = { ground: g, R: rn, W: D.noseTyreWidth.value, axle: [D.noseGearX.value, g + rn - .008, 0], pivot: [D.noseGearX.value - .15, -.42, 0], stowY: -.31 };
  { const v = sub3(nose.axle, nose.pivot), L = Math.hypot(v[0], v[1]), a0 = Math.atan2(v[0], -v[1]), a1 = Math.acos((nose.pivot[1] - nose.stowY) / L); nose.angle = a1 - a0; nose.stow = [nose.pivot[0] + Math.sin(a1) * L, nose.stowY, 0]; }
  const main = { ground: g, R: rm, W: D.mainTyreWidth.value, axle: [D.mainGearX.value, g + rm - .013, D.mainTrack.value / 2], stow: [D.mainGearX.value, .108, 1.537], angle: 118 * DEG };
  { // pivot = centre of the rotation by `angle` that carries the axle point to its stowed place (y-z plane)
    const a = [main.axle[2], main.axle[1]], c = [main.stow[2], main.stow[1]], d = [c[0] - a[0], c[1] - a[1]], L = Math.hypot(...d), k = L / 2 / Math.tan(main.angle / 2);
    main.pivot = [main.axle[0], (a[1] + c[1]) / 2 + d[0] / L * k, (a[0] + c[0]) / 2 - d[1] / L * k];
  }
  return { nose, main };
}

// Round ring (tie-down eye), centre c, axis n; nuts() puts a hexagon nut with a washer on both ends of a pin.
const shackle = (c, n, R, r) => put(G.revolve(Array.from({ length: 6 }, (_, i) => [R + Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r]), { segs: 16, axis: 'x', slot: 'metalBare', closedProfile: true, angle: 60 }), K.frame(c, n));
const nuts = (m, c, n, w, r = .0125) => { for (const s of [-1, 1]) m.merge(lathe(mad3(c, n, s * (w / 2 - .001)), mad3(c, n, s * (w / 2 + .012)), [[r * 1.25, 0], [r * 1.25, .002], [r, .003], [r, .010], [r * .75, .012]], { segs: 6, slot: 'metalBare', angle: 20 })); };
export function noseGear(ctx) {
  const L = gearLayout(ctx.ref).nose, T = L.pivot, A = L.axle, d = norm3(sub3(A, T)), f = [-d[1], d[0], 0], len = Math.hypot(A[0] - T[0], A[1] - T[1]);
  const S = (s, fw = 0, z = 0) => add3(mad3(mad3(T, d, s), f, fw), [0, 0, z]), m = new Mesh3('nose-gear-leg'), Z = [0, 0, 1];
  // trunnion, gussets, outer cylinder
  m.merge(rod([T[0], T[1], -.24], [T[0], T[1], .24], .034, { slot: 'gearWhite', segs: 18 }));
  for (const s of [-1, 1]) { m.merge(ring([T[0], T[1], s * .255], Z, .022, .05, { slot: 'metalBare', segs: 16 })); m.merge(ring([T[0], T[1], s > 0 ? .150 : -.20], Z, .046, .03, { slot: 'gearWhite', segs: 18 })); }
  m.merge(slab([[-.19, -.012], [.19, -.012], [.055, .24], [-.055, .24]], S(0, -.012), Z, d, .022, { slot: 'gearWhite', bevel: .004 }));
  m.merge(lathe(S(-.045), S(.41), [[.040, 0], [.056, .012], [.060, .03], [.060, .12], [.054, .135], [.054, .30], [.058, .312], [.058, .33], [.054, .342], [.054, .43], [.049, .440]], { segs: 32, slot: 'gearWhite' }));
  // steering collar with two actuators and its aft arm
  m.merge(ring(S(.345), d, .071, .052, { slot: 'gearWhite', segs: 28, ch: .005 })); m.merge(ring(S(.312), d, .064, .010, { slot: 'metalDark', segs: 28 }));
  for (const s of [-1, 1]) { m.merge(lathe(S(.352, -.105, s * .088), S(.352, .085, s * .088), [[.014, 0], [.021, .006], [.021, .12], [.024, .124], [.024, .136], [.012, .140], [.012, .19]], { segs: 16, slot: 'gearWhite' })); m.merge(ring(S(.352, .078, s * .088), d, .017, .03, { slot: 'metalBare', segs: 12 })); m.merge(bolt(S(.345, .03, s * .068), [0, 0, s], .009, .006)); }
  // chrome piston and gland
  m.merge(ring(S(.408), d, .053, .020, { slot: 'metalBare', segs: 32 })); m.merge(rod(S(.40), S(.63), .040, { slot: 'oleo', segs: 36 })); m.merge(ring(S(.424), d, .044, .012, { slot: 'rubber', segs: 28 }));
  // arch-shaped fork
  m.merge(lathe(S(.572), S(.665), [[.046, 0], [.058, .008], [.063, .03], [.063, .066], [.054, .082], [.040, .086]], { segs: 32, slot: 'gearWhite' }));
  for (const s of [-1, 1]) {
    m.merge(sweepRect([S(.630, 0, s * .012), S(.628, 0, s * .055), S(.640, 0, s * .098), S(.680, 0, s * .128), S(.75, 0, s * .139), S(.86, 0, s * .141), S(len - .02, 0, s * .139)], f, t => .106 - .046 * G.smoothstep(.15, .9, t), t => .040 - .010 * t, { n: 22, c: .28 }));
    m.merge(ring([A[0], A[1], s * .141], Z, .040, .040, { slot: 'gearWhite', segs: 28, ch: .005 })); m.merge(ring([A[0], A[1], s * .168], Z, .027, .018, { slot: 'metalBare', segs: 6 })); m.merge(ring([A[0], A[1], s * .180], Z, .013, .016, { slot: 'brass', segs: 12 }));
    m.merge(ring(S(.80, 0, s * .141), d, .036, .024, { slot: 'gearWhite', segs: 8, ch: .004 })); // pinch clamp on the fork leg
    m.merge(block(S(.80, .046, s * .141), [.030, .028, .022], { X: f, Y: d, slot: 'gearWhite' })); m.merge(ring(S(.80, .056, s * .141), Z, .013, .034, { slot: 'metalBare', segs: 12 })); // tow fitting
    m.merge(bolt(S(.80, -.030, s * .158), [0, 0, s], .007, .005));
  }
  m.merge(rod([A[0], A[1], -.165], [A[0], A[1], .165], .019, { slot: 'metalBare', segs: 16 }));
  // torque links trailing aft (kept short enough aft of the pivot to clear the closed doors when stowed)
  const J0 = S(.632, -.085), J1 = [T[0] - .20, -1.045, 0], J2 = [T[0] - .13, -.80, 0];
  for (const s of [-1, 1]) {
    m.merge(link(add3(J0, [0, 0, s * .030]), add3(J1, [0, 0, s * .021]), Z, .027, .019, .015)); m.merge(link(add3(J2, [0, 0, s * .046]), add3(J1, [0, 0, s * .040]), Z, .024, .018, .014));
    m.merge(link(S(.352, -.040, s * .046), add3(J2, [0, 0, s * .046]), Z, .030, .022, .016)); }
  m.merge(slab([[.05, -.026], [.24, -.018], [.24, .018], [.05, .026]], J0, sub3(J1, J0), Z, .010, { slot: 'gearWhite' })); m.merge(slab([[.05, -.04], [.15, -.04], [.15, .04], [.05, .04]], J2, sub3(J1, J2), Z, .010, { slot: 'gearWhite' }));
  m.merge(block(S(.632, -.066, 0), [.044, .05, .042], { X: f, Y: d }));
  for (const [J, w] of [[J0, .10], [J1, .118], [J2, .124]]) { m.merge(rod([J[0], J[1], -w / 2], [J[0], J[1], w / 2], .010, { slot: 'metalBare' })); nuts(m, J, Z, w); }
  // lamp pair on a cross bar just below the bay
  const zl = .099, ly = -.765, /* photos a08, b05: lamp centres level with the belly */ lx = T[0] + .20, bar = [lx - .05, ly + .035, 0]; m.merge(rod([bar[0], bar[1], -.15], [bar[0], bar[1], .15], .013, { slot: 'gearWhite' })); m.merge(link(S(.285, .040), bar, Z, .020, .020, .05, { bush: 'gearWhite' }));
  const lens = new Mesh3('nose-gear-lamps');
  for (const s of [-1, 1]) {
    const p = [lx - .035, ly, s * zl], q = [lx + .06, ly - .008, s * zl]; m.merge(lathe(p, q, [[.016, 0], [.040, .012], [.058, .040], [.064, .066], [.069, .070], [.069, .096], [.0655, .098], [.0625, .096], [.0600, .080], [.0530, .062], [.0400, .050], [0, .046]], { segs: 32, slot: i => i > 7 ? 'metalBare' : 'metalDark' })); for (let k = 0; k < 4; k++) { const a = (45 + 90 * k) * DEG; m.merge(bolt(add3(mad3(p, norm3(sub3(q, p)), .083), [0, Math.sin(a) * .069, Math.cos(a) * .069]), [0, Math.sin(a), Math.cos(a)], .0045, .003)); } // four screws in the rim
    lens.merge(lathe(p, q, [[.0440, .050], [.0440, .064], [.0380, .068], [.0365, .0655], [.0270, .071], [.0255, .0685], [.0150, .074], [0, .076]], { segs: 32, slot: 'lightWhite', angle: 20 })); m.merge(link([bar[0], bar[1], s * zl], [p[0] + .028, p[1] + .03, s * zl], Z, .018, .012, .03, { bush: 'gearWhite' }));
    m.merge(pipe([[p[0], p[1], p[2]], [p[0] - .030, p[1] + .058, s * .10], S(.255, .064, s * .046), S(.16, .062, s * .035), S(.03, .07, s * .03)], .0055, { clips: [.62, .85] }));
  }
  // brake-less nose wheel still has a steering harness and a ground wire down the fork
  m.merge(pipe([S(.10, .02, .064), S(.30, .035, .078), S(.44, .058, .062), S(.56, .062, .060), S(.64, .052, .118), S(.76, .034, .166), S(.93, .020, .170)], .0050, { clips: [.12, .5, .78] }));
  m.merge(pipe([S(.08, -.02, -.064), S(.28, -.03, -.080), S(.345, -.050, -.090)], .0060, { slot: 'metalBare', clips: [.4] })); m.merge(slab(K.roundRect(.05, .03, .004), S(.22, .0545, 0), Z, d, .003, { slot: 'metalBare', bevel: .0005 }));
  m.merge(slab(K.roundRect(.030, .016, .003), S(.18, .055, .0), Z, d, .003, { slot: 'warnRed', bevel: .0005 }));
  { const q = S(.22, .01, 0); m.merge(rod([q[0], q[1], -.045], [q[0], q[1], -.127], .013, { slot: 'gearWhite', segs: 14 })); } // pin of the drag brace, long enough to keep the brace outside the steering jacks
  // horn for the retraction actuator
  const zA = .199, H = [T[0] + .10, T[1] - .12, zA]; m.merge(link([T[0], T[1], zA], H, Z, .040, .020, .026)); // ahead of the pivot, so the jack never crosses it

  const wh = wheel({ c: A, rim: .152, W: .165, dish: .018, hub: .044, holes: { n: 10, R: .108, w: .018, h: .018, depth: .02 }, back: .42 });
  wh.merge(boltCircle([A[0], A[1], .046], Z, .072, 10, .006, .006, 'metalBare', .31)); wh.merge(boltCircle([A[0], A[1], -.034], [0, 0, -1], .095, 10, .007, .008, 'metalBare'));
  wh.merge(rod([A[0] + .092, A[1] + .092, A[2] + .030], [A[0] + .100, A[1] + .100, A[2] + .062], .0042, { slot: 'brass', segs: 8 })); // tyre valve
  const ty = tyre({ c: A, R: L.R, W: L.W, rim: .152, ground: L.ground, grooves: [-.24, -.08, .08, .24], segs: 60, letters: 9 }); loaded(ty, { c: A, R: L.R, W: L.W, ground: L.ground, half: .056, bulge: .003 });
  const g = K.pivotGroup('nose-gear', T, []), add = (mesh, name, label, info) => { const o = tag(mesh.toObject(ctx, { name, pivot: T }), label, info); o.position.set(0, 0, 0); g.add(o); return o; };
  add(m, 'nose-gear-leg', 'Nose gear leg', 'Single-wheel, steerable nose leg with an oil-and-gas shock strut; it folds forward into the fuselage.');
  add(ty, 'nose-gear-tyre', 'Nose tyre', 'Single nose tyre with circumferential grooves to clear water.'); add(wh, 'nose-gear-wheel', 'Nose wheel', 'Light-alloy nose wheel, about 0.6 m over the tyre.');
  add(lens, 'nose-gear-lamps', 'Landing and taxi lights', 'Pair of lamps carried on the nose leg just below the bay.'); tag(g, 'Nose landing gear', 'The nose gear carries one wheel and folds forward.', [0, -.9, 0]);
  // brace (straight and locked when down) and retraction actuator stay attached to the bay
  const zB = -.135, bA = [T[0] + .55, -.13, zB], bB = S(.22, .01, zB), /* ahead of the leg: straight when down, folds upwards as the leg swings forward */ mid = mul3(add3(bA, bB), .5), info = { label: 'Nose gear drag brace', info: 'Folding brace that locks the nose leg when it is down.', explode: [0, -.5, 0] };
  const eN = add3(mid, [-.010, .009, 0]), b1 = link(bA, eN, Z, .024, .022, .022), b2 = link(bB, eN, Z, .024, .022, .012); b1.merge(ring(bA, Z, .014, .06, { slot: 'metalBare' }));
  const br = K.foldingBrace(ctx, 'nose-gear-brace', 'z', bA, eN, bB, b1, b2.map(p => [p[0], p[1], p[2] + .020]), info);
  const aA = [T[0] + .60, -.15, zA], cp = K.cylinderPair(aA, H, .030, { fill: .66 }), act = K.telescope(ctx, 'nose-gear-actuator', 'z', aA, H, cp.cyl, cp.rod, { label: 'Nose gear actuator', info: 'Hydraulic jack that raises and lowers the nose leg.', explode: [0, -.4, 0] });
  const u = p => [p[0], p[1]], sp = (p, a) => K.spin2(u(p), u(T), a);
  return { layout: L, root: [g, ...br.objects, ...act.objects], anchors: { brace: bA, actuator: aA }, swing: k => { const a = L.angle * (1 - k); g.rotation.z = a; br.update(sp(bB, a)); act.update(sp(H, a)); } };
}

export function mainGear(ctx) {
  const L = gearLayout(ctx.ref).main, P = L.pivot, A = L.axle, X = [1, 0, 0], Z = [0, 0, 1], foot = [A[0], A[1], A[2] - .215], d = norm3([0, foot[1] - P[1], foot[2] - P[2]]), len = Math.hypot(foot[1] - P[1], foot[2] - P[2]);
  const out = norm3([0, d[2], -d[1]]); // outboard, square to the strut
  const M = (s, x = 0, q = 0) => add3(mad3(mad3(P, d, s), out, q), [x, 0, 0]), m = new Mesh3('main-gear-leg');
  // trunnion along the fold axis
  const x0 = .47, x1 = -.19; m.merge(lathe(M(0, x1), M(0, x0), [[.021, 0], [.022, .004], [.022, .062], [.040, .080], [.040, .10], [.041, .115], [.041, .27], [.040, .29], [.034, .52], [.040, .60], [.040, .65], [.030, .66]], { segs: 24, slot: 'gearWhite' }));
  for (const x of [x0 + .012, x1 - .012]) m.merge(ring(M(0, x), X, .024, .05, { slot: 'metalBare', segs: 18 }));
  // outer cylinder, dark gland bands and chrome piston
  m.merge(lathe(M(-.034), M(.37), [[.030, 0], [.044, .010], [.054, .06], [.062, .10], [.062, .15], [.057, .165], [.057, .285], [.068, .297], [.068, .330], [.060, .340], [.060, .390], [.053, .400]], { segs: 36, slot: 'gearWhite' }));
  for (const s of [.246, .272, .345]) m.merge(ring(M(s), d, s > .3 ? .0635 : .0605, .014, { slot: 'metalDark', segs: 32 }));
  m.merge(ring(M(.374), d, .057, .022, { slot: 'metalBare', segs: 32 })); m.merge(rod(M(.36), M(.55), .045, { slot: 'oleo', segs: 40 }));
  // axle fitting
  m.merge(lathe(M(.515), M(len + .055), [[.050, 0], [.060, .010], [.060, .055], [.056, .075], [.056, len - .485], [.040, len - .462]], { segs: 32, slot: 'gearWhite' }));
  m.merge(rod([A[0], A[1], A[2] - .285], [A[0], A[1], A[2] - .150], .052, { slot: 'gearWhite', segs: 28, ch: .006 })); m.merge(rod([A[0], A[1], A[2] - .16], [A[0], A[1], A[2] + .02], .036, { slot: 'metalBare', segs: 20 }));
  m.merge(ring([A[0], A[1], A[2] - .292], Z, .034, .020, { slot: 'metalBare', segs: 6 })); m.merge(ring([A[0], A[1], A[2] - .306], Z, .016, .016, { slot: 'brass', segs: 12 }));
  // fixed forward brace of the A-frame: strut to the front trunnion bearing
  const b0 = M(.315, .055), b1 = M(.045, x0 - .055); m.merge(lathe(b0, b1, [[.020, 0], [.026, .02], [.026, .30], [.022, .36]], { segs: 18, slot: 'gearWhite' })); m.merge(ring(b0, out, .036, .050, { slot: 'gearWhite', segs: 20 })); m.merge(ring(b0, out, .016, .062, { slot: 'metalBare', segs: 12 })); m.merge(ring(b1, out, .034, .046, { slot: 'gearWhite', segs: 20 })); m.merge(ring(b1, out, .015, .058, { slot: 'metalBare', segs: 12 }));
  m.merge(slab([[.05, .02], [.05, .17], [.13, .055], [.30, .035], [.30, .02]], M(0), X, d, .014, { slot: 'gearWhite', bevel: .003 })); m.merge(slab([[-.05, .02], [-.05, .15], [-.15, .03], [-.15, .02]], M(0), X, d, .014, { slot: 'gearWhite', bevel: .003 }));
  // torque links behind the strut
  const J0 = M(.545, -.080), J1 = M(.435, -.265), J2 = M(.300, -.085);
  for (const [a, b, w] of [[J0, J1, .034], [J2, J1, .050]]) { for (const s of [-1, 1]) m.merge(link(mad3(a, out, s * w), mad3(b, out, s * (w === .05 ? .030 : .014)), out, .026, .018, .014)); m.merge(slab([[.05, -w * .9], [.15, -.022], [.15, .022], [.05, w * .9]], a, sub3(b, a), out, .010, { slot: 'gearWhite' })); }
  for (const [J, w] of [[J0, .10], [J1, .092], [J2, .128]]) { m.merge(rod(mad3(J, out, -w / 2), mad3(J, out, w / 2), .010, { slot: 'metalBare' })); nuts(m, J, out, w); }
  m.merge(block(M(.545, -.058), [.046, .044, .048], { X, Y: d })); m.merge(block(M(.300, -.064), [.044, .044, .080], { X, Y: d }));
  // retraction horn at the front end of the trunnion
  const H = M(.20, x0 - .02); m.merge(link(M(0, x0 - .02), H, X, .050, .024, .024));
  // tow / tie-down ring, placards, uplock roller
  m.merge(shackle(M(.60, .078), out, .020, .0050)); m.merge(block(M(.60, .054), [.03, .028, .02], { X, Y: d })); m.merge(ring(M(.42, .0, -.085), X, .018, .030, { slot: 'metalBare', segs: 16 })); m.merge(link(M(.545, 0, -.045), M(.42, 0, -.085), X, .020, .016, .014));
  m.merge(slab(K.roundRect(.055, .035, .004), M(.10, .0635), Z, d, .004, { slot: 'metalBare', bevel: .0005 })); m.merge(slab(K.roundRect(.034, .018, .003), M(.21, .0585), Z, d, .004, { slot: 'warnRed', bevel: .0005 }));
  // hydraulic brake lines and wiring, clipped down the strut
  const zb = A[2] - .178;
  m.merge(pipe([M(-.01, -.10, .05), M(.08, -.066, .045), M(.24, -.060, .052), M(.36, -.075, .055), M(.45, -.125, .040), M(.54, -.115, .045), [A[0] - .10, A[1] + .105, zb - .03], [A[0] - .085, A[1] + .125, zb + .002]], .0075, { clips: [.14, .3, .43, .74] }));
  m.merge(pipe([M(-.01, -.12, .02), M(.08, -.078, .020), M(.24, -.070, .030), M(.36, -.088, .032), M(.46, -.150, .015), M(.56, -.135, .020), [A[0] - .15, A[1] - .02, zb - .045], [A[0] - .145, A[1] - .045, zb + .002]], .0075, { clips: [.14, .3, .43, .74] }));
  m.merge(pipe([M(.02, .09, -.03), M(.12, .058, -.040), M(.28, .056, -.045), M(.38, .070, -.045), M(.50, .066, -.030), M(.60, .062, -.02), [A[0] + .035, A[1] + .02, A[2] - .272]], .0050, { clips: [.2, .45, .72] })); m.merge(pipe([M(.03, .10, .02), M(.14, .060, .022), M(.30, .066, .040), M(.345, .062, .035)], .0055, { slot: 'metalBare', clips: [.4] }));
  // brake pack: carrier, pistons, stacked discs, torque tube
  const bk = new Mesh3('main-gear-brakes'); bk.merge(G.revolve([[.060, zb - .012], [.150, zb - .012], [.192, zb - .004], [.196, zb], [.196, zb + .014], [.060, zb + .014]].map(([r, h]) => [r, h - A[2]]), { segs: 40, axis: 'z', at: A, slot: 'metalDark', closedProfile: true }));
  for (let i = 0; i < 8; i++) { const a = (90 + 55 + i * 250 / 7) * DEG, c = [A[0] + Math.cos(a) * .142, A[1] + Math.sin(a) * .142, zb]; bk.merge(lathe([c[0], c[1], zb - .008], [c[0], c[1], zb - .05], [[.027, 0], [.027, .016], [.022, .020], [.022, .032], [.016, .036]], { segs: 18, slot: 'metalBare' })); bk.merge(bolt([c[0], c[1], zb - .044], [0, 0, -1], .010, .007, 'brass')); }
  for (let i = 0; i < 4; i++) { const z = zb + .022 + i * .017 - A[2]; bk.merge(G.revolve([[.10, z], [i % 2 ? .200 : .206, z], [i % 2 ? .200 : .206, z + .011], [.10, z + .011]], { segs: 48, axis: 'z', at: A, slot: i % 2 ? 'metalBare' : 'metalDark', closedProfile: true })); }
  bk.merge(G.revolve([[.055, -.186], [.096, -.186], [.096, -.094], [.055, -.094]], { segs: 28, axis: 'z', at: A, slot: 'metalDark', closedProfile: true }));
  bk.merge(pipe([-60, -100, -150, -190].map(a => [A[0] + Math.cos(a * DEG) * .178, A[1] + Math.sin(a * DEG) * .178, zb - .020]), .006, { slot: 'metalBare', clips: [.33, .66] }));

  const wh = wheel({ c: A, rim: .275, W: .285, dish: .026, hub: .062, holes: { n: 8, R: .168, w: .044, h: .092, depth: .045 }, back: .52, face: .80, segs: 56 });
  wh.merge(boltCircle([A[0], A[1], A[2] + .1425 * .80 - .0115], Z, .088, 8, .008, .010, 'metalBare')); wh.merge(boltCircle([A[0], A[1], A[2] + .1425 * .80 + .0155], Z, .044, 6, .006, .006, 'metalBare'));
  wh.merge(rod([A[0] + .154, A[1] + .154, A[2] + .085], [A[0] + .160, A[1] + .160, A[2] + .128], .0050, { slot: 'brass', segs: 8 })); // tyre valve
  const ty = tyre({ c: A, R: L.R, W: L.W, rim: .275, ground: L.ground, segs: 68, letters: 11 }); loaded(ty, { c: A, R: L.R, W: L.W, ground: L.ground, half: .100, bulge: .006 });

  // right side as built, left side mirrored
  const parts = [[m, 'leg', 'Main gear leg', 'Main leg with an oil-and-gas shock strut; it folds outward into the side of the fuselage.'], [wh, 'wheel', 'Main wheel', 'Light-alloy main wheel with eight cooling holes.'], [ty, 'tyre', 'Main tyre', 'Each main leg carries a single tyre, about 0.93 m in diameter.'], [bk, 'brakes', 'Wheel brake', 'Hydraulic multi-disc brake pack inside the main wheel.']];
  const aA = [P[0] + x0 - .02, .10, 1.20], cp = K.cylinderPair(aA, H, .036, { fill: .55 }), dd = norm3(sub3(H, aA)), LL = cp.L, rodm = rod(mad3(aA, dd, LL * .46), mad3(H, dd, -.03), .019, { slot: 'oleo', segs: 16 }); for (const e of [aA, H]) (e === aA ? cp.cyl : rodm).merge(ring(e, X, .030, .030, { slot: 'gearWhite', segs: 18 }));
  const root = [], sw = [];
  for (const side of [1, -1]) {
    const mz = p => [p[0], p[1], p[2] * side], nm = side > 0 ? 'right' : 'left', g = K.pivotGroup(`${nm}-main-gear`, mz(P)), mm = q => side > 0 ? q : q.mirrorZ();
    for (const [mesh, id, label, info] of parts) { const ob = tag(mm(mesh).toObject(ctx, { name: `${nm}-main-gear-${id}`, pivot: mz(P) }), label, info); ob.position.set(0, 0, 0); g.add(ob); }
    tag(g, `${side > 0 ? 'Right' : 'Left'} main landing gear`, 'Single-wheel main gear; the wheel track is 3.23 m.', [0, -1.0, side * .9]);
    const act = K.telescope(ctx, `${nm}-main-gear-actuator`, 'x', mz(aA), mz(H), mm(cp.cyl), mm(rodm), { label: 'Main gear actuator', info: 'Hydraulic jack that raises and lowers the main leg.', explode: [0, -.5, side * .5] }); root.push(g, ...act.objects);
    sw.push(k => { const a = -L.angle * (1 - k) * side; g.rotation.x = a; const h = mz(H), p = mz(P); act.update(K.spin2([h[1], h[2]], [p[1], p[2]], a)); });
  }
  return { layout: L, root, anchors: { actuator: aA }, swing: k => sw.forEach(f => f(k)) };
}
