// Shared geometry core. Metres, +X forward, +Y up, +Z right wing, origin at the nose tip.
// A Mesh3 is an indexed triangle mesh whose corners carry their own normals, so a smooth loft can be
// cut by any polygon and the cut edges keep the loft's shading. Openings stay part of one closed shell.
import * as THREE from 'three';

export const TAU = Math.PI * 2, DEG = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad3 = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = a => Math.hypot(a[0], a[1], a[2]);
export const norm3 = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---------------------------------------------------------------- curves
// Shape-preserving monotone cubic (Fritsch-Butland): never overshoots, so lofts have no ripples.
export function monotone(knots) {
  const k = knots.slice().sort((a, b) => a[0] - b[0]);
  const n = k.length, X = k.map(p => p[0]), Y = k.map(p => p[1]);
  if (n === 1) return () => Y[0];
  const h = [], d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) { h[i] = X[i + 1] - X[i] || 1e-9; d[i] = (Y[i + 1] - Y[i]) / h[i]; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  }
  return x => {
    if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (X[c] <= x) lo = c; else hi = c; }
    const t = (x - X[lo]) / h[lo], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[lo] + (t3 - 2 * t2 + t) * h[lo] * m[lo] + (-2 * t3 + 3 * t2) * Y[lo + 1] + (t3 - t2) * h[lo] * m[lo + 1];
  };
}
export const track = o => { const f = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, monotone(v)])); return x => Object.fromEntries(Object.entries(f).map(([k, g]) => [k, g(x)])); };
export const piecewise = knots => { // straight segments
  const k = knots.slice().sort((a, b) => a[0] - b[0]);
  return x => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0] || 1)); return k.at(-1)[1]; };
};
export const linspace = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
export const cosspace = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, (1 - Math.cos(Math.PI * i / n)) / 2));

// ---------------------------------------------------------------- views (projection planes for cutting)
// pair(p) is the natural 2D drawing coordinate: [x,z] for up/down, [x,y] for left/right, [z,y] for front/rear.
export function makeView(a, b, sign) { return { a, b, sign, out: mul3(cross3(a, b), sign), pair: p => [dot3(p, a), dot3(p, b)] }; }
export const VIEW = {
  down: makeView([1, 0, 0], [0, 0, 1], 1), up: makeView([1, 0, 0], [0, 0, 1], -1),
  right: makeView([1, 0, 0], [0, 1, 0], 1), left: makeView([1, 0, 0], [0, 1, 0], -1),
  rear: makeView([0, 0, 1], [0, 1, 0], 1), front: makeView([0, 0, 1], [0, 1, 0], -1),
};
// A canted view: outward direction `out`; first axis is X (or the given axis) projected into the plane.
export function cantedView(out, along = [1, 0, 0]) {
  const o = norm3(out), a = norm3(mad3(along, o, -dot3(along, o))), b = cross3(o, a);
  return makeView(a, b, 1);
}

// ---------------------------------------------------------------- 2D polygons
export const polyArea = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
export function offsetPoly(poly, d) { // +d grows, -d shrinks; mitred
  const s = Math.sign(polyArea(poly)) || 1, n = poly.length;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n], m = miter(a, p, b, s);
    return [p[0] + m[0] * d, p[1] + m[1] * d];
  });
}
function miter(a, p, b, s) {
  let e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
  const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
  const n1 = [e1[1] / l1 * s, -e1[0] / l1 * s], n2 = [e2[1] / l2 * s, -e2[0] / l2 * s];
  const k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
  return [(n1[0] + n2[0]) / k, (n1[1] + n2[1]) / k];
}
// Points of a sawtooth edge from p0 to p1 (both included). depth>0 pushes teeth to the left of p0->p1.
export function sawtooth(p0, p1, teeth = 3, depth = 0.08, skew = 0.5) {
  const d = [p1[0] - p0[0], p1[1] - p0[1]], l = Math.hypot(...d) || 1, n = [-d[1] / l, d[0] / l], out = [p0.slice()];
  for (let i = 0; i < teeth; i++) {
    const t = (i + skew) / teeth, e = (i + 1) / teeth;
    out.push([p0[0] + d[0] * t + n[0] * depth, p0[1] + d[1] * t + n[1] * depth], [p0[0] + d[0] * e, p0[1] + d[1] * e]);
  }
  return out;
}
export const mirrorPoly = poly => poly.map(p => [p[0], -p[1]]).reverse(); // plan polygon to the left side
export const rectPoly = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// ---------------------------------------------------------------- texture atlas
// One square atlas, 19 m on a side, mirrored left/right. u runs nose(0) to tail(1).
// v bands: upper plan |z| 0..6.8 | lower plan |z| 0..6.8 | side elevation y from ATLAS.y0
export const ATLAS = { size: 19, upper: 0, lower: 6.8, side: 13.6, y0: -2.1, chart: { upper: 0, lower: 1, side: 2 } };
export function atlasUV(p, chart) {
  const u = -p[0] / ATLAS.size;
  const m = chart === 0 ? ATLAS.upper + Math.abs(p[2]) : chart === 1 ? ATLAS.lower + Math.abs(p[2]) : ATLAS.side + (p[1] - ATLAS.y0);
  return [u, m / ATLAS.size];
}
const chartOf = ny => ny >= 0.5 ? 0 : ny <= -0.5 ? 1 : 2;

