// F-22A fuselage: one closed shell. Forebody -> swept lip plane (intake face, duct, diverter groove) -> trunk -> nozzle bays, stinger, tail booms.
// Measured widths, tops, bottoms and chines come from reference.json. The curves between them are fitted here against the photos.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
const { lerp, clamp, smoothstep: ss, sub3, add3, mul3, mad3, dot3, cross3, norm3, lerp3, len3 } = G;

// Half-ring columns. Trunk: top 0..OT, blunt chine edge OT-OB, side to C0, lower fillet C0-C1, belly to LI, diverter groove LI-T-TI-K, keel K-END.
// Forebody: top 0..U shared with the trunk, then U..FT (just under the chine), FT..FK (diverter wall), FK..FE (keel).
export const COL = { A: 6, U: 36, B: 41, OT: 52, OB: 53, C0: 65, C1: 71, LI: 78, T: 85, TI: 86, K: 95, END: 101, FT: 39, FK: 48, FE: 54 };
const C = COL, RC = 5 /* columns on the rounded lower corner of the diverter wall */, X_LIP = -4.84, X_BLEND = -6.9;
// Photo a11: the hinge lines of the side weapon bay run straight and parallel to the aircraft axis, so the nacelle wall beside it is nearly straight as well.
// The interpolated sections left it bowed by 4 cm: the shoulder's outline bulge now dies out higher up (SIDE) and the wall ahead of x = -8.2 is filled (FILL, metres).
// Both stay inside the front-view outline, which is set further aft and at the chine.
const SIDE = 3, FILL = G.monotone([[-6.1, 0], [-6.6, .034], [-7.1, .045], [-7.5, .032], [-7.9, .013], [-8.2, 0]]), fill = (x, j) => { const a = FILL(clamp(x, -8.2, -6.1)), u = (j - COL.OB) / (COL.C0 - COL.OB); return a * (u <= 1 ? lerp(ss(0, .3, u), .55, ss(.55, 1, u)) : .55 * clamp((COL.C1 - j) / (COL.C1 - COL.C0))); };
export const X_END = -15.85;                  // flap hinge line: the main body stops here, stinger and booms run on
const ZS = .154, ZB = 1.146, BAY = 1.6;      // nozzle bay interface: stinger inside |z| 0.160, booms outside |z| 1.140, cavity 1.6 m deep

