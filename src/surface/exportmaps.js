// Ordinary texture maps for the GLB export, sampled from the same baked layout and with the same paint formulas as the live shader (skin.js); only its extra flake lobe has no counterpart in glTF. The live atlas is mirrored, so the export map is twice as tall:
// starboard half first, port half second. The inner faces of the fins get their own patch in an empty corner (PATCH metres back along both axes).
import * as THREE from 'three';
const PATCH = 12.6;
import { TYPES } from './layout.js';
import { SIZE, SDF, CAMO_W, CAMO_H, FIN_Y0, FIN_H, canvas } from './bake.js';
import { BELLY_EDGE } from './skin.js';
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); }, toS = x => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
// The live shader runs its soft noise round the body (skin.js, girth). Here the missing coordinate comes from the measured cross-sections, on a coarse grid per chart.
const GX = 190, GY = 90;
function girthGrid(P) {
  const G = [0, 1, 2, 3].map(() => new Float32Array((GX + 1) * (GY + 1))), span = [6.8, 6.8, SIZE - 13.6, SIZE - 13.6]; // grid 3: |z| of the side chart
  for (let c = 0; c < 3; c++) for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) { const x = -Math.min(18.9, Math.max(.05, i / GX * SIZE)), v = j / GY * span[c]; let g;
    if (c < 2) { const z = Math.min(v, P.width(x)); g = c ? z + P.y(x, z, 'lo') : z - P.y(x, z, 'up'); } else { const y = v - 2.1, up = y > P.chineY(x); g = P.z(x, y, up ? 'up' : 'lo'); G[3][j * (GX + 1) + i] = g; g += up ? -y : y; } G[c][j * (GX + 1) + i] = g; }
  return (c, a, m) => { const u = Math.min(GX - .001, a / SIZE * GX), v = Math.min(GY - .001, m / span[c] * GY), i = u | 0, j = v | 0, s = u - i, t = v - j, g = G[c], o = j * (GX + 1) + i; return (g[o] * (1 - s) + g[o + 1] * s) * (1 - t) + (g[o + GX + 1] * (1 - s) + g[o + GX + 2] * s) * t; };
}
export async function exportMaps({ colour, layout, size = 2048, textures, lineSize, regionSize, noiseSize }) {
  const C = k => { const c = new THREE.Color(colour(k)); return [c.r, c.g, c.b]; }, light = C('camoLight'), dark = C('camoDark'), edge = C('edgeTreatment'), edgeLow = edge.map(v => v * BELLY_EDGE), rad = C('radome'), heatC = C('heatPanel'), hf = THREE.DataUtils.fromHalfFloat;
  const LA = textures.lines.a.image.data, LB = textures.lines.b?.image.data, R = textures.region.image.data, K = textures.camo.image.data, Z = textures.noise.image.data, px = SIZE / size, cv = [0, 1, 2].map(() => { const c = canvas(size); c.height = size * 2; return c; }), gx = cv.map(c => c.getContext('2d')), im = gx.map(g => g.createImageData(size, size * 2));
  const sdf = v => cl((v / 255 - .50196) * 2 * SDF / px + .5), noise = (u, v, ch) => Z[(((((v * noiseSize) | 0) % noiseSize + noiseSize) % noiseSize) * noiseSize + ((((u * noiseSize) | 0) % noiseSize + noiseSize) % noiseSize)) * 4 + ch] / 255, cov = (d, h) => cl((d + h) / px + .5) - cl((d - h) / px + .5);
  const girth = girthGrid(layout.profile), lf = 1 - .7 * ss(.008, .022, px * 1.1), c = [0, 0, 0], lut = new Uint8ClampedArray(4097).map((_, i) => toS(i / 4096)); for (let row = 0; row < size * 2; row++) { const side = row < size ? 1 : -1, j = row % size;
    if (j % 256 === 0) await new Promise(r => setTimeout(r)); // keep the page responsive
    for (let i = 0; i < size; i++) {
      const o = (row * size + i) * 4; let a = (i + .5) * px, m = (j + .5) * px; const inner = a < 5 && m > 3.3 && m < 6.7; if (inner) { a += PATCH; m += PATCH; } const chart = m < 6.8 ? 0 : m < 13.6 ? 1 : 2, y = m - 15.7, r = (((m / SIZE * regionSize) | 0) * regionSize + ((a / SIZE * regionSize) | 0)) * 4, z = chart === 0 ? m : m - 6.8, fin = chart === 2 && a > 12.9 && y > .5, gi = fin ? m : chart < 2 && z > 2.05 && a > 8.4 ? z : girth(chart, a, m - [0, 6.8, 13.6][chart]), gv = gi * .27 + .31, n1 = noise(a * .27 + .31, gv, 0), n2 = noise(a * .27 + .31, gv, 1), soft = (n1 - .5) * .6 + (n2 - .5) * .4;
      const su = a * .55 + gi * .06 + .17, sv = (gi + side * .23 * (fin ? 1.9 : chart < 2 ? z : girth(3, a, m - 13.6))) * 1.6 + .17, n3 = noise(su, sv, 0), streak = n3 - .5, fine = noise(su, sv, 1) - .5; // cloud along the airflow
      const cj = Math.min(CAMO_H - 1, ((fin ? ((side > 0 ? 0 : 2) + (inner ? 1 : 0) + .04 + cl((y - FIN_Y0) / FIN_H) * .92) * .25 : (side * Math.min(m, 6.79) + 6.8) / 13.6) * CAMO_H) | 0), ck = (cj * CAMO_W + Math.min(CAMO_W - 1, (a / SIZE * CAMO_W) | 0)) * 4, camo0 = fin ? K[ck + 2] / 255 : chart === 0 ? K[ck] / 255 : .42, camo = cl(camo0 + (n2 - .5) * .9 * camo0 * (1 - camo0));
      const tone = R[r + 1] / 255 - .50196, st = R[r + 2] / 255, dirt = Math.max(0, st - .506) * 2, rub = Math.max(0, .498 - st) * 2, sp = sdf(R[r + 3]);
      // same edge distances as skin.js: fins and tail booms are computed, the rest comes from the region texture
      let es = (R[r] / 255 - .50196) * 2 * SDF; if (fin) es = Math.max(.215 + (13.045 - a) * .9021 + (y - .53) * .4315, .16 - (3.384 - y) * 1.13, .235 - (17.15 - a) * .9021 + (y - .53) * .4315); else if (chart < 2 && a > 16.9 && z > .95 && z < 1.98) es = Math.max(es, .2 - (z + 16.2 - a) * .7071);
      const ed = cl(es / px + .5), frame = a < 5.86 && a > 2.3 && (chart === 0 ? z < .62 : chart === 2 && y > .4), seal = frame ? 0 : cov(es + .009, .0045) * (1 - ss(.006, .015, px)), slim = chart < 2 && z > 2.3 && (a - 6.6 - .9004 * z) * .7432 < .4 && a < 13.2 ? cov(es + .037, .02) : 0, lite = Math.max(ed, slim * .6);
      const g0 = 1 + tone * .85 + soft * .10 + streak * .08 + fine * .05; for (let k = 0; k < 3; k++) c[k] = (light[k] + (dark[k] - light[k]) * camo) * g0; let me = .8 + tone * .5 + soft * .06, ro = .53 + camo * .03 + soft * .14 + streak * .07 + fine * .08 - tone * .7;
      const mix = (t, col, mm, rr) => { if (t > 0) { for (let k = 0; k < 3; k++) c[k] += (col[k] - c[k]) * t; me += (mm - me) * t; ro += (rr - ro) * t; } }; mix(lite, chart === 1 ? edgeLow : edge, .1, .58);
      if (chart === 0 && a > 15.86 && z < .155) { const st = 1 - ss(.081 - px, .081 + px, z), t = ss(15.86, 16, a) * .85; for (let k = 0; k < 3; k++) c[k] += (edge[k] * .92 * (1 - st) + dark[k] * .8 * st - c[k]) * t; me += (.12 + .43 * st - me) * t; }
      if (sp > 0) { if (a < 1.7) mix(sp, rad, .55, .5); else if (a > 15.2) { /* the sealing band is modelled */ } else if (chart === 0 && a > 10) mix(sp, heatC, .08, .56); else mix(sp, [.012, .011, .012], 0, .2); }
      if (chart === 0 && side < 0) mix(sdf(K[ck + 1]), heatC, .08, .56);
      const f = (1 - dirt * (.05 + .05 * n2 + .11 * n3)) * (1 + rub * .05 * n2); let dk = seal * .5, tn = 0, fa = 0, nx = 0, ny = 0;
      const li = Math.min(lineSize - 1, (a / SIZE * lineSize) | 0), lj = Math.min(lineSize - 1, (m / SIZE * lineSize) | 0), lo = (lj * lineSize + li) * 4, dx = a - (li + .5) * SIZE / lineSize, dy = m - (lj + .5) * SIZE / lineSize;
      for (let z = 0; z < 2; z++) { const L = z ? LB : LA; if (!L || L[lo + 3] === 0) continue; const code = hf(L[lo + 3]); if (code < .5) continue; const only = Math.floor(code / 16 + .01); if (only && (only === 1) !== (side > 0)) continue; const T = TYPES[Math.round(code % 16)]; if (T[2] > 0 && T[2] < .25) continue; /* tape edges fade out long before this map's pixel size */ const th = hf(L[lo + 1]), tx = Math.cos(th), ty = Math.sin(th), d = hf(L[lo]) - dx * ty + dy * tx;
        if (T[4]) { const s = hf(L[lo + 2]) + (dx * tx + dy * ty) / T[5], u = (s - Math.floor(s) - .5) * T[5]; fa = Math.max(fa, px > T[4] ? cov(d, T[4]) * 1.571 * T[4] / T[5] * 1.5 : cl((T[4] - Math.hypot(u, d)) / px + .5)); }
        else { let q = cov(d, T[0]) * lf; const e0 = hf(L[lo + 2]); if (Math.abs(e0) > .1) q *= cl((Math.abs(e0) - .25 - Math.sign(e0) * (dx * tx + dy * ty)) / px + .5); /* real line ends */ dk = Math.max(dk, q * T[2]); if (Math.abs(q * T[3]) > Math.abs(tn)) tn = q * T[3]; if (T[2] && Math.abs(d) < px) { const g = -Math.sign(d) * T[1] / px * .8; nx += g * -ty; ny += g * tx; } } }
      const k = f * (1 + cl(tn, -.3, .5) * (1 - ed)) * (1 - fa * .62) * (1 - dk * .72), nz = 1 / Math.hypot(nx, ny, 1);
      for (let q = 0; q < 3; q++) im[0].data[o + q] = lut[(cl(c[q] * k) * 4096) | 0]; im[1].data[o] = 255; im[1].data[o + 1] = 255 * cl(ro + dirt * (.03 + .1 * n3) - rub * .03 + dk * .2, .3, .92); im[1].data[o + 2] = 255 * cl((me - dirt * .08) * (1 - dk * .5));
      im[2].data[o] = 127.5 + 127.5 * nx * nz; im[2].data[o + 1] = 127.5 - 127.5 * ny * nz; im[2].data[o + 2] = 127.5 + 127.5 * nz; for (const q of im) q.data[o + 3] = 255; // green points up, the glTF convention
    }
  }
  const T = gx.map((g, i) => { g.putImageData(im[i], 0, 0); const t = new THREE.CanvasTexture(cv[i]); t.flipY = false; t.anisotropy = 8; return t; }); T[0].colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: T[0], roughnessMap: T[1], metalnessMap: T[1], normalMap: T[2], roughness: 1, metalness: 1, normalScale: new THREE.Vector2(1, -1) }); material.name = 'skin';
  return { map: T[0], roughnessMap: T[1], metalnessMap: T[1], normalMap: T[2], canvases: { color: cv[0], orm: cv[1], normal: cv[2] }, material };
}