// ---------------------------------------------------------------- Mesh3
const KEY = 67108864, ekey = (a, b) => a < b ? a * KEY + b : b * KEY + a;
export class Mesh3 {
  constructor(name = 'part') { this.name = name; this.V = []; this.T = []; this._e = null; this._v = null; this._track = null; }
  v(p) { this.V.push([p[0], p[1], p[2]]); if (this._v) this._v.push([]); return this.V.length - 1; }
  t(a, b, c, s = 'skin', n = null, chart = undefined) {
    if (a === b || b === c || a === c) return -1;
    this.T.push({ v: [a, b, c], n, s, c: chart }); const id = this.T.length - 1; if (this._e) this._link(id); return id;
  }
  quad(a, b, c, d, s, chart) { this.t(a, b, c, s, null, chart); this.t(a, c, d, s, null, chart); }
  _link(id) { const v = this.T[id].v; for (let i = 0; i < 3; i++) { const k = ekey(v[i], v[(i + 1) % 3]); const l = this._e.get(k); if (l) l.push(id); else this._e.set(k, [id]); this._v[v[i]].push(id); } }
  _unlink(id) { const v = this.T[id].v; for (let i = 0; i < 3; i++) { const k = ekey(v[i], v[(i + 1) % 3]), l = this._e.get(k); if (l) { l.splice(l.indexOf(id), 1); if (!l.length) this._e.delete(k); } const w = this._v[v[i]]; w.splice(w.indexOf(id), 1); } }
  topo() { if (this._e) return this; this._e = new Map(); this._v = this.V.map(() => []); this.T.forEach((t, i) => t && this._link(i)); return this; }
  kill(id) { if (this._e) this._unlink(id); this.T[id] = null; if (this._track) this._track.delete(id); }
  tris() { return this.T.filter(Boolean); }
  faceN(t) { const a = this.V[t.v[0]], b = this.V[t.v[1]], c = this.V[t.v[2]]; return cross3(sub3(b, a), sub3(c, a)); }
  volume() { let s = 0; for (const t of this.T) if (t) s += dot3(this.V[t.v[0]], cross3(this.V[t.v[1]], this.V[t.v[2]])); return s / 6; }
  flip() { for (const t of this.T) if (t) { t.v.reverse(); if (t.n) t.n = t.n.reverse().map(n => mul3(n, -1)); } this._e = this._v = null; return this; }
  orient() { return this.volume() < 0 ? this.flip() : this; }

