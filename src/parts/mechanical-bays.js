// Gear bays, weapon bays, their doors, frames, plumbing, launchers and missiles.
// Every opening is cut into the shared skin; doors are made from that same skin, so they close flush.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
import { mainBayStructure, sideBayStructure, braces } from './mechanical-bayfit.js';
const { Mesh3, VIEW, DEG, TAU, lerp, linspace, add3, sub3, mul3, mad3, norm3, dot3, cross3, offsetPoly, clamp } = G;
const { block, slab, pipe, rod, ring, lathe, bolt, sweepRect, tag, seq, safeCut, hingeLine } = K;

// OVERRIDES against reference outlines (kept here on purpose):
const SEAM = .0012;     // edge break beside a door seam: a 2 to 3 mm painted chamfer on both sides caught the light as a bright line, so it is hair-fine now and the gap walls are dark seal
const AFT = -.06;       // main gear door, aft teeth: photo a25 shows about 0.99 m between the valleys, the reference outline gives 0.93-0.96 m, less than the tyre needs
// Lift of the thin rim between the bay in the body and its shallow continuation in the wing: 60 mm lets the door pass; the tyre swings through higher up in the middle.
const RIM = x => .060 + .150 * G.smoothstep(11.36, 11.52, -x) * (1 - G.smoothstep(12.13, 12.27, -x));
// Main gear bay, aft edge: how much lower the seal fin sits at each |z|, measured in cuts so that it clears the back of the doors by 3 to 5 mm.
const AFT_FIN = G.monotone([[1.10, 0], [1.27, 0], [1.31, .002], [1.36, .005], [1.42, .0105], [1.50, .0135], [1.56, .011], [1.60, .007], [1.63, .010], [1.66, .013], [1.70, .0115], [1.74, .0045], [1.81, .0012], [1.90, .0035], [1.97, .007]]);
const WHEEL = .150;      // undercut of the slanting aft wall of the main gear bay behind the stowed tyre (.105 let the tyre cut into it)
const KEEL = .032;      // half width of the skin strip between the two main weapon bays (visible in photo c17)
// Nose gear door, outer edge. The reference (z 0.30 to 0.33) follows a second panel line further out: photos a25, a08 and b05 put the open doors about 0.50 m apart, and in c14
// both their hinge line and their lower edge are level. On this skin that needs a hinge that comes slightly inboard towards the back.
const NOSE = [[-4.5, .12], [-4.72, .295], [-6.05, .215], [-6.2, .125]], noseZ = x => lerp(NOSE[1][1], NOSE[2][1], clamp((x - NOSE[1][0]) / (NOSE[2][0] - NOSE[1][0]))), NOSE_UNDER = .028; // the bay is this much wider than its opening
const D = {};           // cut results shared between cut() and build()

// The intake duct is still wide beside the front of the side bay, so the bay's inner wall leans outwards there (metres, at height fraction k).
const LEAN = (x, k) => .28 * clamp((x + 8.05) / .85) * clamp(k);
// The front of the main weapon bay has a lower roof (estimated): the intake duct climbs over it on a long, even slope, and only the thin missile noses are below. Zero aft of x = -7.55, where the launchers start.
const SAG = x => .185 * (1 - G.smoothstep(6.5, 7.55, -x));
const V2 = v => v.value ?? v, det = (ref, id) => { const d = ref.details.find(e => e.id === id); if (!d) throw new Error('reference detail missing: ' + id); return V2(d.outline); };
const mir = poly => G.mirrorPoly(poly), mz = p => [p[0], p[1], -p[2]];

