// Turns the vector layout into a few small textures.
// Lines: every texel stores the line itself (signed distance at the texel centre, direction, phase along it, type), not a picture of it, so the
// shader can rebuild an exact, infinitely sharp groove at any zoom. Two layers hold the two nearest lines (corners, hatch edge + fastener row).
import * as THREE from 'three';
import { TYPES, OFF } from './layout.js';
export const SIZE = 19, SDF = .064, CAMO_W = 1024, CAMO_H = 736, FIN_Y0 = .4, FIN_H = 3.1;
const half = THREE.DataUtils.toHalfFloat, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function bakeLines(layout, N, layers = 2) {
  const px = SIZE / N, band = Math.max(px * 6, .062), n2 = N * N, A = new Uint16Array(n2 * 4), B = layers > 1 ? new Uint16Array(n2 * 4) : null, sa = new Float32Array(n2).fill(1e3), sb = B && new Float32Array(n2).fill(1e3);
  for (const l of layout.lines) {
    const hw = TYPES[l.type][4] || TYPES[l.type][0], code = half(l.type + 16 * l.side), last = l.path.length - 2, closed = Math.hypot(l.path[0][0] - l.path[last + 1][0], l.path[0][1] - l.path[last + 1][1]) < 1e-4;
    for (let k = 0; k <= last; k++) {
      const p = l.path[k], q = l.path[k + 1], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L < 1e-5) continue;
      const tx = dx / L, ty = dy / L, nx = -ty, ny = tx, rate = (q[2] - p[2]) / L, th = half(Math.atan2(ty, tx)), ext = Math.min(hw * .8, .02), e0 = px * .5 + (k || closed ? ext : 0), e1 = px * .5 + (k < last || closed ? ext : 0), c0 = hw > .01 && !k && !closed ? 0 : hw, c1 = hw > .01 && k === last && !closed ? 0 : hw; // free ends of wide strips stop where they are drawn: past that the texels run out in steps
      const turn = (a, b, c) => Math.abs(Math.sin(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))) > .15, P = l.path, cut0 = B && (k ? turn(P[k - 1], p, q) : !closed || turn(P[last], p, q)), cut1 = B && (k < last ? turn(p, q, P[k + 2]) : !closed || turn(p, q, P[1]));
      const mx = band + e0, j0 = Math.max(0, Math.floor((Math.min(p[1], q[1]) - mx) / px)), j1 = Math.min(N - 1, Math.ceil((Math.max(p[1], q[1]) + mx) / px));
      for (let j = j0; j <= j1; j++) {
        const y = (j + .5) * px - p[1]; let x0 = -1e9, x1 = 1e9; // |x nx + y ny| < band and -e0 < x tx + y ty < L + e1
        if (Math.abs(nx) > 1e-6) { const u = (-band - y * ny) / nx, v = (band - y * ny) / nx; x0 = Math.max(x0, Math.min(u, v)); x1 = Math.min(x1, Math.max(u, v)); } else if (Math.abs(y * ny) > band) continue;
        if (Math.abs(tx) > 1e-6) { const u = (-e0 - y * ty) / tx, v = (L + e1 - y * ty) / tx; x0 = Math.max(x0, Math.min(u, v)); x1 = Math.min(x1, Math.max(u, v)); } else { const s = y * ty; if (s < -e0 || s > L + e1) continue; }
        const i0 = Math.max(0, Math.ceil((x0 + p[0]) / px - .5)), i1 = Math.min(N - 1, Math.floor((x1 + p[0]) / px - .5));
        for (let i = i0; i <= i1; i++) {
          const x = (i + .5) * px - p[0], d = x * nx + y * ny, s = x * tx + y * ty, over = Math.max(0, -s, s - L), foot = Math.abs(d) - hw - px * .75, sc = (foot < 0 ? Math.abs(d) * .01 + (TYPES[l.type][3] && !TYPES[l.type][2] && hw > .01 ? 1e-4 : 0) : foot) + over * .5, id = j * N + i;
          let D = A; if (sc < sa[id]) { if (B && sa[id] < sb[id]) { sb[id] = sa[id]; for (let c = 0; c < 4; c++) B[id * 4 + c] = A[id * 4 + c]; } sa[id] = sc; } else if (B && sc < sb[id]) { sb[id] = sc; D = B; } else continue;
          const o = id * 4; let ph = p[2] + s * rate; ph -= Math.floor(ph / 8) * 8;
          if (!TYPES[l.type][4]) ph = s < L - s ? (cut0 && s < .1 ? -(.25 + s + c0) : 0) : cut1 && L - s < .1 ? .25 + L - s + c1 : 0; // solid lines: distance to a real end or corner instead, so corners meet without overshooting
          D[o] = half(d); D[o + 1] = th; D[o + 2] = half(ph); D[o + 3] = code;
        }
      }
    }
  }
  const tex = d => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  return { a: tex(A), b: B && tex(B) };
}

