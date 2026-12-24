// Draws less without showing it. Each merged mesh is re-sorted once, after the occlusion bake:
//  * triangles that can only be seen with the gear down or the bays open move to separate meshes, drawn only then;
//  * inside each mesh, connected pieces run from large to small, so pieces under about a pixel are cut off with a draw range.
import * as THREE from 'three';

function pieces(P, I) { // connected pieces by position; returns the size (box diagonal) of the piece each triangle belongs to
  const n = P.length / 3, cap = 1 << Math.ceil(Math.log2(n * 2 + 2)), table = new Int32Array(cap).fill(-1), weld = new Int32Array(n), q = 20000;
  for (let i = 0; i < n; i++) { const x = Math.round(P[i * 3] * q), y = Math.round(P[i * 3 + 1] * q), z = Math.round(P[i * 3 + 2] * q); let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1); for (;;) { const j = table[h]; if (j < 0) { table[h] = i; weld[i] = i; break; } if (Math.round(P[j * 3] * q) === x && Math.round(P[j * 3 + 1] * q) === y && Math.round(P[j * 3 + 2] * q) === z) { weld[i] = j; break; } h = (h + 1) & (cap - 1); } }
  const up = Int32Array.from(weld), root = a => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; }; for (let t = 0; t < I.length; t += 3) { const a = root(weld[I[t]]), b = root(weld[I[t + 1]]), c = root(weld[I[t + 2]]); up[b] = a; up[c] = a; }
  const box = new Map(); for (let i = 0; i < n; i++) { const r = root(weld[i]); let b = box.get(r); if (!b) box.set(r, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]); for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } }
  const size = new Map(); for (const [r, b] of box) size.set(r, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2])); const out = new Float32Array(I.length / 3); for (let t = 0; t < out.length; t++) out[t] = size.get(root(weld[I[t * 3]])); return out;
}
const STEPS = [Infinity, .5, .25, .15, .1, .07, .05, .035, .025, .018, .012, .008, 0]; // piece sizes in metres

export async function sortForDrawing(merged, log = () => {}, pause = null) {
  let tp = performance.now(); const t0 = tp, count = [0, 0, 0, 0], small = STEPS.map(() => 0);
  for (const m of merged.slice()) {
    if (pause && performance.now() - tp > 9) { await pause(); tp = performance.now(); }
    const g = m.geometry, I = g.index.array, P = g.attributes.position.array, nt = I.length / 3, size = pieces(P, I), vis = m.userData.vis, cls = new Uint8Array(nt), eps = .004, tr = !!m.material.transparent;
    if (vis && !tr) for (let t = 0; t < nt; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], s = v => Math.max(v[a], v[b], v[c]) > eps; cls[t] = s(vis[0]) ? 0 : s(vis[1]) ? 1 : s(vis[2]) ? 2 : 0; count[s(vis[0]) ? 0 : s(vis[1]) ? 1 : s(vis[2]) ? 2 : 3]++; } else count[0] += nt; delete m.userData.vis;
    const step = new Uint8Array(nt); for (let t = 0; t < nt; t++) { let k = 1; while (size[t] < STEPS[k]) k++; step[t] = k; small[k]++; }
    for (let c = 2; c >= 0; c--) { const list = []; for (let k = 1; k < STEPS.length; k++) { let any = false; for (let t = 0; t < nt; t++) if (cls[t] === c && step[t] === k) { list.push(t); any = true; } list[`e${k}`] = any || k === 1 ? list.length * 3 : list[`e${k - 1}`]; } if (!list.length) { if (c === 0) { m.userData.never = true; } continue; }
      const idx = new I.constructor(list.length * 3); list.forEach((t, i) => { idx[i * 3] = I[t * 3]; idx[i * 3 + 1] = I[t * 3 + 1]; idx[i * 3 + 2] = I[t * 3 + 2]; }); const ends = STEPS.map((_, k) => k ? list[`e${k}`] : 0); let M = m; if (c) { const G = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) G.setAttribute(n, a); M = new THREE.Mesh(G, m.material); M.name = `${m.name}:${c === 1 ? 'gear' : 'bays'}`; M.castShadow = m.castShadow; M.receiveShadow = m.receiveShadow; M.renderOrder = m.renderOrder; M.userData = { ...m.userData, only: c }; m.parent.add(M); merged.push(M); }
      M.geometry.setIndex(new THREE.BufferAttribute(idx, 1)); M.userData.ends = ends; { const s = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < idx.length; i++) s.expandByPoint(v.fromArray(P, idx[i] * 3)); M.geometry.boundingBox = s; M.geometry.boundingSphere = s.getBoundingSphere(new THREE.Sphere()); } }
    if (m.userData.never) { m.visible = false; m.geometry.setIndex([]); m.userData.ends = STEPS.map(() => 0); }
  }
  log(`draw order: always ${count[0]}, gear down ${count[1]}, bays open ${count[2]}, seen from nowhere ${count[3]} triangles; by piece size ${STEPS.slice(1).map((s, i) => `>${s}:${small[i + 1]}`).join(' ')}; ${(performance.now() - t0).toFixed(0)} ms`);
}

// Per frame: pieces smaller than `px` pixels are left out. focal = image height in pixels / (2 tan(fov/2)). Small things that would only sparkle
// go earlier: what sits behind the dark canopy, and the bright metal and wheel hardware of the landing gear. A piece that has gone comes back
// at once when it is large enough again, but has to shrink a good deal further before it goes, so nothing blinks at a threshold.
const c = new THREE.Vector3(), EARLY = [[/^(cockpit|seat|suit|webbing|helmet|screen|handle|hud|brass)/, 2.6], [/^(metalBare|oleo|hose|gearWhite|rubber|warnRed)/, 1.8]];
const reach = min => { let k = STEPS.length - 1; while (k > 1 && STEPS[k - 1] < min) k--; return k; };
export function trimToView(merged, eye, focal, px, gear, bays) {
  let n = 0; for (const m of merged) { const u = m.userData; if (!u.ends) continue; if (u.only) u.show = u.only === 1 ? gear || bays : bays; const s = m.geometry.boundingSphere; c.copy(s.center).applyMatrix4(m.matrixWorld); const d = Math.max(.1, c.distanceTo(eye) - s.radius), min = px * d / focal * (u.early ??= (EARLY.find(e => e[0].test(m.name.split(':')[2] || '')) || [0, 1])[1]); let k = reach(min); if (k < u.k) k = Math.min(u.k, reach(min * .8)); if (u.k !== k) { u.k = k; m.geometry.setDrawRange(0, u.ends[k]); } n += u.ends[k]; } return n / 3;
}
