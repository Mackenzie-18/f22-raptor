// Shared vector layout of the skin: every panel joint, hatch, sealed tape, tile seam, fastener row, edge-treatment band,
// tone patch, stain and camouflage blob, in metres. Colour, roughness and normals are all generated from this one file.
// Charts match geo.js ATLAS: U upper plan |z|, L lower plan |z|, S side elevation. Atlas metres are a = -x, m = band offset + |z| or y.
// side: 0 both, 1 starboard only (z > 0), 2 port only (z < 0). The atlas is mirrored, so one-sided items are gated by the sign of z.
import { offsetPoly, sawtooth, monotone } from '../lib/geo.js';
import { bodyProfile } from './bodymap.js';

export const T = { NONE: 0, PANEL: 1, DOOR: 2, TAPE: 3, SEAM: 4, FAST: 5, FASTS: 6, HINGE: 7, WTAPE: 8, FASTW: 9, DASH: 10, LAP: 11 };
// half width (m), groove depth (m), darkening 0..1, tone shift, fastener radius (m), fastener pitch (m)
export const TYPES = [
  [0, 0, 0, 0, 0, 1], [.0017, .0008, .62, 0, 0, 1], [.0023, .0014, .82, 0, 0, 1], [.019, .00012, 0, .045, 0, 1], [.0009, .0003, .4, 0, 0, 1],
  [.0058, .0003, 0, 0, .0058, .052], [.0042, .0002, 0, 0, .0042, .031], [.0028, .0016, .7, 0, 0, 1], [.042, .00012, 0, -.03, 0, 1], [.0058, .0003, 0, 0, .0058, .16], [.0075, .0008, 0, .42, 0, 1],
  [.0005, .0001, .2, 0, 0, 1], // LAP: the masking-tape edge of a touched-up patch, only seen from close by
];
export const OFF = { U: 0, L: 6.8, S: 13.6 + 2.1 };
export const CHART = { U: 0, L: 1, S: 2 };
const isFast = t => TYPES[t][4] > 0;

// Front edge of the canopy frame, the shallow W seen in b01 and a18 (same points as the cut in cockpit-canopy.js).
const CANOPY_FRONT = [[-2.35, 0], [-2.42, .045], [-2.475, .092], [-2.525, .145], [-2.565, .20], [-2.605, .26], [-2.645, .31], [-2.695, .355], [-2.76, .40]];