// Signed distance (positive inside) to a polygon, written as max() into a float field.
function polySDF(F, W, H, px, py, pts, map = d => d, ox = 0, oy = 0) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const i0 = Math.max(0, Math.floor((x0 - SDF - ox) / px)), i1 = Math.min(W - 1, Math.ceil((x1 + SDF - ox) / px)), j0 = Math.max(0, Math.floor((y0 - SDF - oy) / py)), j1 = Math.min(H - 1, Math.ceil((y1 + SDF - oy) / py)), n = pts.length;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = (i + .5) * px + ox, y = (j + .5) * py + oy; let d = 1e9, ins = false;
    for (let a = 0, b = n - 1; a < n; b = a++) { const p = pts[a], q = pts[b], ex = q[0] - p[0], ey = q[1] - p[1], wx = x - p[0], wy = y - p[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12), 0, 1), u = wx - ex * t, v = wy - ey * t; d = Math.min(d, u * u + v * v); if ((p[1] > y) !== (q[1] > y) && x < ex * (y - p[1]) / ey + p[0]) ins = !ins; }
    const s = enc(map((ins ? 1 : -1) * Math.sqrt(d))), k = j * W + i; if (s > F[k]) F[k] = s;
  }
}
function boxBlur(F, W, H, r) { // two passes of a box, good enough for sprayed edges
  const T = new Float32Array(F.length); for (let n = 0; n < 2; n++) {
    for (let j = 0; j < H; j++) { let s = 0, o = j * W; for (let i = -r; i <= r; i++) s += F[o + clamp(i, 0, W - 1)]; for (let i = 0; i < W; i++) { T[o + i] = s / (2 * r + 1); s += F[o + Math.min(W - 1, i + r + 1)] - F[o + Math.max(0, i - r)]; } }
    for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += T[clamp(j, 0, H - 1) * W + i]; for (let j = 0; j < H; j++) { F[j * W + i] = s / (2 * r + 1); s += T[Math.min(H - 1, j + r + 1) * W + i] - T[Math.max(0, j - r) * W + i]; } }
  } return F;
}
const enc = d => clamp(Math.round(128 + d / SDF * 127), 0, 255);

