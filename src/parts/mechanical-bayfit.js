// Structure and equipment on the roof and walls of the weapon bays, right side, in aircraft coordinates (mirrored by the caller).
// Look and density follow photos a11 and c17: white frames with lightening holes, dark wire bundles, white pipes, boxes with plugs, the launcher frames with their sway braces.
// The photos show the kind of parts, not their identity: every size and position below is estimated, and nothing here stands for a real system.
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
const { Mesh3, lerp, linspace, add3, mad3, mul3, sub3, norm3, cross3, TAU } = G, { block, rod, ring, lathe, bolt, sweepRect } = K;

// Thin plate with a row of n round holes. A = corner, u = direction of its length L, d = direction of its height H, t = thickness. One closed solid.
export function holed(A, u, d, L, H, t, n, r, { slot = 'bay', k = r < .02 ? 8 : 12 } = {}) {
  const m = new Mesh3('holed-plate'), N = norm3(cross3(u, d)), P = (x, y, s) => m.v(mad3(mad3(mad3(A, u, x), d, y), N, s * t / 2)), w = L / n, S = [1, -1].map(s => ({ top: linspace(0, L, n).map(x => P(x, 0, s)), low: linspace(0, L, n).map(x => P(x, H, s)), h: Array.from({ length: n }, (_, i) => Array.from({ length: k }, (_, j) => P((i + .5) * w + Math.cos((j + .5) * TAU / k) * r, H / 2 + Math.sin((j + .5) * TAU / k) * r, s))) }));
  const [F, B] = S, both = (f, b) => { m.t(f[0], f[1], f[2], slot); m.t(b[2], b[1], b[0], slot); };
  for (let i = 0; i < n; i++) {
    const Q = S.map(s => [s.low[i + 1], s.low[i], s.top[i], s.top[i + 1]]);
    for (let j = 0; j < k; j++) { const g = (j + 1) % k, q = Math.floor(j * 4 / k), p = Math.floor(g * 4 / k), T = c => [Q[c][q], S[c].h[i][g], S[c].h[i][j]]; both(T(0), T(1)); if (p !== q) both([Q[0][q], Q[0][p], F.h[i][g]], [Q[1][q], Q[1][p], B.h[i][g]]); m.quad(F.h[i][j], F.h[i][g], B.h[i][g], B.h[i][j], slot); }
    m.quad(F.low[i], F.low[i + 1], B.low[i + 1], B.low[i], slot); m.quad(F.top[i + 1], F.top[i], B.top[i], B.top[i + 1], slot);
  }
  m.quad(F.top[0], F.low[0], B.low[0], B.top[0], slot); m.quad(F.low[n], F.top[n], B.top[n], B.low[n], slot); return m.orient().smooth(30);
}
// Beam: that plate with a flange along its free edge.
const beam = (A, u, d, L, H, n, r, fw = .046, slot = 'bay') => { const m = holed(A, u, d, L, H, .005, n, r, { slot }), e = mad3(A, d, H + .001); return m.merge(sweepRect([mad3(e, u, .002), mad3(e, u, L - .002)], cross3(u, d), fw, .006, { slot, c: .15 })); };
const cable = (pts, r, slot = 'hose', n = pts.length * 3, segs = r < .006 ? 5 : 6) => G.tube(pts, r, { segs, slot, smoothPath: n });
// Bundle of cables along pts (they twist slowly about each other), held by saddle clamps.
function bundle(pts, r, clamps, side = [0, 0, 1]) {
  const m = new Mesh3('bundle'), up = [0, 1, 0], R = r * 1.12; for (let c = 0; c < 3; c++) m.merge(cable(pts.map((p, i) => { const a = c * TAU / 3 + i * .7; return mad3(mad3(p, side, Math.cos(a) * R), up, Math.sin(a) * R); }), r, 'hose', Math.round(pts.length * 1.5), 5));
  for (const i of clamps) { const d = sub3(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]); m.merge(ring(pts[i], d, r * 2.45, .012, { slot: 'metalBare', segs: 8, ch: .002 })); } return m;
}
const plain = (c, s, slot) => G.box(c, s, { slot, bevel: .002 });
// Equipment box hanging from the roof at y, with cover screws and two plugs whose cables run off to `to`.
function unit(x, y, z, l, w, h, slot, to) {
  const m = block([x, y - h / 2 + .006, z], [l, h, w], { slot, r: .008 }), yb = y - h + .006; for (const e of [-1, 1]) m.merge(bolt([x + e * (l / 2 - .016), yb, z + e * (w / 2 - .014)], [0, -1, 0], .006, .004));
  m.merge(plain([x, yb - .0035, z], [l * .52, .010, w * .55], slot === 'metalDark' ? 'gearWhite' : 'metalDark'));
  [-.25, .25].forEach((k, i) => { const p = [x - l / 2, y - h * .5, z + k * w]; m.merge(lathe(add3(p, [.004, 0, 0]), add3(p, [-.024, 0, 0]), [[.011, 0], [.011, .013], [.008, .015], [.008, .026]], { segs: 6, slot: i ? 'metalBare' : 'brass' })); if (to && !i) m.merge(cable([add3(p, [-.018, 0, 0]), add3(p, [-.050, -.008, k * .02]), [lerp(p[0] - .05, to[0], .6), lerp(p[1], to[1], .7), lerp(p[2], to[2], .5)], to], .0070, 'hose', 7)); }); return m;
}