export function createLayout(ref) {
  const lines = [], polys = [], bands = [], stains = [], P = bodyProfile(), det = Object.fromEntries((ref.details.value || ref.details).map(d => [d.id, d]));
  const S = n => { const v = ref.surfaces[n]; return v.outline ? v.outline.value || v.outline : (v.outlineSide.value || v.outlineSide); };

  // --- low level: a path is [[a, m, phase]...] in atlas metres
  const push = (chart, type, side, path) => {
    const out = [path[0]]; let i = 0;
    while (i < path.length - 1) { // merge collinear pieces so long joints stay exact
      let j = i + 1; for (let k = i + 2; k < path.length; k++) {
        const A = path[i], B = path[k], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1e-9; let ok = true;
        for (let q = i + 1; q < k && ok; q++) { const u = ((path[q][0] - A[0]) * dx + (path[q][1] - A[1]) * dy) / (l * l); ok = Math.abs((path[q][0] - A[0]) * dy - (path[q][1] - A[1]) * dx) / l < 2e-4 && Math.abs(A[2] + (B[2] - A[2]) * u - path[q][2]) < .04; }
        if (!ok) break; j = k;
      } out.push(path[j]); i = j;
    }
    lines.push({ chart: CHART[chart], type, side, path: out.map(p => [p[0], p[1] + OFF[chart], p[2]]) });
  };
  const phases = (pts, type) => { const pitch = TYPES[type][5], f = isFast(type); let s = 0; return (a, b, l) => { if (!f) { const r = [s, s + l]; s += l; return r; } const n = Math.max(1, Math.round(l / pitch)); const r = [s, s + n]; s += n; return r; }; };
  // Flat parts (wings, tails): one chart, points [x, |z|] or [x, y]
  const flat = (chart, type, pts, { closed = false, side = 0 } = {}) => {
    const q = closed ? [...pts, pts[0]] : pts, ph = phases(q, type);
    if (!isFast(type)) { let s = 0; push(chart, type, side, q.map((p, i) => { if (i) s += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]); return [-p[0], p[1], s]; })); return; }
    for (let i = 0; i + 1 < q.length; i++) { const l = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]); if (l < TYPES[type][5] * .8) continue; const [p0, p1] = ph(0, 0, l); push(chart, type, side, [[-q[i][0], q[i][1], p0], [-q[i + 1][0], q[i + 1][1], p1]]); }
  };
  // Body lines: drawn in plan ('xz') or side ('xy') view on the upper or lower half, then carried into every chart that surface can use.
  const body = (type, pts, { plane = 'xz', half = 'up', closed = false, side = 0, zAt = null } = {}) => {
    const q = closed ? [...pts, pts[0]] : pts, plan = half === 'up' ? 'U' : 'L', ph = phases(q, type); let cur = {}; const flush = c => { if (cur[c] && cur[c].length > 1) push(c, type, side, cur[c]); cur[c] = null; };
    for (let i = 0; i + 1 < q.length; i++) {
      const A = q[i], B = q[i + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / .07)), R = [];
      for (let k = 0; k <= n; k++) { const x = A[0] + (B[0] - A[0]) * k / n, v = A[1] + (B[1] - A[1]) * k / n; const z = plane === 'xz' ? v : zAt ? zAt(x, v) : P.z(x, v, half), y = plane === 'xz' ? P.y(x, v, half) : v; R.push({ x, y, z, ny: P.ny(x, z, half), s: k ? R[k - 1].s + Math.hypot(x - R[k - 1].x, y - R[k - 1].y, z - R[k - 1].z) : 0 }); }
      const L = R[n].s; if (isFast(type) && L < TYPES[type][5] * .8) { flush(plan); flush('S'); continue; } const [p0, p1] = ph(0, 0, L);
      for (let k = 0; k <= n; k++) {
        const r = R[k], p = p0 + (p1 - p0) * r.s / (L || 1), put = (c, ok, w) => { if (ok) (cur[c] ||= []).push([-r.x, w, p]); else flush(c); };
        if (k === 0 && i && !isFast(type)) continue; // corner already stored
        put(plan, plane === 'xz' || r.ny > .3, r.z); put('S', plane === 'xy' || r.ny < .72, r.y);
      }
      if (isFast(type)) { flush(plan); flush('S'); }
    }
    flush(plan); flush('S');
  };
  const poly = (chart, kind, pts, o = {}) => polys.push({ chart: CHART[chart], kind, side: 0, tone: 0, ...o, pts: pts.map(p => [-p[0], p[1] + OFF[chart]]) });
  // Same polygon carried into the plan chart and the side chart
  const bodyPoly = (kind, pts, { plane = 'xz', half = 'up', ...o } = {}) => {
    const D = []; pts.forEach((A, i) => { const B = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / .12)); for (let k = 0; k < n; k++) D.push([A[0] + (B[0] - A[0]) * k / n, A[1] + (B[1] - A[1]) * k / n]); });
    const plan = half === 'up' ? 'U' : 'L', xz = plane === 'xz' ? D : D.map(p => [p[0], P.z(p[0], p[1], half)]), xy = plane === 'xy' ? D : D.map(p => [p[0], P.y(p[0], p[1], half)]);
    poly(plan, kind, xz, o); if (D.some(p => P.ny(p[0], plane === 'xz' ? p[1] : P.z(p[0], p[1], half), half) < .72)) poly('S', kind, xy, o);
  };
  const hatch = (pts, { on = body, edge = T.DOOR, fast = T.FAST, inset = .024, tone = 0, o = {}, tape = false } = {}) => {
    on(edge, pts, { ...o, closed: true }); if (fast) on(fast, offsetPoly(pts, -inset), { ...o, closed: true }); if (tape) on(T.TAPE, offsetPoly(pts, .021), { ...o, closed: true });
    if (tone && on === body) bodyPoly('tone', pts, { ...o, tone });
  };
  const flatHatch = (chart, pts, { edge = T.PANEL, fast = T.FASTS, inset = .017, tone = 0, side = 0 } = {}) => { flat(chart, edge, pts, { closed: true, side }); if (fast) flat(chart, fast, offsetPoly(pts, -inset), { closed: true, side }); if (tone) poly(chart, 'tone', pts, { tone, side }); };
  const splitRow = (a, b, o) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l * .02, d[0] / l * .02]; body(T.PANEL, [a, b], o); const k = .05 / l; for (const s of [1, -1]) body(T.FAST, [[a[0] + d[0] * k + n[0] * s, a[1] + d[1] * k + n[1] * s], [b[0] - d[0] * k + n[0] * s, b[1] - d[1] * k + n[1] * s]], o); };

  // Joint across a side hatch: from edge to edge, but on each edge at the middle between two heads of the row that runs inside it, so no head gets cut.
  const acrossRow = (R, x0, x1, inset, type, o) => {
    const I = offsetPoly(R, -inset), hit = (l, x) => { const h = []; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; if ((p[0] - x) * (q[0] - x) < 0) h.push([p, q, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0])]); }); return h.sort((a, b) => b[2] - a[2]); };
    const snap = (x, k) => { const [p, q] = hit(I, x)[k], n = 40, S = [0], at = i => { const X0 = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n; return [X0, y, P.z(X0, y, o.half)]; }; for (let i = 1; i <= n; i++) { const a = at(i - 1), b = at(i); S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
      const L = S[n], m = Math.max(1, Math.round(L / TYPES[type][5])), s = Math.min(m - 1, Math.max(1, Math.round(S[Math.round((x - p[0]) / (q[0] - p[0]) * n)] / L * m))) / m * L, i = Math.max(1, S.findIndex(v => v >= s)); return at(i - 1 + (s - S[i - 1]) / (S[i] - S[i - 1]))[0]; };
    const a = snap(x0, 0), b = snap(x1, 1); splitRow([a, hit(R, a)[0][2]], [b, hit(R, b).at(-1)[2]], o);
  };

  // --- items straight from the reference sheet. Doors get no drawn joint: their gap is real geometry.
  const sideOf = d => { if (d.mirrored) return 0; const z = d.outlinePlane === 'xy' ? [d.position[2]] : d.outline.map(p => p[1]); return z.every(v => v >= 0) ? 1 : z.every(v => v <= 0) ? 2 : 0; };
  const halfPoly = o => { if (o.every(p => p[1] >= 0) || o.every(p => p[1] <= 0)) return o.map(p => [p[0], Math.abs(p[1])]); const n = o.length; let k = o.findIndex((p, i) => p[1] >= -1e-3 && o[(i + n - 1) % n][1] < -1e-3); const r = []; for (let i = 0; i < n; i++) { const p = o[(k + i) % n]; if (p[1] >= -1e-3) r.push([p[0], Math.max(0, p[1])]); else break; } if (r[0][1] > .01) r.unshift([r[0][0], 0]); if (r.at(-1)[1] > .01) r.push([r.at(-1)[0], 0]); return r; };
  const outline = id => { const d = det[id]; return d.outlinePlane === 'xy' ? d.outline : halfPoly(d.outline); }, whole = id => { const z = det[id].outline.map(p => p[1]); return det[id].outlinePlane === 'xy' || z.every(v => v >= 0) || z.every(v => v <= 0); };
  for (const id of ['main-bay-aft-chevron', 'radome-joint']) delete det[id];
  for (const id of ['port-hex-panel', 'apu-exhaust-frame', 'ecs-exhaust-frame', 'bleed-exit-door']) hatch(outline(id), { edge: T.PANEL, fast: T.FASTS, inset: .018, tone: .05, o: { side: sideOf(det[id]) } });
  hatch(outline('gun-bay-panel'), { edge: T.DOOR, fast: T.FAST, tone: -.05, o: { side: 1 } });
  const pale = [[-10.98, -1.36], [-11.72, -1.4], [-11.98, -1.62], [-11.74, -1.9], [-11.16, -1.84]]; body(T.PANEL, pale.map(p => [p[0], -p[1]]), { closed: true, side: 2 }); polys.push({ chart: 0, kind: 'oneHeat', side: 2, tone: 0, raw: pale }); // smaller than the reference outline: b25 and c04 show the pale patch ending near x = -12
  body(T.PANEL, offsetPoly(outline('starboard-hex-vent'), .02), { closed: true, side: 1 });
  for (const id of ['spine-heat-strip', 'spine-exhaust']) body(T.PANEL, outline(id)); body(T.DOOR, offsetPoly(outline('aar-door').concat([[-9.88, -.3]]), .012).slice(0, -1)); bodyPoly('tone', [...outline('aar-door'), [-10.303, -.2], [-9.465, -.2]], { tone: .1 }); poly('U', 'heat', [...outline('spine-heat-strip')].map(p => [p[0], p[1] < .01 ? -.2 : p[1]]));
  for (const id of ['ecs-exhaust', 'bleed-exit-diamond', 'bleed-exit-strip']) body(T.PANEL, offsetPoly(outline(id), .016), { closed: true });
  for (const id of ['belly-vent-1', 'belly-vent-2', 'belly-vent-3']) flat('L', T.PANEL, offsetPoly(outline(id), .03), { closed: true });
  poly('L', 'dark', outline('aperture-fwd-diamond')); flat('L', T.TAPE, offsetPoly(outline('aperture-fwd-diamond'), .022), { closed: true });
  { // louvre field: rows 0.21 m apart; in each zigzag the outgoing leg is a bright raised lip, the return leg a thin joint (measured in b25)
    const zz = [[.45, 0], [.54, -.1], [.645, -.045], [.735, -.135], [.845, -.075], [.935, -.17], [1.045, -.11]];
    for (let r = 0; r < 4; r++) { const x0 = -9.53 - r * .21, P = zz.map(([z, d]) => [x0 + d, z]); for (let i = 0; i + 1 < P.length; i++) body(i & 1 ? T.PANEL : T.DASH, [P[i], P[i + 1]]); }
    body(T.SEAM, [[-9.53, .45], [-10.16, .45]]); for (let x = -9.64; x > -10.25; x -= .115) body(T.DASH, [[x, 1.045], [x - .06, 1.045]]);
  }
  hatch(det['lower-side-equipment-door'].outline, { edge: T.DOOR, fast: T.FASTW, inset: .03, tone: -.03, o: { plane: 'xy', half: 'lo' } });
  { // forward side below the chine, positions carried over from photo c14: staggered double columns with a taped hexagon chain round each, the short access strip by the intake, the joint along the keel
    const L = { plane: 'xy', half: 'lo' }, col = (x, a, b) => { body(T.FASTW, [[x - .018, a], [x - .018, b]], L); body(T.FASTW, [[x + .018, a - .08], [x + .018, b + .08]], L); };
    col(-3.4, .02, -.44); col(-4.0, .04, -.52); col(-4.61, .07, -.36);
    for (const x of [-3.4, -4.0, -4.61]) for (const s of [1, -1]) { const p = []; for (let i = 0; i < (x < -4.5 ? 4 : 5); i++) p.push([x + s * (i & 1 ? .13 : .07), .05 - i * .12]); body(T.SEAM, p, L); }
    const h = [[-4.7, .075], [-5.0, .08], [-5.04, .04], [-5.0, 0], [-4.7, 0], [-4.66, .04]]; body(T.SEAM, h, { ...L, closed: true }); body(T.FASTW, [[-4.72, .057], [-5.02, .06]], L); body(T.FASTW, [[-4.72, .018], [-5.02, .02]], L);
    body(T.PANEL, [[-1.3, -.36], [-1.62, -.4], [-2.6, -.475]], L); body(T.FASTW, [[-1.7, -.385], [-2.55, -.45]], L);
    body(T.PANEL, [[-2.13, -.165], [-1.36, -.15]], L); body(T.FASTW, [[-2.1, -.185], [-1.4, -.17]], L); body(T.FASTW, [[-2.1, -.145], [-1.4, -.13]], L);
    body(T.SEAM, [[-2.31, .03], [-2.55, .01], [-2.66, -.11], [-2.54, -.24], [-2.32, -.28]], L); body(T.SEAM, [[-2.27, -.15], [-2.32, -.28]], L);
    for (const [p, t] of [[[[-1.4, .05], [-1.32, .05], [-1.29, -.03], [-1.36, -.03]], -.2], [[[-1.58, -.27], [-1.44, -.25], [-1.49, -.33], [-1.64, -.34]], .1], [[[-2.27, -.15], [-2.14, -.15], [-2.21, -.27], [-2.32, -.28]], .09], [[[-2.65, -.11], [-2.55, .01], [-2.36, .02], [-2.54, -.11]], .06]]) bodyPoly('tone', p, { ...L, tone: t });
    // nacelle side (a14, c14): fastener rows behind the lip band and above the side bay, tape joint under the chine
    body(T.FASTW, [[-6.3, .14], [-6.66, -.52]], L); body(T.PANEL, [[-6.27, .15], [-6.64, -.55]], L); body(T.FASTW, [[-7.25, .075], [-10.35, .095]], L); body(T.FASTW, [[-7.3, -.66], [-10.4, -.6]], L); body(T.FASTW, [[-11.0, .1], [-11.2, -.5]], L);
    for (const x of [-7.95, -8.85, -9.75]) body(T.SEAM, [[x, .13], [x - .09, .05]], L);
  }
  hatch(offsetPoly(det['aft-access-hexagon'].outline, .01), { edge: T.PANEL, fast: T.FASTS, inset: .018, o: { half: 'lo' } });
  flat('U', T.PANEL, outline('wing-access-parallelogram'), { closed: true }); poly('U', 'tone', outline('wing-access-parallelogram'), { tone: .16 });

  // --- forebody
  const radU = [[-1.42, 0], [-1.32, .1], [-1.42, .2], [-1.28, .33], [-1.33, .42], [-1.18, .505]], radL = [[-1.0, 0], [-1.03, .2], [-1.12, .36], [-1.18, .505]];
  body(T.PANEL, radU); body(T.PANEL, radL, { half: 'lo' }); body(T.TAPE, radU.map(p => [p[0] - .022, p[1]])); body(T.TAPE, radL.map(p => [p[0] - .022, p[1]]), { half: 'lo' });
  poly('U', 'radome', [[.3, -.3], ...radU.map((p, i) => i ? p : [p[0], -.3]), [-1.1, .9], [.3, .9]]); poly('L', 'radome', [[.3, -.3], ...radL.map((p, i) => i ? p : [p[0], -.3]), [-1.1, .9], [.3, .9]]);
  poly('S', 'radome', [[.3, -.8], [-1.0, -.8], ...radL.map(p => [p[0], P.y(p[0], p[1], 'lo')]), ...radU.slice().reverse().map(p => [p[0], P.y(p[0], p[1], 'up')]), [-1.42, .9], [.3, .9]]);
  const X = { plane: 'xy', half: 'up' }, XL = { plane: 'xy', half: 'lo' };
  { const R = [[-2.68, .66], [-2.5, .37], [-1.58, .23], [-1.72, .43]]; hatch(R, { tone: .07, tape: true, o: X }); acrossRow(R, -2.16, -2.08, .024, T.FAST, X); }
  { const R = [[-4.42, .57], [-4.56, .9], [-5.3, .95], [-6.5, .87], [-6.6, .782], [-6.1, .755], [-5.64, .738], [-5.55, .643]]; hatch(R, { tone: 0, tape: true, o: X }); for (const [a, b] of [[-4.76, -4.74], [-5.36, -5.33], [-5.97, -5.99]]) acrossRow(R, a, b, .024, T.FAST, X); } // the lower edge steps up and passes above the bleed exit instead of running into it
  body(T.WTAPE, [[-2.82, .68], [-2.6, .34]], X); body(T.WTAPE, [[-4.3, .84], [-4.18, .5]], X); body(T.PANEL, [[-2.572, .482], [-4.465, .675]], X); body(T.SEAM, [[-1.45, .22], [-2.6, .33], [-3.6, .4], [-4.82, .42]], X);
  hatch([[-2.25, -.02], [-1.42, -.01], [-1.33, -.14], [-1.5, -.28], [-2.2, -.34], [-2.08, -.18]], { edge: T.PANEL, fast: T.FAST, tone: -.05, o: XL });
  body(T.TAPE, [[-2.55, 0], [-2.42, .16], [-2.55, .3], [-2.42, .45], [-2.6, .62]], { half: 'lo' });
  hatch([[-2.9, .05], [-2.78, .16], [-2.9, .27], [-3.9, .27], [-4.02, .16], [-3.9, .05]], { edge: T.PANEL, fast: T.FASTS, inset: .018, o: { half: 'lo' } });

  // --- upper body
  const zig = (x, z0, z1, n, d) => sawtooth([x, z0], [x, z1], n, d), zigX = (x, z0, z1, n, d, z) => { const p = zig(x, z0, z1, n, d), i = Math.max(1, p.findIndex(q => q[1] >= z)), a = p[i - 1], b = p[i]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); };
  body(T.PANEL, [[-5.95, .3], [-8.4, .3], [-8.55, .42], [-9.35, .42], [-9.46, .3], [-11.35, .3]]); body(T.FASTS, [[-6.1, .278], [-8.35, .278]]); body(T.FASTS, [[-10.4, .278], [-11.3, .278]]);
  body(T.PANEL, zig(-6.6, .8, 1.9, 4, .13)); body(T.TAPE, zig(-6.62, .8, 1.9, 4, .13)); { const cutZ = (p, z) => { const i = p.findIndex(q => q[1] > z), a = p[i - 1], b = p[i], m = [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), z]; return [[...p.slice(0, i), m], [m, ...p.slice(i)]]; }; for (const [t, x] of [[T.PANEL, -8.5], [T.TAPE, -8.52]]) { const [a, b] = cutZ(zig(x, .42, 1.93, 5, .14), 1.42); body(t, a); body(t, b, { side: 2 }); } } // the gun door sits in the outer part of this joint on the starboard side body(T.PANEL, zig(-11.35, 0, 1.24, 4, .15)); body(T.WTAPE, zig(-11.4, .3, 1.24, 3, .15));
  for (const z of [.94, 1.55]) for (const side of z > 1.4 ? [1, 2] : [0]) body(T.PANEL, [[zigX(-6.6, .8, 1.9, 4, .13, z), z], [side === 1 ? -8.36 : zigX(-8.5, .42, 1.93, 5, .14, z), z]], { side }); // both ends sit on a zigzag joint, or on the gun door
  body(T.PANEL, [[-11.35, 1.24], [-13.05, 1.24], [-14.8, 1.14]]); body(T.PANEL, zig(-13.05, .29, 1.93, 5, .13));
  const wbj = [[-9.22, 2.5], [-9.55, 2.28], [-9.4, 2.12], [-9.75, 1.93], [-13.2, 1.93], [-14.7, 1.93]]; body(T.DOOR, wbj); body(T.TAPE, wbj.map(p => [p[0], p[1] - .03])); body(T.FAST, [[-9.85, 1.965], [-13.1, 1.965]]); body(T.FAST, [[-9.85, 1.875], [-13.1, 1.875]]);
  hatch([[-6.95, 1.2], [-7.15, 1.02], [-7.95, 1.02], [-8.15, 1.2], [-7.95, 1.42], [-7.15, 1.42]], { edge: T.PANEL, tone: .035 }); hatch([[-11.75, 1.42], [-11.95, 1.3], [-12.75, 1.3], [-12.95, 1.5], [-12.75, 1.75], [-11.95, 1.75]], { edge: T.PANEL, tone: -.04, o: { side: 1 } });
  hatch([[-6.25, .06], [-6.35, .22], [-7.0, .22], [-7.12, .06]], { edge: T.PANEL, fast: T.FASTS, inset: .018, tone: .08 }); body(T.PANEL, [[-7.4, 0], [-7.55, .16], [-7.95, .16], [-8.1, 0]]); body(T.PANEL, [[-10.45, 0], [-10.62, .2], [-11.05, .2], [-11.2, 0]]);
  for (const x of [-12.2, -12.65, -13.6, -14.2]) body(T.SEAM, [[x, .3], [x - .1, .47], [x, .65], [x - .1, .83], [x, 1.0], [x - .08, 1.13]]);
  body(T.DOOR, [[-15.082, 1.303], [-14.803, .968], [-15.082, .634], [-14.803, .314], [-15.082, 0]]); body(T.DOOR, [[-15.318, 1.332], [-15.729, .954], [-15.465, .678], [-15.729, .445], [-15.318, 0]]); body(T.TAPE, [[-15.06, 1.303], [-14.78, .968], [-15.06, .634], [-14.78, .314], [-15.06, 0]]);
  poly('U', 'tone', [[-15.082, 1.303], [-14.803, .968], [-15.082, .634], [-14.803, .314], [-15.082, -.2], [-15.318, -.2], [-15.729, .445], [-15.465, .678], [-15.729, .954], [-15.318, 1.332]], { tone: .1 }); poly('U', 'titan', [[-15.48, .17], [-15.74, .445], [-15.476, .678], [-15.74, .954], [-15.548, 1.135], [-16, 1.135], [-16, .17]]);
  poly('U', 'tone', [[-5.95, -.1], [-5.95, .3], [-8.4, .3], [-8.55, .42], [-9.35, .42], [-9.46, .3], [-11.35, .3], [-11.35, -.1]], { tone: .06 });

  // --- belly (three.js chart L)
  const lo = { half: 'lo' }; body(T.PANEL, zig(-11.2, 0, 1.2, 4, -.14), lo); body(T.PANEL, zig(-13.02, 0, 1.3, 4, .15), lo); body(T.TAPE, zig(-13.04, 0, 1.3, 4, .15), lo); body(T.PANEL, [[-11.2, .32], [-13.0, .32]], lo);
  hatch([[-13.28, .2], [-13.13, .43], [-13.28, .66], [-13.13, .9], [-13.28, 1.12], [-14.86, 1.12], [-14.62, .9], [-14.86, .66], [-14.62, .43], [-14.86, .2]], { edge: T.DOOR, fast: T.FAST, tone: -.04, o: lo }); body(T.DOOR, det['nozzle-joint-lower'].outline, lo); body(T.TAPE, [[-15.1, 1.13], [-14.88, .92], [-15.1, .68], [-14.88, .42], [-15.1, .17]], lo);
  poly('L', 'titan', [[-15.67, 1.135], [-15.7, .92], [-15.48, .68], [-15.7, .42], [-15.5, .17], [-16, .17], [-16, 1.135]]);
  hatch([[-11.75, .85], [-11.9, .72], [-12.7, .72], [-12.85, .9], [-12.7, 1.05], [-11.9, 1.05]], { edge: T.PANEL, fast: T.FASTS, inset: .018, o: lo }); body(T.PANEL, [[-6.6, 1.16], [-11.1, 1.16]], lo); body(T.SEAM, [[-6.2, .82], [-6.4, .98], [-6.2, 1.12]], lo);
  hatch([[-6.35, -.1], [-6.5, -.5], [-6.98, -.52], [-6.86, -.28], [-6.95, -.05]], { edge: T.PANEL, tone: .03, o: XL }); body(T.PANEL, [[-6.4, .1], [-11.1, .14]], XL); body(T.TAPE, [[-6.4, .12], [-11.1, .16]], XL); for (const x of [-9.4, -11.25]) body(T.SEAM, [[x, .14], [x - .12, -.02]], XL);

  // --- wings
  const wo = S('wing'), LE = z => -(6.6 + .9004 * z), TE = z => -(16.42 - .3057 * z), at = (f, z) => LE(z) + (TE(z) - LE(z)) * f;
  for (const c of ['U', 'L']) {
    const w = c === 'U' ? 0 : 1; flat(c, T.TAPE, [[LE(2.49) - .46, 2.49], [LE(6.2) - .46, 6.2]]); flat(c, T.FAST, [[LE(2.6) - .5, 2.6], [LE(6.1) - .5, 6.1]]);
    flat(c, T.PANEL, [[at(.33, 2.1), 2.1], [at(.36, 4.5), 4.5], [at(.42, 6.2), 6.2]]); flat(c, T.PANEL, [[at(.6, 2.1), 2.1], [at(.585, 4.5), 4.5], [at(.55, 6.2), 6.2]]); flat(c, T.PANEL, [[LE(6.2) - .43, 6.2], [-13.7, 6.2], [-14.0, 5.95]]); flat(c, T.FASTS, [[LE(6.2) - .47, 6.17], [-13.66, 6.17]]);
    for (const [z, b] of [[3.05, .594], [4.0, .588], [5.1, .573]]) { const x0 = LE(z) - .435, x1 = at(b, z); flat(c, T.PANEL, [[x0, z], [x0 - .12, z + .1], [x0 - .24, z], [x1 + .24, z], [x1 + .12, z + .1], [x1, z]]); }
    // substructure rows with wide pitch either side of the spar and rib joints; the plain skin between them stays free, as in b25, c04 and c16
    for (const s of [-.03, .03]) { flat(c, T.FASTW, [[at(.33, 2.2) + s, 2.2], [at(.36, 4.45) + s, 4.45], [at(.418, 6.12) + s, 6.12]]); flat(c, T.FASTW, [[at(.6, 2.2) + s, 2.2], [at(.585, 4.45) + s, 4.45], [at(.552, 6.12) + s, 6.12]]); }
    for (const [z, b] of [[3.05, .594], [4.0, .588], [5.1, .573]]) flat(c, T.FASTW, [[LE(z) - .8, z - .03], [at(b, z) + .34, z - .03]]);
    if (!w) { // hairline a third of a metre outboard of the root joint, the row along the middle spar, thin joint ahead of the control surfaces, frame of the tip light
      flat(c, T.SEAM, [[-10.3, 2.71], [-14.3, 2.71]]); flat(c, T.FASTW, [[-10.35, 2.68], [-14.2, 2.68]]); flat(c, T.FASTW, [[at(.463, 2.2), 2.2], [at(.4465, 3.36), 3.36]]); flat(c, T.FASTW, [[at(.4445, 3.64), 3.64], [at(.44, 4.45), 4.45], [at(.465, 6.1), 6.1]]);
      flat(c, T.SEAM, [[-14.08, 2.8], [-13.6, 4.42]]); flat(c, T.SEAM, [[-13.83, 4.62], [-13.44, 5.86]]);
    } else flat(c, T.FASTW, [[at(.47, 2.8), 2.8], [at(.47, 3.3), 3.3]]);
    flat(c, T.FAST, [[-14.56, 2.1], [-13.8, 4.5]]); flat(c, T.PANEL, [[-14.5, 2.1], [-13.74, 4.5]]); flat(c, T.FASTS, [[-14.2, 4.6], [-13.79, 5.88]]); flat(c, T.PANEL, [[-14.15, 4.6], [-13.74, 5.9]]);
    const rows = w ? [[3.42, -11.75, 4], [4.72, -12.35, 4], [2.62, -11.0, 5]] : [[3.5, -11.9, 3]]; // chains of hexagonal access covers (belly photo)
    for (const [z, x0, n] of rows) for (let i = 0; i < n; i++) { const x = x0 - i * .42, h = .085; flatHatch(c, [[x, z], [x - .07, z + h], [x - .21, z + h], [x - .28, z], [x - .21, z - h], [x - .07, z - h]], { tone: w ? .05 : .03 }); if (i < n - 1) flat(c, T.SEAM, [[x - .28, z], [x - .42, z]]); }
    for (const [z, L] of [[2.95, .9], [4.15, 1.0], [5.35, .95]]) { const x = LE(z), x2 = LE(z + L * .74); flat(c, T.PANEL, [[x - .05, z], [x - .19, z + .02], [x2 - .19, z + L * .74], [x2 - .05, z + L * .74]], { closed: true }); poly(c, 'tone', [[x - .05, z], [x - .19, z + .02], [x2 - .19, z + L * .74], [x2 - .05, z + L * .74]], { tone: -.05 }); }
    poly(c, 'tone', [[-13.097, 6.15], [-13.29, 6.46], [-13.6, 6.46], [-13.42, 6.15]], { tone: .1 });
    bands.push({ chart: CHART[c], outline: wo, w: [.26, .24, .24, .2, 0, 0] });
  }
  const rootAp = [[-9.24, 2.44], [-9.44, 2.44], [-9.68, 2.78], [-9.48, 2.78]].map(p => [p[0] - .1, p[1]]); flat('U', T.PANEL, rootAp, { closed: true }); poly('U', 'tone', rootAp, { tone: .24 });

  // --- stabilators and fins
  for (const c of ['U', 'L']) {
    const o = S('htail'); bands.push({ chart: CHART[c], outline: o, w: [.2, .2, .22, .2, 0] }); flat(c, T.PANEL, [[-16.72, 3.92], [-18.55, 3.92]]); flat(c, T.PANEL, [[-15.55, 2.35], [-17.1, 2.3], [-18.4, 2.28]]); flat(c, T.FASTS, [[-16.75, 3.89], [-18.5, 3.89]]);
    flat(c, T.SEAM, [[-16.9, 2.3], [-17.5, 3.92]]); flat(c, T.DOOR, [[-16.35, 2.02], [-16.45, 2.2], [-17.05, 2.2], [-17.15, 2.02]]); const t = [[-17.3, 3.98], [-17.42, 4.12], [-17.72, 4.12], [-17.6, 3.98]]; flat(c, T.PANEL, t, { closed: true }); poly(c, 'tone', t, { tone: .2 });
  }
  const fin = (x0, x1, y0, y1, ty) => flat('S', ty, [[x0, y0], [x1, y1]]);
  fin(-14.36, -15.86, 3.12, 3.12, T.PANEL); fin(-14.4, -14.86, 3.09, 3.09, T.FASTS); fin(-13.33, -14.62, .6, 3.12, T.PANEL); fin(-13.36, -14.65, .6, 3.12, T.FAST); fin(-13.3, -16.6, .92, .92, T.PANEL); fin(-13.5, -16.0, .95, .95, T.FAST); fin(-16.06, -14.86, .8, 3.1, T.FAST); fin(-15.0, -15.3, .92, 3.12, T.SEAM); fin(-14.3, -15.55, 2.05, 2.05, T.SEAM);
  poly('S', 'tone', [[-14.5, 1.0], [-14.7, 1.4], [-15.3, 1.4], [-15.3, 1.0]], { tone: .06 });

  // --- edge treatment on lips, booms and door rims
  poly('U', 'edge', [[-4.8, .86], [-5.2, 1.3], [-5.75, 1.93], [-6.02, 1.96], [-5.35, 1.16], [-5.1, .86]]); poly('S', 'edge', [[-5.55, .3], [-6.04, -.78], [-6.3, -.78], [-5.9, .3]]);
  poly('L', 'edge', [0, .25, .5, .75, 1].map(t => [-5.7 - .38 * t, P.z(-6.2, .2 - .9 * t, 'lo')]).concat([1, .75, .5, .25, 0].map(t => [-5.95 - .38 * t, P.z(-6.2, .2 - .9 * t, 'lo')])).concat([[-5.6, 1.92]])); poly('L', 'edge', [[-6.1, 1.24], [-5.42, .43], [-5.66, .4], [-6.36, 1.24]]);
  { // canopy frame: the mask ends inside the gap that cockpit-canopy.js cuts, built from the same points (heights along the sides, plan curve round the rear tip)
    const sill = (ref.surfaces.canopy.sill.value || ref.surfaces.canopy.sill).slice(1, 6), f = monotone(sill.map(p => [p[0], p[1]])), x0 = CANOPY_FRONT.at(-1)[0], x1 = sill.at(-1)[0], k = P.z(x0, f(x0), 'up') / CANOPY_FRONT.at(-1)[1], C = [];
    CANOPY_FRONT.forEach(([x, z]) => C.push([x, z * k, P.y(x, z * k, 'up')])); for (let i = 1; i <= 36; i++) { const x = x0 + (x1 - x0) * i / 36; C.push([x, P.z(x, f(x), 'up'), f(x)]); }
    const zc = C.at(-1)[1]; for (let i = 1; i <= 10; i++) { const u = i / 10, x = x1 + (-5.82 - x1) * u, z = zc * (1 - u ** 1.18); C.push([x, z, P.y(x, z, 'up')]); }
    poly('U', 'frame', [...C.map(p => [p[0], p[1]]), [-5.82, -.2], [-2.35, -.2]]); poly('S', 'frame', [...C.map(p => [p[0], p[2]]), [-5.82, 1.75], [-2.35, 1.75]]);
    poly('U', 'edge', [[-5.98, -.1], [-5.98, .085], [-6.16, .085], [-6.16, -.1]]);
  }
  for (const id of ['main-bay-door-outer', 'main-bay-door-inner', 'main-gear-door-outer', 'main-gear-door-inner']) polys.push({ chart: 1, kind: 'rim', rim: .04, side: 0, tone: 0, pts: det[id].outline.map(p => [-p[0], p[1] + OFF.L]) });
  polys.push({ chart: 1, kind: 'rim', rim: .04, side: 0, tone: 0, pts: [[-4.5, 0], [-4.5, .12], [-4.72, .295], [-6.05, .215], [-6.2, .125], [-6.2, 0]].map(p => [-p[0], p[1] + OFF.L]) }); // nose gear doors as built (NOSE in mechanical-bays.js)
  for (const id of ['side-bay-door', 'flare-dispenser-door']) { const o = det[id].outline; polys.push({ chart: 2, kind: 'rim', rim: .04, side: 0, tone: 0, pts: o.map(p => [-p[0], p[1] + OFF.S]) }, { chart: 1, kind: 'rim', rim: .035, side: 0, tone: 0, pts: o.map(p => [-p[0], P.z(p[0], p[1], 'lo') + OFF.L]) }); }

  // --- touched-up patches: low-contrast parallelograms with 42 degree ends, always the same ones
  let seed = 90210; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const patch = (c, x, b, l, w, t) => { const q = [[x, b], [x - w * .9, b + w], [x - l - w * .9, b + w], [x - l, b]]; if (b + w > 2 || c === 'S') { poly(c, 'tone', q, { tone: t }); flat(c, T.LAP, q, { closed: true }); } else { bodyPoly('tone', q, { half: c === 'U' ? 'up' : 'lo', tone: t }); body(T.LAP, q, { half: c === 'U' ? 'up' : 'lo', closed: true }); } };
  for (let i = 0; i < 46; i++) patch('U', -5.6 - rnd() * 8.6, .15 + rnd() * 1.6, .14 + rnd() * .45, .08 + rnd() * .2, (rnd() - .5) * .15);
  for (let i = 0; i < 40; i++) { const z = 2.3 + rnd() * 3.6, x = LE(z) - .7 - rnd() * (LE(z) - TE(z) - 2) * .85; patch(i & 1 ? 'U' : 'L', x, z, .16 + rnd() * .5, .08 + rnd() * .22, (rnd() - .5) * .13); }
  for (let i = 0; i < 34; i++) patch('L', -1.8 - rnd() * 12.6, .1 + rnd() * (i % 3 ? .9 : .4), .12 + rnd() * .4, .06 + rnd() * .16, (rnd() - .5) * .13);
  for (let i = 0; i < 16; i++) patch('S', -13.9 - rnd() * 1.6, .8 + rnd() * 1.9, .1 + rnd() * .3, .06 + rnd() * .18, (rnd() - .5) * .14); for (let i = 0; i < 18; i++) { const up = i % 3 === 0, x = -1.9 - rnd() * (up ? 2.6 : 9), b = up ? .32 + rnd() * .3 - x * .03 : -.45 + rnd() * .5, l = .14 + rnd() * .4, w = .07 + rnd() * .14; const q = [[x, b], [x - w * .9, b + w], [x - l - w * .9, b + w], [x - l, b]], o = { plane: 'xy', half: up ? 'up' : 'lo' }; bodyPoly('tone', q, { ...o, tone: (rnd() - .5) * .16 }); body(T.LAP, q, { ...o, closed: true }); }

  // --- staining: [chart, x, b, length aft, width, amount]. Positive is dirt, negative is rubbed metal.
  const st = (c, x, b, l, w, k) => stains.push({ chart: CHART[c], a: -x, m: b + OFF[c], l, w, k });
  for (const [x, z, l, w, k] of [[-7.25, .56, 1.1, .3, .5], [-5.95, .86, .7, .16, .4], [-6.45, 1.3, .6, .1, .35], [-10.95, 1.56, 1.3, .3, .5], [-12.35, .07, 1.8, .16, .55], [-10.25, .1, 1.0, .2, .45], [-10.2, .7, .9, .5, .3], [-14.2, .65, 1.1, .7, .4], [-13.1, 1.93, 1.0, .06, .4], [-14.6, 3.3, .6, .8, .25], [-14.2, 5.2, .5, .6, .22], [-16.9, 2.1, .9, .2, .4]]) st('U', x, z, l, w, k);
  for (const [z, l, w, k] of [[2.75, .7, .1, .3], [3.18, 1.0, .16, .42], [3.62, .5, .1, .3], [4.12, .9, .14, .4], [4.66, .6, .12, .32], [5.22, .8, .16, .38], [5.8, .5, .12, .3]]) { st('U', LE(z) - .46, z, l, w, k); st('L', LE(z) - .46, z, l * .8, w, k); } // wakes behind the leading-edge flap hinge
  for (const [x, z, l, w, k] of [[-14.42, 2.5, .7, .14, .4], [-14.28, 2.95, .5, .1, .32], [-14.08, 3.6, .75, .16, .42], [-13.95, 4.05, .5, .1, .3], [-14.0, 5.0, .5, .12, .34], [-13.85, 5.6, .45, .1, .28], [-12.18, 3.5, .7, .14, .34], [-13.0, 3.5, .6, .16, .4], [-9.3, 1.6, 1.2, .24, .35], [-8.1, 1.2, .9, .3, .3], [-7.0, .14, .9, .16, .35], [-9.8, 2.6, .8, .14, .3]]) st('U', x, z, l, w, k);
  for (const [x, z, l, w, k] of [[-11.62, .64, 1.6, .2, .7], [-12.14, .57, 1.2, .14, .6], [-12.62, .64, 1.2, .12, .5], [-10.9, .5, 1.2, .5, .45], [-6.2, .2, .5, .3, .5], [-12.4, 1.9, 1.1, .5, .5], [-14.0, .65, 1.6, .8, .5], [-12.8, .03, 1.5, .1, .6], [-13.0, 3.42, .6, .1, .35], [-13.6, 4.72, .5, .1, .3], [-14.8, 2.42, .6, .2, .45], [-14.6, 4.93, .4, .2, .4], [-16.9, 2.1, .9, .2, .4]]) st('L', x, z, l, w, k);
  for (const [x, y, l, w, k] of [[-10.95, -.35, 1.0, .25, .5], [-5.3, -.3, .5, .3, .35], [-2.1, -.05, .5, .04, .35], [-4.3, .8, .35, .06, .3], [-16.0, .9, .8, .2, .35], [-7.55, .05, .4, .1, .3], [-6.05, .74, .7, .1, .35], [-4.75, .62, .5, .05, .25], [-14.0, 1.3, .8, .14, .3], [-14.7, 2.3, .6, .12, .28], [-15.3, 1.8, .6, .1, .28]]) st('S', x, y, l, w, k);
  for (const [x, z, l, w, k] of [[-7.2, 1.15, 3.6, .7, -.4], [-10.3, 2.5, 3.0, .7, -.35], [-5.6, 1.35, .8, .5, -.3], [-9.55, .1, .7, .3, -.45]]) st('U', x, z, l, w, k);
  for (const [x, y, l, w, k] of [[-2.5, .52, 3.4, .16, -.6], [-3.3, .3, 1.5, .3, -.45], [-5.6, .1, .9, .4, -.35]]) st('S', x, y, l, w, k); for (const [x, z, l, w, k] of [[-2.5, .52, 3.2, .16, -.5], [-3.6, .66, 1.6, .24, -.4]]) st('U', x, z, l, w, k); // hands and boots: canopy sill and the boarding-ladder side

  // --- camouflage: dark blobs over the light grey, [strength, points, 1 = wide soft edge]. Plan blobs are [x, z] with the true sign of z, so left and right differ.
  // Wing outlines were carried from photo b25 onto the wing plane through its five known corners, tails and shoulders through the matched camera.
  const camo = [
    [1, [[-12.69, -2.06], [-13.1, -1.97], [-13.45, -2.05], [-13.72, -2.3], [-13.9, -2.65], [-13.95, -3.03], [-13.92, -3.41], [-13.8, -3.75], [-13.65, -4.05], [-13.52, -4.35], [-13.48, -4.65], [-13.52, -4.95], [-13.58, -5.25], [-13.62, -5.5], [-13.62, -5.75], [-13.55, -5.97], [-13.4, -6.1], [-13.2, -6.14], [-13.0, -6.08], [-12.8, -5.93], [-12.6, -5.7], [-12.42, -5.42], [-12.27, -5.12], [-12.1, -4.85], [-11.88, -4.65], [-11.64, -4.52], [-11.38, -4.42], [-11.12, -4.28], [-10.94, -4.08], [-10.84, -3.82], [-10.78, -3.5], [-10.72, -3.15], [-10.95, -2.88], [-11.4, -2.78], [-11.8, -2.66], [-12.08, -2.5], [-12.3, -2.25]]],
    [.72, [[-10.85, -3.1], [-10.5, -2.8], [-10.3, -2.5], [-10.05, -2.2], [-9.8, -1.95], [-10.3, -1.8], [-10.8, -1.92], [-11.15, -2.3], [-11.6, -2.6], [-11.4, -3.1]], 1],
    [1, [[-13.2, 6.15], [-12.88, 5.98], [-12.5, 5.65], [-12.32, 5.35], [-12.15, 5.02], [-11.82, 4.74], [-11.4, 4.48], [-10.95, 4.2], [-10.72, 3.9], [-10.68, 3.6], [-10.95, 3.4], [-11.4, 3.42], [-11.7, 3.22], [-12.2, 3.15], [-12.7, 2.98], [-13.2, 2.85], [-13.65, 2.85], [-13.85, 3.2], [-13.75, 3.8], [-13.52, 4.35], [-13.5, 4.9], [-13.6, 5.4], [-13.6, 5.85], [-13.45, 6.1]]],
    [.9, [[-11.2, 2.78], [-11.6, 2.85], [-12.05, 2.72], [-12.5, 2.42], [-12.9, 2.2], [-13.3, 2.02], [-12.9, 1.85], [-11.86, 1.88], [-11.1, 1.95], [-10.7, 2.15], [-10.8, 2.52]]],
    [.55, [[-7.0, -1.25], [-7.25, -1.7], [-7.9, -1.76], [-8.6, -1.5], [-9.2, -1.55], [-9.85, -1.82], [-10.35, -1.62], [-10.1, -1.2], [-9.3, -1.02], [-8.7, -.75], [-8.0, -.8], [-7.5, -1.05]], 1],
    [.8, [[-12.0, -.2], [-11.75, -.62], [-11.2, -.85], [-10.7, -.82], [-10.35, -.45], [-10.6, .1], [-11.1, .6], [-11.7, .7], [-12.1, .3]], 1],
    [.6, [[-10.5, .2], [-9.6, -.1], [-8.9, .3], [-8.2, .42], [-7.7, .85], [-7.0, 1.05], [-6.9, 1.5], [-7.6, 1.85], [-8.6, 1.6], [-9.3, 1.75], [-10.2, 1.9], [-10.9, 1.55], [-11.0, .9]], 1],
    [.55, [[-1.72, .02], [-1.95, .42], [-2.7, .68], [-3.8, .84], [-4.7, .9], [-5.3, .84], [-4.4, .62], [-3.2, .45], [-2.5, .15]], 1],
    [.6, [[-13.2, -.45], [-13.5, -.95], [-14.1, -.9], [-14.7, -1.25], [-14.95, -.85], [-14.4, -.5], [-13.9, -.3]], 1], [.7, [[-12.8, .8], [-13.2, 1.3], [-13.9, 1.2], [-14.6, 1.35], [-14.75, .9], [-14.2, .5], [-13.5, .55]], 1],
    [.5, [[-14.42, -2.3], [-14.78, -2.25], [-15.2, -2.8], [-15.0, -3.6], [-14.72, -4.42], [-14.15, -4.42], [-14.28, -3.6], [-14.4, -3.0]]], [.5, [[-14.42, 2.3], [-14.78, 2.25], [-15.2, 2.8], [-15.0, 3.6], [-14.72, 4.42], [-14.15, 4.42], [-14.28, 3.6], [-14.4, 3.0]]], // flaperon panels between hinge and trailing-edge band
    [.6, [[-5.75, 1.3], [-6.1, 1.75], [-6.85, 1.8], [-6.6, 1.15]], 1], [.5, [[-11.6, -1.65], [-12.2, -2.0], [-13.1, -1.9], [-13.2, -1.5], [-12.4, -1.35]], 1],
    [1, [[-15.75, -2.5], [-16.1, -2.25], [-16.9, -2.2], [-17.5, -2.45], [-17.8, -2.8], [-17.65, -3.15], [-17.6, -3.6], [-17.3, -3.9], [-16.85, -3.75], [-16.5, -3.35], [-16.1, -2.9]]],
    [1, [[-15.7, 2.45], [-16.2, 2.95], [-16.7, 3.5], [-17.1, 3.9], [-17.6, 3.95], [-17.85, 3.5], [-17.95, 2.9], [-17.75, 2.4], [-17.0, 2.25], [-16.3, 2.2]]],
  ];
  // Fin patches follow the fin outline 0.3 to 0.45 m inside its edges (c10, b25): larger on the outer faces, slimmer on the inner ones.
  const fins = [ // [starboard outer, starboard inner (measured in b25), port outer, port inner], points [x, y]
    [[-13.72, .78], [-14.05, 1.55], [-14.45, 2.4], [-14.75, 3.0], [-15.15, 3.12], [-15.5, 2.9], [-15.62, 2.3], [-15.95, 1.6], [-16.2, .95], [-15.9, .74], [-14.8, .72]],
    [[-14.9, 2.27], [-15.19, 2.23], [-15.36, 2.06], [-15.36, 1.81], [-15.45, 1.56], [-15.57, 1.34], [-15.45, 1.18], [-15.15, 1.1], [-14.78, 1.05], [-14.6, .93], [-14.36, .87], [-14.16, .95], [-14.07, 1.14], [-14.2, 1.3], [-14.47, 1.41], [-14.64, 1.58], [-14.66, 1.79], [-14.67, 2.01], [-14.7, 2.18]],
    [[-13.68, .8], [-14.0, 1.5], [-14.4, 2.35], [-14.72, 2.95], [-15.1, 3.1], [-15.48, 2.95], [-15.68, 2.35], [-16.0, 1.65], [-16.25, 1.0], [-15.95, .75], [-14.8, .72]],
    [[-14.95, 2.4], [-15.22, 2.33], [-15.4, 2.12], [-15.38, 1.85], [-15.5, 1.58], [-15.6, 1.32], [-15.42, 1.14], [-15.1, 1.08], [-14.8, 1.0], [-14.55, .9], [-14.3, .88], [-14.12, 1.0], [-14.1, 1.2], [-14.28, 1.36], [-14.5, 1.5], [-14.62, 1.7], [-14.65, 1.95], [-14.74, 2.24]]];
  return { lines, polys, bands, stains, camo, fins, profile: P, wing: { LE, TE } };
}
