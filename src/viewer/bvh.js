// Small bounding-volume tree per mesh: fast rays and nearest-point queries for picking, zooming to the pointer and keeping the camera out of the skin.
import * as THREE from 'three';

class Tree {
  constructor(g) {
    const P = this.P = g.attributes.position.array, I = this.I = g.index ? g.index.array : null, n = this.n = (I ? I.length : P.length / 3) / 3, cen = new Float32Array(n * 3), box = new Float32Array(n * 6), id = this.id = new Uint32Array(n);
    for (let t = 0; t < n; t++) { id[t] = t; for (let k = 0; k < 3; k++) { const a = P[(I ? I[t * 3] : t * 3) * 3 + k], b = P[(I ? I[t * 3 + 1] : t * 3 + 1) * 3 + k], c = P[(I ? I[t * 3 + 2] : t * 3 + 2) * 3 + k], lo = Math.min(a, b, c), hi = Math.max(a, b, c); box[t * 6 + k] = lo; box[t * 6 + 3 + k] = hi; cen[t * 3 + k] = (lo + hi) / 2; } }
    const B = [], L = []; // node bounds; [right child or -start-1, count]
    const make = (s, e) => { const me = L.length / 2, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = s; i < e; i++) { const t = id[i]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], box[t * 6 + k]); b[k + 3] = Math.max(b[k + 3], box[t * 6 + 3 + k]); const x = cen[t * 3 + k]; c[k] = Math.min(c[k], x); c[k + 3] = Math.max(c[k + 3], x); } } B.push(...b); L.push(0, 0);
      let ax = 0; for (let k = 1; k < 3; k++) if (c[k + 3] - c[k] > c[ax + 3] - c[ax]) ax = k; const w = c[ax + 3] - c[ax]; if (e - s <= 6 || w < 1e-9) { L[me * 2] = -s - 1; L[me * 2 + 1] = e - s; return me; }
      const mid = (c[ax] + c[ax + 3]) / 2; let i = s, j = e - 1; while (i <= j) { if (cen[id[i] * 3 + ax] < mid) i++; else { const q = id[i]; id[i] = id[j]; id[j--] = q; } } if (i === s || i === e) i = (s + e) >> 1; make(s, i); L[me * 2] = make(i, e); return me; };
    if (n) make(0, n); this.B = new Float32Array(B); this.L = new Int32Array(L);
  }
}
const stack = new Int32Array(256);
function hitTree(T, o, d, far) { // nearest hit; returns [t, triangle, backface] or null
  const { B, L, P, I, id } = T; if (!L.length) return null; const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z; let sp = 0, best = far, tri = -1, back = false; stack[sp++] = 0;
  while (sp) { const n = stack[--sp], b = n * 6; let a = (B[b] - o.x) * ix, c = (B[b + 3] - o.x) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c); a = (B[b + 1] - o.y) * iy; c = (B[b + 4] - o.y) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); a = (B[b + 2] - o.z) * iz; c = (B[b + 5] - o.z) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); if (t1 < Math.max(t0, 0) || t0 > best) continue;
    const l = L[n * 2]; if (l >= 0) { stack[sp++] = l; stack[sp++] = n + 1; continue; }
    for (let s = -l - 1, e = s + L[n * 2 + 1]; s < e; s++) { const t = id[s] * 3, i0 = (I ? I[t] : t) * 3, i1 = (I ? I[t + 1] : t + 1) * 3, i2 = (I ? I[t + 2] : t + 2) * 3, ax = P[i0], ay = P[i0 + 1], az = P[i0 + 2], e1x = P[i1] - ax, e1y = P[i1 + 1] - ay, e1z = P[i1 + 2] - az, e2x = P[i2] - ax, e2y = P[i2 + 1] - ay, e2z = P[i2 + 2] - az, px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue; const f = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d.x * qx + d.y * qy + d.z * qz); if (v < 0 || u + v > 1) continue; const r = f * (e2x * qx + e2y * qy + e2z * qz); if (r > 1e-6 && r < best) { best = r; tri = id[s]; back = det < 0; } } }
  return tri < 0 ? null : [best, tri, back];
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Triangle(_a, _b, _c), _q = new THREE.Vector3();
function nearTree(T, p, max, out) { // nearest surface point within `max`; returns the distance
  const { B, L, P, I, id } = T; if (!L.length) return max; let sp = 0, best = max; stack[sp++] = 0;
  while (sp) { const n = stack[--sp], b = n * 6, dx = Math.max(B[b] - p.x, 0, p.x - B[b + 3]), dy = Math.max(B[b + 1] - p.y, 0, p.y - B[b + 4]), dz = Math.max(B[b + 2] - p.z, 0, p.z - B[b + 5]); if (dx * dx + dy * dy + dz * dz >= best * best) continue; const l = L[n * 2]; if (l >= 0) { stack[sp++] = l; stack[sp++] = n + 1; continue; }
    for (let s = -l - 1, e = s + L[n * 2 + 1]; s < e; s++) { const t = id[s] * 3; _a.fromArray(P, (I ? I[t] : t) * 3); _b.fromArray(P, (I ? I[t + 1] : t + 1) * 3); _c.fromArray(P, (I ? I[t + 2] : t + 2) * 3); _t.closestPointToPoint(p, _q); const r = _q.distanceTo(p); if (r < best) { best = r; out.copy(_q); } } }
  return best;
}