// R edge-treatment distance, G panel tone, B staining, A special surfaces (radome, heat panel, grille, titanium) distance
export function bakeRegions(layout, N) {
  const px = SIZE / N, E = new Uint8Array(N * N), Q = new Uint8Array(N * N), D = new Uint8Array(N * N * 4), D4 = new Uint32Array(D.buffer);
  for (const b of layout.bands) { // convex outline with a treatment width per edge
    const off = [OFF.U, OFF.L, OFF.S][b.chart], pts = b.outline.map(p => [-p[0], p[1] + off]), n = pts.length, c = pts.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    const ed = pts.map((p, i) => { const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); let nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, o = nx * p[0] + ny * p[1]; if (nx * c[0] + ny * c[1] < o) { nx = -nx; ny = -ny; o = -o; } return [nx, ny, o, b.w[i]]; });
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), j1 = Math.min(N - 1, Math.ceil((Math.max(...ys) + .03) / px)), i1 = Math.min(N - 1, Math.ceil((Math.max(...xs) + .03) / px));
    for (let j = Math.max(0, Math.floor((Math.min(...ys) - .03) / px)); j <= j1; j++) for (let i = Math.floor((Math.min(...xs) - .03) / px); i <= i1; i++) {
      const x = (i + .5) * px, y = (j + .5) * px; let ins = 1e9, s = -1; for (const e of ed) { const d = e[0] * x + e[1] * y - e[2]; if (d < ins) ins = d; if (e[3] && e[3] - d > s) s = e[3] - d; }
      if (ins < -.03) continue; const k = j * N + i; s = enc(Math.min(s, ins + .04)); if (s > E[k]) E[k] = s;
    }
  }
  const cv = canvas(N), g = cv.getContext('2d', { willReadFrequently: true }), K = N / SIZE; g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, N, N);
  for (const p of layout.polys) {
    if (p.raw) continue;
    if (p.kind === 'tone') { const v = clamp(Math.round(128 + p.tone * 255), 0, 255); g.fillStyle = `rgba(${v},${v},${v},.8)`; g.beginPath(); p.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0] * K, q[1] * K)); g.closePath(); g.fill(); }
    else if (p.kind === 'edge' || p.kind === 'frame') polySDF(E, N, N, px, px, p.pts); else if (p.kind === 'rim') { g.strokeStyle = 'rgba(152,152,152,.75)'; g.lineWidth = p.rim * 2 * K; g.lineJoin = 'miter'; g.beginPath(); p.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0] * K, q[1] * K)); g.closePath(); g.stroke(); } else polySDF(Q, N, N, px, px, p.pts);
  }
  const n = 512, k = n / SIZE, St = new Float32Array(n * n); // stains: plume that widens and fades aft
  for (const s of layout.stains) { const i0 = Math.max(0, Math.floor((s.a - .06) * k)), i1 = Math.min(n - 1, Math.ceil((s.a + s.l) * k)); for (let i = i0; i <= i1; i++) { const u = clamp((i / k - s.a) / s.l, 0, 1), w = s.w * (.5 + .5 * u), f = s.k * (s.k < 0 ? Math.sin(Math.PI * u) : (1 - u) ** 1.4); for (let j = Math.max(0, Math.floor((s.m - w) * k)); j <= Math.min(n - 1, Math.ceil((s.m + w) * k)); j++) { const v = 1 - ((j / k - s.m) / w) ** 2; if (v > 0) { const o = j * n + i, z = f * v; St[o] = Math.abs(z) > Math.abs(St[o]) ? z : St[o]; } } } }
  boxBlur(St, n, n, 1); const G = new Uint32Array(g.getImageData(0, 0, N, N).data.buffer), r = N / n;
  for (let j = 0, o = 0; j < N; j++) { const q = Math.min(n - 1.001, Math.max(0, (j + .5) / r - .5)), a = (q | 0) * n, f = q - (q | 0); for (let i = 0; i < N; i++, o++) { const p = Math.min(n - 1.001, Math.max(0, (i + .5) / r - .5)), b = p | 0, e = p - b, u = a + b, st = (St[u] * (1 - e) + St[u + 1] * e) * (1 - f) + (St[u + n] * (1 - e) + St[u + n + 1] * e) * f; D4[o] = E[o] | ((G[o] & 255) << 8) | ((128 + st * 127) & 255) << 16 | Q[o] << 24; } }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Outline of a blob: a rounded curve, bent by a few centimetres of slow noise. Blurring gives it a sprayed edge (about 0.12 m wide on the flying surfaces,
// 0.25 m on the body, as in b25); a second, finer noise then pushes that edge in and out and varies the density inside, so it does not look like a sticker.
const vn = (x, y, o) => { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + o * 74.7) * 43758.5453; return s - Math.floor(s) - .5; }, x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v), a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1); return a + (b - a) * p + (c - a + (a - b - c + d) * p) * q; };
function blobPath(g, p) {
  const n = p.length, C = k => p[(k + n) % n], w = (x, y, s) => vn(x * .012, y * .012, s) * 9; g.beginPath(); // Catmull-Rom: the curve passes through the measured points
  for (let i = 0; i < n; i++) { const [A, B, D, E] = [C(i - 1), C(i), C(i + 1), C(i + 2)]; for (let k = 0; k < 12; k++) { const t = k / 12, at = q => .5 * (2 * B[q] + (D[q] - A[q]) * t + (2 * A[q] - 5 * B[q] + 4 * D[q] - E[q]) * t * t + (3 * B[q] - A[q] - 3 * D[q] + E[q]) * t * t * t), x = at(0), y = at(1); g[i || k ? 'lineTo' : 'moveTo'](x + w(x, y, 1), y + w(x, y, 3)); } } g.closePath();
}
// R camouflage in plan with the true sign of z (row 0 is z = -6.8), G one-sided special surfaces, B camouflage of the four fin faces
export function bakeCamo(layout, noise) {
  const W = CAMO_W, H = CAMO_H, kx = W / SIZE, kz = H / 13.6, blob = (list, r) => { const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; list(g); const d = g.getImageData(0, 0, W, H).data, F = new Float32Array(W * H); for (let i = 0; i < F.length; i++) F[i] = d[i * 4]; return boxBlur(F, W, H, r); };
  const plan = soft => blob(g => layout.camo.forEach(b => { if (!!b[2] !== soft) return; const v = Math.round(b[0] * 255); g.globalCompositeOperation = 'lighten'; g.fillStyle = `rgb(${v},${v},${v})`; blobPath(g, b[1].map(p => [-p[0] * kx, (p[1] + 6.8) * kz])); g.fill(); }), soft ? 7 : 3), U0 = plan(false), U1 = plan(true);
  const V0 = blob(g => layout.fins.forEach((b, f) => { blobPath(g, b.map(p => [-p[0] * kx, (f + .04 + (p[1] - FIN_Y0) / FIN_H * .92) / 4 * H])); g.fill(); }), 3);
  const N = noise.image.width, z = noise.image.data, q = N / 512, nz = (i, j, c) => z[(((j * q | 0) % N) * N + ((i * q | 0) % N)) * 4 + c] / 255 - .5, U = new Float32Array(W * H), V = new Float32Array(W * H);
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
    const a = nz(i, j, 0), b = nz(i + 97, j + 211, 1), c = nz(i + 301, j + 59, 1), e = nz(i + 173, j + 400, 0), at = (F, s) => F[clamp(Math.round(j + (e * 7 + c * 5) * s), 0, H - 1) * W + clamp(Math.round(i + (a * 7 + b * 5) * s), 0, W - 1)], den = 1 + a * .16 + b * .12;
    U[k] = Math.min(255, Math.max(at(U0, 1), at(U1, 1.8)) * den); V[k] = Math.min(255, at(V0, .8) * den);
  }
  const F = new Uint8Array(W * H); for (const p of layout.polys) if (p.raw) polySDF(F, W, H, 1 / kx, 1 / kz, p.raw.map(q => [-q[0], q[1] + 6.8]));
  const D = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { D[i * 4] = U[i]; D[i * 4 + 1] = F[i]; D[i * 4 + 2] = V[i]; D[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// Tiling noise. R soft cloud, G finer cloud, BA surface slope of a fine orange-peel height field. Mipmaps average it to neutral grey with distance.
const SD = [.1127, .1283, .099];
export function bakeNoise(N = 512, seed = 7) {
  const rnd = new Float32Array(65536); let s = seed * 7919 + 1; for (let i = 0; i < 65536; i++) { s = (s * 1664525 + 1013904223) >>> 0; rnd[i] = s / 4294967296; }
  const layer = (cells, ch) => { // gradient noise: value noise showed its square cells as a faint cloth pattern from close by
    const F = new Float32Array(N * N), o = ch * 977, X0 = new Int32Array(N), U = new Float32Array(N), V = new Float32Array(N), gr = new Float32Array(cells * cells * 2);
    for (let i = 0; i < cells * cells; i++) { const a = rnd[(i + o) & 65535] * 6.28318; gr[i * 2] = Math.cos(a); gr[i * 2 + 1] = Math.sin(a); } for (let i = 0; i < N; i++) { const x = i / N * cells, f = x - (x | 0); X0[i] = x | 0; U[i] = f; V[i] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let j = 0, k = 0; j < N; j++) { const fy = U[j], v = V[j], ra = X0[j] * cells, rb = ((X0[j] + 1) % cells) * cells; for (let i = 0; i < N; i++, k++) { const x0 = X0[i], x1 = (x0 + 1) % cells, fx = U[i], u = V[i], a = (ra + x0) * 2, b = (ra + x1) * 2, c = (rb + x0) * 2, d = (rb + x1) * 2, A = gr[a] * fx + gr[a + 1] * fy, B = gr[b] * (fx - 1) + gr[b + 1] * fy, C = gr[c] * fx + gr[c + 1] * (fy - 1), D = gr[d] * (fx - 1) + gr[d + 1] * (fy - 1), p = A + (B - A) * u; F[k] = p + (C + (D - C) * u - p) * v; } } return F; };
  const fbm = (c, n, ch, sd) => { const F = new Float32Array(N * N); let a = .5, t = 0; for (let k = 0; k < n; k++) { const L = layer(c << k, ch + k); for (let i = 0; i < F.length; i++) F[i] += L[i] * a; t += a; a *= .55; } let s1 = 0, s2 = 0; for (const x of F) { s1 += x; s2 += x * x; } const mean = s1 / F.length, k = sd / Math.sqrt(s2 / F.length - mean * mean); for (let i = 0; i < F.length; i++) F[i] = .5 + (F[i] - mean) * k; return F; };
  // The clouds are read through a slow bend, so no lattice direction is left. sd = spread of the earlier noise, which all paint amplitudes were tuned with.
  const bend = (F, c, a, ch) => { const P = layer(c, ch), Q = layer(c, ch + 1), H = new Float32Array(F.length), M = N - 1; for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const x = i + (P[k] * a + 1) * N, y = j + (Q[k] * a + 1) * N, x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0, r0 = (y0 & M) * N, r1 = ((y0 + 1) & M) * N, p = x0 & M, q = (x0 + 1) & M; H[k] = (F[r0 + p] * (1 - u) + F[r0 + q] * u) * (1 - v) + (F[r1 + p] * (1 - u) + F[r1 + q] * u) * v; } return H; };
  const R = bend(fbm(4, 5, 1, SD[0]), 5, .10, 31), G = bend(fbm(16, 4, 9, SD[1]), 11, .035, 37), O = fbm(24, 2, 17, SD[2]), D = new Uint8Array(N * N * 4), st = (v, k) => clamp(128 + (v - .5) * 255 * k, 0, 255);
  for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) { D[o * 4] = st(R[o], 1.7); D[o * 4 + 1] = st(G[o], 1.7); D[o * 4 + 2] = st(.5 + O[j * N + (i + 1) % N] - O[j * N + (i + N - 1) % N], 3); D[o * 4 + 3] = st(.5 + O[((j + 1) % N) * N + i] - O[((j + N - 1) % N) * N + i], 3); }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// Close-up layer, one tile = FINE metres, drawn with thin antialiased strokes. R hairline scratches (128 = none, brighter = polished, darker = filled with dirt),
// G rub marks: bundles of short parallel strokes left by hands, hoses and tools, B dry overspray: small sharp specks in drifts, A crisp mottling with wipe edges.
export const FINE = .46;
export function bakeFine(N = 1024, noise) {
  let s = 4711; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, k = N / FINE / 1000, C = [0, 1, 2].map(i => { const c = canvas(N), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = i ? '#000' : '#808080'; g.fillRect(0, 0, N, N); g.lineCap = 'round'; return g; });
  const tile = (x, y, m, f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) if (x + a > -m && x + a < N + m && y + b > -m && y + b < N + m) f(x + a, y + b); }; // the picture repeats without a seam
  const stroke = (g, x, y, a, l, bow, w, col, al) => tile(x, y, l, (u, v) => { const c = Math.cos(a), n = Math.sin(a); g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(u - c * l / 2, v - n * l / 2); g.quadraticCurveTo(u - n * bow, v + c * bow, u + c * l / 2, v + n * l / 2); g.stroke(); });
  for (let i = 0; i < 260; i++) { const a = r() < .55 ? (r() - .5) * .7 : r() * Math.PI, l = (6 + 90 * r() ** 2.6) * k, up = r() < .68; stroke(C[0], r() * N, r() * N, a, l, (r() - .5) * l * .16, (.18 + .42 * r() ** 2) * k, up ? '#fff' : '#000', (.16 + .5 * r() ** 2) * (up ? 1 : .8)); }
  for (let i = 0; i < 30; i++) { const x = r() * N, y = r() * N, a = r() * Math.PI, n = 8 + r() * 26, l = (9 + 34 * r()) * k, sp = (3 + 9 * r()) * k, bow = (r() - .5) * l * .5, al = .12 + .3 * r(); for (let j = 0; j < n; j++) { const o = (r() + r() - 1) * sp; stroke(C[1], x - Math.sin(a) * o + (r() - .5) * l * .4, y + Math.cos(a) * o, a + (r() - .5) * .09, l * (.3 + r() * .8), bow, (.2 + .5 * r()) * k, '#fff', al); } }
  const Z = noise.image.data, M = noise.image.width, z = (x, y, c) => Z[(((y * M | 0) % M) * M + ((x * M | 0) % M)) * 4 + c] / 255;
  for (let i = 0; i < 15000; i++) { const x = r(), y = r(), d = z(x, y, 0); if (d + (r() - .5) * .25 < .56) continue; const q = (.16 + .5 * r() ** 4) * k; tile(x * N, y * N, 4 * k, (u, v) => { C[2].globalAlpha = .25 + .65 * r(); C[2].fillStyle = '#fff'; C[2].beginPath(); C[2].ellipse(u, v, q * (1 + r()), q, 0, 0, 7); C[2].fill(); }); }
  const D = new Uint8Array(N * N * 4), P = C.map(g => g.getImageData(0, 0, N, N).data), bil = (x, y, c) => { const u = x * M, v = y * M, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p, q) => Z[((q & (M - 1)) * M + (p & (M - 1))) * 4 + c]; return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) / 255 - .5; };
  for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) { const x = i / N, y = j / N, a = bil(x, y * 2, 0), b = bil(x * 2, y * 3 + .3, 1), e = a + b * .35, f = bil(x * 5, y * 6, 1); // steep steps where the cloud crosses two levels: the outline of a wiped or oversprayed patch
    D[o] = P[0][o]; D[o + 1] = P[1][o]; D[o + 2] = P[2][o]; D[o + 3] = clamp(128 + 46 * clamp(e / .03, -1, 1) * Math.exp(-Math.abs(e) * 5) + 34 * clamp((e - .22) / .02, -1, 1) * Math.exp(-Math.abs(e - .22) * 7) + f * 62, 0, 255); }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
