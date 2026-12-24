// Small helpers shared by the cockpit modules. Aircraft coordinates throughout (metres, +X forward, +Y up, +Z right).
import * as THREE from 'three';
import * as G from '../lib/geo.js';

// Local drawing frame: u right, v up, n = u x v points at the viewer of the part.
export function frame(O, u, v) {
  const n = G.cross3(u, v), view = G.makeView(u, v, 1);
  return { O, u, v, n, view, at: (a, b, h = 0) => G.add3(O, G.add3(G.add3(G.mul3(u, a), G.mul3(v, b)), G.mul3(n, h))) };
}
export const move = (m, d) => m.map(p => G.add3(p, d), n => n);
// Bevelled prism drawn in a frame, between two heights along its normal.
export const ext = (F, poly, h0, h1, o = {}) => move(G.extrude(poly, { view: F.view, from: h0, to: h1, bevel: .001, slot: 'cockpitDark', ...o }), F.O);
// Bevelled plate with a real recess in its front face.
export function tray(F, outer, inner, h0, h1, depth, { slot = 'cockpitDark', floor = 'cockpitDark', bevel = .0015 } = {}) {
  const m = G.extrude(outer, { view: F.view, from: h0, to: h1, bevel, slot });
  m.recess(F.view, inner, { near: p => G.dot3(p, F.n) > h1 - 1e-4, depth, bevel: .0008, maxShare: 0, slots: { bevel: slot, wall: slot, floor } });
  return move(m, F.O);
}
export function rrect(w, h, r = .004, seg = 3, cx = 0, cy = 0) {
  const out = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= seg; i++) { const a = (a0 + 90 * i / seg) * G.DEG; out.push([cx + sx * (w / 2 - r) + Math.cos(a) * r, cy + sy * (h / 2 - r) + Math.sin(a) * r]); }
  return out;
}
export const rect = (w, h, cx = 0, cy = 0) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
// Turned part standing on a frame. profile [[r, height]...]
export const turned = (F, a, b, profile, o = {}) => G.revolve(profile, { axis: 'z', segs: 14, slot: 'cockpitPanel', deform: p => F.at(a + p[0], b + p[1], p[2]), ...o });
// Closed picture-frame ring from two polygons with the same point count.
export function ringPrism(F, outer, inner, h0, h1, { bevel = .0012, slot = 'metalDark', name = 'ring' } = {}) {
  if (G.polyArea(outer) < 0) { outer = outer.slice().reverse(); inner = inner.slice().reverse(); }
  const b = bevel, o1 = G.offsetPoly(outer, -b), i1 = G.offsetPoly(inner, b), m = new G.Mesh3(name);
  const rows = [[o1, h1], [outer, h1 - b], [outer, h0 + b], [o1, h0], [i1, h0], [inner, h0 + b], [inner, h1 - b], [i1, h1]].map(([p, h]) => p.map(q => m.v(F.at(q[0], q[1], h))));
  rows.forEach((A, r) => { const B = rows[(r + 1) % rows.length]; A.forEach((_, i) => { const j = (i + 1) % A.length; m.quad(A[j], A[i], B[i], B[j], slot); }); });
  return m.orient().smooth(30);
}
// Loft of closed rings whose end sections may be concave (hoods, shells): ends are triangulated in `view`.
export function shellLoft(rings, view, { slot = 'cockpitDark', angle = 40, name = 'shell' } = {}) {
  const m = new G.Mesh3(name), id = rings.map(r => r.map(p => m.v(p))), n = rings[0].length;
  for (let i = 0; i + 1 < id.length; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; m.quad(id[i][j], id[i + 1][j], id[i + 1][k], id[i][k], slot); }
  m.cap(id[0], view, slot); m.cap(id.at(-1), view, slot, { flip: true });
  return m.orient().smooth(angle);
}
export function put(ctx, group, m, { name, label, info, explode, pivot } = {}) {
  if (m.tris().some(t => !t.n)) m.smooth(30); fixNormals(m); const o = m.toObject(ctx, { name, label, pivot }); if (info) o.userData.info = info; if (explode) o.userData.explode = explode; group.add(o); return o;
}
// Smooth 2D outline through control points (centripetal Catmull-Rom).
export const curve2 = (pts, n, closed = true) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), closed, 'centripetal'), q = c.getPoints(n).map(v => [v.x, v.y]); if (closed) q.pop(); return q; };
// Upholstered cushion lying on a frame: rounded plan, domed top, optional stitched channels across its length.
export function cushion(F, cx, cy, w, l, t, { channels = 0, slot = 'seatFabric', base = -.004, rows = 26, dome = .35 } = {}) {
  const rings = [], N = 24;
  for (let i = 0; i <= rows; i++) {
    const q = -Math.cos(Math.PI * i / rows), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(q), 6)), 1 / 6), b = cy + q * l / 2, ch = channels ? 1 - .22 * Math.pow(Math.abs(Math.cos((q + 1) / 2 * Math.PI * channels)), 14) : 1;
    if (i === 0 || i === rows) { rings.push([F.at(cx, b, base + t * .3)]); continue; }
    rings.push(Array.from({ length: N }, (_, k) => { const a = G.TAU * k / N, c = Math.cos(a), s = Math.sin(a), sx = Math.sign(c) * Math.pow(Math.abs(c), .35), sy = Math.sign(s) * Math.pow(Math.abs(s), .6); const x = sx * w / 2 * (.8 + .2 * e), up = sy > 0; return F.at(cx + x, b, base + t * .3 + (up ? t * .7 * sy * e * ch * (1 - dome * sx * sx * .5) : t * .3 * sy * e)); }));
  }
  return G.loftRings(rings, { slot, angle: 60, name: 'cushion' });
}
// Flat strap that follows a 3D path; `side` is the direction of its width.
export function strap(path, width, side, { t = .0022, slot = 'webbing', n = 24 } = {}) {
  const c = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), false, 'centripetal'), P = c.getPoints(n).map(v => [v.x, v.y, v.z]);
  return G.loftRings(P.map((p, i) => { const T = G.norm3(G.sub3(P[Math.min(i + 1, n)], P[Math.max(i - 1, 0)])), s = G.norm3(G.mad3(side, T, -G.dot3(side, T))), u = G.cross3(T, s), k = (a, b) => G.mad3(G.mad3(p, s, a * width / 2), u, b * t / 2); return [k(-1, -1), k(1, -1), k(1, 1), k(-1, 1)]; }), { slot, angle: 30, name: 'strap' });
}
// Closed round bead through a loop of 3D points (loops that lie roughly flat).
export function bead(pts, r, { segs = 8, slot = 'rubber', name = 'bead' } = {}) {
  const m = new G.Mesh3(name), n = pts.length, id = pts.map((p, i) => { const T = G.norm3(G.sub3(pts[(i + 1) % n], pts[(i + n - 1) % n])), s = G.norm3(G.cross3(T, [0, 1, 0])), u = G.cross3(s, T); return Array.from({ length: segs }, (_, k) => { const a = G.TAU * k / segs; return m.v(G.mad3(G.mad3(p, s, Math.cos(a) * r), u, Math.sin(a) * r)); }); });
  for (let i = 0; i < n; i++) for (let k = 0; k < segs; k++) { const A = id[i], B = id[(i + 1) % n], q = (k + 1) % segs; m.quad(A[k], B[k], B[q], A[q], slot); }
  return m.orient().smooth(60);
}
// Give an open surface patch real thickness: bevelled rims on every boundary, offset back face. Returns per-vertex normals too.
export function thicken(m, t, { bevel = .0012, edge = 'metalDark', back = 'metalDark' } = {}) {
  const N = m.V.map(() => [0, 0, 0]), O = m.V.map(() => [0, 0, 0]), E = new Map(), face = m.tris().slice(), K = (a, b) => a + '|' + b;
  for (const T of face) for (let i = 0; i < 3; i++) { N[T.v[i]] = G.add3(N[T.v[i]], T.n[i]); E.set(K(T.v[i], T.v[(i + 1) % 3]), [T.v[i], T.v[(i + 1) % 3]]); }
  const rim = [...E.values()].filter(([a, b]) => !E.has(K(b, a))), n = N.map(G.norm3);
  for (const [a, b] of rim) { const d = G.norm3(G.sub3(m.V[b], m.V[a])); for (const v of [a, b]) O[v] = G.add3(O[v], G.cross3(d, n[v])); }
  const memo = [new Map(), new Map(), new Map()], at = (k, v) => { if (!memo[k].has(v)) { const o = k < 2 ? G.mul3(G.norm3(O[v]), bevel) : [0, 0, 0]; memo[k].set(v, m.v(G.mad3(G.add3(m.V[v], o), n[v], -(k === 0 ? bevel : k === 1 ? t - bevel : t)))); } return memo[k].get(v); };
  for (const [a, b] of rim) { m.quad(b, a, at(0, a), at(0, b), edge); m.quad(at(0, b), at(0, a), at(1, a), at(1, b), edge); m.quad(at(1, b), at(1, a), at(2, a), at(2, b), back); }
  for (const T of face) m.t(at(2, T.v[2]), at(2, T.v[1]), at(2, T.v[0]), back, [2, 1, 0].map(i => G.mul3(T.n[i], -1)));
  m._e = m._v = null; m.topo(); m.vn = n; return m.smooth(35);
}
// Surface query: outermost point of the listed triangles seen from a view at 2D position q -> { p, n } or null.
export function prober(m, keep = () => true) {
  const L = m.tris().filter(t => t.n && keep(m.V[t.v[0]])).map(t => ({ P: t.v.map(i => m.V[i]), n: t.n })), H = .04, grids = new Map();
  const grid = view => { // triangles that face the view, projected once and sorted into 4 cm cells
    const cells = new Map(); for (const { P, n } of L) { const [a, b, c] = P.map(view.pair), ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (ar * view.sign <= 1e-12) continue;
      const T = { a, b, c, ar, P, n }, lo = k => Math.floor((Math.min(a[k], b[k], c[k]) - 1e-6) / H), hi = k => Math.floor((Math.max(a[k], b[k], c[k]) + 1e-6) / H);
      for (let i = lo(0), i1 = hi(0); i <= i1; i++) for (let j = lo(1), j1 = hi(1); j <= j1; j++) { const k = i * 8192 + j, l = cells.get(k); l ? l.push(T) : cells.set(k, [T]); } }
    grids.set(view, cells); return cells; };
  return (view, q) => { let best = null, bd = -1e9; for (const { a, b, c, ar, P, n } of (grids.get(view) || grid(view)).get(Math.floor(q[0] / H) * 8192 + Math.floor(q[1] / H)) || []) {
    const w0 = ((b[0] - q[0]) * (c[1] - q[1]) - (c[0] - q[0]) * (b[1] - q[1])) / ar, w1 = ((c[0] - q[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (c[1] - q[1])) / ar, w2 = 1 - w0 - w1; if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
    const mix = A => [0, 1, 2].map(k => A[0][k] * w0 + A[1][k] * w1 + A[2][k] * w2), p = mix(P), d = G.dot3(p, view.out); if (d > bd) { bd = d; best = { p, n: G.norm3(mix(n)) }; } } return best; };
}
// Shrink a plan outline by a true surface distance: steep skin needs a smaller step in plan.
export const insetOnSkin = (poly, d, probe) => { const q = G.offsetPoly(poly, -.001); return poly.map((p, i) => { const h = probe(G.VIEW.up, p), k = d * Math.max(.12, h ? h.n[1] : 1) / .001; return [p[0] + (q[i][0] - p[0]) * k, p[1] + (q[i][1] - p[1]) * k]; }); };
// Slivers left by exact cuts can end up with a zero-length normal; borrow the average of the other corners at that vertex.
export function fixNormals(m) {
  let bad = 0; const sum = new Map(), ok = n => n && G.len3(n) > .5 && n.every(Number.isFinite);
  for (const t of m.tris()) if (t.n) t.v.forEach((v, i) => { if (ok(t.n[i])) sum.set(v, G.add3(sum.get(v) || [0, 0, 0], t.n[i])); });
  for (const t of m.tris()) if (t.n) t.v.forEach((v, i) => { if (!ok(t.n[i])) { bad++; const s = sum.get(v); t.n[i] = s && G.len3(s) > 1e-6 ? G.norm3(s) : [0, 1, 0]; } });
  return bad;
}
// Edge collapse for smooth open patches: every kept vertex stays exactly on the skin, outlines keep their shape within `tol`.
export function simplify(m, L = .05, tol = .00015) {
  const V = m.V, T = m.tris().map(t => ({ v: t.v.slice(), s: t.s, c: t.c })), N = V.map(() => [0, 0, 0]), at = V.map(() => new Set()); m.tris().forEach((t, i) => t.v.forEach((v, k) => { N[v] = G.add3(N[v], t.n[k]); at[v].add(i); })); const vn = N.map(G.norm3);
  const ring = v => { const c = new Map(); for (const i of at[v]) for (const w of T[i].v) if (w !== v) c.set(w, (c.get(w) || 0) + 1); return c; };
  const shape = p => { const f = G.cross3(G.sub3(p[1], p[0]), G.sub3(p[2], p[0])), e = Math.max(G.len3(G.sub3(p[1], p[0])), G.len3(G.sub3(p[2], p[1])), G.len3(G.sub3(p[0], p[2]))); return { f, q: G.len3(f) / (e * e || 1), e }; };
  for (let pass = 0, n = 1; pass < 14 && n; pass++) { n = 0;
    for (let b = 0; b < V.length; b++) { if (!at[b].size) continue; const R = ring(b), rim = [...R].filter(([, c]) => c === 1).map(([w]) => w); if (rim.length !== 0 && rim.length !== 2) continue;
      let cand = [...R.keys()]; if (rim.length) { const [p, q] = rim.map(w => V[w]), d = G.norm3(G.sub3(q, p)), h = G.sub3(V[b], p); if (G.len3(G.mad3(h, d, -G.dot3(h, d))) > tol || G.dot3(G.sub3(V[b], p), G.sub3(q, V[b])) <= 0) continue; cand = rim; }
      cand = cand.map(a => [G.len3(G.sub3(V[a], V[b])), a]).filter(([l]) => l < L).sort((x, y) => x[0] - y[0]);
      for (const [, a] of cand) { if (G.dot3(vn[a], vn[b]) < .990) continue; const Ra = ring(a); let shared = 0; for (const w of R.keys()) if (Ra.has(w)) shared++; if (shared !== (rim.length ? 1 : 2)) continue;
        let good = true, worstOld = 9, worstNew = 9; for (const i of at[b]) { const t = T[i], o = shape(t.v.map(v => V[v])); worstOld = Math.min(worstOld, o.q); if (t.v.includes(a)) continue; const r = shape(t.v.map(v => V[v === b ? a : v])); worstNew = Math.min(worstNew, r.q); if (r.e > L * 1.7 || G.dot3(G.norm3(r.f), vn[b]) < .94) { good = false; break; } }
        if (!good || worstNew < Math.min(.12, worstOld)) continue;
        for (const i of [...at[b]]) { const t = T[i]; if (t.v.includes(a)) { t.v.forEach(v => at[v].delete(i)); T[i] = null; } else { t.v = t.v.map(v => v === b ? a : v); at[a].add(i); } } at[b].clear(); n++; break; } } }
  const o = new G.Mesh3(m.name), id = new Map(), g = v => { if (!id.has(v)) id.set(v, o.v(V[v])); return id.get(v); }; for (const t of T) if (t) o.t(g(t.v[0]), g(t.v[1]), g(t.v[2]), t.s, t.v.map(v => vn[v].slice()), t.c); return o;
}
// Thin a closed point loop to roughly even spacing, keeping its corners.
export const thinLoop = (P, step) => { const n = P.length, out = []; let run = 1e9; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], turn = G.dot3(G.norm3(G.sub3(b, a)), G.norm3(G.sub3(c, b))); run += G.len3(G.sub3(b, a)); if (run >= step || turn < .97) { out.push(b); run = 0; } } return out; };