// Gives every skin triangle its place in the two-sided export map. `root` is the aircraft at rest, `material` the one returned above.
export function splitAtlas(root, material) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), P = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3(); let count = 0;
  root.traverse(o => {
    if (!o.isMesh) return; const mats = [o.material].flat(); if (!mats.includes(material)) return;
    const g = o.geometry, A = g.attributes, idx = g.index ? g.index.array : Uint32Array.from({ length: A.position.count }, (_, i) => i), groups = g.groups.length ? g.groups : [{ start: 0, count: idx.length, materialIndex: 0 }], src = [], uv = [], out = [], map = new Map(), next = new THREE.BufferGeometry(); M.multiplyMatrices(inv, o.matrixWorld);
    for (const gr of groups) { const start = out.length, skin = mats[gr.materialIndex ?? 0] === material;
      for (let t = gr.start; t < Math.min(gr.start + gr.count, idx.length); t += 3) {
        const I = [idx[t], idx[t + 1], idx[t + 2]]; let key = 0, f = null;
        if (skin) { I.forEach((v, k) => P[k].fromBufferAttribute(A.position, v).applyMatrix4(M)); const x = (P[0].x + P[1].x + P[2].x) / 3, y = (P[0].y + P[1].y + P[2].y) / 3, z = (P[0].z + P[1].z + P[2].z) / 3, side = z < 0 ? -1 : 1, q = (A.uv.getY(I[0]) + A.uv.getY(I[1]) + A.uv.getY(I[2])) / 3 * SIZE, chart = q < 6.8 ? 0 : q < 13.6 ? 1 : 2, fin = x < -12.9 && Math.abs(z) > 1.3 && (chart === 2 ? q - 15.7 > .5 : y > .74);
          n.subVectors(P[1], P[0]).cross(e.subVectors(P[2], P[0])); const nl = Math.hypot(n.x, n.z) || 1, le = (n.x * .7432 + n.z * side * .6691) / nl > .9, nose = !fin && chart === 2 && x < -8.3 && y > -.2 && Math.abs(z) > 1.95 && (Math.abs(z) > 6.62 || le), wall = !fin && !le && chart < 2 && x < -8.3 && x > -9.7 && Math.abs(z) > 1.95 && Math.abs(z) < 2.35 && nl > .316 * n.length(); const inner = fin && n.z * side < 0; key = 1 + (side < 0 ? 1 : 0) + (inner ? 2 : 0) + (fin ? 4 + 4 * chart : 0) + (nose ? 16 : wall ? 18 : 0);
          f = nose ? (u, v, k) => { const p = P[k], az = Math.abs(p.z); return [(-p.x + (az > 6.62 ? 0 : .06 * .7432)) / SIZE, (Math.min(az, 6.79) - .06 * .6691) / SIZE / 2 + (side < 0 ? .5 : 0)]; } /* rounded noses of wings and stabilators take the edge band of the plan chart */ : wall ? (u, v, k) => [-P[k].x / SIZE, ((15.7 + P[k].y) / SIZE + (side < 0 ? 1 : 0)) / 2] /* the body side beside the wing root lies inside the wing's outline: side chart */ : (u, v) => { let a = u * SIZE, m = v * SIZE; if (fin && chart < 2) m = 15.7 + .53 + (m - 6.8 * chart - 1.49) * 1.8807; if (fin) m = Math.min(m, 18.96); /* the tip caps run just past the edge of the atlas */ if (inner) { a -= PATCH; m -= PATCH; } return [a / SIZE, (m / SIZE + (side < 0 ? 1 : 0)) / 2]; }; count++; }
        for (const [k, v] of I.entries()) { const id = v * 32 + key; let w = map.get(id); if (w === undefined) { w = src.length; map.set(id, w); src.push(v); const u0 = A.uv ? A.uv.getX(v) : 0, v0 = A.uv ? A.uv.getY(v) : 0; uv.push(...(f ? f(u0, v0, k) : [u0, v0])); } out.push(w); } }
      next.addGroup(start, out.length - start, gr.materialIndex ?? 0); }
    for (const [name, a] of Object.entries(A)) { if (name === 'uv') continue; const T = new a.array.constructor(src.length * a.itemSize); src.forEach((v, i) => { for (let k = 0; k < a.itemSize; k++) T[i * a.itemSize + k] = a.array[v * a.itemSize + k]; }); next.setAttribute(name, new THREE.BufferAttribute(T, a.itemSize, a.normalized)); }
    next.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); next.setIndex(out); if (mats.length === 1) next.clearGroups(); o.geometry = next;
  }); return count;
}