  // Corner normals for every triangle that has none yet. Fans split at creases and at sharp dihedrals.
  smooth(angleDeg = 32, creases = null) {
    const T = this.T, V = this.V, todo = []; for (let i = 0; i < T.length; i++) if (T[i] && !T[i].n) todo.push(i);
    if (!todo.length) return this;
    const cos = Math.cos(angleDeg * DEG), n = todo.length, F = new Float64Array(n * 3), A = new Float64Array(n * 3), off = new Int32Array(V.length + 1), ac = (d, l) => Math.acos(Math.min(1, Math.max(-1, d / (l || 1))));
    for (let q = 0; q < n; q++) {
      const v = T[todo[q]].v, a = V[v[0]], b = V[v[1]], c = V[v[2]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], wx = c[0] - b[0], wy = c[1] - b[1], wz = c[2] - b[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, lu = Math.sqrt(ux * ux + uy * uy + uz * uz), lv = Math.sqrt(vx * vx + vy * vy + vz * vz), lw = Math.sqrt(wx * wx + wy * wy + wz * wz), o = q * 3;
      F[o] = nx / l; F[o + 1] = ny / l; F[o + 2] = nz / l;
      A[o] = ac(ux * vx + uy * vy + uz * vz, lu * lv); A[o + 1] = ac(-(ux * wx + uy * wy + uz * wz), lu * lw); A[o + 2] = ac(vx * wx + vy * wy + vz * wz, lv * lw);
      off[v[0] + 1]++; off[v[1] + 1]++; off[v[2] + 1]++;
    }
    for (let i = 0; i < V.length; i++) off[i + 1] += off[i];
    const fill = off.slice(), inc = new Int32Array(n * 3), out = Array.from({ length: n }, () => [null, null, null]); let par = new Int32Array(64), sum = new Float64Array(192);
    for (let q = 0; q < n; q++) { const v = T[todo[q]].v; for (let k = 0; k < 3; k++) inc[fill[v[k]]++] = q * 3 + k; }
    const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let x = 0; x < V.length; x++) {
      const s0 = off[x], m = off[x + 1] - s0; if (!m) continue; if (m > par.length) { par = new Int32Array(m * 2); sum = new Float64Array(m * 6); }
      for (let i = 0; i < m; i++) { par[i] = i; sum[i * 3] = sum[i * 3 + 1] = sum[i * 3 + 2] = 0; }
      for (let i = 0; i < m; i++) {
        const ci = inc[s0 + i], qi = (ci / 3) | 0, ki = ci - qi * 3, vi = T[todo[qi]].v, ni = vi[(ki + 1) % 3], pi = vi[(ki + 2) % 3], oi = qi * 3;
        for (let j = i + 1; j < m; j++) {
          const cj = inc[s0 + j], qj = (cj / 3) | 0, kj = cj - qj * 3, vj = T[todo[qj]].v, nj = vj[(kj + 1) % 3], pj = vj[(kj + 2) % 3], s1 = ni === nj || ni === pj, s2 = pi === nj || pi === pj; if (!s1 && !s2) continue;
          const oj = qj * 3; if (F[oi] * F[oj] + F[oi + 1] * F[oj + 1] + F[oi + 2] * F[oj + 2] < cos) continue;
          if (creases && creases.size && !((s1 && !creases.has(ekey(x, ni))) || (s2 && !creases.has(ekey(x, pi))))) continue;
          const a = find(i), b = find(j); if (a !== b) par[b] = a;
        }
      }
      for (let i = 0; i < m; i++) { const c = inc[s0 + i], o = ((c / 3) | 0) * 3, r = find(i) * 3, w = A[c]; sum[r] += F[o] * w; sum[r + 1] += F[o + 1] * w; sum[r + 2] += F[o + 2] * w; }
      for (let i = 0; i < m; i++) {
        const c = inc[s0 + i], q = (c / 3) | 0, r = find(i) * 3; let nx = sum[r], ny = sum[r + 1], nz = sum[r + 2], l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l < 1e-9) for (let j = 0; j < m && l < 1e-9; j++) { const o = ((inc[s0 + j] / 3) | 0) * 3; nx = F[o]; ny = F[o + 1]; nz = F[o + 2]; l = Math.sqrt(nx * nx + ny * ny + nz * nz); } // sliver: borrow a neighbour's normal
        if (l < 1e-9) { nx = 0; ny = 1; nz = 0; l = 1; } out[q][c - q * 3] = [nx / l, ny / l, nz / l];
      }
    }
    for (let q = 0; q < n; q++) T[todo[q]].n = out[q];
    return this;
  }
  creaseKeys(pairs) { return new Set(pairs.map(([a, b]) => ekey(a, b))); }

  // ---- conforming edits: both neighbours of a split edge are split, so the mesh never opens up
  splitEdge(a, b, t) {
    this.topo(); const m = this.v(lerp3(this.V[a], this.V[b], t));
    for (const id of (this._e.get(ekey(a, b)) || []).slice()) {
      const tr = this.T[id], i = tr.v.indexOf(a), j = tr.v.indexOf(b), nm = tr.n ? norm3(lerp3(tr.n[i], tr.n[j], t)) : null, trk = this._track && this._track.has(id);
      this.kill(id);
      for (const rep of [j, i]) { const v = tr.v.slice(), n = tr.n ? tr.n.slice() : null; v[rep] = m; if (n) n[rep] = nm; const x = this.t(v[0], v[1], v[2], tr.s, n, tr.c); if (trk && x >= 0) this._track.add(x); }
    }
    return m;
  }
  splitTri(id, w) {
    const tr = this.T[id], [A, B, C] = tr.v.map(i => this.V[i]), trk = this._track && this._track.has(id);
    const mix = (p, q, r) => [0, 1, 2].map(i => p[i] * w[0] + q[i] * w[1] + r[i] * w[2]);
    const m = this.v(mix(A, B, C)), nm = tr.n ? norm3(mix(...tr.n)) : null; this.kill(id);
    for (let k = 0; k < 3; k++) { const v = tr.v.slice(), n = tr.n ? tr.n.slice() : null; v[k] = m; if (n) n[k] = nm; const x = this.t(v[0], v[1], v[2], tr.s, n, tr.c); if (trk && x >= 0) this._track.add(x); }
    return m;
  }
  // Force a path (polygon in the view's 2D coordinates) into the mesh as real edges. Returns vertex ids.
  // opt.near(p3) restricts which part of the surface is used (e.g. p => p[2] > 0). Only faces seen from the view count.
  embed(view, pts, opt = {}) {
    this.topo(); const snap = opt.snap ?? 2e-4, closed = opt.closed ?? true, pr = i => view.pair(this.V[i]);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    x0 -= .01; y0 -= .01; x1 += .01; y1 += .01;
    const cand = this._track = new Set(), T = this.T, V = this.V, a0 = view.a[0], a1 = view.a[1], a2 = view.a[2], b0 = view.b[0], b1 = view.b[1], b2 = view.b[2], sg = view.sign, o0 = view.out[0], o1 = view.out[1], o2 = view.out[2];
    for (let id = 0; id < T.length; id++) {
      const t = T[id]; if (!t) continue; const A = V[t.v[0]], B = V[t.v[1]], C = V[t.v[2]];
      const ax = A[0] * a0 + A[1] * a1 + A[2] * a2, bx = B[0] * a0 + B[1] * a1 + B[2] * a2, cx = C[0] * a0 + C[1] * a1 + C[2] * a2; if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
      const ay = A[0] * b0 + A[1] * b1 + A[2] * b2, by = B[0] * b0 + B[1] * b1 + B[2] * b2, cy = C[0] * b0 + C[1] * b1 + C[2] * b2; if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
      if (((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) * sg <= 1e-12) continue;
      if (opt.near && !opt.near([(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3])) continue;
      cand.add(id);
    }
    const insert = q => {
      let best = -1, bw = null, bd = -1e9; const qx = q[0], qy = q[1];
      for (const id of cand) {
        const tv = T[id].v, A = V[tv[0]], B = V[tv[1]], C = V[tv[2]];
        const ax = A[0] * a0 + A[1] * a1 + A[2] * a2 - qx, bx = B[0] * a0 + B[1] * a1 + B[2] * a2 - qx, cx = C[0] * a0 + C[1] * a1 + C[2] * a2 - qx; if ((ax > 1e-3 && bx > 1e-3 && cx > 1e-3) || (ax < -1e-3 && bx < -1e-3 && cx < -1e-3)) continue;
        const ay = A[0] * b0 + A[1] * b1 + A[2] * b2 - qy, by = B[0] * b0 + B[1] * b1 + B[2] * b2 - qy, cy = C[0] * b0 + C[1] * b1 + C[2] * b2 - qy;
        const ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(ar) < 1e-14) continue;
        const w0 = (bx * cy - cx * by) / ar, w1 = (cx * ay - ax * cy) / ar, w2 = 1 - w0 - w1, tol = -Math.min(0.02, 1e-5 / Math.sqrt(Math.abs(ar)));
        if (w0 < tol || w1 < tol || w2 < tol) continue;
        const dep = (A[0] * w0 + B[0] * w1 + C[0] * w2) * o0 + (A[1] * w0 + B[1] * w1 + C[1] * w2) * o1 + (A[2] * w0 + B[2] * w1 + C[2] * w2) * o2;
        if (dep > bd) { bd = dep; best = id; bw = [w0, w1, w2]; }
      }
      if (best < 0) throw new Error(`${this.name}: cut point [${q.map(v => v.toFixed(3))}] is off the surface`);
      const tv = this.T[best].v, P = tv.map(pr);
      for (let i = 0; i < 3; i++) if (Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) < snap) return tv[i];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, e = [P[j][0] - P[i][0], P[j][1] - P[i][1]], l = Math.hypot(...e), s = ((q[0] - P[i][0]) * e[0] + (q[1] - P[i][1]) * e[1]) / (l * l);
        if (Math.abs((q[0] - P[i][0]) * e[1] - (q[1] - P[i][1]) * e[0]) / l < snap) return this.splitEdge(tv[i], tv[j], clamp(s, 1e-4, 1 - 1e-4));
      }
      return this.splitTri(best, bw.map(w => clamp(w, 1e-6, 1)));
    };
    const ids = pts.map(insert), path = [ids[0]], n = closed ? ids.length : ids.length - 1;
    for (let s = 0; s < n; s++) {
      let c = ids[s]; const goal = ids[(s + 1) % ids.length]; let guard = 0;
      while (c !== goal) {
        if (++guard > 20000) throw new Error(`${this.name}: cut path did not close`);
        if ((this._e.get(ekey(c, goal)) || []).some(i => cand.has(i))) { path.push(goal); break; }
        const C = pr(c), G = pr(goal), d = [G[0] - C[0], G[1] - C[1]], L = Math.hypot(...d) || 1e-12; let vtx = -1, va = 1e9, ed = null;
        for (const id of this._v[c]) {
          if (!cand.has(id)) continue; const tv = this.T[id].v, i = tv.indexOf(c), p = tv[(i + 1) % 3], q = tv[(i + 2) % 3];
          const W = [p, q].map(w => { const z = pr(w); return [z[0] - C[0], z[1] - C[1]]; });
          const cr = W.map(w => (d[0] * w[1] - d[1] * w[0]) / L), al = W.map(w => (w[0] * d[0] + w[1] * d[1]) / L);
          [p, q].forEach((w, k) => { if (al[k] > 1e-7 && al[k] <= L + snap && Math.abs(cr[k]) < Math.min(snap, al[k] * 0.5) && al[k] < va) { va = al[k]; vtx = w; } });
          if (cr[0] * cr[1] < 0) { const t = cr[0] / (cr[0] - cr[1]); if (lerp(al[0], al[1], t) > 1e-9) ed = [p, q, t]; }
        }
        if (vtx >= 0) c = vtx; else if (ed) c = this.splitEdge(ed[0], ed[1], clamp(ed[2], 1e-5, 1 - 1e-5)); else throw new Error(`${this.name}: cut path left the surface near [${C.map(v => v.toFixed(3))}]`);
        path.push(c);
      }
    }
    if (closed && path.length > 1 && path[0] === path.at(-1)) path.pop();
    this._track = null;
    const loop = path.filter((v, i) => i === 0 || v !== path[i - 1]);
    if (closed && polyArea(loop.map(pr)) * view.sign < 0) loop.reverse(); // interior is on the left, seen from outside
    return loop;
  }
  // Triangles on the left of a directed closed loop.
  inside(loop) {
    this.topo(); const bar = new Set(), out = new Set(), st = [];
    loop.forEach((a, i) => bar.add(ekey(a, loop[(i + 1) % loop.length])));
    loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; for (const id of this._e.get(ekey(a, b)) || []) { const v = this.T[id].v; if (v[(v.indexOf(a) + 1) % 3] === b && !out.has(id)) { out.add(id); st.push(id); } } });
    while (st.length) { const v = this.T[st.pop()].v; for (let i = 0; i < 3; i++) { const k = ekey(v[i], v[(i + 1) % 3]); if (bar.has(k)) continue; for (const r of this._e.get(k) || []) if (!out.has(r)) { out.add(r); st.push(r); } } }
    return out;
  }
  extract(ids, name = this.name + '-patch') {
    const m = new Mesh3(name), map = new Map(), g = v => { if (!map.has(v)) map.set(v, m.v(this.V[v])); return map.get(v); };
    for (const id of ids) { const t = this.T[id]; m.t(g(t.v[0]), g(t.v[1]), g(t.v[2]), t.s, t.n && t.n.slice(), t.c); }
    return { mesh: m, map };
  }
  // Cut a polygon out of the skin. The shell is left open along `loop`: finish it with recess walls, a duct, etc.
  open(view, poly, opt = {}) {
    const loop = this.embed(view, poly, opt), ids = this.inside(loop);
    if (opt.maxShare !== 0 && ids.size > this.tris().length * (opt.maxShare ?? 0.6)) throw new Error(`${this.name}: cut region leaked (${ids.size} triangles)`);
    const { mesh, map } = this.extract(ids); for (const id of ids) this.kill(id);
    return { loop, patch: mesh, patchLoop: loop.map(v => map.get(v)), view, poly };
  }
  pts(loop) { return loop.map(v => this.V[v].slice()); }
  // Mitred in-plane unit offsets (3D) that point away from the loop's interior.
  // With `poly` (the cut polygon) offsets are interpolated between its corners, so close-set points never cross over.
  loopOffsets(loop, view, poly = null) {
    if (poly) {
      const n = poly.length, s = Math.sign(polyArea(poly)) || 1, M = poly.map((p, i) => miter(poly[(i + n - 1) % n], p, poly[(i + 1) % n], s));
      return loop.map(v => {
        const p = view.pair(this.V[v]); let bd = 1e9, m = null;
        for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], e = [b[0] - a[0], b[1] - a[1]], t = clamp(((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]) / (e[0] * e[0] + e[1] * e[1] || 1)), d = Math.hypot(a[0] + e[0] * t - p[0], a[1] + e[1] * t - p[1]); if (d < bd) { bd = d; const N = M[(i + 1) % n]; m = [lerp(M[i][0], N[0], t), lerp(M[i][1], N[1], t)]; } }
        return add3(mul3(view.a, m[0]), mul3(view.b, m[1]));
      });
    }
    const q = loop.map(v => view.pair(this.V[v])), n = q.length, s = Math.sign(polyArea(q)) || 1;
    return q.map((p, i) => { const m = miter(q[(i + n - 1) % n], p, q[(i + 1) % n], s); return add3(mul3(view.a, m[0]), mul3(view.b, m[1])); });
  }
  // Add a band of faces from a boundary loop to a new ring. fn(p, i) -> new position. Returns the new loop.
  strip(loop, fn, slot = 'bay', { flip = false, chart } = {}) {
    const n = loop.length, r = loop.map((v, i) => this.v(fn(this.V[v].slice(), i)));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (flip) this.quad(loop[j], loop[i], r[i], r[j], slot, chart); else this.quad(loop[i], loop[j], r[j], r[i], slot, chart); }
    return r;
  }
  cap(loop, view, slot = 'bay', { flip = false, chart } = {}) {
    let q = loop.map(v => view.pair(this.V[v])), idx = loop.slice();
    if (polyArea(q) < 0) { q = q.reverse(); idx = idx.reverse(); }
    const want = new Set(loop.map((a, i) => { const b = loop[(i + 1) % loop.length]; return flip ? b * KEY + a : a * KEY + b; }));
    const f = THREE.ShapeUtils.triangulateShape(q.map(p => new THREE.Vector2(p[0], p[1])), []); let rev = null;
    for (const [a, b, c] of f) for (const [x, y] of [[a, b], [b, c], [c, a]]) { if (want.has(idx[x] * KEY + idx[y])) rev = false; else if (want.has(idx[y] * KEY + idx[x])) rev = true; if (rev !== null) break; }
    for (const [a, b, c] of f) rev ? this.t(idx[c], idx[b], idx[a], slot, null, chart) : this.t(idx[a], idx[b], idx[c], slot, null, chart);
    return this;
  }
  capPoint(loop, p, slot, { flip = false } = {}) { const c = this.v(p); loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; flip ? this.t(b, a, c, slot) : this.t(a, b, c, slot); }); return c; }
  // A real recess: bevelled lip, walls, floor, all one closed shell with the skin. Returns {patch, patchLoop, floorLoop,...}
  recess(view, poly, { near, bevel = 0.003, depth = 0.3, draft = 0, floor = 'flat', slots = {}, maxShare } = {}) {
    const S = { bevel: 'skin', wall: 'bay', floor: 'bay', ...slots }, o = this.open(view, poly, { near, maxShare }), N = this.loopOffsets(o.loop, view, poly), inn = mul3(view.out, -1); let L = o.loop;
    if (bevel) L = this.strip(L, (p, i) => mad3(mad3(p, N[i], -bevel), inn, bevel), S.bevel);
    const lv = L.map(v => dot3(this.V[v], inn)), D = Math.min(...lv) + depth;
    if (floor === 'flat' && D <= Math.max(...lv)) throw new Error(`${this.name}: recess depth ${depth} is shallower than the skin curvature`);
    L = this.strip(L, (p, i) => mad3(mad3(p, N[i], -draft), inn, floor === 'flat' ? D - dot3(p, inn) : depth), S.wall);
    this.cap(L, view, S.floor); this.smooth(30); return { ...o, floorLoop: L };
  }
  // ---- whole-mesh helpers
  clone() { const m = new Mesh3(this.name); m.V = this.V.map(p => p.slice()); m.T = this.T.filter(Boolean).map(t => ({ v: t.v.slice(), n: t.n && t.n.map(n => n.slice()), s: t.s, c: t.c })); return m; }
  map(fn, nfn = null) { this.V = this.V.map(fn); if (nfn) for (const t of this.T) if (t && t.n) t.n = t.n.map(n => norm3(nfn(n))); else; else for (const t of this.T) if (t) t.n = null; return this; }
  mirrorZ(name = this.name) { const m = this.clone(); m.name = name; m.V = m.V.map(p => [p[0], p[1], -p[2]]); for (const t of m.T) { t.v.reverse(); if (t.n) t.n = t.n.reverse().map(n => [n[0], n[1], -n[2]]); } return m; }
  merge(o) { this._e = this._v = null; const b = this.V.length; for (const p of o.V) this.V.push(p.slice()); for (const t of o.T) if (t) this.T.push({ v: t.v.map(i => i + b), n: t.n && t.n.map(n => n.slice()), s: t.s, c: t.c }); return this; }
  slot(s) { for (const t of this.T) if (t) t.s = s; return this; }
  // Weld a mirrored half onto its other half (centreline vertices must sit at z = 0).
  toGeometry({ offset = null, index = true } = {}) {
    if (this.T.some(t => t && !t.n)) this.smooth(30);
    const slots = [...new Set(this.tris().map(t => t.s))], pos = [], nor = [], uv = [], idx = [], g = new THREE.BufferGeometry(), head = new Int32Array(this.V.length), next = [-1], meta = [-1], o = offset || [0, 0, 0]; let id = 0; // vertex records are 1-based
    slots.forEach((s, si) => {
      const start = idx.length;
      for (const t of this.T) {
        if (!t || t.s !== s) continue; const ch = t.c ?? chartOf(norm3(this.faceN(t))[1]), tag = si * 4 + ch;
        for (let i = 0; i < 3; i++) {
          const vi = t.v[i], n = t.n[i]; let k = index ? head[vi] : 0;
          for (; k; k = next[k]) { const q = k * 3 - 3; if (meta[k] === tag && Math.abs(nor[q] - n[0]) < 1e-3 && Math.abs(nor[q + 1] - n[1]) < 1e-3 && Math.abs(nor[q + 2] - n[2]) < 1e-3) break; }
          if (!k) { const p = this.V[vi]; k = ++id; next[k] = head[vi]; head[vi] = k; meta[k] = tag; pos.push(p[0] - o[0], p[1] - o[1], p[2] - o[2]); nor.push(n[0], n[1], n[2]); const w = atlasUV(p, ch); uv.push(w[0], w[1]); }
          idx.push(k - 1);
        }
      }
      g.addGroup(start, idx.length - start, si);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.userData.slots = slots; return g;
  }
  // THREE.Mesh whose origin is `pivot`, placed back at that pivot, so hinged parts can simply be rotated.
  toObject(ctx, { name = this.name, pivot = null, label } = {}) {
    const g = this.toGeometry({ offset: pivot }), m = new THREE.Mesh(g, g.userData.slots.map(s => ctx.mat(s)));
    if (m.material.length === 1) m.material = m.material[0];
    m.name = name; m.userData.slots = g.userData.slots; if (label) m.userData.label = label; if (pivot) m.position.set(...pivot); m.castShadow = m.receiveShadow = true; return m;
  }
}

// A door or panel that fills a cut-out: same skin, real gap, bevelled rim, thickness and an inner face.
export function doorFromPatch(cut, { gap = 0.004, bevel = 0.002, thickness = 0.03, poly = cut.poly, slots = {}, name = 'door', near, inset = null } = {}) {
  const S = { edge: 'skin', back: 'bay', ...slots }, view = cut.view, src = cut.patch.clone(), inner = inset || offsetPoly(poly, -(gap + bevel));
  const loop = src.embed(view, inner, { near }), ids = src.inside(loop), { mesh: m, map } = src.extract(ids, name), L0 = loop.map(v => map.get(v)), N = m.loopOffsets(L0, view, inner), inn = mul3(view.out, -1), face = m.tris().slice();
  let L = m.strip(L0, (p, i) => mad3(mad3(p, N[i], bevel), inn, bevel), S.edge, { flip: true });
  L = m.strip(L, p => mad3(p, inn, thickness - 2 * bevel), S.edge, { flip: true });
  L = m.strip(L, (p, i) => mad3(mad3(p, N[i], -bevel), inn, bevel), S.edge, { flip: true });
  const back = new Map(L0.map((v, i) => [v, L[i]])), bk = v => { if (!back.has(v)) back.set(v, m.v(mad3(m.V[v], inn, thickness))); return back.get(v); };
  for (const t of face) m.t(bk(t.v[2]), bk(t.v[1]), bk(t.v[0]), S.back, t.n && [2, 1, 0].map(i => mul3(t.n[i], -1)));
  return m.smooth(30);
}

// ---------------------------------------------------------------- builders
// Skin a list of rings (same point count each; a ring may be a single point for a pointed end).
// creaseCols: ring columns that stay sharp along the whole length (e.g. the chine).
export function loftRings(rings, { slot = 'skin', capStart = true, capEnd = true, creaseCols = [], creaseRings = [], angle = 38, name = 'loft', closed = true, chart } = {}) {
  const m = new Mesh3(name), id = rings.map(r => r.map(p => m.v(p))), cr = [], sl = typeof slot === 'function' ? slot : () => slot, cf = typeof chart === 'function' ? chart : () => chart;
  for (let i = 0; i + 1 < id.length; i++) {
    const A = id[i], B = id[i + 1], n = Math.max(A.length, B.length), e = closed ? n : n - 1;
    for (let j = 0; j < e; j++) {
      const k = (j + 1) % n, s = sl(i, j), c = cf(i, j);
      if (A.length === 1) m.t(A[0], B[j], B[k], s, null, c); else if (B.length === 1) m.t(A[j], B[0], A[k], s, null, c);
      else { // shorter diagonal
        const d1 = len3(sub3(m.V[A[j]], m.V[B[k]])), d2 = len3(sub3(m.V[A[k]], m.V[B[j]]));
        if (d1 <= d2) { m.t(A[j], B[j], B[k], s, null, c); m.t(A[j], B[k], A[k], s, null, c); } else { m.t(A[j], B[j], A[k], s, null, c); m.t(A[k], B[j], B[k], s, null, c); }
      }
    }
    for (const j of creaseCols) if (A.length > 1 && B.length > 1) cr.push([A[j], B[j]]);
  }
  for (const i of creaseRings) if (id[i].length > 1) id[i].forEach((a, j) => cr.push([a, id[i][(j + 1) % id[i].length]]));
  const capRing = (r, slotName) => { const c = r.map(v => m.V[v]).reduce(add3).map(v => v / r.length), x = m.v(c); return r.map((a, j) => m.t(a, r[(j + 1) % r.length], x, slotName)); };
  const before = m.T.length;
  if (closed && capStart && id[0].length > 1) capRing(id[0], sl(0, 0)); const mid = m.T.length;
  if (closed && capEnd && id.at(-1).length > 1) capRing(id.at(-1).slice().reverse(), sl(id.length - 2, 0));
  for (const [i0, i1] of [[before, mid], [mid, m.T.length]]) for (let i = i0; i < i1; i++) m.T[i].s = m.T[i].s;
  if (closed) m.orient(); m._e = m._v = null; m.smooth(angle, m.creaseKeys(cr)); m.ringIds = id; return m;
}
// Half-section (z >= 0, first point top centre, last point bottom centre) to a full closed ring.
export const ringFromHalf = (half, x) => { const r = half.map(p => [p.x ?? x, p[1], p[0]]); for (let i = half.length - 2; i > 0; i--) r.push([half[i].x ?? x, half[i][1], -half[i][0]]); return r; };
// Per-column monotone interpolation of matched sections [{x, pts:[[z,y]...]}] at the stations xs.
export function interpSections(sections, xs) {
  const n = sections[0].pts.length, fz = [], fy = [];
  for (let j = 0; j < n; j++) { fz.push(monotone(sections.map(s => [s.x, s.pts[j][0]]))); fy.push(monotone(sections.map(s => [s.x, s.pts[j][1]]))); }
  return xs.map(x => ({ x, pts: fz.map((f, j) => [f(x), fy[j](x)]) }));
}
// Resample a polyline with fixed corners to a fixed count per span so columns line up between sections.
export function resampleSpans(pts, corners, counts) {
  const out = []; for (let s = 0; s + 1 < corners.length; s++) {
    const seg = pts.slice(corners[s], corners[s + 1] + 1), L = [0]; for (let i = 1; i < seg.length; i++) L.push(L[i - 1] + (Math.hypot(...seg[i].map((v, k) => v - seg[i - 1][k])) || 1e-9));
    const f = seg[0].map((_, k) => monotone(L.map((l, i) => [l, seg[i][k]])));
    for (let i = s ? 1 : 0; i <= counts[s]; i++) out.push(f.map(g => g(L.at(-1) * i / counts[s])));
  } return out;
}
// Closed solid of revolution. profile [[r, h]...]; axis 'x' | 'y' | 'z'; first and last r may be 0.
export function revolve(profile, { segs = 32, axis = 'x', at = [0, 0, 0], slot = 'metal', angle = 34, name = 'revolve', closedProfile = false, deform = null } = {}) {
  const pt = (r, h, a) => { const c = Math.cos(a) * r, s = Math.sin(a) * r, p = axis === 'x' ? [h, c, s] : axis === 'y' ? [s, h, c] : [c, s, h]; const q = add3(p, at); return deform ? deform(q) : q; };
  const m = new Mesh3(name), id = profile.map(([r, h]) => r < 1e-7 ? [m.v(pt(0, h, 0))] : Array.from({ length: segs }, (_, i) => m.v(pt(r, h, TAU * i / segs)))), P = profile.length, e = closedProfile ? P : P - 1, sl = typeof slot === 'function' ? slot : () => slot;
  for (let i = 0; i < e; i++) { const A = id[i], B = id[(i + 1) % P]; for (let j = 0; j < segs; j++) { const k = (j + 1) % segs; if (A.length === 1 && B.length === 1) continue; if (A.length === 1) m.t(A[0], B[j], B[k], sl(i)); else if (B.length === 1) m.t(A[j], B[0], A[k], sl(i)); else m.quad(A[j], B[j], B[k], A[k], sl(i)); } }
  if (!closedProfile) { if (id[0].length > 1) capR(m, id[0], sl(0)); if (id.at(-1).length > 1) capR(m, id.at(-1).slice().reverse(), sl(P - 2)); }
  return m.orient().smooth(angle);
}
function capR(m, r, s) { const c = m.v(r.map(v => m.V[v]).reduce(add3).map(v => v / r.length)); r.forEach((a, j) => m.t(a, r[(j + 1) % r.length], c, s)); }
// Round tube along a 3D path, parallel-transport frame, capped. radius may be a number or fn(t).
export function tube(path, radius = 0.01, { segs = 10, slot = 'metal', name = 'tube', smoothPath = 0 } = {}) {
  let P = path; if (smoothPath) { const c = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), false, 'centripetal'); P = c.getPoints(smoothPath).map(v => [v.x, v.y, v.z]); }
  const rf = typeof radius === 'function' ? radius : () => radius, T = P.map((p, i) => norm3(sub3(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)])));
  let u = norm3(cross3(T[0], Math.abs(T[0][1]) < .9 ? [0, 1, 0] : [1, 0, 0])); const rings = P.map((p, i) => {
    u = norm3(mad3(u, T[i], -dot3(u, T[i]))); const w = cross3(T[i], u), r = rf(i / (P.length - 1));
    return Array.from({ length: segs }, (_, k) => mad3(mad3(p, u, Math.cos(TAU * k / segs) * r), w, Math.sin(TAU * k / segs) * r));
  }); return loftRings(rings, { slot, name, angle: 50 });
}
// Prism from a polygon in a view plane, between two levels along view.out, with chamfered rims.
export function extrude(poly, { view = VIEW.up, from = 0, to = 0.1, bevel = 0.002, slot = 'metal', name = 'prism', angle = 30 } = {}) {
  const m = new Mesh3(name), at = (q, h) => add3(add3(mul3(view.a, q[0]), mul3(view.b, q[1])), mul3(view.out, h)), lo = Math.min(from, to), hi = Math.max(from, to), b = Math.min(bevel, (hi - lo) * .45);
  const P = polyArea(poly) * view.sign < 0 ? poly.slice().reverse() : poly, inn = b ? offsetPoly(P, -b) : P;
  const mk = (pl, h) => pl.map(q => m.v(at(q, h))), rows = b ? [mk(inn, hi), mk(P, hi - b), mk(P, lo + b), mk(inn, lo)] : [mk(P, hi), mk(P, lo)];
  for (let r = 0; r + 1 < rows.length; r++) rows[r].forEach((_, i) => { const j = (i + 1) % P.length; m.quad(rows[r][j], rows[r][i], rows[r + 1][i], rows[r + 1][j], slot); });
  m.cap(rows[0], view, slot); m.cap(rows.at(-1), view, slot, { flip: true }); return m.orient().smooth(angle);
}
export const box = (c, s, o = {}) => extrude(rectPoly(c[0] - s[0] / 2, c[0] + s[0] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2), { from: c[1] - s[1] / 2, to: c[1] + s[1] / 2, bevel: 0.003, name: 'box', ...o });