// Level of a surface patch along the view direction, by barycentric lookup (nearest triangle outside the patch).
export function levelOf(patch, view) {
  const T = patch.tris().map(t => t.v.map(v => { const p = patch.V[v], q = view.pair(p); return [q[0], q[1], dot3(p, view.out)]; }));
  return q => { let best = null, bw = -1e9; for (const [a, b, c] of T) { const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(d) < 1e-10) continue; const u = ((q[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (q[1] - a[1])) / d, v = ((b[0] - a[0]) * (q[1] - a[1]) - (q[0] - a[0]) * (b[1] - a[1])) / d, m = Math.min(u, v, 1 - u - v); if (m > bw) { bw = m; best = a[2] + clamp(u, -.2, 1.2) * (b[2] - a[2]) + clamp(v, -.2, 1.2) * (c[2] - a[2]); } if (m >= 0) break; } return best; };
}
const p3 = (view, q, lv) => add3(add3(mul3(view.a, q[0]), mul3(view.b, q[1])), mul3(view.out, lv));

// Prepare a flat cap (triangles from index t0 on) for a bend: turn its edges until no thin fans are left, then split every edge that is longer than lim(a, b), along the outline together with the wall.
function bend(m, t0, lim) {
  const V = i => m.V[i], nrm = (a, b, c) => cross3(sub3(V(b), V(a)), sub3(V(c), V(a))), N = norm3(m.T.slice(t0).reduce((s, t) => add3(s, nrm(...t.v)), [0, 0, 0])), cot = (a, b, p) => { const u = sub3(V(a), V(p)), w = sub3(V(b), V(p)); return dot3(u, w) / Math.max(1e-9, G.len3(cross3(u, w))); };
  const turn = () => { for (let k = 0; k < 60; k++) { const E = new Map(), used = new Set();
    for (let i = t0; i < m.T.length; i++) for (let j = 0; j < 3; j++) { const t = m.T[i].v, a = t[j], b = t[(j + 1) % 3], p = t[(j + 2) % 3], e = E.get(`${b}_${a}`); E.set(`${a}_${b}`, [i, p]); if (!e || used.has(e[0])) continue; const q = e[1];
      if (cot(a, b, p) + cot(a, b, q) > -1e-4 || dot3(nrm(a, q, p), N) < 1e-5 || dot3(nrm(q, b, p), N) < 1e-5) continue; m.T[i].v = [a, q, p]; m.T[e[0]].v = [q, b, p]; m.T[i].n = m.T[e[0]].n = null; used.add(i).add(e[0]); break; }
    if (!used.size) return; } };
  const cut = (i, a, b, c) => { const t = m.T[i], j = t.v.findIndex((v, k) => (v === a && t.v[(k + 1) % 3] === b) || (v === b && t.v[(k + 1) % 3] === a)), x = t.v[j], y = t.v[(j + 1) % 3], o = t.v[(j + 2) % 3]; t.v = [x, c, o]; t.n = null; m.t(c, y, o, t.s); };
  turn(); for (let k = 0; k < 300; k++) { const E = new Map(); let best = null, bl = 1;
    for (let i = t0; i < m.T.length; i++) for (let j = 0; j < 3; j++) { const a = m.T[i].v[j], b = m.T[i].v[(j + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`, e = E.get(key); if (e) { e.push(i); continue; } E.set(key, [a, b, i]); }
    for (const e of E.values()) { const l = G.len3(sub3(V(e[0]), V(e[1]))) / lim(V(e[0]), V(e[1])); if (l > bl) { bl = l; best = e; } }
    if (!best) break; const [a, b, i, i2] = best, w = i2 ?? m.T.findIndex((t, k) => k < t0 && t && t.v.includes(a) && t.v.includes(b)); if (w < 0) break;
    const c = m.v(G.lerp3(V(a), V(b), .5)); cut(i, a, b, c); cut(w, a, b, c); if (k % 8 === 7) turn(); }
  turn();
}

// Split the long inner edges of the triangles from index t0 on, so that a flat cap can be bent. Outline edges stay as they are.
function refine(m, t0, h) {
  const alt = ([i, j]) => { const t = m.T[i].v, a = m.V[t[j]], e = sub3(m.V[t[(j + 1) % 3]], a); return G.len3(cross3(e, sub3(m.V[t[(j + 2) % 3]], a))) / G.len3(e); }, flat = (p, q) => alt(p) > .015 && alt(q) > .015; // never split a sliver along the straight outline
  for (let k = 0; k < 600; k++) {
    const E = new Map(); let best = null, bl = h;
    for (let i = t0; i < m.T.length; i++) for (let j = 0; j < 3; j++) { const a = m.T[i].v[j], b = m.T[i].v[(j + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`, e = E.get(key); if (!e) { E.set(key, [i, j]); continue; } const l = G.len3(sub3(m.V[a], m.V[b])); if (l > bl && flat(e, [i, j])) { bl = l; best = [e, [i, j]]; } }
    if (!best) return; const [i0, j0] = best[0], c = m.v(G.lerp3(m.V[m.T[i0].v[j0]], m.V[m.T[i0].v[(j0 + 1) % 3]], .5));
    for (const [i, j] of best) { const t = m.T[i], a = t.v[j], b = t.v[(j + 1) % 3], o = t.v[(j + 2) % 3]; t.v = [a, c, o]; t.n = null; m.t(c, b, o, t.s); }
  }
}
// Recess with a skin lip and an optional undercut, so the bay is wider than its opening.
export function bay(body, view, poly, { near, depth, lip = .028, under = 0, bevel = SEAM, seal = .0265, ends = 0, corner = .015, wrap = 0, notch = null, mid = 0, flare = () => 0, rim = null, shape = null, lim = null }) { // flare: how far the lip leans outwards, for walls that meet a sloping skin
  const o = body.open(view, poly, { near });
  if (rim) for (const [xc, d] of [[rim.x1, 1], [rim.x0, -1]]) { // slide the nearest rim vertex outside the opening to its corner, so that only the rim beside the opening is lifted
    let a = -1, c = -1; body.V.forEach((p, i) => { if (!rim.on(p)) return; const s = (p[0] - xc) * d; if (s > .0005) { if (a < 0 || s < (body.V[a][0] - xc) * d) a = i; } else if (c < 0 || s > (body.V[c][0] - xc) * d) c = i; });
    if (a >= 0 && c >= 0 && Math.abs(body.V[a][0] - xc) < .35) { const A = body.V[a], C = body.V[c]; body.V[a] = G.lerp3(A, C, (xc + d * .001 - A[0]) / (C[0] - A[0])); if (Math.abs(C[0] - xc) > .019) body.V[c] = G.lerp3(A, C, (xc - d * .017 - A[0]) / (C[0] - A[0])); /* and the first one inside to 17 mm from it: the lift starts right beside the door edge without folding the flank above it */ for (const t of body.T) if (t && (t.v.includes(a) || t.v.includes(c))) t.n = null; }
  }
  if (notch) { const mv = new Set(), no = new Set(); if (rim) for (const t of body.T) if (t && t.v.some(v => !rim.strip(body.V[v]))) t.v.forEach(v => no.add(v)); // leave vertices that also belong to skin outside the strip
    body.V.forEach((p, i) => { const up = notch(p); if (up && !no.has(i)) { p[1] += up; mv.add(i); } }); for (const t of body.T) if (t && t.v.some(v => mv.has(v))) t.n = null; } // lets a door pass over a thin rim
  const N = body.loopOffsets(o.loop, view, poly), inn = mul3(view.out, -1), lipAt = p => typeof lip === 'function' ? lip(view.pair(p)) : lip; let L = o.loop, lips;
  L = body.strip(L, (p, i) => mad3(mad3(p, N[i], -bevel), inn, bevel), 'skin'); { const P0 = body.pts(L); lips = P0.map(lipAt); const at = (in1, d) => (p, i) => mad3(mad3(P0[i], N[i], flare(P0[i]) * d / lipAt(P0[i]) - in1), inn, d); if (seal) { const lv = levelOf(o.patch, view), n = P0.length, dp = P0.map((p, i) => { const a = P0[(i + n - 1) % n], b = P0[(i + 1) % n], dy = Math.abs(dot3(view.out, b) - dot3(view.out, a)), l = Math.hypot(...sub3(b, a)); return Math.min(lips[i] - .002, (typeof seal === 'function' ? seal(view.pair(p)) : seal) * (l > .001 ? Math.min(1.8, l / Math.sqrt(Math.max(1e-9, l * l - dy * dy))) : 1)); }); /* deeper where the outline climbs a sloping skin: the door is thicker there, measured along the view */ L = body.strip(L, (p, i) => at(0, dp[i] - .005)(p, i), 'rubber'); const reach = ends ? P0.map(p => { const q = view.pair(p), d = [9, 9]; poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length], u = [b[0] - a[0], b[1] - a[1]], c = clamp(((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]) / (u[0] * u[0] + u[1] * u[1])), s = Math.abs(u[0]) < .5 ? 0 : 1; d[s] = Math.min(d[s], Math.hypot(q[0] - a[0] - u[0] * c, q[1] - a[1] - u[1] * c)); }); const e = typeof ends === 'function' ? ends(q) : ends, w = typeof wrap === 'function' ? wrap(q) : wrap; return d[0] < .004 && d[1] > corner ? e : d[0] < w ? e * (1 - d[0] / w) : 0; }) : null, tip = (p, i) => at(.011 + flare(P0[i]) * dp[i] / lips[i] + (reach ? reach[i] : 0), dp[i])(p, i); /* measured from the outline: beside a wall that leans outwards the fin has to be longer, or the bay shines past it */ /* ends: longer fin where the short ends of a door are cut back; wrap: that extra length fades out over this distance round the corner */ L = body.strip(L, (p, i) => { const q = tip(p, i); return mad3(q, view.out, clamp(lv(view.pair(q)) - lv(view.pair(P0[i])), -.02, .02)); }, 'rubber'); /* the tip follows the slope of the skin */ } L = body.strip(L, (p, i) => at(0, lips[i])(p, i), 'rubber'); } // seal: a rubber fin behind the edge of the shut door, so that the white bay does not shine through the gap
  if (under) L = body.strip(L, (p, i) => mad3(mad3(p, N[i], typeof under === 'function' ? under(p) : under), inn, .004), 'bay');
  const lv = L.map(v => dot3(body.V[v], inn)), F = Math.min(...lv.map((v, i) => v - lips[i])) + depth; if (F < Math.max(...lv) + .01) throw new Error('bay too shallow');
  const foot = body.pts(L).map(p => p.slice()); for (let i = 1; i <= mid; i++) L = body.strip(L, (p, k) => mad3(p, inn, (F - dot3(foot[k], inn)) * i / (mid + 1) - dot3(p, inn) + dot3(foot[k], inn)), 'bay'); /* mid: extra rows of vertices, so that the baked shade of the tall walls is not drawn out into vertical folds */ L = body.strip(L, p => mad3(p, inn, F - dot3(p, inn)), 'bay'); const t0 = body.T.length; body.cap(L, view, 'bay'); if (shape) { lim ? bend(body, t0, lim) : refine(body, t0, .20); const s = new Set(L); for (let i = t0; i < body.T.length; i++) body.T[i].v.forEach(v => s.add(v)); for (const v of s) body.V[v] = shape(body.V[v]); } body.smooth(30); return { ...o, floor: F, foot };
}

// ---- doors
// Stiffened door from a piece of the removed skin. ribs: list of [q0, q1] in view coordinates.
// Doors on a sloping skin swing sideways while they drop: the edges picked by k(a, b) are undercut (k metres per metre of depth), so their inner corner stays off the rim.
function undercut(m, poly, V, L, k) {
  const e2 = ({ e }, s) => [e[1] * s, -e[0] * s]; // outward normal of an outline edge
  const s = Math.sign(G.polyArea(poly)) || 1, E = poly.map((a, i) => { const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, e: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l, k: k(a, b) }; }), moved = new Set();
  m.V.forEach((p, i) => { const q = V.pair(p), mv = [0, 0]; let d = -1; const near = ({ a, e, l }, r) => { const c = clamp((q[0] - a[0]) * e[0] + (q[1] - a[1]) * e[1], 0, l); return 1 - Math.hypot(q[0] - a[0] - e[0] * c, q[1] - a[1] - e[1] * c) / r; };
    for (const E1 of E) { const { e, k: g } = E1, w = g ? near(E1, .07) : 0; if (w <= 0) continue; if (d < 0) d = Math.max(0, L(q) - dot3(p, V.out)); if (d > .003) { mv[0] -= e[1] * s * g * w * d; mv[1] += e[0] * s * g * w * d; moved.add(i); } } if (!moved.has(i)) return; for (const E1 of E) if (!E1.k) { const w = near(E1, .05), o = [e2(E1, s)[0], e2(E1, s)[1]], c = mv[0] * o[0] + mv[1] * o[1]; if (w > 0 && c > 0) { mv[0] -= o[0] * c * w; mv[1] -= o[1] * c * w; } } /* never across a straight neighbouring edge */
    m.V[i] = mad3(mad3(p, V.a, mv[0]), V.b, mv[1]); });
  for (const t of m.T) if (t && t.v.some(v => moved.has(v))) t.n = null; return m;
}
function door(cut, poly, { name, gap = .005, t = .020, ribs = [], h = .018, lv, rim = 0, step = .30, cutBack = null }) {
  const m = G.doorFromPatch({ ...cut, poly }, { name, gap, bevel: SEAM, thickness: t, slots: { edge: 'rubber', back: 'bay' }, inset: offsetPoly(poly, -(gap + SEAM)) });
  const V = cut.view, L = lv || levelOf(cut.patch, V), edge = offsetPoly(poly, -.045);
  const strip = (a, b, w, hh) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)), path = linspace(0, 1, n).map(k => { const q = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; return p3(V, q, L(q) - t - hh / 2 + .003); }), d = [b[0] - a[0], b[1] - a[1]], s = add3(mul3(V.a, -d[1]), mul3(V.b, d[0])); m.merge(sweepRect(path, s, w, hh, { slot: 'bay', c: .18 })); };
  edge.forEach((a, i) => { const b = edge[(i + 1) % edge.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > .10 && !(rim && Math.min(a[1], b[1]) < rim)) strip([lerp(a[0], b[0], .02), lerp(a[1], b[1], .02)], [lerp(a[0], b[0], .98), lerp(a[1], b[1], .98)], .020, h); });
  for (const [a, b] of ribs) strip(a, b, .016, h * .82); return cutBack ? undercut(m, poly, V, L, cutBack) : m;
}
const crossRibs = (a0, a1, b0, b1, n) => linspace(a0, a1, n + 1).slice(1, -1).map(a => [[a, typeof b0 === 'function' ? b0(a) : b0], [a, typeof b1 === 'function' ? b1(a) : b1]]);

