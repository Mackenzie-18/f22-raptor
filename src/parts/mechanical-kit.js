// Small-part builders shared by the mechanical-*.js files. Everything is returned as a closed Mesh3 in aircraft
// coordinates (metres, +X forward, +Y up, +Z right), so parts of one assembly can simply be merged by slot.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
const { add3, sub3, mul3, mad3, dot3, cross3, norm3, len3, lerp, lerp3, TAU } = G;

// ---- frames: local (x,y,z) -> O + xX + yY + zZ, always right-handed
export function frame(O, X, hint = [0, 1, 0]) {
  const ex = norm3(X); let h = norm3(hint);
  if (Math.abs(dot3(ex, h)) > .985) h = Math.abs(ex[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
  const ez = norm3(cross3(ex, h)); return { O, X: ex, Y: cross3(ez, ex), Z: ez };
}
export const at = (F, p) => add3(F.O, add3(add3(mul3(F.X, p[0]), mul3(F.Y, p[1])), mul3(F.Z, p[2])));
const turn = (F, n) => add3(add3(mul3(F.X, n[0]), mul3(F.Y, n[1])), mul3(F.Z, n[2]));
export const put = (m, F) => m.map(p => at(F, p), n => turn(F, n));

// ---- round parts between two points. prof = [[radius, distance from p0], ...]
export function lathe(p0, p1, prof, { segs = 18, slot = 'metalBare', hint, angle = 34, name = 'lathe' } = {}) {
  if (segs > 14) segs = Math.max(14, Math.round(segs * .375) * 2); // three quarters of the nominal count is enough at these radii
  return put(G.revolve(prof, { segs, axis: 'x', slot, angle, name }), frame(p0, sub3(p1, p0), hint));
}
export function rod(p0, p1, r, { segs = 12, slot = 'metalBare', ch = Math.min(.004, r * .3), hint } = {}) {
  const L = len3(sub3(p1, p0)); return lathe(p0, p1, [[r - ch, 0], [r, ch], [r, L - ch], [r - ch, L]], { segs, slot, hint });
}
export function ring(c, dir, r, w, { slot = 'metalBare', segs = 20, ch = .003 } = {}) { // collar centred on c
  const d = norm3(dir); return rod(mad3(c, d, -w / 2), mad3(c, d, w / 2), r, { segs, slot, ch });
}
export function bolt(p, dir, r = .008, h = .006, slot = 'metalBare') { // hexagon head standing on p
  const d = norm3(dir); return lathe(mad3(p, d, -.002), mad3(p, d, h), [[r, 0], [r, h], [r * .78, h + .002]], { segs: 6, slot, angle: 20 });
}
export function boltCircle(c, axis, R, n, r, h, slot, phase = 0) {
  const F = frame(c, axis), m = new G.Mesh3('bolts');
  for (let i = 0; i < n; i++) { const a = TAU * i / n + phase; m.merge(bolt(at(F, [0, Math.cos(a) * R, Math.sin(a) * R]), axis, r, h, slot)); } return m;
}
// ---- flat parts: polygon in a local plane, thickness t centred on it
export function slab(poly, O, U, V, t, { slot = 'gearWhite', bevel = .002, angle = 30 } = {}) {
  const u = norm3(U), w = norm3(cross3(u, V)), v = cross3(w, u);
  return put(G.extrude(poly, { view: G.VIEW.right, from: -t / 2, to: t / 2, bevel, slot, angle }), { O, X: u, Y: v, Z: w });
}
export function roundRect(w, h, r, n = 3) {
  const o = []; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; o.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]); } return o;
}
export function capsule(L, r1, r2, n = 7) { // outline around two circles, centres at 0 and L on the first axis
  const a = Math.acos(G.clamp((r1 - r2) / L, -1, 1)), o = [];
  for (let i = 0; i <= n; i++) { const t = lerp(-a, a, i / n); o.push([L + Math.cos(t) * r2, Math.sin(t) * r2]); }
  for (let i = 0; i <= n; i++) { const t = lerp(a, TAU - a, i / n); o.push([Math.cos(t) * r1, Math.sin(t) * r1]); } return o;
}
// Forged link from p0 to p1: tapered capsule, eyes with bushes at both ends. axis = pin direction.
export function link(p0, p1, axis, r1, r2, t, { slot = 'gearWhite', bush = 'metalBare', bevel = .003 } = {}) {
  const U = norm3(sub3(p1, p0)), L = len3(sub3(p1, p0)), w = norm3(mad3(axis, U, -dot3(axis, U)));
  const m = slab(capsule(L, r1, r2), p0, U, cross3(w, U), t, { slot, bevel });
  for (const [p, r] of [[p0, r1], [p1, r2]]) m.merge(ring(p, w, r * .55, t + .008, { slot: bush, segs: 12, ch: .002 })); return m;
}
// Box with rounded long edges, centre c, size [x,y,z] along frame F (default: aircraft axes)
export function block(c, s, { slot = 'gearWhite', r = .006, bevel = .003, X = [1, 0, 0], Y = [0, 1, 0] } = {}) {
  return slab(roundRect(s[0], s[1], Math.min(r, s[0] * .45, s[1] * .45), 2), c, X, Y, s[2], { slot, bevel });
}
// Chamfered rectangular section swept along a path. wf(t): size along `side`, tf(t): size across it.
export function sweepRect(path, side, wf, tf, { slot = 'gearWhite', c = .3, n = 0, angle = 40 } = {}) {
  let P = path; if (n) P = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), false, 'centripetal').getPoints(n).map(v => [v.x, v.y, v.z]);
  const W = typeof wf === 'function' ? wf : () => wf, H = typeof tf === 'function' ? tf : () => tf;
  return G.loftRings(P.map((p, i) => {
    const T = norm3(sub3(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)])), S = norm3(mad3(side, T, -dot3(side, T))), N = cross3(T, S), t = i / (P.length - 1), a = W(t) / 2, b = H(t) / 2, k = Math.min(a, b) * c * 2;
    return [[a, b - k], [a - k, b], [k - a, b], [-a, b - k], [-a, k - b], [k - a, -b], [a - k, -b], [a, k - b]].map(([x, y]) => mad3(mad3(p, S, x), N, y));
  }), { slot, angle });
}
// Hose or hard line with clips. clips = parameter positions 0..1
export function pipe(pts, r = .006, { slot = 'hose', segs = r < .0085 ? 5 : r < .0125 ? 6 : 8, n = pts.length * 3, clips = [], clipSlot = 'metalBare' } = {}) {
  const m = G.tube(pts, r, { segs, slot, smoothPath: n }), c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  for (const t of clips) { const p = c.getPoint(t), d = c.getTangent(t); m.merge(ring([p.x, p.y, p.z], [d.x, d.y, d.z], r * 1.5, r * 2.2, { slot: clipSlot, segs: 6, ch: r * .2 })); }
  for (const t of [0, 1]) { const p = c.getPoint(t), d = c.getTangent(t); m.merge(ring([p.x, p.y, p.z], [d.x, d.y, d.z], r * 1.45, r * 3, { slot: clipSlot, segs: 6, ch: r * .2 })); } return m;
}