// ---- curve helpers
function smoothCurve(f, x0, x1, sigma, h = 0.04) { // Gaussian smoothing with odd reflection: end values stay exact, no ripples
  const n = Math.round(Math.abs(x1 - x0) / h), d = (x1 - x0) / n, a = Math.abs(d), raw = Array.from({ length: n + 1 }, (_, i) => f(x0 + d * i)), sg = typeof sigma === 'function' ? sigma : () => sigma;
  const at = i => i < 0 ? 2 * raw[0] - raw[Math.min(n, -i)] : i > n ? 2 * raw[n] - raw[Math.max(0, 2 * n - i)] : raw[i];
  const v = raw.map((r, i) => { const s = sg(x0 + d * i) / a; if (s < .3) return r; const w = Math.ceil(s * 3); let q = 0, t = 0; for (let k = -w; k <= w; k++) { const e = Math.exp(-k * k / (2 * s * s)); q += e * at(i + k); t += e; } return q / t; });
  const g = i => i < 0 ? 2 * v[0] - v[1] : i > n ? 2 * v[n] - v[n - 1] : v[i];
  return x => { const u = clamp((x - x0) / d, 0, n), i = Math.min(n - 1, Math.floor(u)), t = u - i, p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2); return p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
}
function spline(pts, sym0, sym1) { // centripetal Catmull-Rom, dense polyline; sym = mirror the end point across the centreline
  const P = pts, n = P.length, gh = (a, b, s) => s ? [-b[0], b[1]] : [2 * a[0] - b[0], 2 * a[1] - b[1]], q = [gh(P[0], P[1], sym0), ...P, gh(P[n - 1], P[n - 2], sym1)], out = [];
  for (let i = 1; i < n; i++) {
    const [a, b, c, d] = [q[i - 1], q[i], q[i + 1], q[i + 2]], k = (u, v) => Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1])) || 1e-4, t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
    for (let s = i === 1 ? 0 : 1; s <= 14; s++) { const t = lerp(t1, t2, s / 14), m = (u, v, x, y) => [0, 1].map(e => (u[e] * (y - t) + v[e] * (t - x)) / (y - x)); const A1 = m(a, b, 0, t1), A2 = m(b, c, t1, t2), A3 = m(c, d, t2, t3); out.push(m(m(A1, A2, 0, t2), m(A2, A3, t1, t3), t1, t2)); }
  } return out;
}
// Resample a dense curve: breaks = [z | null ...] at the given column counts; equal arc length inside every span.
function sample(poly, breaks, counts) {
  const L = [0]; for (let i = 1; i < poly.length; i++) L.push(L[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const at = l => { let i = 1; while (i < L.length - 1 && L[i] < l) i++; const t = clamp((l - L[i - 1]) / (L[i] - L[i - 1] || 1)); return [lerp(poly[i - 1][0], poly[i][0], t), lerp(poly[i - 1][1], poly[i][1], t)]; };
  const find = z => { for (let i = 1; i < poly.length; i++) { const a = poly[i - 1][0], b = poly[i][0]; if ((a - z) * (b - z) <= 0 && a !== b) return lerp(L[i - 1], L[i], (z - a) / (b - a)); } return L.at(-1); };
  const pos = [0, ...breaks.map(z => z === null ? null : find(z)), L.at(-1)], cum = [0]; counts.forEach(c => cum.push(cum.at(-1) + c));
  for (let i = 1; i < pos.length - 1; i++) if (pos[i] === null) { let k = i; while (pos[k] === null) k++; pos[i] = lerp(pos[i - 1], pos[k], (cum[i] - cum[i - 1]) / (cum[k] - cum[i - 1])); }
  const out = [at(0)]; counts.forEach((c, s) => { for (let i = 1; i <= c; i++) out.push(at(lerp(pos[s], pos[s + 1], i / c))); }); return out;
}
const columns = (secs, x0, x1, sigma) => { // matched sections -> smooth functions of x per column
  const S = secs.slice().sort((a, b) => b.x - a.x), f = S[0].pts.map((_, j) => [0, 1].map(k => smoothCurve(G.monotone(S.map(s => [s.x, s.pts[j][k]])), x0, x1, sigma)));
  return (x, j) => [f[j][0](x), f[j][1](x)];
};

export function buildFuselage(ctx) {
  const ref = ctx.ref, S = ref.surfaces, wing = ctx.shared.wing, sec = id => ref.sections.find(s => s.id.startsWith(id));
  // ---- measured guide curves, lightly smoothed (digitising noise is about 1 cm)
  const plan = S.planOutline.value, near = s => x => Math.min(s, .22 * Math.max(0, -x - .15)), cv = (k, s, x1 = -17) => smoothCurve(G.monotone(k), 0, x1, near(s));
  const zNose = cv(plan.filter(p => p[0] >= -4.82), .16, -4.82), yChine = cv(S.chineLine.value.filter(p => p[0] >= -4.82).map(p => [p[0], p[1]]), .3, -4.82);
  const top = cv(S.sideProfileTop.value, .13), bot = cv(S.sideProfileBottom.value, .25);
  const sill = S.canopy.sill.value.filter(p => p[0] <= -2.7 && p[0] >= -5.45), sillZ = smoothCurve(G.monotone(sill.map(p => [p[0], p[2]])), -2.3, -5.5, .2), sillY = smoothCurve(G.monotone(sill.map(p => [p[0], p[1]])), -2.3, -5.5, .2);
  const PO = S.chineLine.value.find(p => p[0] === -5.75), trunkChine = S.chineLine.value.filter(p => p[0] <= -5.75);
  const zTr = G.monotone(trunkChine.map(p => [p[0], p[2]])), yTr = smoothCurve(G.monotone(trunkChine.map(p => [p[0], p[1]])), -5.75, -8.545, .2);
  const zRoot = S.wing.outline.value[0][1], zU = x => x >= X_LIP ? zNose(Math.max(x, -4.82)) : zNose(-4.82), yU0 = yChine(-4.82), yU = x => x >= X_LIP ? yChine(Math.max(x, -4.82)) : lerp(yU0, .64, ss(-X_LIP, 6.2, -x));

  // ---- forebody top (columns 0..U): dome that turns into the canopy bubble
  const chineIdx = s => s.outline.findIndex(p => Math.abs(p[0] - s.halfWidth) < 1e-6);
  const dome = ['S01', 'S02', 'S03', 'S04'].map(id => { const s = sec(id), c = chineIdx(s), q = sample(spline(s.outline.slice(0, c + 1), true, false), [], [C.U]); return { x: s.x, pts: q.map(p => [p[0] / s.chineHalfWidth, (p[1] - s.chineY) / (s.yTop - s.chineY)]) }; });
  const domeF = columns(dome, -.5, -2.54, .2);
  // Bubble half-width against depth below the crown, read from photo b01 (the reference half-ellipse is too fat and pinches at the sill).
  const BUBBLE = [[.045, .245], [.115, .375], [.21, .487], [.39, .63], [.58, .752], [.786, .872]];
  const bubble = x => { const t = top(x), sz = sillZ(x), sy = sillY(x), u = [zU(x), yU(x)], m = [lerp(sz, u[0], .5) - .008, lerp(sy, u[1], .5) - .004];
    return sample(spline([[0, t], ...BUBBLE.map(([d, w]) => [w * sz, lerp(t, sy, d)]), [sz, sy], m, u], true, false), [], [C.U]); };
  const foreTop = x => { const c = ss(2.3, 3.25, -x), t = top(x), u = [zU(x), yU(x)], b = c > 0 ? bubble(x) : null; return Array.from({ length: C.U + 1 }, (_, j) => { const d = domeF(clamp(x, -2.54, -.5), j), a = [d[0] * u[0], lerp(u[1], t, d[1])]; return b ? G.lerp3([...a, 0], [...b[j], 0], c).slice(0, 2) : a; }); };

  // ---- trunk sections
  const T = [], Lw = [], zBr = { S08: [.85, 1.32, 1.1, .45, .19], S09: [.9, 1.38, 1.14, .46, .19], S10: [.92, 1.44, 1.18, .47, .19], S11: [.92, 1.42, 1.16, .48, .19], S12: [.92, 1.42, 1.13, .5, .19], S13: [.9, 1.3, 1.06, .54, .185], S14: [.9, 1.26, 1.11, .58, .165], S15: [.9, 1.22, ZB, .6, ZS], XE: [.9, 1.22, ZB, .6, ZS] };
  // OVERRIDE of the estimated S15 (reference marks it ESTIMATED): its corners dipped below the nozzle hinge section, so the nozzle bay pierced the skin.
  const S15_FIX = [[0, .56], [.1, .585], [.165, .645], [.38, .755], [.65, .805], [.92, .755], [1.135, .65], [1.3, .575], [1.6, .55], [1.96, .44], [1.96, .32], [1.6, .2], [1.3, .08], [1.13, -.17], [.92, -.3], [.65, -.345], [.38, -.3], [.165, -.16], [0, -.13]];
  const endSec = { x: X_END, halfWidth: 1.96, outline: [[0, .53], [.1, .555], [.165, .615], [.4, .722], [.65, .757], [.9, .722], [1.135, .615], [1.3, .565], [1.6, .55], [1.96, .44], [1.96, .32], [1.6, .2], [1.3, .1], [1.135, -.115], [.9, -.262], [.65, -.297], [.4, -.262], [.165, -.115], [0, -.075]] };
  for (const id of Object.keys(zBr)) {
    const s = id === "XE" ? endSec : sec(id), o = id === "S15" ? S15_FIX : id === "S14" ? s.outline.map(p => p[0] === 1.22 ? [1.25, .625] : p[0] === 1.1 ? [1.1, p[1] + .01] : p) : s.outline, c = chineIdx(s), two = Math.abs(o[c + 1][0] - s.halfWidth) < 1e-6, low = o.slice(two ? c + 1 : c), [u, c0, c1, li, k] = zBr[id], aft = id === 'S14' || id === 'S15' || id === 'XE';
    if (low[4][1] === low[5][1]) low.splice(5, 0, [low[4][0] - .12, low[4][1]]); // keep the belly flat right up to the corner fillet
    T.push({ x: s.x, pts: sample(spline(o.slice(0, c + 1), true, false), [aft ? ZS : null, u, aft ? ZB : null], [C.A, C.U - C.A, C.B - C.U, C.OT - C.B]) });
    Lw.push({ x: s.x, pts: sample(spline(low, false, true), [c0, c1, li, k], [C.C0 - C.OB, C.C1 - C.C0, C.LI - C.C1, C.K - C.LI, C.END - C.K]) });
  }
  const fore = []; for (let x = -.7; x > -5.42; x -= .06) fore.push({ x, pts: foreTop(x) });
  const topF = columns([...fore, ...T.map(s => ({ x: s.x, pts: s.pts.slice(0, C.U + 1) }))], -.7, X_END, x => Math.min(x > -5.4 ? .07 : lerp(.07, .3, ss(5.4, 7.5, -x)), .5 * (x - X_END)));
  const TOP = (x, j) => x > -.7 ? foreTop(x)[j] : topF(x, j);
  const hold = a => [...a, { x: -4.8, pts: a[0].pts }], sg = x => Math.min(.3, .5 * (x - X_END)), outF = columns(hold(T).map(s => ({ x: s.x, pts: s.pts.slice(C.U) })), -4.8, X_END, sg), lowF = columns(hold(Lw), -4.8, X_END, sg);
  // body side: chine to the wing leading edge, then the wing root section itself, then the boom edge
  const boomZ = x => lerp(zRoot, S.tailBoom.outlinePlan.value[2][1], clamp((-15 - x) / 3.13)), side = x => {
    if (x >= -8.437) return { z: zTr(x), t: yTr(x) + .003, b: yTr(x) - .003 };
    const z = x > -8.545 ? zTr(x) : x > -8.8 ? lerp(2.16, zRoot, ss(8.545, 8.8, -x)) : x > -15 ? zRoot : boomZ(x), w = 1 - ss(12.9, 14.05, -x), r = wing.surf(clamp(wing.sAt(x, z), 0, 1), z), a = outF(x, C.OT - C.U)[1], b = lowF(x, 0)[1], e = .004 * ss(8.437, 8.7, -x);
    return { z, t: lerp(a, Math.max(r.u[1] - (z > zRoot + .001 ? e : .001), r.l[1] + .006), w), b: lerp(b, Math.min(r.l[1] + (z > zRoot + .001 ? e : .001), r.u[1] - .006), w) };
  };
  const slopeW = x => { const s = z => wing.surf(clamp(wing.sAt(x, z), .001, .999), z).u[1]; return (s(zRoot + .25) - s(zRoot)) / .25; };
  const trunk = (x, j) => { // constant-x section point for any trunk column
    if (j <= C.U) return TOP(x, j);
    const s = side(x);
    if (j <= C.OT) {
      const p = outF(x, j - C.U), u0 = outF(x, 0), u = TOP(x, C.U), e = outF(x, C.OT - C.U), t = (j - C.U) / (C.OT - C.U), q = [p[0] + (u[0] - u0[0]) * (1 - t) + (s.z - e[0]) * t, p[1] + (u[1] - u0[1]) * (1 - t) ** 2 + (s.t - e[1]) * t * t];
      const w = ss(8.7, 9.6, -x) * (1 - ss(12.9, 14.05, -x)); // fair the shoulder into the wing's own slope
      if (w > 0 && q[0] > 1.45) { const Lz = s.z - 1.45, k = (q[0] - 1.45) / Lz, a = outF(x, C.OT - C.U - 1), s0 = (e[1] - a[1]) / (e[0] - a[0]) + 2 * (s.t - e[1]) / (C.OT - C.U) / Math.max(.02, e[0] - a[0]); q[1] += w * (slopeW(x) - s0) * Lz * k * k * (k - 1); }
      return q;
    }
    const p = lowF(x, j - C.OB), e = lowF(x, 0), d = x > -9 ? bot(x) - lowF(x, C.END - C.OB)[1] : 0, db = d * (1 - ss(7.5, 9, -x));
    if (j <= C.C0) { const t = (1 - (j - C.OB) / (C.C0 - C.OB)) ** (1.5 + SIDE * ss(6.7, 7.7, -x) * (1 - ss(10.3, 11.3, -x))); return [p[0] + (s.z - e[0]) * t + fill(x, j), p[1] + (s.b - e[1]) * t + db * (1 - t)]; }
    return [p[0] + (j < C.C1 ? fill(x, j) : 0), p[1] + db];
  };

  // ---- forebody underside (columns U..FE)
  const under = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07'].map(id => { const s = sec(id), c = chineIdx(s), poly = spline(s.outline.slice(c), false, true), n = [C.FT - C.U, C.FK - C.FT, C.FE - C.FK];
    const L = [0]; for (let i = 1; i < poly.length; i++) L.push(L[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1])); const zAt = f => { const i = L.findIndex(l => l >= f * L.at(-1)); return poly[i][0]; };
    return { x: s.x, pts: sample(poly, [zAt(.05), zAt(.84)], n).map(p => [p[0] / s.chineHalfWidth, (s.chineY - p[1]) / (s.chineY - s.yBottom)]) }; });
  const underF = columns(under, -.5, -4.8, .25), LOWF = (x, j) => { const p = underF(clamp(x, -4.8, -.5), j - C.U), u = x >= X_LIP ? [zU(x), yU(x)] : [zU(X_LIP), yU(X_LIP)]; return [p[0] * u[0], lerp(u[1], bot(x), p[1])]; };

  // ---- lip plane and lip outline (order as intake.lipCorners: upper inner, upper outer, lower outer, lower inner)
  const lc = S.intake.lipCorners.value, U0 = TOP(X_LIP, C.U), PU = [X_LIP, U0[1], U0[0]], P2 = [PO[0], PO[1], PO[2]], mid = lerp3(lc[2], lc[3], .5); let n = norm3(cross3(sub3(P2, PU), sub3(mid, PU))); if (n[0] < 0) n = mul3(n, -1);
  const onPlane = (y, z) => PU[0] - (n[1] * (y - PU[1]) + n[2] * (z - PU[2])) / n[0], LO = [onPlane(lc[2][1], lc[2][2]), lc[2][1], lc[2][2]], LI = [onPlane(lc[3][1], lc[3][2]), lc[3][1], lc[3][2]];
  const fbLip = []; for (let j = 0; j <= C.FE; j++) { if (j <= C.U) { const p = TOP(X_LIP, j); fbLip.push([X_LIP, p[1], p[0]]); continue; } let x = X_LIP - .3; for (let i = 0; i < 30; i++) { const p = LOWF(x, j); x = lerp(x, onPlane(p[1], p[0]), .7); } const p = LOWF(x, j); fbLip.push([x, p[1], p[0]]); }
  const arc = (a, v, b, r, k) => { const d1 = norm3(sub3(a, v)), d2 = norm3(sub3(b, v)), th = Math.acos(clamp(dot3(d1, d2), -1, 1)), l = r / Math.tan(th / 2), p = mad3(v, d1, l), q = mad3(v, d2, l), cc = mad3(v, norm3(add3(d1, d2)), r / Math.sin(th / 2)), e1 = norm3(sub3(p, cc)), m = Math.PI - th, e2 = norm3(mad3(sub3(q, cc), e1, -dot3(sub3(q, cc), e1))); return Array.from({ length: k + 1 }, (_, i) => mad3(mad3(cc, e1, Math.cos(m * i / k) * r), e2, Math.sin(m * i / k) * r)); };
  const lipDir = norm3(sub3(P2, PU)), inward = norm3(cross3(n, lipDir)), down = inward[1] < 0 ? inward : mul3(inward, -1), PT = mad3(mad3(PU, lipDir, .115), down, .035);
  const lip = []; const seg = (a, b, k, skip = 1) => { for (let i = skip; i <= k; i++) lip.push(lerp3(a, b, i / k)); };
  for (let j = 0; j <= C.U; j++) lip.push(fbLip[j]); seg(PU, P2, C.OT - C.U); const PB = mad3(P2, down, .006); lip.push(PB);
  const a1 = arc(PB, LO, LI, .1, C.C1 - C.C0), a2 = arc(LO, LI, PT, .05, RC); seg(PB, a1[0], C.C0 - C.OB); lip.push(...a1.slice(1)); seg(a1.at(-1), a2[0], C.LI - C.C1); lip.push(...a2.slice(1)); seg(a2.at(-1), PT, C.T - C.LI - RC); for (let j = C.FT; j <= C.FE; j++) lip.push(fbLip[j]);

  // ---- mesh: rings of vertex ids for the right and left half
  const m = new G.Mesh3('fuselage'), ring = (pts, share) => { const R = pts.map((p, j) => share && share.R[j] !== undefined ? share.R[j] : m.v(p)); return { R, L: pts.map((p, j) => share && share.L[j] !== undefined ? share.L[j] : Math.abs(p[2]) < 1e-9 ? R[j] : m.v([p[0], p[1], -p[2]])) }; };
  const quad = (a, b, c, d, s, ch) => { const V = m.V, t = (i, j, k) => m.t(i, j, k, s, null, ch); if (len3(sub3(V[a], V[c])) <= len3(sub3(V[b], V[d]))) { t(a, b, c); t(a, c, d); } else { t(a, b, d); t(b, c, d); } };
  // The keel turns through some 70 degrees in only six columns a side, which showed as flats in the front view. Extra vertices on a centripetal Catmull-Rom curve through
  // the section points round it off; the section points themselves (and so the outline) stay where they are, and no column index changes.
  const KEEL = 6, SUB = 3, sub = r => { const e = r.R.length - 1, P = j => { const p = m.V[r.R[j > e ? 2 * e - j : j]]; return j > e ? [p[0], p[1], -p[2]] : p; }, d = (a, b) => Math.sqrt(Math.max(1e-5, len3(sub3(a, b)))); r.sub = { R: [], L: [] };
    for (let j = e - KEEL; j < e; j++) { const [a, b, c, q] = [P(j - 1), P(j), P(j + 1), P(j + 2)], t1 = d(a, b), t2 = t1 + d(b, c), t3 = t2 + d(c, q), mix = (u, v, t, s0, s1) => lerp3(u, v, (t - s0) / (s1 - s0)), pts = Array.from({ length: SUB }, (_, i) => { const t = lerp(t1, t2, (i + 1) / (SUB + 1)), A1 = mix(a, b, t, 0, t1), A2 = mix(b, c, t, t1, t2), A3 = mix(c, q, t, t2, t3); return mix(mix(A1, A2, t, 0, t2), mix(A2, A3, t, t1, t3), t, t1, t2); });
      r.sub.R[j] = pts.map(p => m.v(p)); r.sub.L[j] = pts.map(p => m.v([p[0], p[1], -p[2]])); } return r; };
  const chain = (r, S1, j) => [r[S1][j], ...(r.sub?.[S1][j] || []), r[S1][j + 1]];
  const skin = (A, B, s = 'skin', wall = false) => { for (let j = 0; j + 1 < A.R.length; j++) { const ch = wall && j >= C.LI && j < C.TI ? 1 : undefined; // the diverter wall stands near 45 degrees: one texture chart for all of it, or its paint flickers between two
    if (j >= A.R.length - 1 - KEEL && (A.sub || B.sub)) { for (const S1 of ['R', 'L']) { const a = chain(A, S1, j), b = chain(B, S1, j), put = (u, v, w) => S1 === 'R' ? m.t(u, v, w, s) : m.t(w, v, u, s);
      if (a.length === b.length) for (let i = 0; i + 1 < a.length; i++) S1 === 'R' ? quad(a[i], a[i + 1], b[i + 1], b[i], s) : quad(a[i + 1], a[i], b[i], b[i + 1], s);
      else { const h = a.length >> 1; for (let i = 0; i + 1 < a.length; i++) put(a[i], a[i + 1], i < h ? b[0] : b[1]); put(a[h], b[1], b[0]); } } continue; }
    quad(A.R[j], A.R[j + 1], B.R[j + 1], B.R[j], s, ch); quad(A.L[j + 1], A.L[j], B.L[j], B.L[j + 1], s, ch); } };
  const half = (f, xOf, N) => Array.from({ length: N + 1 }, (_, j) => { const x = xOf(j), p = f(x, j); return [x, p[1], j === 0 || j === N ? 0 : p[0]]; });
  const FB = (x, j) => j <= C.U ? TOP(x, j) : LOWF(x, j);
  const xs = [-.012, -.026, -.045, -.07, -.1, -.135, -.175, -.215, -.257], run = (a, b, h) => { const k = Math.round((a - b) / h); for (let i = 0; i < k; i++) xs.push(lerp(a, b, i / k)); }; run(-.3, -2.3, .045); run(-2.3, -4.2, .03);
  const tip = m.v([0, 0, 0]); let prev = null;
  for (const x of xs) { const r = sub(ring(half(FB, () => x, C.FE))); if (prev) skin(prev, r); else for (let j = 0; j < C.FE; j++) for (const S1 of ['R', 'L']) chain(r, S1, j).forEach((v, i, c) => i && (S1 === 'R' ? m.t(tip, v, c[i - 1]) : m.t(tip, c[i - 1], v))); prev = r; }
  for (let i = 0; i < 21; i++) { const r = sub(ring(half(FB, j => lerp(-4.2, fbLip[j][0], i / 21), C.FE))); skin(prev, r); prev = r; }
  const L1 = sub(ring(fbLip)); skin(prev, L1);
  const sh = { R: [], L: [] }; for (const s of ['R', 'L']) { for (let j = 0; j <= C.U; j++) sh[s][j] = L1[s][j]; for (let j = C.FT; j <= C.FE; j++) sh[s][j + C.TI - C.FT] = L1[s][j]; }
  const L2 = ring(lip, sh); { const d = C.END - C.FE, s = L1.sub; L2.sub = { R: [], L: [] }; for (let j = C.FE - KEEL; j < C.FE; j++) for (const S1 of ['R', 'L']) L2.sub[S1][j + d] = s[S1][j]; } prev = L2;
  const f0 = lip.map((p, j) => sub3([0, p[1], p[2]], [0, ...trunk(Math.min(p[0], -4.84), j).slice().reverse()]));
  const tr = []; for (let x = X_LIP - .03; x > -5.85; x -= .03) tr.push((X_LIP - x) / (X_LIP - X_BLEND)); { const t0 = tr.at(-1); for (let i = 1; i <= 14; i++) tr.push(lerp(t0, 1, i / 14)); }
  const FLOOR = -.47, ROOF = G.monotone([[-5.42, .36], [-5.55, .29], [-5.7, .13], [-5.8, -.05], [-5.9, -.24], [-6, -.4], [-6.1, -.52]]), SHUT = G.monotone([[-6.06, 1], [-6.16, .62], [-6.26, .29], [-6.36, .06], [-6.42, 0]]); let dLip = null;
  const lipRing = t => { const wl = 1 - ss(0, .3, t), xj = j => j <= C.LI ? lerp(lip[j][0], X_BLEND, t) : lerp(lip[C.LI][0], X_BLEND, t) + (lip[j][0] - lip[C.LI][0]) * wl, w = 1 - ss(0, 1, t), out = []; /* the slant of the lip plane is taken out of the channel and keel columns by t = 0.3: slanted rings made slivers on the low wall */
    for (let j = 0; j <= C.END; j++) { const x = xj(j), p = trunk(x, j); out.push(j <= C.U ? [x, p[1], p[0]] : [x, p[1] + f0[j][1] * w, p[0] + f0[j][2] * w]); }
    // Diverter channel between forebody and nacelle, one simple arch per station: foot of the nacelle wall (LI), rounded corner, wall, flat roof (T-TI), then the forebody's own
    // flank down to the keel (K). The roof (ROOF) slides down that flank as a ramp; from FLOOR on the arch only gets shallower, until it is the flat belly at x = -6.42 just ahead
    // of the bay doors (photo a02). Every column keeps its place on the arch, so walls never fold. The V-shaped keel (photos a25, c14: level door hinge line on its flank) widens
    // into the flat belly behind the nose-gear doors (FL: 0 = forebody keel, 1 = flat belly).
    const back = x => ss(6.3, 6.85, -x), FL = x => ss(5.98, 6.42, -x), kz = x => lerp(LOWF(x, C.FK)[0], trunk(x, C.K)[0], FL(x)), ky = x => lerp(LOWF(x, C.FK)[1], trunk(x, C.K)[1], FL(x));
    const footAt = x => { x = Math.min(x, lip[C.LI][0]); const p = trunk(x, C.LI), k = 1 - ss(0, 1, (lip[C.LI][0] - x) / (lip[C.LI][0] - X_BLEND)), z = p[0] + f0[C.LI][2] * k; return [lerp(lerp(z, .425, ss(5.5, 6.1, -x)), z, back(x)), p[1] + f0[C.LI][1] * k, p]; }; // foot of the wall as a function of the station alone, so that slanted rings stay on one surface
    const li = out[C.LI], dl = footAt(li[0])[0] - li[2]; for (let j = C.C1 + 1; j <= C.LI; j++) out[j][2] += dl * (j - C.C1) / (C.LI - C.C1);
    const flank = (x, q) => { const i = Math.min(C.FK - 1, Math.floor(q)), a = LOWF(x, i), b = LOWF(x, i + 1); return [lerp(a[0], b[0], q - i), lerp(a[1], b[1], q - i)]; };
    const arch = (x, j) => { // point [z, y] of the arch at station x, column LI..K
      const [zl, y0] = footAt(x), w = SHUT(x), top = Math.max(ROOF(x), FLOOR); let q = C.FK; while (q > C.FT && LOWF(x, q - 1)[1] < top) q--; if (q > C.FT) { const a = LOWF(x, q)[1], b = LOWF(x, q - 1)[1]; q -= clamp((top - a) / (b - a)); }
      const K0 = [kz(x), ky(x)], fr = (j - C.LI) / (C.K - C.LI), flat = [lerp(zl, K0[0], fr), lerp(y0, K0[1], fr)]; let p;
      if (j >= C.TI) { const s = (C.K - j) / (C.K - C.TI), k = LOWF(x, C.FK), f = (1 - s) ** 2; p = flank(x, lerp(C.FK, q, s)); p = [p[0] + (K0[0] - k[0]) * f, p[1] + (K0[1] - k[1]) * f]; }
      else { const r = flank(x, q), T0 = [r[0] + .088, r[1] + .012], B = [zl - .04, y0], d = [T0[0] - B[0], T0[1] - B[1]], l = Math.hypot(...d), E0 = [B[0] + d[0] / l * .04, B[1] + d[1] / l * .04], i = j - C.LI, t = i / RC;
        p = i <= RC ? [0, 1].map(k => (1 - t) ** 2 * [zl, y0][k] + 2 * t * (1 - t) * B[k] + t * t * E0[k]) : [0, 1].map(k => lerp(E0[k], T0[k], (i - RC) / (C.T - C.LI - RC))); }
      return [lerp(flat[0], p[0], w), lerp(flat[1], p[1], w)]; };
    for (let j = C.LI + 1; j <= C.END; j++) {
      const x = xj(j), cl = trunk(x, j), b = back(x), e = Math.max(0, (C.K - j) / (C.K - C.LI)); let op; if (e > 0) { const f = footAt(x); cl[0] += (f[0] - f[2][0]) * e; cl[1] += (f[1] - f[2][1]) * e; } /* the belly beside the foot takes over its remaining lip offset, or a 3 cm step would run back to the bay doors */
      if (j <= C.K) { op = arch(x, j); if (dLip) op = [op[0] + dLip[j][0] * wl, op[1] + dLip[j][1] * wl]; }
      else { const v = (C.END - j) / (C.END - C.K), q = LOWF(x, j - C.TI + C.FT), k = FL(x); op = [lerp(q[0], kz(x) * v, k), lerp(q[1], cl[1], k)]; }
      out[j] = [x, lerp(op[1], cl[1], b), lerp(op[0], cl[0], b)];
    }
    out[0][2] = out[C.END][2] = 0; return out; };
  { const r = lipRing(0); dLip = lip.map((p, j) => [p[2] - r[j][2], p[1] - r[j][1]]); }
  for (const t of tr) { const r = ring(lipRing(t)); if (m.V[r.R[C.END]][0] > -6.42) sub(r); /* flat belly aft of this */ skin(prev, r, 'skin', true); prev = r; }
  const N2 = 76; for (let i = 1; i <= N2; i++) { const x = lerp(X_BLEND, X_END, i / N2), r = ring(half(trunk, () => x, C.END)); skin(prev, r); prev = r; }

  // ---- intake face and duct: both come from the same corner points as the lip
  const ax = lipDir, ay = cross3(n, ax), to2 = p => { const d = sub3(p, PU); return [dot3(d, ax), dot3(d, ay)]; }, to3 = q => mad3(mad3(PU, ax, q[0]), ay, q[1]);
  const inner = G.offsetPoly([mad3(PU, lipDir, .115), P2, LO, LI].map(to2), -.024).map(to3), AP = [], rad = [.025, .03, .085, .04], NA = 14;
  for (let i = 0; i < 4; i++) { const a = arc(inner[(i + 3) % 4], inner[i], inner[(i + 1) % 4], rad[i], 5), b = arc(inner[i], inner[(i + 1) % 4], inner[(i + 2) % 4], rad[(i + 1) % 4], 5); AP.push(...a); for (let k = 1; k < NA - 5; k++) AP.push(lerp3(a.at(-1), b[0], k / (NA - 5))); }
  // Serpentine duct: it swings inboard and up behind the cockpit and comes back to the engine axis, so hardly any straight line from the inlet reaches the fan (10 of about 8,000 sampled).
  // It is laid out as four corner rails (upper inner, upper outer, lower outer, lower inner), each a smooth curve from its own lip corner: the walls between them are straight across, so they
  // run back flat from the lip as in photo a08, and the floor starts to climb right behind the lip over 1.5 m instead of in one short step. Stations and levels aft of the lip are estimated.
  const cen = AP.reduce(add3).map(v => v / AP.length), ends = { x: -10.6, y: .235, z: .64, r: .40 }, duct = { rings: [] }, X_SQ = -7.6 /* rings slant with the lip up to here */, KQ = 16, K = 29;
  const RAIL = [[[-5.5, .372, .995], [-6.0, .445, .965], [-6.5, .555, .80], [-7.1, .70, .50], [-7.6, .805, .235], [-8.15, .875, .035], [-9.2, .795, .08]], [[-6.2, .200, 1.665], [-6.65, .302, 1.44], [-7.1, .430, 1.205], [-7.6, .635, .855], [-8.15, .875, .575], [-9.2, .795, .74]],
    [[-6.62, -.372, 1.165], [-7.1, -.195, 1.055], [-7.6, .012, .79], [-8.15, .185, .575], [-9.2, .025, .74]], [[-5.62, -.510, .572], [-6.0, -.445, .592], [-6.5, -.335, .480], [-7.1, -.165, .28], [-7.6, .015, .125], [-8.15, .185, .035], [-9.2, .025, .08]]];
  const SQ = [[-1, 1], [1, 1], [1, -1], [-1, -1]], rails = RAIL.map((r, i) => { const all = [inner[i], ...r, [ends.x, ends.y + SQ[i][1] * ends.r, ends.z + SQ[i][0] * ends.r]]; return { x0: inner[i][0], y: G.monotone(all.map(p => [p[0], p[1]])), z: G.monotone(all.map(p => [p[0], p[2]])) }; });
  const sharp = G.monotone([[-5.2, .035], [-6.4, .055], [-7.2, .13], [-8.15, .28], [-9.4, .43], [ends.x, .5]]); // 1 / exponent of the rounded section: nearly square at the lip, a circle at the engine
  const border = i => { const c = .045, k = i % NA, n = Math.floor(i / NA), s = (k < 6 ? n + (k - 2.5) * .4 * c : lerp(n + c, n + 1 - c, (k - 5) / 9)) + 4, j = Math.floor(s) % 4, f = s - Math.floor(s); return [0, 1].map(q => lerp(SQ[j][q], SQ[(j + 1) % 4][q], f)); }; // place of aperture point i on the unit square
  const section = k => { const C = rails.map(r => { const x = k <= KQ ? lerp(r.x0, X_SQ, (k / KQ) ** 1.15) : lerp(X_SQ, ends.x, (k - KQ) / (K - KQ)); return [x, r.y(x), r.z(x)]; }), xm = (C[0][0] + C[2][0]) / 2, e = 1 / sharp(xm);
    return AP.map((_, i) => { const [X, Y] = border(i), r = (Math.abs(X) ** e + Math.abs(Y) ** e) ** (-1 / e), u = (1 + X * r) / 2, v = (1 + Y * r) / 2; return lerp3(lerp3(C[3], C[2], u), lerp3(C[0], C[1], u), v); }); };
  const floorY = (x, z = 1) => { const [a, b] = [rails[3], rails[2]], p = Math.min(x, a.x0), q = Math.min(x, b.x0); return lerp(a.y(p), b.y(q), clamp((z - a.z(p)) / (b.z(q) - a.z(p)))); }; let ductLow = [9, 0], ductHi = -9, pushed = [0, 0];
  ctx.shared.intakeDuct = { entry: cen, end: ends, aperture: AP, rings: duct.rings, note: "right duct centre line from entry to end; keep bays at least 0.03 m outside radius r", floorY };
  // Skin around the front of the right duct, sorted by station: every duct point is held a true 3D distance inside it (the walls near the shoulder edge and the diverter slot are close).
  const SB = .1, shell = new Map(); for (const t of m.T) if (t && m.V[t.v[0]][2] > 0) { const p = t.v.map(i => m.V[i]), a = Math.min(p[0][0], p[1][0], p[2][0]), b = Math.max(p[0][0], p[1][0], p[2][0]); if (b < -7.4 || a > -4.7) continue; const e = { p, n: norm3(m.faceN(t)) }; if (e.n[2] < -.2 && e.n[1] > .02 && p[0][2] < .95 && a > -6.4) continue; /* fuselage side of the diverter slot: not part of the nacelle */ for (let i = Math.floor(a / SB); i <= Math.floor(b / SB); i++) shell.has(i) ? shell.get(i).push(e) : shell.set(i, [e]); }
  const nearest = (p, [a, b, c]) => { const ab = sub3(b, a), ac = sub3(c, a), ap = sub3(p, a), d1 = dot3(ab, ap), d2 = dot3(ac, ap); if (d1 <= 0 && d2 <= 0) return a; const bp = sub3(p, b), d3 = dot3(ab, bp), d4 = dot3(ac, bp); if (d3 >= 0 && d4 <= d3) return b; const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return mad3(a, ab, d1 / (d1 - d3)); const cp = sub3(p, c), d5 = dot3(ab, cp), d6 = dot3(ac, cp); if (d6 >= 0 && d5 <= d6) return c; const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return mad3(a, ac, d2 / (d2 - d6)); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return mad3(b, sub3(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)); const q = 1 / (va + vb + vc); return mad3(mad3(a, ab, vb * q), ac, vc * q); };
  const keepInside = P => { const need = lerp(.024, .034, ss(5.05, 5.4, -P[0])); for (let k = 0; k < 8 && P[0] > -7.3; k++) { let best = 9, q = null, s = [0, 0, 0]; const i0 = Math.floor(P[0] / SB);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (const e of shell.get(i) || []) { if (Math.min(e.p[0][1], e.p[1][1], e.p[2][1]) > P[1] + .3 || Math.max(e.p[0][1], e.p[1][1], e.p[2][1]) < P[1] - .3) continue; const c = nearest(P, e.p), l = len3(sub3(P, c)); if (l < best - 1e-7) { best = l; q = c; s = e.n; } else if (l < best + 1e-7) s = add3(s, e.n); }
    if (!q) return P; const inside = dot3(sub3(P, q), s) > 0; /* the shell still faces inwards here */ if (inside && best >= need - 5e-4) return P; const d = best > 1e-5 ? mul3(sub3(P, q), (inside ? 1 : -1) / best) : norm3(s), h = mad3(q, d, need); P[1] = h[1]; P[2] = h[2]; P[0] = lerp(P[0], h[0], .5); } return P; };
  { const s0 = section(0), off = AP.map((p, i) => sub3(p, s0[i])); for (let k = 1; k <= K; k++) { const w = 1 - ss(0, .6, k / KQ); duct.rings.push(section(k).map((p, i) => { const P = mad3(p, off[i], w), q = P.slice(), zs = .785 + .5 * Math.min(P[1], .36); /* the rounded lip corners fade into the section */
      if (P[0] > -5.9 && P[2] < zs) P[2] = zs; /* 40 mm outboard of the diverter slot, whose wall is the plane z = .745 + y / 2 */ keepInside(P); const d = len3(sub3(P, q)); if (d > pushed[0]) pushed = [d, k, i, P]; if (P[0] <= -6.4) { ductHi = Math.max(ductHi, P[1]); if (P[2] < 1.15 && P[1] < ductLow[0]) ductLow = [P[1], P[0]]; } return P; })); } }
  const face = sgn => {
    const S1 = sgn > 0 ? 'R' : 'L', mz = p => [p[0], p[1], p[2] * sgn], put = (a, b, c, s, ch) => sgn < 0 ? m.t(a, b, c, s, null, ch) : m.t(c, b, a, s, null, ch), CH = [0, 2, 2, 2]; /* texture chart of the painted throat: one per side of the aperture (top, outer, bottom, inner), changing at the middle of each corner */
    const outer = []; for (let j = C.U; j <= C.TI; j++) outer.push(L2[S1][j]); for (let j = C.FT - 1; j > C.U; j--) outer.push(L1[S1][j]);
    const flat = id => { const p = m.V[id]; return to2([p[0], p[1], p[2] * sgn]); }, hole = AP.map(p => m.v(mz(p)));
    { // stitch lip outline to aperture directly: no slivers on the straight edges
      const O = G.polyArea(outer.map(flat)) * G.polyArea(hole.map(flat)) > 0 ? outer : outer.slice().reverse(), Of = O.map(flat), Hf = hole.map(flat), nO = O.length, nH = hole.length, up = Math.sign(G.polyArea(Hf)), d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), ar = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * up;
      const o0 = Of.reduce((b, p, i) => d2(p, to2(LO)) < d2(Of[b], to2(LO)) ? i : b, 0), h0 = Hf.reduce((b, p, i) => d2(p, Of[o0]) < d2(Hf[b], Of[o0]) ? i : b, 0);
      for (let i = 0, j = 0; i < nO || j < nH;) { const a = (o0 + i) % nO, a2 = (a + 1) % nO, h = (h0 + j) % nH, h2 = (h + 1) % nH, A1 = ar(Of[a], Of[a2], Hf[h]), A2 = ar(Of[a], Hf[h2], Hf[h]);
        const takeO = j >= nH || (i < nO && (A2 < 1e-7 || (A1 > 1e-7 && d2(Of[a2], Hf[h]) <= d2(Of[a], Hf[h2])))); const tri = takeO ? [O[a], O[a2], hole[h]] : [O[a], hole[h2], hole[h]]; up > 0 ? put(...tri, "skin") : put(tri[2], tri[1], tri[0], "skin"); takeO ? i++ : j++; } }
    let loop = hole; const t0 = m.T.length;
    for (let k = 1; k <= K; k++) {
      const next = duct.rings[k - 1].map(p => m.v(mz(p)));
      for (let i = 0; i < loop.length; i++) { const j = (i + 1) % loop.length, sl = k <= 1 ? 'skin' : 'duct', ch = k <= 1 ? CH[Math.floor((i + 4 * NA - 2) / NA) % 4] : undefined; put(loop[i], loop[j], next[j], sl, ch); put(loop[i], next[j], next[i], sl, ch); } loop = next;
    }
    for (let i = t0; i < m.T.length; i++) m.T[i].d = true; const cc = m.v(mz([ends.x, ends.y, ends.z])); loop.forEach((a, i) => put(a, loop[(i + 1) % loop.length], cc, 'fan'));
  }; face(1); face(-1);
  ctx.log(`duct aft of x=-6.4 within |z|<1.15: lowest y ${ductLow[0].toFixed(3)} at x=${ductLow[1].toFixed(2)}, end y ${(ends.y - ends.r).toFixed(3)}; largest push off the skin ${(pushed[0] * 1000).toFixed(1)} mm at ring ${pushed[1]} point ${pushed[2]} ${pushed[3]?.map(v => v.toFixed(3))}`);

  // ---- nozzle shroud: two real skin teeth per engine above and below (reference details nozzle-joint-*), then a sunken metal band down to the flap hinge
  const E = prev, BAND = { upper: [[-15.4875, .18], [-15.729, .445], [-15.465, .678], [-15.729, .954], [-15.566, 1.104]], lower: [[-15.459, .18], [-15.69, .42], [-15.47, .68], [-15.69, .92], [-15.455, 1.104]], step: .018 }, rimT = {}, rimB = {}, raise = new Map();
  ctx.shared.nozzleBand = { step: BAND.step, z0: .18, z1: 1.104 };
  for (const S1 of ['R', 'L']) for (const up of [true, false]) {
    const sg = S1 === 'R' ? 1 : -1, sy = up ? 1 : -1, J = up ? BAND.upper : BAND.lower, view = G.makeView([1, 0, 0], [0, 0, 1], sy), /* seen from inside: the shell is only turned outwards at the very end */ poly = [...J, [X_END, J.at(-1)[1]], [X_END, J[0][1]]].map(([x, z]) => [x, z * sg]);
    const loop = m.embed(view, poly, { near: p => p[0] < -15 && p[2] * sg > 0 && (p[1] - .2) * sy > 0 }), ids = [...m.inside(loop)], N = m.loopOffsets(loop, view, poly), aft = loop.filter(v => m.V[v][0] < X_END + 1e-6).sort((a, b) => Math.abs(m.V[a][2]) - Math.abs(m.V[b][2])), P = aft[0], Q = aft.at(-1);
    const drop = x => .008 + (BAND.step - .008) * clamp((-15.46 - x) / .39), lip = new Map(), low = new Map(), tri = ids.map(i => m.T[i].v.slice()); ids.forEach(i => m.kill(i));
    loop.forEach((v, i) => { if (aft.includes(v) && v !== P && v !== Q) return; const p = m.V[v], o = v === P ? [0, 0, .0025 * sg] : v === Q ? [0, 0, -.0025 * sg] : mul3(N[i], -.0025), q = add3(p, o); lip.set(v, m.v([q[0], q[1] - sy * .0025, q[2]])); low.set(v, m.v([q[0], q[1] - sy * drop(p[0]), q[2]])); });
    for (const v of new Set(tri.flat())) if (!lip.has(v)) m.V[v][1] -= sy * drop(m.V[v][0]);
    for (const t of tri) m.t(...t.map(v => low.get(v) ?? v), 'nozzleMetal');
    loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; if (!lip.has(a) || !lip.has(b)) return; const t0 = m.T.length; m.quad(a, b, lip.get(b), lip.get(a), 'skin'); m.quad(lip.get(a), lip.get(b), low.get(b), low.get(a), 'metalDark'); for (let q = t0; q < m.T.length; q++) { const f = norm3(m.faceN(m.T[q])); m.T[q].n = [f, f.slice(), f.slice()]; } }); // own normals, so the chamfer does not smudge the skin's shading
    const z = v => Math.abs(m.V[v][2]), col = E[S1].slice(up ? C.A : C.C1, (up ? C.B : C.K) + 1).sort((a, b) => z(a) - z(b)), mid = aft.slice(1, -1);
    for (const [i, j, w] of [[0, 1, .18 + .0045], [mid.length - 1, mid.length - 2, 1.104 - .0045]]) { const p = m.V[mid[i]], r = m.V[mid[j]], a = Math.abs(p[2]); if ((i ? a - w : w - a) > 0) { p[1] = lerp(p[1], r[1], (w - a) / (Math.abs(r[2]) - a)); p[2] = w * sg; } } // a skin column that falls inside the 2.5 mm lip would fold the bay wall
    const run = [...col.filter(v => z(v) < .18 - 3e-4), P, lip.get(P), low.get(P), ...mid, low.get(Q), lip.get(Q), Q, ...col.filter(v => z(v) > 1.104 + 3e-4)];
    for (const v of [P, Q]) raise.set(lip.get(v), .0025).set(low.get(v), BAND.step); for (const v of mid) raise.set(v, BAND.step); if (up) rimT[S1] = run; else rimB[S1] = run.reverse();
  }

  // ---- aft end: ring at X_END splits into stinger (centre), nozzle bays and tail booms
  const NW = 6, wall = (S1, jt, jb) => { const a = m.V[E[S1][jt]], b = m.V[E[S1][jb]]; return [E[S1][jt], ...Array.from({ length: NW - 1 }, (_, i) => m.v(lerp3(a, b, (i + 1) / NW))), E[S1][jb]]; };
  const W = { R: { a: wall('R', C.A, C.K), b: wall('R', C.B, C.C1) }, L: { a: wall('L', C.A, C.K), b: wall('L', C.B, C.C1) } }, band = (A, B, s, f) => { const N = A.length; for (let i = 0; i < N; i++) { const j = (i + 1) % N; f ? quad(A[j], A[i], B[i], B[j], s) : quad(A[i], A[j], B[j], B[i], s); } };
  for (const [S1, f] of [['R', false], ['L', true]]) {
    const seqT = rimT[S1], seqB = rimB[S1], memo = new Map(), once = f => (v, i) => { const p = f(v, i), k = p.map(q => q.toFixed(5)).join(); if (!memo.has(k)) memo.set(k, m.v(p)); return memo.get(k); }; // wall points of the shroud share one inset point
    const loop = [...seqT, ...W[S1].b.slice(1, -1), ...seqB, ...W[S1].a.slice(1, -1).reverse()], z0 = (f ? -1 : 1) * (ZS + ZB) / 2, hz = (ZB - ZS) / 2, cy = .23, nTop = seqT.length, nBot = seqB.length;
    const inset = (id, i) => { const p = m.V[id], r = raise.get(id) || 0, onTop = i < nTop, onBot = i >= nTop + NW - 1 && i < nTop + NW - 1 + nBot, y = onTop ? p[1] - .022 + r : onBot ? p[1] + .022 - r : cy + (p[1] - cy) * .94; return [X_END, y, z0 + (p[2] - z0) * (1 - .004 / hz)]; };
    const r1 = loop.map(once(inset)), r2 = r1.map(once(v => [X_END + .55, m.V[v][1], m.V[v][2]])), r3 = r2.map(once(v => [X_END + BAY, cy + (m.V[v][1] - cy) * .97, m.V[v][2]]));
    band(loop, r1, "metalDark", f); band(r1, r2, "nozzleInner", f); band(r2, r3, "nozzleInner", f); const c = m.v([X_END + BAY, cy, z0]); r3.forEach((a, i) => { const b = r3[(i + 1) % r3.length]; f ? m.t(b, a, c, "nozzleInner") : m.t(a, b, c, "nozzleInner"); });
    // tail boom: top B..OT, edge, underside OB..C1, inner wall back up
    const bl = []; for (let j = C.B; j <= C.C1; j++) bl.push(E[S1][j]); bl.push(...W[S1].b.slice(1, -1).reverse()); const nT = C.OT - C.B, nB = C.C1 - C.OB, sgn = f ? -1 : 1;
    const secB = (x, zi, zo, tp, bt, yo) => { const pts = [], ys = (tab, z) => G.monotone(tab)(z); for (let i = 0; i <= nT; i++) { const z = lerp(zi, zo, i / nT); pts.push([x, ys(tp, z), z]); } for (let i = 0; i <= nB; i++) { const z = lerp(zo, zi, i / nB); pts.push([x, ys(bt, z), z]); } const a = pts.at(-1), b = pts[0]; for (let i = 1; i < NW; i++) pts.push(lerp3(a, b, i / NW)); return pts.map(p => [p[0], p[1], p[2] * sgn]); };
    const key = [[-16.38, 1.147, boomZ(-16.38), [[1.147, .53], [1.35, .55], [1.55, .553], [1.8, .49], [1.99, .425]], [[1.147, .06], [1.3, .15], [1.55, .21], [1.8, .275], [1.99, .345]]],
      [-17.0, 1.148, boomZ(-17), [[1.148, .455], [1.35, .53], [1.55, .54], [1.8, .47], [1.97, .41]], [[1.148, .24], [1.3, .235], [1.55, .218], [1.8, .285], [1.97, .355]]],
      [-17.44, 1.15, boomZ(-17.44), [[1.15, .39], [1.3, .47], [1.55, .5], [1.8, .445], [1.95, .4]], [[1.15, .37], [1.3, .29], [1.55, .245], [1.8, .305], [1.95, .365]]],
      [-17.8, 1.552, boomZ(-17.8), [[1.552, .4], [1.7, .435], [1.8, .425], [1.94, .392]], [[1.552, .385], [1.7, .33], [1.8, .335], [1.94, .37]]],
      [-18.125, 1.905, boomZ(-18.125), [[1.905, .386], [1.921, .385]], [[1.905, .378], [1.921, .379]]]].map(k => secB(...k));
    const P0 = bl.map(v => m.V[v]); let last = bl; key.unshift(P0); const steps = [6, 5, 4, 5, 5];
    for (let k = 1; k < key.length; k++) for (let i = 1; i <= steps[k - 1]; i++) { const t = i / steps[k - 1], cr = P0.map((_, q) => { const g = d => G.monotone(key.map(s => [s[q][0], s[q][d]])), x = lerp(key[k - 1][q][0], key[k][q][0], t); return m.v([x, g(1)(x), k > 3 || (k === 3 && t === 1) ? lerp(key[k - 1][q][2], key[k][q][2], t) : g(2)(x)]); }); { const N = cr.length; for (let a = 0; a < N; a++) { const b = (a + 1) % N, s = k <= 3 && a > nT + nB ? 'nozzleMetal' : 'skin'; f ? quad(last[b], last[a], cr[a], cr[b], s) : quad(last[a], last[b], cr[b], cr[a], s); } } last = cr; } // the wall towards the nozzle is bare metal like the side of the beam
    const cb = m.v([-18.13, .382, 1.913 * sgn]); last.forEach((a, i) => { const b = last[(i + 1) % last.length]; f ? m.t(b, a, cb) : m.t(a, b, cb); });
  }
  // stinger: closed ring right top -> right wall -> bottom -> left wall -> left top
  const st = []; for (let j = 0; j <= C.A; j++) st.push(E.R[j]); st.push(...W.R.a.slice(1, -1)); for (let j = C.K; j <= C.END; j++) st.push(E.R[j]); for (let j = C.END - 1; j >= C.K; j--) st.push(E.L[j]); st.push(...W.L.a.slice(1, -1).reverse()); for (let j = C.A; j > 0; j--) st.push(E.L[j]);
  // Photo a07: flat planes that meet in crisp edges. A narrow bevel runs along the top edges, the bare-metal side panels fold on a line at mid height and end in a point at the tip corners,
  // and a wider bevel below them grows towards the pointed tip. A sunken strip lies along the top and the tip is a separate cap. The depth of each bevel is an estimate from that photo.
  const TOPZ = [0, .28, .55, .565, .78, 1], n0 = st.length, mir = i => i > n0 / 2 ? n0 - i : i, sgS = i => i > n0 / 2 ? -1 : 1, beam = []; // beam: triangles with their plane, shaded plane by plane at the end
  const secS = ({ x, w, t, b, up = [.001, .001], lo = [.001, .001], tuck = 0, pan = 0, mid = .5, tip = 0 }) => st.map((_, i) => { // w: half width at the fold; t, b: [centre, edge] heights; up, lo: [width, height] of the bevels; tuck: how far the side panels lean in
    const k = mir(i), wt = w - tuck - up[0], wb = w - tuck - lo[0], y1 = t[1] - up[1], y0 = b[1] + lo[1], ym = lerp(y0, y1, mid); let z, y;
    if (k <= 5) { z = TOPZ[k] * wt; y = lerp(t[0], t[1], TOPZ[k]) - (k < 3 ? pan : 0); } else if (k >= 11) { const a = (18 - k) / 7; z = a * wb; y = lerp(b[0], b[1], a); } else { const a = Math.abs(k - 8) / 2; z = w - tuck * a; y = lerp(ym, k < 8 ? y1 : y0, a); }
    return [tip ? x + tip * z / w : x, y, z * sgS(i)]; });
  const planeS = (e, tip) => { const i = e > 17 ? n0 - 1 - e : e, s = e > 17 ? 'L' : 'R'; return i < 5 ? (tip ? 'top' + s : i < 2 ? 'strip' : i === 2 ? 'step' + s : 'top' + s) : i === 5 ? 'up' + s : i < 8 ? 'side' + s : i < 10 ? 'low' + s : i === 10 ? 'bevel' + s : 'bottom' + (tip ? s : ''); };
  const metalS = e => { const i = e > 17 ? n0 - 1 - e : e; return i > 5 && i < 11 ? 'nozzleMetal' : 'skin'; };
  const link = (A, B, part, slot = null) => { for (let e = 0; e < n0; e++) { const j = (e + 1) % n0, q = m.T.length, i = e > 17 ? n0 - 1 - e : e; quad(A[e], A[j], B[j], B[e], slot || (part === 'body' && i === 2 && m.V[A[e]][1] < m.V[A[j]][1] - 5e-4 ? 'metalDark' : metalS(e))); for (let k = q; k < m.T.length; k++) beam.push([m.T[k], part + planeS(e, part === 'tip'), part]); } }; let last = st;
  const ringS = P => P.map(p => m.v(p)), to = (P, n, part, slot) => { const A = last.map(v => m.V[v]); for (let i = 1; i <= n; i++) { const r = ringS(P.map((p, q) => lerp3(A[q], p, i / n))); link(last, r, part, slot); last = r; } };
  const beamAt = (x, o = {}) => { const g = q => G.monotone(q.map(([a, v]) => [a, v]))(x); return secS({ x, w: g([[-16.1, .1535], [-16.38, .153], [-16.82, .150], [-17.2, .148]]), t: [g([[-16.1, .475], [-16.38, .44], [-16.82, .36], [-17.2, .286]]), g([[-16.1, .5], [-16.38, .446], [-16.82, .358], [-17.2, .283]])], b: [g([[-16.1, -.05], [-16.38, 0], [-16.82, .06], [-17.2, .102]]), g([[-16.1, -.055], [-16.38, 0], [-16.82, .062], [-17.2, .106]])],
    up: [g([[-16.38, .003], [-16.52, .015], [-17.2, .020]]), g([[-16.38, .003], [-16.52, .012], [-17.2, .014]])], lo: [g([[-16.38, .003], [-16.52, .012], [-16.82, .022], [-17.2, .030]]), g([[-16.38, .003], [-16.52, .016], [-16.82, .034], [-17.2, .048]])], tuck: g([[-16.38, .002], [-16.52, .010], [-17.2, .009]]), ...o }); };
  to(secS({ x: -16.1, w: .1535, t: [.475, .5], b: [-.05, -.055] }), 3, 'fore'); to(beamAt(-16.38), 2, 'body'); to(beamAt(-16.455), 1, 'body');
  for (const [x, p] of [[-16.457, 1], [-16.52, 1], [-16.67, 1], [-16.82, 1], [-17.01, 1], [-17.128, 1], [-17.13, 0], [-17.2, 0]]) to(beamAt(x, { pan: p * .0018 }), 1, 'body');
  { const A = last.map(v => m.V[v]), E1 = secS({ x: -17.57, w: .147, t: [.1915, .1915], b: [.1835, .1835], up: [.004, .001], lo: [.004, .001], tip: .13 }), at = t => A.map((p, i) => lerp3(p, E1[i], t)), sunk = P => { const c = (P[0][1] + P[18][1]) / 2; return P.map(p => { const d = p[1] - c; return [p[0], p[1] - Math.sign(d) * Math.min(.002, Math.abs(d) * .5), p[2] * (1 - .002 / .148)]; }); };
    to(at(.36), 1, 'tip'); to(at(.72), 1, 'tip'); to(sunk(at(.72)), 1, 'g1', 'metalDark'); to(sunk(at(.734)), 1, 'g2', 'metalDark'); to(at(.734), 1, 'g3', 'metalDark'); to(E1, 1, 'tip'); }
  const q0 = m.T.length; for (const o of [0, 18]) { const L = i => last[(i + o) % 36]; for (let i = 0; i < 5; i++) { m.t(L(i), L(i + 1), L(17 - i)); m.t(L(i), L(17 - i), L(18 - i)); } for (let k = 6; k < 13; k++) m.t(L(5), L(k), L(k + 1)); }
  for (let i = q0; i < m.T.length; i++) beam.push([m.T[i], 'end' + Math.sign(m.V[m.T[i].v[0]][2] + m.V[m.T[i].v[1]][2] + m.V[m.T[i].v[2]][2]), 'tip']);
  m.orient(); m._e = m._v = null;
  { const rest = m.T.filter(t => t && !t.n && !t.d); for (const t of rest) t.n = 1; m.smooth(75); for (const t of rest) t.n = null; } // the duct is one smooth surface: shade it by itself, so its tight lower corner shows no facets and the lip edge stays crisp
  m.smooth(38);
  { // every plane of the beam gets its own normals: one for each plane of the tip, along the body smooth lengthwise and crisp across the edges
    const sum = new Map(), id = (k, part, v) => part === 'tip' ? k : k.replace(/^fore/, 'body') + '|' + v; for (const [t, k, part] of beam) { const f = m.faceN(t); for (const v of new Set(t.v.map(v => id(k, part, v)))) sum.set(v, add3(sum.get(v) || [0, 0, 0], f)); }
    for (const [t, k, part] of beam) if (part !== 'fore') t.n = t.v.map(v => norm3(sum.get(id(k, part, v)))); }
  return m;
}