// Rubber flap on the inner face of one door, behind the seam (level across the skin at y(x)) to the next door, so that the white bay does not shine through. It lies along the slope of the skin.
// side +1: the door that carries it lies at larger y. Its first and last pieces are thinner and narrower, where it passes over the fin of the bay.
function seamFlap(m, V, L, t, y, xa, xb, side) {
  const xm = (xa + xb) / 2, ym = y(xm), T = norm3(mul3(sub3(p3(V, [xm, ym + .03], L([xm, ym + .03])), p3(V, [xm, ym - .03], L([xm, ym - .03]))), side)), n = norm3(cross3(sub3(p3(V, [xa, y(xa)], 0), p3(V, [xb, y(xb)], 0)), T)), nn = dot3(n, V.out) > 0 ? n : mul3(n, -1), xs = [xa, xa - .022, ...linspace(xa - .028, xb + .028, 24), xb + .022, xb], thin = i => i < 2 || i > xs.length - 3 ? .0024 : 0;
  for (const [o, w, d0, d1] of [[.0045, .030, .0024, .0064], [.0140, .009, -.0030, .0042]]) m.merge(sweepRect((d0 < 0 ? xs.slice(2, -2) : xs).map((x, i) => { const q = [x, y(x)], c = p3(V, q, L(q) - t); return mad3(mad3(c, nn, -(d0 + d1 - (d0 < 0 ? 0 : thin(i))) / 2), T, d0 > 0 && thin(i) ? -.003 : o); }), T, k => d0 > 0 && thin(Math.round(k * (xs.length - 1))) ? .015 : w, k => d1 - d0 - (d0 < 0 ? 0 : thin(Math.round(k * (xs.length - 1)))), { slot: 'rubber', c: .1 }));
  return m;
}

// Hinged object: rotates about the line P0-P1; the free side moves outwards (direction `out`) for k > 0.
function hinged(ctx, mesh, P0, P1, free, out, angle, name, label, info, explode) {
  const o = tag(mesh.toObject(ctx, { name, pivot: P0 }), label, info, explode), ax = norm3(sub3(P1, P0)), s = Math.sign(dot3(cross3(ax, sub3(free, P0)), out)) || 1, a3 = new THREE.Vector3(...ax);
  return { o, set: k => o.quaternion.setFromAxisAngle(a3, s * angle * k) };
}
// Gooseneck arm from the hinge line to the door's inner face
function arm(V, L, qh, qd, t, slot = 'gearWhite') { const a = p3(V, qh, L(qh) - t - .010), c = p3(V, qd, L(qd) - t + .002), m = p3(V, [lerp(qh[0], qd[0], .45), lerp(qh[1], qd[1], .45)], Math.min(L(qh), L(qd)) - t - .050), w = add3(mul3(V.a, qd[1] - qh[1]), mul3(V.b, qh[0] - qd[0])); return sweepRect([a, m, mad3(c, V.out, -.030), c], w, .020, k => .034 - .010 * k, { slot, n: 10, c: .22 }).merge(ring(a, w, .017, .042, { slot: 'metalBare', segs: 12 })); }

// ---------------------------------------------------------------- cuts
const guard = (ctx, what, fn) => { try { return fn(); } catch (e) { ctx.log(`mechanical bays: ${what} skipped: ${e.message}`); return null; } };
export function cut(body, ctx) {
  for (const k of Object.keys(D)) delete D[k];
  const ref = ctx.ref, B = ctx.shared.bays, both = (id, view, viewL, poly, opt) => { const near = opt.near || (() => true), one = s => ({ ...opt, near: p => p[2] * s > 0 && near(s > 0 ? p : mz(p)), notch: opt.notch && (p => p[2] * s > 0 && opt.notch(p)), rim: opt.rim && { ...opt.rim, on: p => p[2] * s > 0 && opt.rim.on(p) } }), c = bay(body, view, poly, one(1)), pl = view === viewL ? mir(poly) : poly; bay(body, viewL, pl, one(-1)); D[id] = c; B[id] = { poly, view: view === VIEW.down ? 'xz' : 'xy', mirrored: true, floor: c.floor }; };
  safeCut(ctx, 'nose gear bay', [body, ctx.shared.wingMesh].filter(Boolean), () => { const all = det(ref, 'nose-gear-door'), h = NOSE, a = all.find(p => p[1] === 0 && p[0] < -5), poly = [...h, a, ...mir(h)], y0 = Math.min(...levelRange(ctx.shared.rawBody, poly)); D.nose = bay(body, VIEW.down, poly, { depth: .035 - y0, lip: .045, seal: q => q[0] < -6.04 && Math.abs(q[1]) > .13 ? .0245 : q[0] < -5.98 && Math.abs(q[1]) > .13 ? .027 : .024, ends: .012, wrap: q => q[0] < -5.5 ? .035 : 0, under: NOSE_UNDER }); D.nose.half = [[h[0][0], -.0015], ...h, [a[0], -.0015]]; B.nose = { poly, view: 'xz', floor: D.nose.floor }; });
  safeCut(ctx, 'main weapon bays', [body, ctx.shared.wingMesh].filter(Boolean), () => { const o = det(ref, 'main-bay-door-outer'), i = det(ref, 'main-bay-door-inner'), z = o[0][1], za = o[3], f = o[1], k = KEEL, xf = lerp(i[1][0], i[0][0], k / i[0][1]), xk = i[2][0], cut36 = lerp(xk, za[0], (i[0][1] - k) / (za[1] - k)); // front V, straight sides, aft point
    both('bayMain', VIEW.down, VIEW.down, [[xf, k], f, [o[0][0], z], [o[4][0], z], za, [xk, k]], { depth: .505, ends: .008, seal: q => q[0] > -6.7 ? .0235 : .0265, shape: p => [p[0], p[1] - SAG(p[0]), p[2]], lim: (a, b) => Math.max(a[0], b[0]) > -7.56 ? .25 : 9 }); D.bayMain.split = { z: i[0][1], xf: f[0], xa: cut36, k, xk }; });
  safeCut(ctx, 'side weapon bays', [body, ctx.shared.wingMesh].filter(Boolean), () => both('baySide', VIEW.right, VIEW.left, det(ref, 'side-bay-door'), { depth: .665, ends: q => q[0] < -10.3 && q[1] > -.03 ? .008 : .021, corner: -1, shape: p => [p[0], p[1], p[2] + Math.sign(p[2]) * LEAN(p[0], (p[1] + .45) / .47)], flare: p => .030 * G.smoothstep(-.26, -.16, p[1]), near: q => q[2] > 1 }));
  safeCut(ctx, 'main gear bays', [body, ctx.shared.wingMesh].filter(Boolean), () => {
    const o = det(ref, 'main-gear-door-outer').map(p => [p[0] < -11.9 && p[1] < 2.2 ? p[0] + AFT : p[0], p[1]]), i = det(ref, 'main-gear-door-inner'), W = ctx.shared.wingMesh, wing = !!W, zs = 1.61, xIn = p => p[0] < -11.05 && p[0] > -12.60;
    const zE = Math.max(...body.V.filter(xIn).map(p => p[2])), zW = wing ? Math.min(...W.V.map(p => p[2])) : 0, zMax = wing ? zE - .010 : 1.985;
    const inner = [i[0], [-11.40, zs], [o.at(-1)[0], zs], [i[3][0] - .03, i[0][1]]]; o[0] = [o[0][0], zs]; o[o.length - 1] = [o.at(-1)[0], zs];
    const clipZ = (poly, zm, low) => { const r = [], ins = p => low ? p[1] <= zm : p[1] >= zm; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]; if (ins(p)) r.push(p); if (ins(p) !== ins(q)) { const t = (zm - p[1]) / (q[1] - p[1]); r.push([lerp(p[0], q[0], t), zm]); } }); return r; };
    const span = z => { const r = []; o.forEach((a, k) => { const b = o[(k + 1) % o.length]; if ((a[1] - z) * (b[1] - z) <= 0 && a[1] !== b[1]) r.push(lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]))); }); return r; }, X1 = z => Math.max(...span(z)) - .004, X0 = z => Math.min(...span(z)) + .004;
    const near = (q, z, e) => q.flatMap((p, i) => { const r = q[(i + 1) % q.length]; if (p[1] !== z || r[1] !== z) return [p]; const d = Math.sign(r[0] - p[0]) * .012; return [p, [p[0] + d, z + e], [r[0] - d, z + e]]; }); // extra points on the wing-root edge, so its lift starts right beside the corners (e keeps them off the exact line, or the cap would drop them)
    const low = clipZ(o, zMax, true), poly = near([inner[0], inner[1], ...low, inner[3]].map((p, i) => p[1] === zs ? [i === 1 ? p[0] + (inner[0][0] - p[0]) * .004 / (zs - inner[0][1]) : p[0], zs - .004] : p), zMax, -.0006) /* the step beside the seam lies clear of the outer door */, y0 = Math.min(...levelRange(ctx.shared.rawBody, poly, 1));
    both('gearMain', VIEW.down, VIEW.down, poly, { depth: .447 - y0, mid: 1, lip: q => q[0] < -11.88 ? lerp(.028, .044, G.smoothstep(1.27, 1.36, Math.abs(q[1]))) : .044, seal: q => { const z = Math.abs(q[1]); return .0265 - (q[0] < -11.8 ? AFT_FIN(z) : .004 * (1 - G.smoothstep(1.56, 1.60, z)) + .0095 * G.smoothstep(1.63, 1.67, z) * (1 - G.smoothstep(1.71, 1.84, z)) + .0035 * G.smoothstep(1.72, 1.80, z) * (1 - G.smoothstep(1.83, 1.875, z)) + .009 * G.smoothstep(1.90, 1.97, z)); }, /* lower wherever the back of the door lies lower along the view, or the bay shows between door and fin */ ends: q => { const z = Math.abs(q[1]); return z < 1.26 && q[0] < -11.9 ? .003 : z > 1.30 && z < 1.63 && q[0] > -11.5 ? .008 : z > 1.78 && z < 1.87 && q[0] > -11.5 ? .015 : .012; } /* short beside the trunnion of the leg; a little shorter where the front edge runs down the steep flank. The deeper lip lets the fin pass behind the doors on the steep flank, where they are thick along the view */, under: p => Math.abs(p[2]) < 1.25 ? lerp(.100, WHEEL, G.smoothstep(11.75, 11.88, -p[0])) : p[0] < -11.85 && Math.abs(p[2]) < 1.72 ? lerp(WHEEL, .045, G.smoothstep(1.55, 1.70, Math.abs(p[2]))) : wing ? .045 * (1 - G.smoothstep(zMax - .12, zMax - .04, Math.abs(p[2]))) : .045, rim: wing && { x0: X0(zMax), x1: X1(zMax), strip: p => Math.abs(p[2]) > zMax - .003, on: p => Math.abs(p[2]) > zMax + .002 && p[1] < .20 && xIn(p) }, notch: wing ? p => Math.abs(p[2]) > zMax - .002 && p[1] < .20 && p[0] < X1(zMax) && p[0] > X0(zMax) && RIM(p[0]) : null }); const seam = (q, d) => q.map(p => p[1] === zs ? [p[0], zs + d] : p); Object.assign(D.gearMain, { inner: seam(inner, .0025), outer: seam(wing ? o : low, -.0025), wing }); // 5 mm seam between the two doors
    if (wing) { const z0 = zW + .010, hi = near(clipZ(o, z0, false), z0, .0006); D.gearMain.wingBay = bay(W, VIEW.down, hi, { depth: .29, seal: q => .0220 - .006 * clamp((2.09 - Math.abs(q[1])) / .04), ends: .012, near: p => p[1] < .35, rim: { x0: X0(z0), x1: X1(z0), strip: p => p[2] < z0 + .003, on: p => p[2] < z0 - .002 && p[1] < .20 && p[0] < -10.8 && p[0] > -12.9 }, notch: p => p[2] < z0 + .002 && p[1] < .20 && p[0] < X1(z0) && p[0] > X0(z0) && RIM(p[0]) }); D.gearMain.wingPoly = hi; }
  });
}
function levelRange(body, poly, side = 0) { // skin heights (y) along the outline
  const L = levelOf({ tris: () => body.tris().filter(t => body.faceN(t)[1] < -1e-9 && (!side || body.V[t.v[0]][2] * side > .3)), V: body.V }, VIEW.down), out = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; for (let k = 0; k < 6; k++) out.push(-L([lerp(a[0], b[0], k / 6), lerp(a[1], b[1], k / 6)])); }); return out;
}