// ---- wheels (axle along Z, outboard face towards +Z)
// Aircraft tyre: closed carcass with tread grooves, shoulder, sidewall ribs and raised lettering, pressed flat on the ground.
export function tyre({ c, R, W, rim, ground, grooves = [-.27, -.09, .09, .27], segs = 64, letters = 11 }) {
  const h = W / 2, crown = z => R - .010 * (z / h) ** 2 - .030 * Math.max(0, Math.abs(z) / h - .55) ** 2 * 4, P = [], gw = .0045, gd = .009;
  const tread = []; const zs = [-.72]; for (const g of grooves) zs.push(g); zs.push(.72);
  tread.push([crown(-.72 * h), -.72 * h]);
  for (const g of grooves) { const z = g * W, r = crown(z); tread.push([r, z - gw - .0015], [r - .002, z - gw], [r - gd, z - gw * .6], [r - gd, z + gw * .6], [r - .002, z + gw], [r, z + gw + .0015]); }
  tread.push([crown(.72 * h), .72 * h]);
  const mid = lerp(rim, R, .52), side = s => [[lerp(rim, R, .86), s * h * .90], [lerp(rim, R, .80), s * (h * .965 + .003)], [lerp(rim, R, .76), s * h * .975], [mid, s * h], [lerp(rim, R, .30), s * h * .965], [lerp(rim, R, .25), s * (h * .95 + .003)], [lerp(rim, R, .20), s * h * .94], [rim + .012, s * h * .86], [rim - .002, s * h * .80]];
  P.push(...side(-1).reverse(), ...tread, ...side(1), [rim - .002, 0]);
  const defl = Math.max(0, ground - (c[1] - R)), near = .09;
  const press = q => { const d = q[1] - ground; if (d > near) return q; const k = 1 - (d + defl) / (near + defl); return [q[0], ground + (d + defl) / (near + defl) * near, q[2] + (q[2] - c[2]) * .10 * k * k]; };
  const m = G.revolve(P, { segs, axis: 'z', at: c, slot: 'tyre', closedProfile: true, angle: 38, deform: press, name: 'tyre' });
  for (const s of [-1, 1]) for (const a0 of [0, Math.PI]) for (let i = 0; i < letters; i++) { // sidewall lettering as raised strokes
    const a = a0 + (i - letters / 2) * .115, rr = lerp(rim, R, .555), er = [Math.cos(a), Math.sin(a), 0], et = [-Math.sin(a) * s, Math.cos(a) * s, 0], O = add3(c, [er[0] * rr, er[1] * rr, s * (h + .0004)]); if (O[1] < ground + near + .03) continue;
    const st = [[0, 0, .0045, .028]]; if (i % 3 !== 1) st.push([.0084, .0115, .0110, .0045]); if (i % 2) st.push([.0084, -.0113, .0108, .0043]); if (i % 4 === 1) st.push([.0168, 0, .0042, .0275]);
    for (const [u, v, w, l] of st) m.merge(slab([[u - w / 2, v - l / 2], [u + w / 2, v - l / 2], [u + w / 2, v + l / 2], [u - w / 2, v + l / 2]], O, et, er, .0036, { slot: 'tyre', bevel: 0 }));
  }
  return m;
}
// Rim with a dished disc and real holes. holes: {n, R, w, h} round (w==h) or oval, cut as recesses with a dark floor.
export function wheel({ c, rim, W, dish = .02, hub = .06, holes, slot = 'gearWhite', segs = 56, back = .6, face = .62 }) {
  const h = W / 2, zf = h * face - dish, P = [[hub * .55, -h * back], [rim * .80, -h * back], [rim * .86, -h * .80], [rim + .012, -h * .80], [rim + .014, -h * .84], [rim + .010, -h * .88], [rim * .84, -h * .88], [rim * .84, -h * .885]];
  P.length = 0; // outline of the solid wheel half-section, from the inboard centre round to the outboard centre
  P.push([0, -h * back], [rim * .78, -h * back], [rim * .84, -h * .84], [rim + .010, -h * .84], [rim + .013, -h * .80], [rim + .010, -h * .765], [rim - .004, -h * .75], [rim - .006, 0], [rim - .004, h * .75], [rim + .010, h * .765], [rim + .013, h * .80], [rim + .010, h * .84], [rim * .93, h * .86], [rim * .90, h * .84], [rim * .87, zf + .012], [rim * .83, zf], [hub * 1.45, zf + dish * .55], [hub * 1.15, zf + dish * .7], [hub * 1.08, zf + dish + .012], [hub, zf + dish + .016], [0, zf + dish + .016]);
  const m = G.revolve(P, { segs, axis: 'z', at: c, slot, angle: 28, name: 'wheel' });
  if (holes) for (let i = 0; i < holes.n; i++) {
    const a = TAU * (i + .5) / holes.n, ca = Math.cos(a), sa = Math.sin(a), k = holes.w === holes.h ? 10 : 14, poly = [];
    for (let j = 0; j < k; j++) { const t = TAU * j / k, x = holes.R + Math.cos(t) * holes.h / 2, y = Math.sin(t) * holes.w / 2 * (holes.w === holes.h ? 1 : 1 + .25 * Math.cos(t)); poly.push([c[0] + ca * x - sa * y, c[1] + sa * x + ca * y]); }
    m.recess(G.VIEW.right, poly, { depth: holes.depth || .05, bevel: .002, near: p => p[2] > c[2] + zf - .02, slots: { bevel: slot, wall: slot, floor: 'metalDark' } });
  }
  return m;
}