// Closed lifting surface (wing, tail, flap) from surf(s, r) -> {u:[x,y,z], l:[x,y,z]}; s = chord fraction 0(LE)..1(TE), r = span coordinate.
// spans: [r0, r1, ...] breaks with counts nSpan[]. chords: break functions [r => s0, r => s1, ...] with counts nChord[].
// mask(i, k) keeps span bay i / chord block k, so notches for control surfaces are part of the one closed solid.
// round: { k: +1 | -1 } bulges the chordwise wall at chord break k (convex hinge nose +1, concave cove -1).
export function liftingSurface({ surf, spans, nSpan, chords, nChord, mask = () => true, bevel = 0.0025, round = {}, slot = 'skin', edgeSlot = null, name = 'surface', angle = 32, roundSegs = 6 }) {
  const m = new Mesh3(name), es = edgeSlot || slot, R = [], C = [], NS = spans.length - 1, NC = chords.length - 1;
  for (let i = 0; i < NS; i++) { const a = spans[i], b = spans[i + 1], d = Math.sign(b - a) * bevel, seq = [a, ...linspace(a + d, b - d, nSpan[i])]; seq.forEach((r, q) => R.push({ r, bay: i, brk: q === 0 ? i : -1 })); } R.push({ r: spans.at(-1), bay: NS - 1, brk: NS });
  for (let k = 0; k < NC; k++) { const n = nChord[k], cs = k === 0 && NC >= 1; for (let q = 0; q <= n + 1; q++) { const t = q === 0 ? 0 : cs ? 1 - Math.cos((q - 1 + .35) / (n + .35) * Math.PI / 2) : (q - 1) / n; C.push({ k, t, q, n, brk: q === 0 ? k : -1 }); } } C.push({ k: NC - 1, t: 1, end: true, brk: NC });
  const sAt = (c, r) => { const a = chords[c.k](r), b = chords[c.k + 1](r); if (c.end) return b; if (c.q === 0) return a; const p0 = surf(a, r).u, p1 = surf(b, r).u, L = Math.abs(p1[0] - p0[0]) || 1, e = Math.min(.2, bevel / L), le = c.k === 0 && a <= 1e-6; const t0 = le ? 0 : e, t1 = 1 - e; return lerp(a, b, le ? (c.q === c.n + 1 ? t1 : c.t * t1) : lerp(t0, t1, c.t)); };
  const nr = R.length, nc = C.length, cell = (i, j) => i >= 0 && j >= 0 && i < nr - 1 && j < nc - 1 && mask(R[i].bay, C[j].k), U = [], Lw = [];
  for (let i = 0; i < nr; i++) { U.push([]); Lw.push([]); for (let j = 0; j < nc; j++) {
    const ks = [cell(i - 1, j - 1), cell(i - 1, j), cell(i, j - 1), cell(i, j)]; if (!ks.some(Boolean)) { U[i][j] = Lw[i][j] = -1; continue; }
    const s = sAt(C[j], R[i].r), p = surf(s, R[i].r), le = s <= 1e-6, rim = !ks.every(Boolean) && !le; let u = p.u, l = p.l;
    if (rim && bevel) { const h = len3(sub3(u, l)), b = Math.min(bevel, h * .3) / (h || 1); [u, l] = [lerp3(u, l, b), lerp3(l, u, b)]; }
    if (le && len3(sub3(u, l)) < 1e-5) U[i][j] = Lw[i][j] = m.v(lerp3(u, l, .5)); else { U[i][j] = m.v(u); Lw[i][j] = m.v(l); }
  } }
  const f = (a, b, c, d, s) => { const o = [a, b, c, d].filter((v, i, r) => r.indexOf(v) === i); if (o.length === 4) m.quad(a, b, c, d, s); else if (o.length === 3) m.t(...o, s); };
  const wallC = (i, j, dir) => { // wall across the chord at column j between rows i,i+1; dir +1 when the solid lies behind (larger s)
    const rd = C[j].brk >= 0 ? round[C[j].brk] : 0; const a = [U[i][j], Lw[i][j]], b = [U[i + 1][j], Lw[i + 1][j]];
    const mids = [a, b].map(([u, l], q) => { if (!rd || u === l) return [u, l]; const key = `${i + q}|${j}`; if (!arcs.has(key)) { const pu = m.V[u], pl = m.V[l], h = len3(sub3(pu, pl)) / 2; arcs.set(key, [u, ...Array.from({ length: roundSegs - 1 }, (_, z) => { const w = (z + 1) / roundSegs * Math.PI, c = lerp3(pu, pl, (1 - Math.cos(w)) / 2); c[0] += Math.sin(w) * h; return m.v(c); }), l]); } return arcs.get(key); });
    for (let z = 0; z + 1 < mids[0].length; z++) dir < 0 ? f(mids[0][z], mids[0][z + 1], mids[1][z + 1], mids[1][z], es) : f(mids[1][z], mids[1][z + 1], mids[0][z + 1], mids[0][z], es);
    if (rd) for (const [q, nb] of [[0, i - 1], [1, i + 1]]) { const other = dir > 0 ? cell(nb, j) && !cell(nb, j - 1) : cell(nb, j - 1) && !cell(nb, j); if (!other) { const A = mids[q]; for (let z = 1; z + 1 < A.length; z++) (q === 0) === (dir < 0) ? m.t(A[0], A[z + 1], A[z], es) : m.t(A[0], A[z], A[z + 1], es); } }
  }, arcs = new Map();
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) {
    if (!cell(i, j)) continue; f(U[i][j], U[i][j + 1], U[i + 1][j + 1], U[i + 1][j], slot); f(Lw[i][j], Lw[i + 1][j], Lw[i + 1][j + 1], Lw[i][j + 1], slot);
    if (!cell(i, j - 1) && U[i][j] !== Lw[i][j]) wallC(i, j, 1); if (!cell(i, j + 1)) wallC(i, j + 1, -1);
    if (!cell(i - 1, j)) f(U[i][j + 1], U[i][j], Lw[i][j], Lw[i][j + 1], es); if (!cell(i + 1, j)) f(U[i + 1][j], U[i + 1][j + 1], Lw[i + 1][j + 1], Lw[i + 1][j], es);
  }
  return m.orient().smooth(angle);
}
// NACA 64A-style symmetric half-thickness (fraction of chord) for thickness ratio t; max near 38 % chord, thin closed trailing edge.
export function naca64A(t, te = 0.0006) {
  const X = [0, .005, .0075, .0125, .025, .05, .075, .1, .15, .2, .25, .3, .35, .4, .45, .5, .55, .6, .65, .7, .75, .8, .85, .9, .95, 1], Y = [0, .804, .969, 1.225, 1.688, 2.327, 2.805, 3.199, 3.813, 4.272, 4.606, 4.837, 4.968, 4.995, 4.894, 4.684, 4.388, 4.021, 3.597, 3.127, 2.623, 2.103, 1.582, 1.062, .541, .021]; // 64A010 ordinates, % chord
  const f = monotone(X.slice(2).map((x, i) => [x, Y[i + 2] / 100])), k = t / .1;
  return s => Math.max(s * te, k * (s < .0075 ? .00969 * Math.sqrt(clamp(s) / .0075) : f(s)));
}