// ---------------------------------------------------------------- fittings
function noseBayFit(c, L) { // frames, pipes, boxes on the walls of the nose gear bay
  const m = new Mesh3('nose-gear-bay-fittings'), yc = c.floor, wz = x => noseZ(x) + NOSE_UNDER, dz = (p, i = 2) => p.map((v, k) => k === i ? Math.sign(v) * (Math.abs(v) + wz(p[0]) - .310) : v); /* dz: laid out for a wall at 0.310, moved with the wall */
  for (const x of [-4.78, -5.05, -5.32, -5.60, -5.98]) for (const s of [-1, 1]) m.merge(sweepRect([[x, yc - .30, s * (wz(x) + .004)], [x, yc - .06, s * wz(x)], [x, yc - .012, s * (wz(x) - .042)], [x, yc - .010, s * .145]], [1, 0, 0], .022, .030, { slot: 'bay' }));
  for (const x of [-4.95, -5.60, -5.98]) m.merge(block([x, yc - .008, 0], [.024, .024, .30], { slot: 'bay' }));
  for (const s of [-1, 1]) { m.merge(block([L.pivot[0], L.pivot[1] + .055, s * (wz(L.pivot[0]) - .010)], [.16, .15, .032], { slot: 'gearWhite', r: .03 })); /* trunnion plate: kept inside the sloping keel flank, which it used to pierce */ for (const [dx, dy] of [[-.06, -.05], [.06, -.05], [-.06, .05], [.06, .05]]) m.merge(bolt([L.pivot[0] + dx, L.pivot[1] + .055 + dy, s * (wz(L.pivot[0]) - .025)], [0, 0, -s], .009, .006)); }
  m.merge(pipe([[-4.70, yc - .10, .235], [-5.0, yc - .12, .262], [-5.6, yc - .10, .258], [-6.02, yc - .13, .225]].map(p => dz(p)), .011, { slot: 'metalBare', clips: [.25, .5, .75] })); m.merge(pipe([[-4.70, yc - .15, .240], [-5.1, yc - .165, .264], [-5.55, yc - .15, .262], [-6.02, yc - .18, .230]].map(p => dz(p)), .007, { clips: [.3, .6, .8] }));
  m.merge(pipe([[-4.72, yc - .09, -.235], [-5.05, yc - .11, -.262], [-5.55, yc - .09, -.258], [-6.02, yc - .11, -.20]].map(p => dz(p)), .009, { clips: [.25, .5, .75] })); m.merge(pipe([[-4.72, yc - .20, -.245], [-5.2, yc - .19, -.268], [-5.7, yc - .21, -.262]].map(p => dz(p)), .006, { slot: 'brass', clips: [.4, .7] }));
  m.merge(block([-5.20, yc - .045, .215], [.20, .07, .07], { slot: 'metalDark' })); m.merge(block([-5.46, yc - .040, -.215], [.14, .06, .08], { slot: 'gearWhite' })); m.merge(block([-6.06, yc - .14, 0], [.05, .14, .16], { slot: 'metalDark' }));
  return m;
}
// True where a part of the main gear bay keeps `gap` from the wheel, the leg and its actuator over the whole travel of the gear.
function gearPath(L) {
  const T = linspace(0, L.angle, 30).map(a => [Math.cos(a), Math.sin(a)]), [px, py, pz] = L.pivot, A = L.axle, fy = A[1] - py, fz = A[2] - .215 - pz, fl = Math.hypot(fy, fz);
  return (p, gap = .014) => {
    if (p[0] > -11.46 && p[0] < -11.30 && p[2] > 1.08 && p[2] < 1.42) return false; // actuator
    const R0 = Math.hypot(p[1] - py, p[2] - pz), dx = p[0] - px; if (R0 < .085 + gap && dx > -.26 && dx < .56) return false; // trunnion
    for (const [c, s] of T) { const y = p[1] - py, z = p[2] - pz, qy = py + y * c - z * s, qz = pz + y * s + z * c; // back into the frame of the lowered gear: the leg turns outboard and up
      if (Math.abs(qz - A[2]) < L.W / 2 + gap && Math.hypot(p[0] - A[0], qy - A[1]) < L.R + gap) return false;
      const ly = qy - py, lz = qz - pz, al = clamp((ly * fy + lz * fz) / fl, 0, fl), off = Math.hypot(ly - fy / fl * al, lz - fz / fl * al); // strut with its torque links behind, front brace, axle end
      if (off < .10 + gap && ((dx > -.34 && dx < .11) || (dx > .1 && dx < .52 && al < .36))) return false; }
    return true;
  };
}
// Structure on the walls and the roof of a bay: frames standing on the walls, stringers between them, beams under the roof. Every piece is cut back to the part that stays clear of the gear.
function wellStructure(m, foot, yr, ok, { pitch = .125, low = .045, levels = [.13, .27, .41], beams = [], skip = () => false } = {}) {
  const bar = (P, side, w, h) => { const T = norm3(sub3(P[1], P[0])), S = norm3(mad3(side, T, -dot3(side, T))), Q = cross3(T, S); m.merge(G.loftRings(P.map(p => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => mad3(mad3(p, S, x * w / 2), Q, y * h / 2))), { slot: 'bay', angle: 30 })); }; // plain square section: 12 triangles, there are many of them
  const run = (P, n = 24) => { const S = []; for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < n; k++) S.push(G.lerp3(P[i], P[i + 1], k / n)); S.push(P.at(-1)); let a = -1, best = null; S.forEach((p, i) => { const f = ok(p); if (f && a < 0) a = i; if ((!f || i === S.length - 1) && a >= 0) { const b = f ? i : i - 1; if (!best || b - a > best[1] - best[0]) best = [a, b]; a = -1; } }); return best && G.len3(sub3(S[best[1]], S[best[0]])) > .07 ? [S[best[0]], S[best[1]]] : null; };
  const C = [], N = foot.length, area = foot.reduce((s, p, i) => { const q = foot[(i + 1) % N]; return s + p[0] * q[2] - q[0] * p[2]; }, 0), sg = Math.sign(area); // corners of the outline
  foot.forEach((p, i) => { let a = null, b = null; for (let k = 1; k < N && !a; k++) { const q = foot[(i + N - k) % N]; if (Math.hypot(q[0] - p[0], q[2] - p[2]) > .012) a = q; } for (let k = 1; k < N && !b; k++) { const q = foot[(i + k) % N]; if (Math.hypot(q[0] - p[0], q[2] - p[2]) > .012) b = q; } const t = Math.atan2(p[2] - a[2], p[0] - a[0]), u = Math.atan2(b[2] - p[2], b[0] - p[0]); if (Math.abs(Math.sin((u - t) / 2)) > .09 && !(C.length && Math.hypot(C.at(-1).p[0] - p[0], C.at(-1).p[2] - p[2]) < .03)) C.push({ p, i }); });
  const walls = []; C.forEach((A, k) => { const B = C[(k + 1) % C.length], l = Math.hypot(B.p[0] - A.p[0], B.p[2] - A.p[2]); if (l > .10) { const t = [(B.p[0] - A.p[0]) / l, 0, (B.p[2] - A.p[2]) / l]; walls.push({ A: A.p, B: B.p, l, t, n: [-t[2] * sg, 0, t[0] * sg] }); } });
  const on = (w, s, y, d) => [lerp(w.A[0], w.B[0], s) + w.n[0] * d, y, lerp(w.A[2], w.B[2], s) + w.n[2] * d];
  // Backs sit 1.5 and 2.2 mm inside the wall: not deeper, the wing bay has its own wall 3 mm behind this one. Stringers end short of the corners and step a little from wall to wall, so that no two share a face.
  for (const [wi, w] of walls.entries()) { if (skip(w)) continue; const en = Math.min(.3, .022 / w.l), out = Math.abs(w.n[2]) > .9 && w.A[2] > 1.9 ? .0018 : 0, n = Math.max(1, Math.round(w.l / pitch)), yf = s => lerp(w.A[1], w.B[1], s) + low;
    for (let i = 0; i < n; i++) { const s = (i + .5) / n, big = i % 2 === 0, d = (big ? .0178 : .0098) + out, r = run([on(w, s, yf(s), d), on(w, s, yr + .004, d)]); if (r) bar(r, w.t, big ? .026 : .016, big ? .040 : .024); }
    for (const h of levels) { if (yr - h < Math.max(yf(0), yf(1)) + .03) continue; const y = yr - h + (wi % 3 - 1) * .005, r = run([on(w, en, y, .0065 + out), on(w, 1 - en, y, .0065 + out)]); if (r) bar(r, [0, 1, 0], .018, .016); } }
  for (const [P, wd, dp] of beams) { const r = run(P.map(p => [p[0], yr - dp / 2 + .004, p[1]])); if (r) bar(r, norm3(cross3(sub3(r[1], r[0]), [0, 1, 0])), wd, dp); }
  return { walls, on, run };
}
function gearBayFit(c, L) { // keeps clear of the stowed wheel (disc of radius R around L.stow)
  const m = new Mesh3('right-main-gear-bay-fittings'), y1 = c.floor, zi = c.inner[0][1] - .098, dz = zi - 1.075, f = -11.20, a = -12.16, ok = gearPath(L);
  const W = wellStructure(m, c.foot, y1, ok, { beams: [...[-11.13, -11.24, -11.36, -11.52, -11.68, -11.84, -12.0, -12.16, -12.3].map((x, i) => [[[x, zi + .03], [x, 1.95]], i % 2 ? .018 : .028, i % 2 ? .020 : .034]), ...[1.17, 1.36, 1.55, 1.74, 1.90].map(z => [[[-11.12, z], [-12.4, z]], .014, .014])] });
  if (c.wingBay) wellStructure(m, c.wingBay.foot, c.wingBay.floor, ok, { levels: [.09], low: .03, skip: w => Math.abs(w.n[2]) > .9 && w.A[2] < 2.2, beams: [-11.42, -11.58, -11.74, -11.90, -12.06].map((x, i) => [[[x, 2.09], [x, 2.52]], i % 2 ? .016 : .024, i % 2 ? .018 : .028]) });
  { // lines and units on the forward and aft walls: they follow the wall in front of the frames
    const by = (d, k = 0) => W.walls.filter(w => w.n[0] * d > .6).sort((p, q) => q.l - p.l)[k], line = (w, y, d, r, slot) => { if (!w) return; const q = W.run([W.on(w, .06, y1 - y, d), W.on(w, .94, y1 - y, d)]); if (!q) return; m.merge(G.tube([q[0], add3(G.lerp3(...q, .35), [0, -.008, 0]), add3(G.lerp3(...q, .7), [0, .006, 0]), q[1]], r, { segs: r < .0085 ? 5 : 6, slot, smoothPath: 6 })); for (const t of [.04, .55]) m.merge(ring(G.lerp3(...q, t), sub3(q[1], q[0]), r * 1.6, .016, { slot: 'metalBare', segs: 6, ch: .002 })); };
    for (const [w, k] of [[by(-1), 0], [by(1), 1], [by(1, 1), 2]]) { line(w, .19 + k * .012, .052, .009, k ? 'hose' : 'metalBare'); line(w, .225, .050, .006, k ? 'metalBare' : 'hose'); line(w, .34, .050, .007, k ? 'brass' : 'hose'); }
    for (const [w, y, r, sl] of [[by(-1), .078, .026, 'gearWhite'], [by(1), .085, .023, 'metalDark']]) { if (!w) continue; const q = W.run([W.on(w, .1, y1 - y, r + .034), W.on(w, .9, y1 - y, r + .034)]); if (!q) continue; const l = G.len3(sub3(q[1], q[0])), k = Math.min(1, .30 / l), p0 = G.lerp3(...q, .5 - k / 2), p1 = G.lerp3(...q, .5 + k / 2), h = l * k; // small hydraulic cylinder with its straps
      m.merge(lathe(p0, p1, [[r * .55, 0], [r, .012], [r, h * .82], [r * .6, h * .86], [r * .6, h]], { segs: 14, slot: sl })); for (const t of [.2, .66]) m.merge(ring(G.lerp3(p0, p1, t), sub3(p1, p0), r + .003, .014, { slot: 'metalBare', segs: 8 })); }
  }
  for (const [x, r, up] of [[L.pivot[0] + .505, .056, .002], [L.pivot[0] - .215, .048, .006]]) m.merge(slab(K.capsule(.16, r, .040, 6), [x, L.pivot[1] + up, L.pivot[2]], [0, .85, -.52], [0, .52, .85], .036, { slot: 'gearWhite', bevel: .004 })); // trunnion bearings (the aft one is smaller: it came out through the belly skin beside the door)
  m.merge(pipe([[f + .02, y1 - .20, 1.12], [-11.5, y1 - .10, 1.105], [-11.9, y1 - .11, 1.11], [a + .10, y1 - .24, 1.12]].map(p => [p[0], p[1], p[2] + dz]), .012, { slot: 'metalBare', clips: [.3, .6] })); m.merge(pipe([[f + .02, y1 - .27, 1.115], [-11.55, y1 - .17, 1.098], [-11.95, y1 - .20, 1.10], [a + .14, y1 - .34, 1.115]].map(p => [p[0], p[1], p[2] + dz]), .008, { clips: [.3, .6] })); m.merge(pipe([[f + .02, y1 - .34, 1.11], [-11.5, y1 - .26, 1.094], [-11.8, y1 - .30, 1.096]].map(p => [p[0], p[1], p[2] + dz]), .008, { slot: 'brass', clips: [.4, .8] }));
  m.merge(pipe([[-11.22, y1 - .06, 1.30], [-11.23, y1 - .035, 1.55], [-11.21, y1 - .05, 1.85]], .010, { slot: 'metalBare', clips: [.35, .7] })); m.merge(pipe([[-12.38, y1 - .05, 1.62], [-12.40, y1 - .04, 1.78], [-12.39, y1 - .07, 1.93]], .009, { clips: [.5] }));
  m.merge(block([-11.24, y1 - .20, 1.80], [.07, .16, .16], { slot: 'gearWhite' })); m.merge(block([-12.40, y1 - .24, 1.74], [.07, .14, .14], { slot: 'metalDark' })); m.merge(block([-11.30, y1 - .66, zi + .025], [.12, .12, .05], { slot: 'metalDark' })); return m;
}
function mainBayFit(c, S) { // frames, launch rails, plumbing of the right ventral bay
  const m = new Mesh3('right-main-bay-fittings'), y = c.floor, z0 = S.k, z1 = 1.10, xs = linspace(-6.86, -10.44, 9);
  xs.forEach((x, i) => m.merge(sweepRect([[x, y - .33, z1 - .008], [x, y - .06, z1 - .008], [x, y - .012, z1 - .060], [x, y - .012, z0 + .060], [x, y - .06, z0 + .008], [x, y - .36, z0 + .008]], [1, 0, 0], i % 3 ? .020 : .034, .030, { slot: 'bay' })));
  for (let i = 0; i + 1 < xs.length; i++) { const x = (xs[i] + xs[i + 1]) / 2; m.merge(sweepRect([[x, y - .30, z1 - .002], [x, y - .08, z1 - .002]], [1, 0, 0], .016, .018, { slot: 'bay' })); m.merge(sweepRect([[x, y - .34, z0 + .002], [x, y - .08, z0 + .002]], [1, 0, 0], .016, .018, { slot: 'bay' })); }
  m.merge(sweepRect([[-6.70, y - .20, z1 - .006], [-10.56, y - .20, z1 - .006]], [0, 1, 0], .024, .026, { slot: 'bay' }));
  const line = (r, z, dy, slot, ph, n = 9) => m.merge(pipe(linspace(-6.72, -10.50, n).map((x, i) => [x, y - dy - .010 * Math.sin(i * 2.1 + ph), z + .014 * Math.sin(i * 1.7 + ph)]), r, { slot, n: 14, clips: [.12, .5, .88] }));
  line(.013, .165, .052, 'metalBare', 0); line(.009, .105, .058, 'hose', 1); line(.008, 1.010, .056, 'brass', 2); line(.015, .960, .062, 'metalBare', 3); line(.014, 1.058, .150, 'gearWhite', 1.5); line(.011, .072, .170, 'gearWhite', .5);
  m.merge(mainBayStructure(y, z0, z1, xs, MISSILES(0).map(p => [p[2], p[0] - .75, p[0] - 3.05]))); // frames, racks, boxes, bundles, pipes and door drives after photo a11
  // V-shaped ends: forward bulkhead boxes and the aft chevron bulkhead with inspection covers
  m.merge(block([-6.64, y - .20, .74], [.05, .16, .22], { slot: 'gearWhite' })); m.merge(block([-6.60, y - .22, .28], [.05, .12, .16], { slot: 'metalDark' })); for (const [x, z] of [[-10.72, .46], [-10.80, .62], [-10.70, .78]]) m.merge(ring([x, y - .004, z], [0, 1, 0], .040, .020, { slot: 'metalDark', segs: 20 }));
  for (const p of m.V) p[1] -= SAG(p[0]) * clamp((p[1] - y + .36) / .30); // everything on the roof follows its lower front part
  return m;
}
const MISSILES = y => [[.225, -6.80], [.565, -6.98], [.905, -6.80]].map(([q, x]) => [x, y, q]);
function missile({ nose, L, r, ogive = .16, fins, slot = 'missile' }) { // body along -X from the nose point; fins = [{x, root, tip, sweep, span, t}]
  const m = new Mesh3('missile'), P = [[0, 0]]; for (const t of [.06, .14, .26, .42, .62, .82, 1]) P.push([r * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) ** 1.15, ogive * L * t]);
  P.push([r, L * .30], [r + .0015, L * .30 + .002], [r + .0015, L * .30 + .012], [r, L * .30 + .014], [r, L * .60], [r + .0015, L * .60 + .002], [r + .0015, L * .60 + .010], [r, L * .60 + .012], [r, L - .03], [r * .93, L], [r * .62, L], [r * .5, L - .03], [0, L - .03]);
  m.merge(lathe(nose, add3(nose, [-1, 0, 0]), P, { segs: 26, slot: i => i > 18 ? 'metalDark' : slot, angle: 24 }));
  for (const f of fins) for (let k = 0; k < 4; k++) { const a = (45 + 90 * k) * DEG, e = [0, Math.sin(a), Math.cos(a)], p = add3(nose, [-f.x, 0, 0]), s0 = r - .006; m.merge(G.extrude([[0, s0], [-f.root, s0], [-(f.sweep + f.tip), f.span], [-f.sweep, f.span]], { view: VIEW.right, from: -f.t / 2, to: f.t / 2, bevel: f.t * .3, slot }).map(([x, y, z]) => [p[0] + x, p[1] + e[1] * y - e[2] * z, p[2] + e[2] * y + e[1] * z])); }
  return m;
}
const rail = (x0, x1, y0, y1, z, w) => { const m = new Mesh3('rail'), c = (y0 + y1) / 2, h = Math.abs(y1 - y0); m.merge(block([(x0 + x1) / 2, c, z], [Math.abs(x1 - x0), h, w], { slot: 'metalDark', r: .012 })); for (const t of [.16, .42, .72]) { const x = lerp(x0, x1, t); m.merge(G.box([x, c - Math.sign(y0 - y1) * .004, z], [.12, h * .7, w + .030], { slot: 'gearWhite', bevel: .004 })); for (const s of [-1, 1]) m.merge(bolt([x, c, z + s * (w / 2 + .015)], [0, 0, s], .010, .006)); } return m; };

