// Seated pilot: lofted torso and limbs with cloth folds, vest, harness, gloves, HGU-55 type helmet with visor and oxygen mask.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { put, strap, thicken, frame, turned, ext, rrect, cushion } from './cockpit-util.js';
import { seatPt } from './cockpit-seat.js';
import { STICK, THROTTLE } from './cockpit-tub.js';

const sgn = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
// Cloth folds: a few slanted ridges, strongest where `env` says the fabric bunches up.
const folds = (t, a, env, amp, k = 26, ph = 0) => { const r = x => 1 - Math.pow(Math.abs(Math.sin(x)), .7); return amp * env(t) * (r(k * t + 1.1 * Math.sin(a + ph) + ph) - .45 + .6 * (r(k * .63 * t - 1.4 * Math.cos(a * 1 + ph * 2) + 1.3) - .45)); };
const bump = (c, w) => t => Math.exp(-(((t - c) / w) ** 2));
// Organic limb: smooth centre path, elliptical section, radius from rf(t), fold displacement fd(t, angle).
function limb(path, rf, fd, { rings = 40, segs = 18, slot = 'suit', flat = () => 1 } = {}) { rings = Math.max(8, Math.round(rings * .7)); segs = Math.max(12, Math.round(segs * .8));
  const P = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), false, 'centripetal').getPoints(rings).map(v => [v.x, v.y, v.z]); let u = [0, 0, 1];
  return G.loftRings(P.map((p, i) => { const T = G.norm3(G.sub3(P[Math.min(i + 1, rings)], P[Math.max(i - 1, 0)])), t = i / rings; u = G.norm3(G.mad3(u, T, -G.dot3(u, T))); const w = G.cross3(T, u), r = rf(t), f = flat(t); return Array.from({ length: segs }, (_, k) => { const a = G.TAU * k / segs, R = r + fd(t, a); return G.mad3(G.mad3(p, u, Math.cos(a) * R), w, Math.sin(a) * R * f); }); }), { slot, angle: 75, name: 'limb' });
}
const finger = (pts, r, slot = 'rubber') => { const P = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal').getPoints(12).map(v => [v.x, v.y, v.z]), d = G.norm3(G.sub3(P[12], P[11])); P.push(G.mad3(P[12], d, r * .55), G.mad3(P[12], d, r * .85)); return G.tube(P, t => r * (t > .97 ? .35 : t > .92 ? .78 : 1 + .07 * Math.cos(t * 19) - .12 * t), { segs: 8, slot }); };

// torso profile along the back line: h -> half width, depth, back offset
const TW = G.monotone([[-.01, .150], [.05, .180], [.12, .184], [.21, .164], [.30, .166], [.40, .184], [.48, .196], [.54, .186], [.585, .150], [.615, .100], [.64, .068]]), TD = G.monotone([[-.01, .15], [.05, .205], [.12, .222], [.21, .212], [.30, .215], [.40, .236], [.48, .220], [.54, .182], [.585, .140], [.615, .120], [.64, .112]]), TB = G.monotone([[-.01, .012], [.40, .010], [.54, .018], [.64, .040]]);
const front = (h, z) => TB(h) + TD(h) * (.5 + .5 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z) / TW(h)), 2 / .72)), .5 * .85));