// ---------------------------------------------------------------- audit (any BufferGeometry)
export function auditTopology(geometry, { weld = 2e-5 } = {}) {
  const p = geometry.attributes.position, ix = geometry.index, n = ix ? ix.count : p.count, map = new Map(), id = [], V = [];
  for (let i = 0; i < p.count; i++) { const a = [p.getX(i), p.getY(i), p.getZ(i)], k = a.map(v => Math.round(v / weld)).join(); if (!map.has(k)) { map.set(k, V.length); V.push(a); } id.push(map.get(k)); }
  const E = new Map(), par = V.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; let degenerate = 0, opposed = 0, vol = 0; const where = []; const nm = geometry.attributes.normal, cv = new Map();
  for (let i = 0; i < n; i += 3) {
    const q = [0, 1, 2].map(k => ix ? ix.getX(i + k) : i + k), v = q.map(k => id[k]); if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) { degenerate++; continue; }
    const [a, b, c] = v.map(k => V[k]), f = cross3(sub3(b, a), sub3(c, a)); const s = q.reduce((s, k) => s + f[0] * nm.getX(k) + f[1] * nm.getY(k) + f[2] * nm.getZ(k), 0); if (s < 0 && len3(f) > 4e-7) { opposed++; if (where.length < 6) where.push(["opposed", ...a.map(v => +v.toFixed(4)), "area", +(len3(f) / 2).toExponential(1)]); }
    for (let k = 0; k < 3; k++) { const x = v[k], y = v[(k + 1) % 3], key = ekey(x, y), e = E.get(key) || [0, 0]; e[x < y ? 0 : 1]++; E.set(key, e); par[find(x)] = find(y); }
    const w = dot3(a, cross3(b, c)) / 6; vol += w; const r = find(v[0]); cv.set(r, (cv.get(r) || 0) + w);
  }
  let open = 0, nonManifold = 0, flipped = 0;
  for (const [k, [a, b]] of E) { if (a + b === 1) { open++; if (where.length < 6) where.push(V[Math.floor(k / KEY)].map(v => +v.toFixed(3))); } else if (a + b > 2) nonManifold++; else if (a !== b) flipped++; }
  const comp = new Map(); for (const [r, w] of cv) { const q = find(r); comp.set(q, (comp.get(q) || 0) + w); }
  return { triangles: n / 3, open, nonManifold, flipped, opposed, degenerate, volume: vol, components: comp.size, inverted: [...comp.values()].filter(w => w < -1e-9).length, where };
}
export function auditTree(root) {
  const rows = []; root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isMesh && !o.userData.noAudit) { const a = auditTopology(o.geometry), open = o.userData.surfaceOnly ? 0 : a.open; rows.push({ name: o.name || '(unnamed)', ok: !open && !a.nonManifold && !a.flipped && !a.opposed && !a.inverted, ...a }); } });
  return rows;
}