// ---------------------------------------------------------------- build
export function build(ctx) {
  const root = [], gearDoors = [], main = [], side = [], GL = ctx.shared.gearLayout, add = (o, label, info, ex) => { root.push(tag(o, label, info, ex)); return o; };
  const pair = (mesh, fn) => { for (const s of [1, -1]) fn(s > 0 ? mesh : mesh.mirrorZ(), s, s > 0 ? 'right' : 'left', s > 0 ? p => p : mz); };

  if (D.nose) guard(ctx, 'nose gear doors', () => {
    const c = D.nose, V = c.view, L = levelOf(c.patch, V), t = .016, h = c.half, m = door(c, h, { name: 'nose-gear-door', step: .10, gap: .005, t, h: .012, lv: L, cutBack: (a, b) => Math.abs(a[0] - b[0]) < .5 && Math.max(a[1], b[1]) > .15 ? 1 : 0, ribs: [-5.02, -5.42, -5.80].map(x => [[x, .06], [x, noseZ(x) - .045]]) });
    for (const x of [-4.94, -5.17, -5.985]) m.merge(arm(V, L, [x, noseZ(x) - .030], [x, noseZ(x) - .125], t));
    const aN = 46 * DEG, /* the chord of the V-shaped skin ends 6 to 8 degrees inside the vertical, as in a08 and b05 */ [P0, P1] = hingeLine(V, L, x => [x, noseZ(x)], h[2][0], h[3][0], linspace(h[2][0], h[3][0], 16), [0, -1]), F = p3(V, [-5.0, .01], L([-5.0, .01]));
    const seam = new Mesh3('seam'), xe = c.poly.find(p => p[1] === 0)[0], sx = [h[0][0] - .018, ...linspace(h[0][0] - .045, xe + .045, 14), xe + .020]; for (const [z, w, d0, d1] of [[-.0005, .027, .0030, .0065], [-.0190, .010, -.0030, .0065]]) seam.merge(sweepRect((d0 < 0 ? sx.slice(1, -1) : sx).map(x => p3(V, [x, z], L([x, z]) - t - (d0 + d1) / 2)), V.b, w, d1 - d0, { slot: 'rubber', c: .1 })); // rubber flap on the left door, behind the gap along the centre line
    pair(m, (q, s, nm, f) => { if (s < 0) q.merge(seam); const d = hinged(ctx, q, f(P0), f(P1), f(F), V.out, aN, `${nm}-nose-gear-door`, 'Nose gear door', 'One of two doors that close over the retracted nose wheel.', [0, -.6, s * .5]); root.push(d.o); gearDoors.push(d.set); });
    add(noseBayFit(c, GL.nose).toObject(ctx, { name: 'nose-gear-bay-fittings' }), 'Nose gear bay', 'White-painted bay with frames, pipes and wiring for the nose gear.', [0, 0, 0]);
  });

  if (D.gearMain) guard(ctx, 'main gear doors', () => {
    const c = D.gearMain, V = c.view, Lb = levelOf(c.patch, V), wing = ctx.shared.wing, t = .020, zb = Math.max(...c.poly.map(p => p[1])), zo = Math.max(...c.outer.map(p => p[1]));
    const wl = q => { const z = Math.max(q[1], 2.045); return -wing.surf(clamp(wing.sAt(q[0], z)), z).l[1]; };
    const bump = q => .050 * Math.exp(-(((q[0] + 11.86) / .27) ** 2 + ((q[1] - (c.wing ? 2.08 : 1.80)) / (c.wing ? .22 : .10)) ** 2)); // blister over the wheel, photo a06
    const lev = q => (c.wing && q[1] > zb - .004 ? lerp(Lb([q[0], zb - .004]), wl(q), G.smoothstep(zb - .004, 2.075, q[1])) : Lb(q)) + bump(q);
    // the outer door is laid over body and wing as one sheet
    const xs = linspace(-11.12, -12.54, 36), zs = linspace(1.57, zo + .03, c.wing ? 28 : 14), sheet = new Mesh3('door-sheet'), id = xs.map(x => zs.map(z => sheet.v(p3(V, [x, z], lev([x, z])))));
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) sheet.quad(id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1], 'skin'); if (dot3(sheet.faceN(sheet.T[0]), V.out) < 0) sheet.flip(); sheet.smooth(40);
    const edgeX = z => { const r = []; c.outer.forEach((a, i) => { const b = c.outer[(i + 1) % c.outer.length]; if ((a[1] - z) * (b[1] - z) <= 0 && a[1] !== b[1]) r.push(lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]))); }); return [Math.max(...r), Math.min(...r)]; };
    const mo = door({ patch: sheet, view: V }, c.outer, { name: 'main-gear-outer-door', step: .11, t, h: .016, lv: lev, cutBack: (a, b) => Math.abs(a[0] - b[0]) < .5 ? .8 : 0, ribs: (c.wing ? [1.80, 2.30] : [1.80]).map(z => { const [a, b] = edgeX(z); return [[a - .07, z], [b + .07, z]]; }) });
    for (const x of [-11.58, -11.98]) mo.merge(arm(V, lev, [x, zo - .034], [x, zo - .21], t));
    const aO = (c.wing ? 74 : 118) * DEG, /* photo a08: lower edge at |z| = 2.75 */ [P0, P1] = hingeLine(V, lev, x => [x, zo], -11.45, -12.03, linspace(-11.42, -12.06, 8), [0, -1]), F = p3(V, [-11.8, 1.65], lev([-11.8, 1.65]));
    pair(mo, (q, s, nm, f) => { const d = hinged(ctx, q, f(P0), f(P1), f(F), V.out, aO, `${nm}-main-gear-outer-door`, 'Main gear outer door', 'Sawtooth-edged door that hangs below the wing root when the gear is down.', [0, -.4, s * 1.2]); root.push(d.o); gearDoors.push(d.set); });
    const mi = door(c, c.inner, { name: 'main-gear-inner-door', step: .10, t, h: .016, lv: Lb, rim: 1.30, cutBack: (a, b) => Math.abs(a[0] - b[0]) < .5 ? .7 : 0, ribs: [[[-11.56, 1.32], [-11.62, 1.55]], [[-11.86, 1.32], [-11.92, 1.55]]] }), za = c.inner[0][1] + .030; seamFlap(mi, V, Lb, t, () => 1.61, c.inner[1][0] - .030, c.inner[2][0] + .034, -1); /* on the inner door, because the outer one drops away first */ for (const x of [-11.24, -11.46, -11.68]) { const a = p3(V, [x, za], Lb([x, za]) - t - .010); mi.merge(ring(a, [1, 0, 0], .011, .060, { slot: 'metalBare', segs: 12 })); mi.merge(block(add3(a, [0, -.006, .016]), [.045, .012, .040], { slot: 'gearWhite' })); }
    { const a = c.inner[3], b = c.inner[2], l = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], path = linspace(.030, .165, 5).map(k => { const q = [a[0] + e[0] * k + e[1] * .023, a[1] + e[1] * k - e[0] * .023]; return p3(V, q, Lb(q) - t - .0013); }); mi.merge(sweepRect(path, add3(mul3(V.a, e[1]), mul3(V.b, -e[0])), .022, .0040, { slot: 'rubber', c: .1 })); } // strip along the aft edge: the fin of the bay is short there, beside the trunnion of the leg
    const [R0, R1] = hingeLine(V, Lb, x => [x, c.inner[0][1]], -11.20, -11.90, linspace(-11.18, -11.96, 8), [0, 1]), Fi = p3(V, [-11.8, 1.55], Lb([-11.8, 1.55]));
    pair(mi, (q, s, nm, f) => { const d = hinged(ctx, q, f(R0), f(R1), f(Fi), V.out, 111 * DEG, `${nm}-main-gear-inner-door`, 'Main gear inner door', 'Hangs beside the main leg and closes over it after retraction.', [0, -.7, s * .3]); root.push(d.o); gearDoors.push(k => d.set(clamp((k - .08) / .92))); }); // follows the outer door, whose edge has to drop away first
    pair(gearBayFit(c, GL.main), (q, s, nm) => add(q.toObject(ctx, { name: `${nm}-main-gear-bay-fittings` }), 'Main gear bay', 'White-painted bay in the lower corner of the fuselage; the wheel folds up into it.', [0, 0, 0]));
  });

  if (D.bayMain) guard(ctx, 'main weapon bay', () => {
    const c = D.bayMain, V = c.view, S = c.split, L = levelOf(c.patch, V), t = .020, P = c.poly, zO = P[2][1];
    const sm = .0025, outer = [[S.xf, S.z - sm], [P[2][0], zO], [P[3][0], zO], P[4], [S.xa, S.z - sm]], inner = [P[0], [S.xf, S.z + sm], [S.xa, S.z + sm], P[5]]; // seam of 5 mm between the halves
    const o = door(c, outer, { name: 'main-bay-outer-door', t, lv: L, ribs: crossRibs(-6.60, -10.70, S.z + .05, zO - .05, 9) }), i = door(c, inner, { name: 'main-bay-inner-door', t, h: .014, lv: L, ribs: crossRibs(-6.60, -10.70, S.k + .05, S.z - .05, 9) });
    for (const x of [-6.95, -7.9, -8.85, -9.85]) o.merge(arm(V, L, [x, zO - .032], [x, zO - .18], t));
    const hy = q => p3(V, q, L(q) - t - .010), [H0, H1] = hingeLine(V, L, x => [x, zO], -6.8, -10.4, linspace(P[2][0], P[3][0], 24), [0, -1]), J = q => p3(V, q, L(q) - t - .022), R0 = J([-6.8, S.z]), J1 = J([-10.4, S.z]), J0 = mad3(R0, V.out, -.024); // the skin climbs towards the front tips of the doors: the fold axis has to rise with it, or the tips cut into each other
    for (const [a, b] of [[J([S.xf - .06, S.z]), R0], [R0, J1], [J1, J([S.xa + .06, S.z])]]) o.merge(K.rod(a, b, .010, { slot: 'rubber', segs: 10 })); // sleeve behind the fold seam, keeps the white bay from shining through
   
    for (const x of [-6.75, -7.6, -8.6, -9.6, -10.5]) o.merge(rod(add3(J([x, S.z]), [.05, 0, 0]), add3(J([x, S.z]), [-.05, 0, 0]), .010, { slot: 'metalDark', segs: 10 }));
    pair(o, (q, s, nm, f) => { const a = hinged(ctx, q, f(H0), f(H1), f(hy([-8.5, .4])), V.out, 104 * DEG, `${nm}-main-bay-outer-door`, 'Main weapon bay door', 'Outer half of a folding door over the ventral weapon bay.', [0, -.7, s * .4]); root.push(a.o);
      const b = hinged(ctx, s > 0 ? i : i.mirrorZ(), f(J0), f(J1), f(J([-8.5, .1])), mul3(V.out, -1), 171 * DEG, `${nm}-main-bay-inner-door`, 'Main weapon bay door', 'Inner half of a folding door; it folds against the outer half.', [0, -.25, -s * .2]); b.o.position.set(...sub3(f(J0), f(H0))); a.o.add(b.o); main.push(k => { a.set(seq(k, 0, .9)); b.set(seq(k, .1, 1)); }); });
    pair(mainBayFit(c, S), (q, s, nm) => add(q.toObject(ctx, { name: `${nm}-main-bay-fittings` }), 'Main weapon bay', 'Ventral bay for air-to-air missiles or bombs, one bay each side of the keel.', [0, 0, 0]));
    const stores = new Mesh3('stores'), ym = c.floor - .238; for (const p of MISSILES(ym)) { stores.merge(missile({ nose: p, L: 3.66, r: .089, fins: [{ x: 1.72, root: .30, tip: .10, sweep: .17, span: .222, t: .012 }, { x: 3.34, root: .27, tip: .13, sweep: .13, span: .222, t: .012 }] })); stores.merge(rail(p[0] - .75, p[0] - 3.05, c.floor + .007, ym + .087, p[2], .062)); stores.merge(braces(p[0] - .75, p[0] - 3.05, c.floor, ym, p[2], .089, .062)); }
    pair(stores, (q, s, nm) => add(q.toObject(ctx, { name: `${nm}-main-bay-missiles` }), 'Medium-range missiles', 'Generic shapes in the size class of the AIM-120, three per bay.', [0, -1.3, s * .3]));
  });

  if (D.baySide) guard(ctx, 'side weapon bay', () => {
    const c = D.baySide, V = c.view, L = levelOf(c.patch, V), t = .018, p = c.poly, iF = p.findIndex(q => Math.abs(q[1] + .305) < .02), iA = p.findIndex((q, k) => k > iF && Math.abs(q[1] + .244) < .02), upP = [...p.slice(0, iF + 1), ...p.slice(iA)], loP = p.slice(iF, iA + 1), zf = -c.floor, zi = (x, y) => zf + LEAN(x, (y + .45) / .47);
    const yT = x => lerp(p[0][1], p.at(-1)[1], (x - p[0][0]) / (p.at(-1)[0] - p[0][0])), k0 = p[iF + 1], k1 = p[iF + 2], yB = x => lerp(k0[1], k1[1], (x - k0[0]) / (k1[0] - k0[0])), yS = x => lerp(p[iF][1], p[iA][1], (x - p[iF][0]) / (p[iA][0] - p[iF][0]));
    for (const q of [upP, loP]) for (let j = 0; j < q.length; j++) if (q[j] === p[iF] || q[j] === p[iA]) q[j] = [q[j][0], q[j][1] + (q === loP ? .0025 : -.0025)];
    const ends = (a, b) => Math.abs(a[0] - b[0]) < .5 ? 1 : 0, up = door(c, upP, { name: 'side-bay-upper-door', t, h: .014, lv: L, cutBack: ends, ribs: crossRibs(-7.15, -10.40, x => yS(x) + .05, x => yT(x) - .05, 7) }), lo = door(c, loP, { name: 'side-bay-lower-door', t, h: .014, lv: L, cutBack: ends, ribs: crossRibs(-7.15, -10.40, x => yB(x) + .05, x => yS(x) - .05, 7) });
    seamFlap(up, V, L, t, yS, p[iF][0] - .026, p[iA][0] + .026, 1); // nothing closed the gap between the two doors
    for (const [m, f, d] of [[up, yT, -1], [lo, yB, 1]]) { // deep cross frames and the pipe along the hinge side, photos a11 and c17 (sizes estimated)
      for (const x of [-7.50, -8.25, -9.05, -9.80]) m.merge(sweepRect(linspace(f(x) + d * .060, yS(x) - d * .080, 4).map(y => p3(V, [x, y], L([x, y]) - t - .013)), [1, 0, 0], .026, .032, { slot: 'bay', c: .16 }));
      const at = x => p3(V, [x, f(x) + d * .150], L([x, f(x) + d * .150]) - t - .034); m.merge(G.tube(linspace(-7.36, -10.16, 9).map(at), .0085, { segs: 8, slot: 'gearWhite' })); for (const x of [-7.50, -8.25, -9.05, -9.80]) m.merge(ring(at(x), [1, 0, 0], .0125, .034, { slot: 'metalBare', segs: 10 })); }
    const hq = (f, d, e) => hingeLine(V, L, x => [x, f(x)], -7.4, -10.2, linspace(e[0], e[1], 24), [0, Math.sign(d)]); for (const x of [-7.45, -8.7, -10.1]) { up.merge(arm(V, L, [x, yT(x) - .030], [x, yT(x) - .12], t)); lo.merge(arm(V, L, [x, yB(x) + .030], [x, yB(x) + .12], t)); }
    for (const [m, f, d, free, a, id, e] of [[up, yT, -.010, -.2, 104, 'upper', [p[0][0], p.at(-1)[0]]], [lo, yB, .010, -.33, 108, 'lower', [k0[0], k1[0]]]]) pair(m, (q, s, nm, fm) => { const [h0, h1] = hq(f, d, e), h = hinged(ctx, q, fm(h0), fm(h1), fm(p3(V, [-8.8, free], L([-8.8, free]))), [0, 0, s], a * DEG, `${nm}-side-bay-${id}-door`, 'Side weapon bay door', 'One of two doors on the intake side wall; each side bay holds one short-range missile.', [0, id === 'upper' ? .4 : -.4, s * .9]); root.push(h.o); side.push(k => h.set(id === 'lower' ? seq(k, 0, .66) : seq(k, .05, .72))); /* the lower door leads, so the edges of the seam never cross */ });
    const fit = new Mesh3('side-bay-fittings'); for (const x of linspace(-7.32, -10.30, 8)) fit.merge(sweepRect([[x, yT(x) + .026, zf + .40], [x, yT(x) + .024, zi(x, 0) + .06], [x, yT(x) - .035, zi(x, yT(x) - .035) + .012], [x, yB(x) + .06, zf + .012], [x, yB(x) + .022, zf + .050], [x, yB(x) + .016, zf + .085]], [1, 0, 0], .022, .024, { slot: 'bay' }));
    for (const [y, r, s] of [[-.05, .010, 'metalBare'], [-.10, .007, 'hose'], [-.44, .011, 'metalBare'], [-.49, .007, 'brass']]) fit.merge(pipe(linspace(-7.26, -10.36, 7).map((x, i) => [x, y + .008 * Math.sin(i * 2), zi(x, y) + .036]), r, { slot: s, n: 24, clips: [.15, .4, .65, .9] })); fit.merge(block([-7.60, -.338, zi(-7.60, -.338) + .018], [.20, .080, .05], { slot: 'gearWhite' })); /* below the missile, which it used to touch */ fit.merge(block([-10.05, -.36, zf + .040], [.16, .10, .07], { slot: 'metalDark' })); fit.merge(sideBayStructure(zi, yT, yB, linspace(-7.32, -10.30, 8)));
    pair(fit, (q, s, nm) => add(q.toObject(ctx, { name: `${nm}-side-bay-fittings` }), 'Side weapon bay', 'Shallow bay in the intake side wall for one short-range missile.', [0, 0, 0]));
    const ym = -.226, zm = zf + .184 /* 10 mm further out: the nose touched the first frame and the front fins the pipes */, st = missile({ nose: [-7.30, ym, zm], L: 3.02, r: .0635, ogive: .10, fins: [{ x: .42, root: .13, tip: .05, sweep: .07, span: .120, t: .008 }, { x: 2.80, root: .19, tip: .09, sweep: .09, span: .112 /* estimated: with .136 the rear fins stood in the closed lower door */, t: .008 }] }); st.merge(block([-8.94, ym, zm - .0635 - .030], [2.12, .070, .056], { slot: 'metalDark', r: .012 })); for (const x of [-8.15, -9.55]) { st.merge(block([x, ym, zm - .115], [.16, .050, .050], { slot: 'gearWhite' })); st.merge(rod([x, ym, zm - .13], [x, ym, zf + .030], .017, { slot: 'oleo', segs: 14 })); }
    pair(st, (q, s, nm) => { const o = add(q.toObject(ctx, { name: `${nm}-side-bay-missile` }), 'Short-range missile', 'Generic shape in the size class of the AIM-9, carried on a launcher that swings out.', [0, 0, s * 1.2]); side.push(k => { o.position.z = s * .13 * seq(k, .7, 1); }); });
  });

  if (main.length) { ctx.joints.bayMain = { label: 'Main weapon bays', signed: false, default: 0, set: t => main.forEach(f => f(t)) }; ctx.joints.bayMain.set(0); }
  if (side.length) { ctx.joints.baySide = { label: 'Side weapon bays', signed: false, default: 0, set: t => side.forEach(f => f(t)) }; ctx.joints.baySide.set(0); }
  return { root, gearDoors };
}