export class Picker {
  constructor(meshes) { this.items = meshes.filter(m => m.geometry?.attributes.position).map(mesh => { const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); return { mesh, tree: null, inv: new THREE.Matrix4(), c: new THREE.Vector3(), r: 0, stamp: -1 }; }); this.stamp = 0; this.ray = new THREE.Ray(); }
  tree(it) { return it.tree ||= new Tree(it.mesh.geometry); }
  moved() { this.stamp++; }
  sync(it) { if (it.stamp === this.stamp) return; it.stamp = this.stamp; const m = it.mesh.matrixWorld; it.inv.copy(m).invert(); it.c.copy(it.mesh.geometry.boundingSphere.center).applyMatrix4(m); it.r = it.mesh.geometry.boundingSphere.radius * m.getMaxScaleOnAxis(); let v = true; for (let o = it.mesh; o; o = o.parent) if (!o.visible) { v = false; break; } it.vis = v; }
  // Builds the trees in idle slices so the first zoom does not stall
  warm() { const list = this.items.slice().sort((a, b) => b.mesh.geometry.attributes.position.count - a.mesh.geometry.attributes.position.count), step = () => { const t = performance.now(); while (list.length && performance.now() - t < 12) this.tree(list.shift()); if (list.length) (window.requestIdleCallback || setTimeout)(step); }; step(); }
  cast(origin, dir, far = 1e3, filter = null) { // world-space ray, dir normalised
    let best = null; const o = this._o ||= new THREE.Vector3(), d = this._d ||= new THREE.Vector3(), w = this._w ||= new THREE.Vector3();
    for (const it of this.items) { this.sync(it); if (!it.vis || (filter && !filter(it.mesh))) continue; w.subVectors(it.c, origin); const k = w.dot(dir), dd = w.lengthSq() - k * k; if (dd > it.r * it.r || k < -it.r || k - it.r > far) continue; o.copy(origin).applyMatrix4(it.inv); d.copy(dir).transformDirection(it.inv); const h = hitTree(this.tree(it), o, d, best ? best.distance : far); if (h) best = { distance: h[0], triangle: h[1], back: h[2], mesh: it.mesh }; }
    if (best) best.point = new THREE.Vector3().copy(origin).addScaledVector(dir, best.distance); return best;
  }
  nearest(p, max = 1) { let best = max, hit = null; const o = this._o ||= new THREE.Vector3(), q = this._w ||= new THREE.Vector3(); for (const it of this.items) { this.sync(it); if (!it.vis || p.distanceTo(it.c) - it.r > best) continue; o.copy(p).applyMatrix4(it.inv); const r = nearTree(this.tree(it), o, best, q); if (r < best) { best = r; hit = (hit || new THREE.Vector3()).copy(q).applyMatrix4(it.mesh.matrixWorld); } } return hit ? { distance: best, point: hit } : null; }
}