// ---- kinematic helpers. Geometry is modelled in the rest pose; groups only receive small rotations and moves.
// ax = 'x' (motion in the y-z plane) or 'z' (motion in the x-y plane)
export const plane = ax => ax === 'z' ? { u: p => [p[0], p[1]], back: (q, p) => [q[0], q[1], p[2]] } : { u: p => [p[1], p[2]], back: (q, p) => [p[0], q[0], q[1]] };
export function spin2(p, o, a) { const c = Math.cos(a), s = Math.sin(a), x = p[0] - o[0], y = p[1] - o[1]; return [o[0] + c * x - s * y, o[1] + s * x + c * y]; }
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
// Elbow of a two-bar linkage A-E-B with lengths l1, l2; side +-1 picks the solution.
export function elbow(A, B, l1, l2, side) {
  const d = Math.min(Math.hypot(B[0] - A[0], B[1] - A[1]), (l1 + l2) * .9999), a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), t = ang(A, B);
  return [A[0] + Math.cos(t) * a - Math.sin(t) * h * side, A[1] + Math.sin(t) * a + Math.cos(t) * h * side];
}
export function pivotGroup(name, pivot, meshes = []) { const g = new THREE.Group(); g.name = name; g.position.set(...pivot); for (const m of meshes) if (m) g.add(m); return g; }
// Folding brace: bars A-E and E-B, both as groups; update(Bnow) in plane coordinates.
export function foldingBrace(ctx, name, ax, A, E, B, mA, mB, info) {
  const K = plane(ax), a = K.u(A), e = K.u(E), b = K.u(B), l1 = Math.hypot(e[0] - a[0], e[1] - a[1]), l2 = Math.hypot(b[0] - e[0], b[1] - e[1]);
  const cr = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]), side = Math.sign(cr) || 1, t1 = ang(a, e), t2 = ang(b, e);
  const g1 = mA.toObject(ctx, { name: `${name}-upper`, pivot: A, label: info.label }), g2 = mB.toObject(ctx, { name: `${name}-lower`, pivot: B, label: info.label }); for (const g of [g1, g2]) Object.assign(g.userData, info);
  return { objects: [g1, g2], update: q => { const n = elbow(a, q, l1, l2, side); g1.rotation[ax] = ang(a, n) - t1; g2.rotation[ax] = ang(q, n) - t2; const p = K.back(q, B); g2.position.set(...p); } };
}
// Telescopic actuator between a fixed point A and a moving point B.
export function telescope(ctx, name, ax, A, B, mCyl, mRod, info) {
  const K = plane(ax), a = K.u(A), t0 = ang(a, K.u(B));
  const g1 = mCyl.toObject(ctx, { name: `${name}-cylinder`, pivot: A, label: info.label }), g2 = mRod.toObject(ctx, { name: `${name}-rod`, pivot: B, label: info.label }); for (const g of [g1, g2]) Object.assign(g.userData, info);
  return { objects: [g1, g2], update: q => { const d = ang(a, q) - t0; g1.rotation[ax] = d; g2.rotation[ax] = d; g2.position.set(...K.back(q, B)); } };
}
export function cylinderPair(A, B, r, { fill = .6, slot = 'gearWhite', rodSlot = 'oleo', eye = r * .8 } = {}) { // geometry for telescope()
  const d = norm3(sub3(B, A)), L = len3(sub3(B, A)), e = L * fill, cyl = lathe(A, B, [[r * .7, eye * .6], [r, eye * .6 + .006], [r, e - .03], [r * 1.12, e - .028], [r * 1.12, e - .004], [r * .9, e]], { segs: 16, slot });
  const rodm = rod(mad3(A, d, e * .45), mad3(B, d, -eye * .5), r * .5, { segs: 12, slot: rodSlot }); return { cyl, rod: rodm, d, L };
}
// Straight hinge line for an edge whose skin bows: qf(x) gives the edge, x0/x1 the two hinge ends, xs the stations to clear, u the direction to the free side.
// The axis lies on the outer skin line, `out` metres outside its proudest station: a door that turns about a point inside the skin swings its inner edge into the rim
// (checked section by section for 46 to 111 degrees of travel; 1 to 4 mm outside keeps the 2 mm rest clearance all the way).
export function hingeLine(view, L, qf, x0, x1, xs, u, out = .0025) {
  const S = q => add3(add3(mul3(view.a, q[0]), mul3(view.b, q[1])), mul3(view.out, L(q))), q = qf((x0 + x1) / 2), E = xs.map(x => [x, S(qf(x))]);
  const T = norm3(sub3(S([q[0] + u[0] * .036, q[1] + u[1] * .036]), S(q))), n = norm3(mad3(view.out, T, -dot3(view.out, T))); let best = null; // n: outward normal of the skin beside the edge
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { // of all lines through two stations, moved out until none is proud of it, the one that hugs the edge best
    const at = x => lerp3(E[i][1], E[j][1], (x - E[i][0]) / (E[j][0] - E[i][0])), d = E.map(([x, p]) => dot3(sub3(p, at(x)), n)), s = Math.max(...d), g = s - Math.min(...d); if (!best || g < best.g) best = { g, s, at };
  }
  return [x0, x1].map(x => mad3(best.at(x), n, best.s + out));
}
export const tag = (o, label, info, explode) => { Object.assign(o.userData, { label, info }, explode ? { explode } : {}); return o; };
export const seq = (t, a, b) => G.smoothstep(a, b, t); // part of a joint's travel
// Run a cut on a shared mesh; if it throws, put the mesh back exactly as it was, so the shell never stays open.
export function safeCut(ctx, what, meshes, fn) {
  const keep = meshes.map(m => ({ m, V: m.V.map(p => p.slice()), T: m.T.filter(Boolean).map(t => ({ v: t.v.slice(), n: t.n && t.n.slice(), s: t.s, c: t.c })) }));
  try { return fn(); } catch (e) { for (const { m, V, T } of keep) { m.V = V; m.T = T; m._e = m._v = m._track = null; } ctx.log(`mechanical: ${what} skipped, skin restored: ${e.message}`); return null; }
}