export function buildPilot(ctx, group) {
  const suit = new G.Mesh3('suit'), gear = new G.Mesh3('gear'), head = new G.Mesh3('head');
  const tors = []; for (let i = 0; i <= 42; i++) { const h = G.lerp(-.01, .64, i / 42), w = TW(h), d = TD(h), b = TB(h); tors.push(Array.from({ length: 34 }, (_, k) => { const a = G.TAU * k / 34, s = Math.sin(a), c = Math.cos(a), f = s > -.2 ? folds(h * 1.4, a, x => bump(.30, .13)(x) + .5 * bump(.06, .06)(x) + .35 * bump(.74, .06)(x), .0085, 30, .7) : 0; return seatPt(b + d / 2 + sgn(s, .85) * (d / 2 + f), h, sgn(c, .72) * (w + f)); })); }
  suit.merge(G.loftRings(tors, { slot: 'suit', angle: 75 }));
  suit.merge(G.loftRings(Array.from({ length: 9 }, (_, i) => { const t = i / 8, h = .612 + t * .050; return Array.from({ length: 28 }, (_, k) => { const a = G.TAU * k / 28, r = .070 + .010 * Math.sin(Math.PI * t) - .012 * t; return seatPt(.100 + Math.sin(a) * r * 1.02 + t * .006, h + .010 * Math.sin(a) * -1, Math.cos(a) * r); }); }), { slot: 'suit', angle: 75 })); // collar

  for (const s of [-1, 1]) {
    const M = p => [p[0], p[1], p[2] * s];
    // leg in one piece: hip, thigh, knee, shin, blousing into the boot
    const leg = [seatPt(.045, .070, .085), seatPt(.13, .088, .098), [-3.80, .690, .130], [-3.655, .688, .166], [-3.572, .652, .182], [-3.500, .588, .180], [-3.375, .478, .168], [-3.262, .392, .158]].map(M);
    suit.merge(limb(leg, G.monotone([[0, .080], [.12, .089], [.35, .080], [.55, .068], [.62, .067], [.72, .063], [.85, .058], [.95, .052], [1, .046]]), (t, a) => folds(t, a, x => bump(.10, .10)(x) + .9 * bump(.60, .07)(x) + .8 * bump(.93, .07)(x) + .18, .0080, 44, s), { rings: 56, segs: 20 }));
    // boot on the rudder pedal: rings along the sole direction, heel to toe
    const v = G.norm3([.70, .71, 0]), n = [-v[1], v[0], 0], O = G.mad3([-3.045, .405, s * .155], n, .0095), B = [[-.205, .020, .030, .020], [-.200, .034, .075, .012], [-.180, .040, .118, .006], [-.140, .041, .126, .004], [-.110, .039, .108, .003], [-.070, .043, .080, .002], [-.020, .049, .062, 0], [.030, .050, .052, 0], [.065, .043, .044, .001], [.085, .028, .032, .004], [.090, .014, .020, .009]];
    gear.merge(G.loftRings(B.map(([x, w, h, y]) => Array.from({ length: 22 }, (_, k) => { const a = G.TAU * k / 22, c = Math.cos(a), q = Math.sin(a); return G.add3(G.mad3(G.mad3(O, v, x), n, y + (q > 0 ? .016 + (h - .016) * sgn(q, .75) : .016 * (1 + sgn(q, .45)))), [0, 0, sgn(c, .7) * w]); })), { slot: 'rubber', angle: 55 }));
    // arm
    const wrist = s > 0 ? [-3.822, .776, .350] : [-3.822, .806, .336], arm = [seatPt(.075, .545, .130), seatPt(.088, .535, .180), seatPt(.105, .470, .226), [-4.095, .945, .278], [-4.068, .838, .306], [-4.015, .792, .322], [-3.920, .782, .338], wrist].map(M);
    suit.merge(limb(arm, G.monotone([[0, .058], [.10, .068], [.22, .063], [.42, .055], [.55, .054], [.65, .052], [.85, .043], [.96, .038], [1, .034]]), (t, a) => folds(t, a, x => .7 * bump(.16, .08)(x) + 1.1 * bump(.56, .08)(x) + .6 * bump(.90, .08)(x) + .2, .0072, 38, 1 + s), { rings: 48, segs: 18 }));
    // glove cuff and palm
    const S0 = s > 0 ? [STICK[0], .655, STICK[2]] : [THROTTLE[0], .655, THROTTLE[2]], palm = s > 0 ? [[-3.838, .775, .350], [-3.815, .777, .350], [-3.790, .778, .354], [-3.765, .777, .3625], [-3.742, .776, .3685], [-3.728, .776, .3690]] : [[-3.838, .804, -.336], [-3.815, .807, -.336], [-3.788, .814, -.335], [-3.755, .819, -.334], [-3.725, .817, -.333], [-3.706, .811, -.333]];
    const pr = [[.037, .037], [.031, .029], [.040, .023], [.044, .0185], [.042, .0140], [.034, .0110]]; let pf = new THREE.CatmullRomCurve3(palm.map(p => new THREE.Vector3(...p)), false, 'centripetal').getPoints(16), W = G.monotone(pr.map((q, i) => [i / 5, q[0]])), H = G.monotone(pr.map((q, i) => [i / 5, q[1]]));
    gear.merge(G.loftRings(pf.map((p, i) => { const t = i / 16, side = s > 0 ? [0, 1, 0] : [0, 0, 1], T = G.norm3(G.sub3(pf[Math.min(16, i + 1)].toArray(), pf[Math.max(0, i - 1)].toArray())), a1 = G.norm3(G.mad3(side, T, -G.dot3(side, T))), a2 = G.cross3(T, a1); return Array.from({ length: 18 }, (_, k) => { const a = G.TAU * k / 18; return G.mad3(G.mad3(p.toArray(), a1, sgn(Math.cos(a), .8) * W(t)), a2, sgn(Math.sin(a), .8) * H(t)); }); }), { slot: 'rubber', angle: 70 }));
    if (s > 0) { // fingers wrapped round the grip, thumb across its left side
      const ring = (y, a0, a1, R, n = 6) => Array.from({ length: n }, (_, i) => { const a = G.lerp(a0, a1, i / (n - 1)) * G.DEG; return [S0[0] + .004 + Math.cos(a) * R * 1.12, S0[1] + y - .004 * i / n, S0[2] + Math.sin(a) * R]; });
      [[.092, .0078, -118], [.1105, .0088, -124], [.130, .0092, -120], [.150, .0088, -96]].forEach(([y, r, e]) => gear.merge(finger([[-3.758, S0[1] + y + .002, .3685], ...ring(y, 62, e, .0185 + r)], r)));
      gear.merge(finger([[-3.790, .800, .346], [-3.775, .818, .322], [-3.752, .826, .3085], [-3.728, .828, .3060]], .0098));
    } else { // fingers draped over the two throttle grips, thumb on the inboard side
      [-.3655, -.3465, -.3275, -.3085].forEach((z, i) => { const d = [-.004, .003, .002, -.004][i], r = [.0080, .0090, .0092, .0086][i]; gear.merge(finger([[-3.735, .814, z], [-3.708 + d, .8135, z], [-3.683 + d, .800, z], [-3.670 + d, .778, z], [-3.6695 + d, .752, z]], r)); });
      gear.merge(finger([[-3.785, .806, -.312], [-3.765, .796, -.298], [-3.742, .782, -.2935], [-3.720, .770, -.2945]], .0098));
    }
    // vest panels, life-preserver lobe, harness strap with buckle, lap belt
    const F = (h, z) => { const p = seatPt(front(h, z), h, z), e = .012, a = seatPt(front(h + e, z), h + e, z), b = seatPt(front(h, z + e), h, z + e), up = G.norm3(G.sub3(a, p)), rt = G.sub3(b, p), n0 = G.norm3(G.cross3(up, G.norm3(rt))), nn = n0[0] < 0 ? G.mul3(n0, -1) : n0, u = G.norm3(G.cross3(up, nn)); return frame(p, u, G.cross3(nn, u)); };
    gear.merge(cushion(F(.405, s * .055), 0, 0, .088, .150, .024, { base: -.008, slot: 'webbing', rows: 12, dome: .15 })); gear.merge(cushion(F(.255, s * .060), 0, 0, .098, .110, .032, { base: -.010, slot: 'webbing', rows: 12, dome: .15 }));
    gear.merge(limb([seatPt(.075, .625, s * .066), seatPt(.130, .610, s * .078), seatPt(front(.545, .10) + .004, .545, s * .118), seatPt(front(.46, .13) + .004, .460, s * .140), seatPt(front(.38, .135), .372, s * .142)], G.monotone([[0, .012], [.2, .024], [.7, .027], [1, .012]]), (t, a) => folds(t, a, () => 1, .0022, 30), { rings: 26, segs: 14, slot: 'suit', flat: () => .72 }));
    const hs = [.600, .555, .50, .44, .38, .32, .25, .17].map((h, i) => seatPt(front(h, .092) + (i < 1 ? .012 : [.030, .034, .034, .030, .028, .034, .012][i - 1]), h, s * (.092 - i * .004)));
    gear.merge(strap([seatPt(-.018, .672, s * .050), seatPt(.020, .674, s * .060), seatPt(.075, .668, s * .078), seatPt(.120, .640, s * .090), ...hs], .043, [0, 0, 1], { n: 34, t: .003 }));
    for (const h of [.475, .335]) { const Q = F(h, s * .084); Q.O = G.mad3(Q.O, Q.n, h > .4 ? .0345 : .029); const q = frame(Q.O, Q.u, Q.v); gear.merge(ext(q, rrect(.054, .046, .005, 2), -.004, .006, { slot: 'metalDark', bevel: .0015 })); gear.merge(ext(q, rrect(.034, .010, .002, 1, 0, .010), .004, .0095, { slot: 'metalBare' })); gear.merge(ext(q, rrect(.034, .010, .002, 1, 0, -.010), .004, .0095, { slot: 'metalBare' })); }
    gear.merge(strap([seatPt(.02, .055, s * .212), seatPt(.08, .110, s * .204), seatPt(.165, .160, s * .165), seatPt(.222, .172, s * .110), seatPt(.246, .172, s * .050), seatPt(.250, .172, s * .004)], .044, G.norm3([.6, -.7, 0]), { n: 26, t: .003 }));
  }
  { const q = frame(seatPt(.252, .172, 0), [0, 0, -1], G.norm3([-.55, .83, 0])); gear.merge(ext(q, rrect(.044, .034, .005, 3), -.006, .007, { slot: 'metalDark', bevel: .002 })); }

  // ---- head: local coordinates x forward, y up, z right about the helmet centre, then a slight natural turn
  const C0 = [-4.098, 1.343, 0], yaw = -7 * G.DEG, pit = -4 * G.DEG, H = p => { const x = p[0] * Math.cos(pit) - p[1] * Math.sin(pit), y = p[0] * Math.sin(pit) + p[1] * Math.cos(pit); return [C0[0] + x * Math.cos(yaw) + p[2] * Math.sin(yaw), C0[1] + y, C0[2] - x * Math.sin(yaw) + p[2] * Math.cos(yaw)]; };
  const hf = G.monotone([[-.125, .078], [-.112, .092], [-.09, .108], [-.06, .124], [-.03, .131], [0, .132]]), hb = G.monotone([[-.125, .088], [-.112, .101], [-.09, .119], [-.06, .137], [-.03, .146], [0, .148]]), hw = G.monotone([[-.125, .104], [-.112, .111], [-.09, .117], [-.06, .1225], [-.03, .124], [0, .123]]), top = y => Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, y) / .127, 2.25)), 1 / 2.25);
  const shell = (th, y, off = 0) => { const k = top(y), c = Math.cos(th), s = Math.sin(th), L = (c > 0 ? hf(Math.min(0, y)) : hb(Math.min(0, y))) * k + off, W = hw(Math.min(0, y)) * k + off, ear = .0065 * Math.exp(-(((Math.abs(th) - 1.62) / .42) ** 2) - (((y + .055) / .036) ** 2)); return [sgn(c, .94) * L, y + off * Math.max(0, y) / .127, sgn(s, .94) * (W + ear)]; };
  const ys = [...G.linspace(1, 0, 16).map(t => .127 * Math.sin(t * Math.PI / 2 * .985)), -.018, -.036, -.052, -.066, -.080, -.093, -.104, -.113, -.120], R = ys.map(y => Array.from({ length: 52 }, (_, k) => { const th = -G.TAU * k / 52, a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))); return H(shell(th, y, -.021 * G.smoothstep(1.24, 1.12, a) * G.smoothstep(.050, .030, y))); }));
  for (const [y, q] of [[-.1245, .965], [-.1245, .90], [-.118, .85]]) R.push(Array.from({ length: 52 }, (_, k) => { const th = -G.TAU * k / 52, a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))), p = shell(th, -.120, -.021 * G.smoothstep(1.24, 1.12, a)); return H([p[0] * q, y, p[2] * q]); }));
  head.merge(G.loftRings([[H([0, .127, 0])], ...R], { slot: (i, j) => { const th = -G.TAU * (j + .5) / 52; return i >= 16 && (i > 25 || Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) < 1.17) ? 'rubber' : 'helmet'; }, angle: 50 }));
  suit.merge(limb([seatPt(.098, .600), seatPt(.100, .655), H([-.012, -.095, 0])], () => .058, (t, a) => folds(t, a, () => 1, .0015, 20), { rings: 12, segs: 20 }));
  // edge roll round the face, visor track housing, side pivots, ear-cup screws
  const edge = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * 2 - 1, y = -.112 + .172 * Math.pow(1 - Math.pow(Math.abs(t), 3.2), .8); edge.push(H(shell(t * 1.24, y, .001))); } head.merge(G.tube(edge, .0052, { segs: 8, slot: 'rubber' }));
  const patch = (a0, y0, y1, off, slot, na = 32, ny = 9) => { const m = new G.Mesh3('p'), id = []; for (let i = 0; i <= na; i++) { const t = i / na * 2 - 1; id.push([]); for (let j = 0; j <= ny; j++) { const q = j / ny; id[i].push(m.v(H(shell(t * a0, G.lerp(y0(t), y1(t), q), off + .004 * (1 - t * t))))); } } for (let i = 0; i < na; i++) for (let j = 0; j < ny; j++) m.quad(id[i][j], id[i][j + 1], id[i + 1][j + 1], id[i + 1][j], slot); m.smooth(80);
    const T = m.T[0], c = m.V[T.v[0]]; if (G.dot3(T.n[0], G.sub3(c, C0)) < 0) m.flip(); return m; };
  const vis = thicken(patch(1.36, t => -.034 - .020 * Math.pow(Math.abs(t), 1.6) + .010 * Math.exp(-((t / .16) ** 2)), t => .060 - .052 * Math.pow(Math.abs(t), 3), .0055, 'visor'), .0028, { bevel: .0008, edge: 'visor', back: 'visor' });
  head.merge(thicken(patch(1.42, t => .056 - .050 * Math.pow(Math.abs(t), 3), t => .080 - .062 * Math.pow(Math.abs(t), 3), .0050, 'rubber', 40, 4), .008, { bevel: .0015, edge: 'rubber', back: 'rubber' }));
  for (const s of [-1, 1]) { const p = shell(s * 1.50, -.012, -.001), q = frame(H(p), G.norm3(G.sub3(H([p[0] - .01 * s, p[1], p[2]]), H(p))), G.norm3(G.sub3(H([p[0], p[1] + .01, p[2]]), H(p)))); head.merge(turned(q, 0, 0, [[0, -.004], [.0145, -.004], [.0145, .006], [.012, .009], [0, .009]], { segs: 20, slot: 'metalDark' }));
    head.merge(strap([H(shell(s * 1.31, -.050, .003)), H([.112, -.066, s * .070]), H([.128, -.072, s * .040])], .018, G.norm3([0, 1, 0]), { slot: 'webbing', n: 12, t: .003 })); }
  // oxygen mask, valves and corrugated hose to the chest connector
  const ax = G.norm3([1, -.42, 0]), uy = [-ax[1], ax[0], 0], mk = [[.080, .063, .055, .068], [.100, .062, .056, .067], [.114, .057, .053, .060], [.130, .046, .044, .049], [.146, .034, .034, .038], [.160, .026, .027, .028], [.166, .021, .022, .023]];
  head.merge(G.loftRings(mk.map(([d, w, hu, hd]) => Array.from({ length: 26 }, (_, k) => { const a = G.TAU * k / 26, c = Math.cos(a), s = Math.sin(a), y = s > 0 ? hu * sgn(s, .9) : hd * sgn(s, .8), nar = 1 - .32 * Math.max(0, s); return H(G.add3(G.add3(G.mul3(ax, d - .010), G.mul3(uy, y - .034)), [0, 0, sgn(c, .85) * w * nar])); })), { slot: 'rubber', angle: 60 }));
  const fv = (d, y, z) => H(G.add3(G.add3(G.mul3(ax, d), G.mul3(uy, y)), [0, 0, z])); head.merge(G.tube([fv(.150, -.034, 0), fv(.166, -.034, 0), fv(.170, -.034, 0)], t => t > .9 ? .013 : .017, { segs: 20, slot: 'metalDark' }));
  const hose = [fv(.132, -.074, .008), fv(.136, -.100, .014), seatPt(.268, .560, .030), seatPt(.282, .490, .052), seatPt(.274, .420, .062), seatPt(.250, .365, .060)]; head.merge(G.tube(hose, t => .0135 + .0020 * Math.sin(t * 176), { segs: 10, slot: 'hose', smoothPath: 112 }));
  head.merge(G.tube([seatPt(.252, .378, .060), seatPt(.232, .335, .058)], .0185, { segs: 16, slot: 'metalDark' }));
  const E = [-.35, .95, 0];
  put(ctx, group, suit, { name: 'pilot-flight-suit', label: 'Pilot', info: 'The F-22 is flown by a single pilot.', explode: E });
  put(ctx, group, gear, { name: 'pilot-vest-and-harness', label: 'Survival vest and harness', info: 'The pilot wears a survival vest and torso harness that clips to the seat straps.', explode: E });
  put(ctx, group, head, { name: 'pilot-helmet-and-mask', label: 'Helmet and oxygen mask', info: 'The mask supplies breathing oxygen generated on board from engine bleed air.', explode: [-.35, 1.15, 0] });
  put(ctx, group, vis, { name: 'pilot-visor', label: 'Helmet visor', info: 'A dark visor protects the eyes from glare at altitude.', explode: [-.25, 1.18, 0] });
}
