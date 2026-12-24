// Turns the part tree into a few draw calls. The original named meshes stay in the scene graph on a hidden layer: they are used
// for picking and labels, and are swapped back in for the exploded view.
// A mesh is merged with others of the same material that share the same nearest moving ancestor, so every joint keeps working.
import * as THREE from 'three';

export const HIDDEN_LAYER = 5;
const near = (a, b) => { for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i] - b.elements[i]) > 1e-6) return false; return true; };

export function sampleJoint(j) { return j.signed ? [-1, -.45, .5, 1] : [0, .15, .4, .7, 1]; }

// Which objects does each joint move? Found by driving every joint through its travel and comparing local matrices.
export function findMovers(jet, joints) {
  const objs = []; jet.traverse(o => { if (o !== jet) objs.push(o); }); const read = o => { if (o.matrixAutoUpdate) o.updateMatrix(); return o.matrix.clone(); }, movers = new Map(), shape = new Set();
  const base = objs.map(o => ({ m: read(o), v: o.visible, g: o.geometry, gv: o.geometry?.attributes.position?.version }));
  for (const [name, j] of Object.entries(joints)) { try { for (const t of sampleJoint(j)) { j.set(t); objs.forEach((o, i) => { const b = base[i]; if (!near(read(o), b.m) || o.visible !== b.v) { if (!movers.has(o)) movers.set(o, new Set()); movers.get(o).add(name); } if (o.geometry && (o.geometry !== b.g || o.geometry.attributes.position?.version !== b.gv || o.morphTargetInfluences)) shape.add(o); }); } } finally { j.set(j.default ?? 0); } }
  return { movers, shape };
}

export function mergeJet(jet, joints, log = () => {}) {
  jet.updateMatrixWorld(true); const { movers, shape } = findMovers(jet, joints); jet.updateMatrixWorld(true);
  const parts = [], loose = [], buckets = new Map();
  jet.traverse(o => { if (!o.isMesh) { if (o.isLine || o.isPoints || o.isSprite) loose.push(o); return; } if (o.isInstancedMesh || o.isSkinnedMesh || shape.has(o) || o.userData.noMerge) { loose.push(o); if (!o.isInstancedMesh) parts.push(o); return; }
    parts.push(o); let anchor = o; while (anchor && anchor !== jet && !movers.has(anchor)) anchor = anchor.parent; const mats = Array.isArray(o.material) ? o.material : [o.material], g = o.geometry, total = g.index ? g.index.count : g.attributes.position.count, groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) { const m = mats[gr.materialIndex]; if (!m || !gr.count) continue; const k = [anchor.uuid, m.uuid, o.castShadow, o.receiveShadow, o.renderOrder].join('|'); if (!buckets.has(k)) buckets.set(k, { anchor, material: m, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, items: [], slot: m.name }); buckets.get(k).items.push({ mesh: o, start: gr.start, count: Math.min(gr.count, total - gr.start) }); } });
  const merged = [], rel = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const b of buckets.values()) {
    const attrs = new Map(); for (const { mesh } of b.items) for (const [n, a] of Object.entries(mesh.geometry.attributes)) if (n !== 'tangent') attrs.set(n, Math.max(attrs.get(n) || 0, a.itemSize));
    // First pass: which vertices of each source are used by this material
    const plans = b.items.map(({ mesh, start, count }) => { const g = mesh.geometry, map = new Int32Array(g.attributes.position.count).fill(-1), list = [], idx = new Uint32Array(count); for (let i = 0; i < count; i++) { const s = g.index ? g.index.getX(start + i) : start + i; if (map[s] < 0) { map[s] = list.length; list.push(s); } idx[i] = map[s]; } return { mesh, list, idx }; });
    const nv = plans.reduce((s, p) => s + p.list.length, 0), ni = plans.reduce((s, p) => s + p.idx.length, 0), G = new THREE.BufferGeometry(), out = {}, index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), inv = b.anchor.matrixWorld.clone().invert(); for (const [n, s] of attrs) out[n] = new Float32Array(nv * s);
    let vo = 0, io = 0; const ranges = [];
    for (const { mesh, list, idx } of plans) { rel.multiplyMatrices(inv, mesh.matrixWorld); nm.getNormalMatrix(rel); const flip = rel.determinant() < 0;
      for (const [n, s] of attrs) { const a = mesh.geometry.attributes[n]; if (!a) continue; const o = out[n]; for (let i = 0; i < list.length; i++) { if (n === 'position') { v.fromBufferAttribute(a, list[i]).applyMatrix4(rel).toArray(o, (vo + i) * 3); } else if (n === 'normal') { v.fromBufferAttribute(a, list[i]).applyMatrix3(nm).normalize().toArray(o, (vo + i) * 3); } else for (let c = 0; c < a.itemSize; c++) o[(vo + i) * s + c] = a.getComponent(list[i], c); } }
      for (let i = 0; i < idx.length; i += 3) { index[io + i] = idx[i] + vo; index[io + i + 1] = idx[i + (flip ? 2 : 1)] + vo; index[io + i + 2] = idx[i + (flip ? 1 : 2)] + vo; } ranges.push({ start: io / 3, count: idx.length / 3, mesh }); vo += list.length; io += idx.length; }
    for (const [n, s] of attrs) G.setAttribute(n, new THREE.BufferAttribute(out[n], s)); G.setIndex(new THREE.BufferAttribute(index, 1)); G.computeBoundingSphere(); G.computeBoundingBox();
    const M = new THREE.Mesh(G, b.material); M.name = `merged:${b.anchor === jet ? 'static' : b.anchor.name || 'joint'}:${b.slot || 'material'}`; M.castShadow = b.cast; M.receiveShadow = b.receive; M.renderOrder = b.order; M.userData = { merged: true, ranges, anchor: b.anchor, still: b.anchor === jet, material: b.material, slot: b.slot }; merged.push(M);
  }
  for (const M of merged) M.userData.anchor.add(M);
  for (const p of parts) if (!loose.includes(p)) { p.userData.swapped = true; p.layers.set(HIDDEN_LAYER); }
  log(`merge: ${parts.length} parts -> ${merged.length} meshes (${merged.filter(m => m.userData.still).length} static), ${loose.length} left alone, ${movers.size} moving nodes`);
  return { merged, parts, loose, movers, showParts(on) { for (const m of merged) m.visible = !on; for (const p of parts) if (p.userData.swapped) p.layers.set(on ? 0 : HIDDEN_LAYER); } };
}

export const partInfo = mesh => { for (let o = mesh; o; o = o.parent) if (o.userData?.label) return { node: o, label: o.userData.label, info: o.userData.info || '' }; return null; };