// Right ventral bay. y = roof, z0 / z1 = keel wall and outer wall, xs = frame stations, rails = [z, x0, x1] of the launchers.
export function mainBayStructure(y, z0, z1, xs, rails) {
  const m = new Mesh3('structure'), D = d => y - d, dn = [0, -1, 0], Z = [0, 0, 1], X = [-1, 0, 0], fin = x => (x < -8.45 && x > -9.06) || (x < -10.08 && x > -10.66); // fins of the outer and the middle missiles pass here
  // frames under the roof: from wall to wall in front of and behind the launchers, else from launcher to launcher
  for (const x of xs.slice(1)) { // none on the first station: the roof is low there and the missile noses are close
    const cut = rails.filter(r => x < r[1] + .02 && x > r[2] - .02), at = [z0 + .034, ...cut.flatMap(r => [r[0] - .028, r[0] + .028]), z1 - .034], H = fin(x) ? .038 : .078;
    for (let i = 0; i < at.length; i += 2) { const L = at[i + 1] - at[i], n = Math.max(1, Math.round(L / (H < .05 ? .075 : .100))); m.merge(beam([x, D(.022), at[i]], Z, dn, L, H, n, H * .34)); }
  }
  xs.forEach((x, i) => { if (i % 2 === 0) m.merge(beam([x + .0045, D(.085), z1 - .012], dn, [0, 0, -1], .225, .034, 3, .0115, .024)); }); // webs on the outer wall
  for (const [i, z] of [[1, .395], [4, .395], [5, .735], [7, .735]]) m.merge(beam([xs[i] - .016, y + .0005, z], X, dn, xs[i] - xs[i + 1] - .032, i === 4 || i === 7 ? .050 : .072, 4, .0205)); // intercostals between two frames
  // dark insulation panels on the roof between the frames: they give the white structure its contrast, as in a11
  for (const [i, a, b] of [[0, .10, 1.03], [1, .10, 1.03], [2, .10, .87], [3, .10, 1.03], [4, .28, 1.03], [5, .10, 1.03], [6, .10, 1.03], [7, .10, .87]]) m.merge(i < 2 ? K.sweepRect(G.linspace(xs[i] - .035, xs[i + 1] + .035, 4).map(x => [x, y - .0045, (a + b) / 2]), [0, 0, 1], b - a, .017, { slot: 'metalDark', c: .18 }) /* follows the curved front of the roof */ : G.box([(xs[i] + xs[i + 1]) / 2, y - .0035, (a + b) / 2], [xs[i] - xs[i + 1] - .070, .015, b - a], { slot: 'metalDark', bevel: .003 }));
  // racks: two bars with rungs
  for (const [i, z, w] of [[2, .395, .17], [6, .735, .17]]) { const a = xs[i] - .05, b = xs[i + 1] + .05; for (const s of [-1, 1]) m.merge(sweepRect([[a, D(.062), z + s * w / 2], [b, D(.062), z + s * w / 2]], Z, .016, .026, { slot: 'gearWhite', c: .2 })); for (const t of [.06, .36, .66, .94]) { const x = lerp(a, b, t); m.merge(sweepRect([[x, D(.060), z - w / 2], [x, D(.060), z + w / 2]], X, .020, .018, { slot: 'gearWhite', c: .2 })); if (t === .06 || t === .94) m.merge(rod([x, y + .002, z], [x, D(.056), z], .009, { slot: 'gearWhite', segs: 6 })); } }
  // boxes
  const B = (x, z, l, w, h, s) => m.merge(unit(x, y + .003, z, l, w, h, s, x < -10.1 ? null : [x - l / 2 - .13, D(.112), z < .56 ? .395 : .735]));
  B(-7.08, .30, .19, .13, .080, 'metalDark'); B(-7.09, .80, .22, .15, .075, 'gearWhite'); B(-7.52, .76, .20, .12, .085, 'gearWhite'); B(-8.42, .36, .24, .13, .076, 'gearWhite'); B(-8.86, .80, .18, .10, .050, 'metalDark'); B(-9.76, .33, .24, .10, .080, 'gearWhite'); B(-10.21, .72, .18, .12, .048, 'gearWhite');
  // wire bundles between the missiles, under the frames; the gap between two rows of fins is widest here
  const wave = (z, d, p, n = 12, a = -6.78, b = -10.50) => linspace(a, b, n).map((x, i) => [x, D(d + .005 * Math.sin(i * 1.9 + p)), z + .010 * Math.sin(i * 1.3 + p)]); m.merge(bundle(wave(.395, .120, 0), .0075, [1, 4, 7, 10])); m.merge(bundle(wave(.735, .120, 2), .0075, [1, 4, 7, 10]));
  m.merge(cable(wave(1.070, .215, 1, 8, -6.80, -10.40), .0125, 'hose', 14)); m.merge(cable(wave(.060, .315, 3, 8, -6.80, -10.45), .0115, 'hose', 14)); for (const [z, d, q] of [[1.070, .215, 1], [.060, .315, 3]]) for (const p of wave(z, d, q, 8, -6.80, -10.45).filter((_, i) => i % 2)) m.merge(ring(p, X, .0155, .014, { slot: 'metalBare', segs: 8 }));
  for (const [x, z] of [[-7.42, .395], [-7.90, .735], [-9.20, .735], [-9.88, .395]]) for (const s of [-1, 1]) m.merge(cable([[x, D(.120), z], [x - .05, D(.108), z + s * .030], [x - .085, D(.075), z + s * .062], [x - .09, y + .002, z + s * .070]], .0050, s > 0 ? 'hose' : 'metalBare', 6, 5)); // branches up into the roof
  // white air pipe along the keel with its couplings, then up into the roof
  { const q = [[-6.72, D(.205), .125], [-6.86, D(.225), .078], [-7.20, D(.238), .066], [-7.90, D(.238), .066], [-8.60, D(.238), .066], [-9.10, D(.236), .066], [-9.26, D(.205), .070], [-9.32, D(.120), .085], [-9.33, y + .003, .090]]; m.merge(G.tube(q, .0215, { segs: 10, slot: 'gearWhite', smoothPath: 19 })); for (const [i, k] of [[2, 0], [3, 0], [4, 0], [5, 0]]) { m.merge(ring(q[i], X, .0255, .034, { slot: i % 2 ? 'metalBare' : 'gearWhite', segs: 12 })); m.merge(plain([q[i][0], q[i][1], .036], [.022, .030, .030], 'gearWhite')); } }
  // door drive on the outer wall: torque tube, rotary actuators, brackets
  { const yd = D(.322), zd = z1 - .036; m.merge(rod([-6.90, yd, zd], [-10.36, yd, zd], .0105, { slot: 'metalBare', segs: 10 }));
    for (const x of [-7.30, -8.20, -9.30, -10.02]) { m.merge(lathe([x + .085, yd, zd], [x - .085, yd, zd], [[.017, 0], [.027, .004], [.027, .050], [.023, .054], [.023, .112], [.029, .116], [.029, .160], [.017, .170]], { segs: 12, slot: 'gearWhite' })); m.merge(plain([x, yd + .010, z1 - .0135], [.070, .075, .024], 'gearWhite')); for (const e of [-1, 1]) m.merge(bolt([x + e * .024, yd + .036, z1 - .0245], [0, 0, -1], .006, .004)); m.merge(cable([[x - .04, yd + .024, zd], [x - .06, yd + .060, zd + .006], [x - .10, yd + .095, z1 - .030]], .0050, 'hose', 6)); }
    for (const x of [-6.96, -7.75, -8.65, -9.60, -10.30]) { m.merge(ring([x, yd, zd], X, .0155, .026, { slot: 'metalDark', segs: 10 })); m.merge(plain([x, yd, z1 - .012], [.026, .036, .030], 'gearWhite')); } }
  for (const [x, z] of [[-10.60, .16], [-10.68, .30], [-10.76, .42], [-10.84, .55], [-10.76, .69], [-10.68, .82], [-10.60, .94]]) m.merge(bolt([x, y, z], dn, .009, .005)); // row of bolts on the aft plate, a11
  return m;
}
// Sway braces and plug of one launcher. x0, x1 = its ends, yr = roof, ya, r = missile axis height and radius.
export function braces(x0, x1, yr, ya, z, r, w) {
  const m = new Mesh3('braces'); for (const t of [.10, .80]) { const x = lerp(x0, x1, t); for (const s of [-1, 1]) { const a = 47 * G.DEG, n = [0, Math.cos(a), s * Math.sin(a)], c = mad3([x, ya, z], n, r + .0035), o = mad3(c, n, .012); m.merge(ring(c, n, .015, .010, { slot: 'rubber', segs: 10, ch: .002 })); m.merge(sweepRect([[x, yr - .078, z + s * (w / 2 - .004)], [x, yr - .098, z + s * (w / 2 + .034)], o, mad3(c, n, .002)], [1, 0, 0], .026, .012, { slot: 'gearWhite', c: .2 })); } }
  const x = lerp(x0, x1, .56), s = z > .6 ? -1 : 1; m.merge(cable([[x, yr - .100, z + s * (w / 2 - .003)], [x - .03, yr - .115, z + s * (w / 2 + .022)], [x - .06, ya + r * .92, z + s * r * .52], [x - .065, ya + r * .80, z + s * r * .50]], .0055, 'hose', 8)); return m;
}
// Right side bay: webs with holes on the inner wall, a bundle, two boxes and the door drives. zi(x, y) = inner wall, yT / yB = upper and lower edge of the opening.
export function sideBayStructure(zi, yT, yB, xs) {
  const m = new Mesh3('side-structure'), out = [0, 0, 1], dn = [0, -1, 0];
  for (const x of xs.filter(x => x < -8.4)) { const a = [x, -.115, zi(x, -.115) + .008], b = [x, -.420, zi(x, -.420) + .008], u = norm3(sub3(b, a)), d = norm3(cross3(u, [1, 0, 0])), o = d[2] > 0 ? d : mul3(d, -1); m.merge(beam(a, u, o, G.len3(sub3(b, a)), .034, 4, .0115, .024)); }
  const run = (y, dz, n, p = 0) => linspace(-7.97, -10.32, n).map((x, i) => [x, y + .006 * Math.sin(i * 1.8 + p), zi(x, y) + dz]); m.merge(bundle(run(-.150, .066, 8), .0065, [1, 3, 5, 7], [0, 0, 1])); m.merge(cable(run(-.395, .062, 8, 2), .0110, 'hose', 14)); for (const p of run(-.395, .062, 8, 2).filter((_, i) => i % 3 === 1)) m.merge(ring(p, [1, 0, 0], .0140, .014, { slot: 'metalBare', segs: 8 }));
  for (const [x, y, l, h, s] of [[-8.30, -.300, .20, .10, 'gearWhite'], [-9.10, -.180, .15, .08, 'metalDark'], [-9.846, -.200, .18, .09, 'gearWhite']]) { const z = zi(x, y); m.merge(block([x, y, z + .015], [l, h, .040], { slot: s, r: .008 })); for (const e of [-1, 1]) { m.merge(bolt([x + e * (l / 2 - .014), y + e * (h / 2 - .014), z + .035], out, .006, .004)); if (e > 0) { m.merge(rod([x - l / 2 + .004, y, z + .018], [x - l / 2 - .020, y, z + .018], .009, { slot: 'brass', segs: 6 })); m.merge(cable([[x - l / 2 - .016, y, z + .018], [x - l / 2 - .055, y + .006, z + .026], [x - l / 2 - .10, y > -.25 ? -.152 : -.393, zi(x - .15, -.2) + .064]], .0062, 'hose', 7)); } } }
  return m;
}
