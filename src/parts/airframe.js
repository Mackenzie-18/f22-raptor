// F-22A airframe: fuselage loft, wings, fins, stabilators. Metres, +X forward, +Y up, +Z right wing, origin at the nose tip.
//
// PUBLISHED FOR OTHER MODULES (set in makeBody, right side only; mirror with Mesh3.mirrorZ):
//   ctx.shared.wing = { surf(s, z) -> {u:[x,y,z], l:[x,y,z]}, xLE(z), xTE(z), sAt(x, z), spans, chords, notches }
//     s = fraction of the ACTUAL local chord (0 LE .. 1 TE), z = span station in metres (2.04 root .. 6.78 tip).
//     chords = [s0, sLeFlapHinge, sFlaperonHinge, sAileronHinge, s1], each a function of z, as passed to liftingSurface.
//   ctx.shared.wingMesh = right wing Mesh3 (uncut until the modules run cut()); ctx.shared.intakeDuct = { entry, end, floorY(x) }
//   ctx.shared.actuatorFairing("aileron" | "flaperon", xFront, xRear) = right under-wing fairing solid between two stations. The fixed front half is built here
//     and stops 30 mm ahead of the hinge; whoever builds the flap can add the aft half to it.
//   ctx.shared.fin = { surf(s, y), xLE(y), xTE(y), spans, chords, notches, normal, axis }
//     y = height in aircraft coordinates (0.53 root .. 3.384 tip); u = inboard/upper face, l = outboard/lower face.
//   notches.<name> = { span:[a,b], chord:[k0,k1] (indices into chords), hinge:[p0,p1] (3D hinge line, mid-thickness), cove }
//     wing: leFlap [0,1], flaperon [2,4], aileron [3,4]; fin: rudder [1,2].
//     cove -1: the fixed wall is a concave cove, so give the moving part a convex nose (round:{k:+1}). cove +1 (leFlap): the fixed wing box
//     has the convex nose, so give the flap a concave trailing cove (round:{1:+1} on its aft wall). Keep 6 mm clearance on every side.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { buildFuselage } from './airframe-body.js';
import { actuatorFairing, cutVents, fanFace, hookKeel } from "./airframe-details.js";

const { lerp, smoothstep, clamp, DEG } = G;
const N = { sill: 22, chine: 14, edge: 1, corner: 12, belly: 12 };           // columns between named features
const I = { sill: N.sill }; I.ct = I.sill + N.chine; I.cb = I.ct + N.edge; I.cor = I.cb + N.corner; I.end = I.cor + N.belly;
const SILL = { S01: 2, S02: 2, S03: 2, S04: 2, S05: 4, S06: 4, S07: 4, S08: 3, S09: 3, S10: 3, S11: 3, S12: 3, S13: 4, S14: 4, S15: 4 };
const X_END = -15.85;

// ---------------------------------------------------------------- lifting surface definitions
function defineWing(ref) {
  const w = ref.surfaces.wing, d = ref.dimensions, o = w.outline.value, tr = w.theoreticalTrapezoid.value;
  const zR = o[0][1], zT = o[1][1], kLE = (o[0][0] - o[1][0]) / (zT - zR), xLE = z => o[0][0] - (z - zR) * kLE;
  const kTE = (o[3][0] - o[4][0]) / (o[3][1] - o[4][1]);                       // trailing edge slope between z 2.825 and 5.92
  const xTrap = z => o[4][0] + (z - o[4][1]) * kTE, xTE = G.piecewise([[o[5][1], o[5][0]], [o[4][1], o[4][0]], [o[3][1], o[3][0]], [o[2][1], o[2][0]]]);
  const c = z => xLE(z) - xTE(z), t0 = G.naca64A(1), tz = z => (z - zR) / (zT - zR);
  const an = Math.tan(d.wingAnhedralDeg.value * DEG), yLE = z => w.rootY.value - (z - 2.16) * an;
  const tw = z => lerp(d.wingRootTwistDeg.value, d.wingTipTwistDeg.value, tz(z)) * DEG, thk = z => lerp(w.rootThicknessRatio.value, w.tipThicknessRatio.value, tz(z));
  // Thickness follows the theoretical trapezoid, so the skin is fair across the clipped corners; a wedge closes the cut trailing edges.
  const surf = (s, z) => { const C = c(z), x = xLE(z) - s * C, y = yLE(z) - s * C * Math.sin(tw(z)), C0 = xLE(z) - xTrap(z), a = t0(Math.min(1, s * C / C0)) * thk(z) * C0, b = (1 - s) * C * .115 + .0018, hf = Math.max(1e-7, a) * b / (Math.max(1e-7, a) ** 4 + b ** 4) ** .25, h = z < zR ? Math.max(hf * .5, hf - (zR - z) * .35) : hf; /* the 20 mm root overlap dives into the body */ return { u: [x, y + h, z], l: [x, y - h, z] }; };
  const sAt = (x, z) => (xLE(z) - x) / c(z), F = ref.surfaces, zf = 4.55;
  const cf = 0.43;
  const xFl = z => xTrap(z) + 1.18, xAi = z => xTrap(z) + 0.78, sFl = z => sAt(xFl(z), z); // flap chords read from the reference outlines
  const chords = [() => 0, z => cf / c(z), sFl, z => Math.min(sAt(xAi(z), z), (1 + sFl(z)) / 2), () => 1]; // both hinge lines run the full span, so no column jumps
  const spans = [zR - 0.02, zR, F.leadingEdgeFlap.outline.value[0][1], o[4][1], zf, o[3][1], zT];
  const mid = (s, z) => { const p = surf(s, z); return G.lerp3(p.u, p.l, .5); };
  const notch = (a, b, k0, k1, h, cove) => ({ span: [a, b], chord: [k0, k1], hinge: [mid(chords[h](a), a), mid(chords[h](b), b)], cove });
  // Wing box nose behind the leading-edge flap, and the hollow of the flap around it: one family of curves, so the gap stays even (8 mm along the chord, about 4 mm across it).
  // w = 0 upper seam .. PI lower seam, fwd = how far ahead of the hinge break the curve starts, clr = how far it stays inside the skin.
  const leNose = (z, w, fwd, clr) => { const C = c(z), s = cf / C, half = p => (p.u[1] - p.l[1]) / 2, d = fwd + .72 * half(surf(s, z)) * Math.sin(w), q = surf(s - d / C, z), h = half(q); return [q.u[0], (q.u[1] + q.l[1]) / 2 + Math.cos(w) * (h - Math.min(clr, .3 * h) * smoothstep(0, .010, d - fwd)), z]; };
  // liftingSurface makes that wall a plain half circle, which breaks through the thinning skin: move its points onto leNose
  const shapeNose = (m, sB, fwd, clr, z0) => { const hit = new Set(); m.V.forEach((p, i) => { if (p[2] < z0 - 1e-6) return; const q = surf(sB(p[2]), p[2]), H = (q.u[1] - q.l[1]) / 2, h = H - Math.min(.0025, .6 * H), k = (p[1] - (q.u[1] + q.l[1]) / 2) / h; if (Math.abs(k) > .999) return; const w = Math.acos(k); if (Math.abs(p[0] - q.u[0] - Math.sin(w) * h) < 2e-5) { m.V[i] = leNose(p[2], w, fwd, clr); hit.add(i); } });
    for (const t of m.T) if (t && t.v.some(v => hit.has(v))) t.n = null; return m.smooth(32); };
  return { shapeNose, surf, xLE, xTE, sAt, chordLength: c, spans, chords, notches: { leFlap: notch(spans[2], zT, 0, 1, 1, 1), flaperon: notch(spans[0], zf, 2, 4, 2, -1), aileron: notch(zf, o[3][1], 3, 4, 3, -1) } };
}
function defineFin(ref) {
  const v = ref.surfaces.vtail, o = v.outlineSide.value, y0 = o[0][1], y1 = o[1][1], a = v.cantDeg.value * DEG, r = ref.surfaces.rudder.outlineSide.value;
  const f = y => (y - y0) / (y1 - y0), xLE = y => lerp(o[0][0], o[1][0], f(y)), xTE = y => lerp(o[3][0], o[2][0], f(y)), c = y => xLE(y) - xTE(y), t0 = G.naca64A(v.thicknessRatio.value);
  const nrm = [0, Math.sin(a), -Math.cos(a)], zc = y => v.rootZ.value + (y - y0) * Math.tan(a);
  const surf = (s, y) => { const p = [xLE(y) - s * c(y), y, zc(y)], h = t0(s) * c(y) * (1 + 1.1 * clamp((.74 - y) / .4) ** 2); // root flares into the body
     return { u: G.mad3(p, nrm, h), l: G.mad3(p, nrm, -h) }; };
  const xh = y => lerp(r[3][0], r[0][0], (y - r[3][1]) / (r[0][1] - r[3][1])), sh = y => (xLE(y) - xh(y)) / c(y), at = y => [xh(y), y, zc(y)];
  return { surf, xLE, xTE, spans: [y0 - 0.2, r[3][1], y1], chords: [() => 0, sh, () => 1], normal: nrm, axis: [0, Math.cos(a), Math.sin(a)],
    notches: { rudder: { span: [r[3][1], y1], chord: [1, 2], hinge: [at(r[3][1]), at(y1)], cove: -1 } } };
}

// ---------------------------------------------------------------- fuselage
function halfSection(sec) { // reference outline -> fixed column count; the chine is a 6 mm blunt edge (two columns)
  const id = sec.id.slice(0, 3); if (id === 'S00') return Array.from({ length: I.end + 1 }, () => [0, 0]);
  const p = sec.outline.map(q => q.slice()), ci = p.findIndex(q => Math.abs(q[0] - sec.halfWidth) < 1e-6);
  if (Math.abs(p[ci + 1][0] - sec.halfWidth) > 1e-6) p.splice(ci, 1, p[ci].slice(), p[ci].slice());
  return G.resampleSpans(p, [0, SILL[id], ci, ci + 1, ci + 5, p.length - 1], [N.sill, N.chine, N.edge, N.corner, N.belly]);
}
function stations() {
  const s = [], run = (a, b, step) => { const n = Math.max(1, Math.round((a - b) / step)); for (let i = 0; i < n; i++) s.push(lerp(a, b, i / n)); };
  s.push(-.01, -.025, -.05, -.08, -.12, -.17, -.23); run(-.3, -2.3, .08); run(-2.3, -5.95, .03); run(-5.95, X_END, .08); s.push(X_END); return s;
}
export function makeBody(ctx) {
  ctx.shared.wing = defineWing(ctx.ref); ctx.shared.fin = defineFin(ctx.ref);
  const w = ctx.shared.wing; // right wing solid: other modules may cut it in cut(); build() mirrors it for the left side
  ctx.shared.actuatorFairing = (name, xa, xb) => actuatorFairing(w, ctx.ref, name, xa, xb);
  ctx.shared.wingMesh = G.liftingSurface({ surf: w.surf, spans: w.spans, nSpan: [1, 3, 3, 12, 10, 7], chords: w.chords, nChord: [8, 26, 4, 5], round: { 1: 1, 2: -1, 3: -1 }, name: "wing", mask: (i, k) => !(k === 0 && i >= 2) && !(k >= 2 && i <= 3) && !(k === 3 && i === 4) });
  w.shapeNose(ctx.shared.wingMesh, w.chords[1], 0, .005, w.notches.leFlap.span[0]);
  try { return buildFuselage(ctx); } catch (e) { ctx.log(`ERROR fuselage: ${e.stack}`); return simpleBody(ctx); } // never leave the other modules without a body
}
function simpleBody(ctx) {
  const ref = ctx.ref, S = ref.surfaces, wing = ctx.shared.wing = defineWing(ref); ctx.shared.fin = defineFin(ref);
  const secs = ref.sections.filter(s => SILL[s.id.slice(0, 3)] !== undefined || s.id.startsWith('S00')).map(s => ({ x: s.x, pts: halfSection(s) }));
  secs.push({ x: -5.75, pts: secs.find(s => s.x === -6.2).pts.map(p => p.slice()) }); secs.sort((a, b) => b.x - a.x);
  const plan = S.planOutline.value, zNose = G.monotone(plan.filter(p => p[0] >= -4.82)), zTrunk = G.piecewise(plan.filter(p => p[0] <= -4.82 && p[0] >= -8.545));
  const yChine = G.monotone(S.chineLine.value.map(p => [p[0], p[1]])), top = G.monotone(S.sideProfileTop.value), bot = G.monotone(S.sideProfileBottom.value), zRoot = wing.notches.flaperon.span[0] + .02;
  const rings = G.interpSections(secs, stations()).map(({ x, pts }) => {
    const e = .003 * Math.min(1, -x / .4), yc = yChine(x), wr = smoothstep(8.437, 9.2, -x) * (1 - smoothstep(14.1, 14.8, -x));
    let zc = x >= -4.82 ? zNose(x) : x >= -8.545 ? zTrunk(x) : lerp(2.16, zRoot, smoothstep(8.545, 9.2, -x)), yT = yc + e, yB = yc - e;
    if (x < -14.1) zc = lerp(zRoot, pts[I.ct][0], smoothstep(14.1, 14.8, -x));
    if (x < -8.437) { const r = wing.surf(clamp(wing.sAt(x, zRoot)), zRoot), own = x < -11; yT = lerp(own ? pts[I.ct][1] : yT, r.u[1], wr); yB = lerp(own ? pts[I.cb][1] : yB, r.l[1], wr); }
    const dT = [zc - pts[I.ct][0], yT - pts[I.ct][1]], dB = [zc - pts[I.cb][0], yB - pts[I.cb][1]];
    const dTop = (top(x) - pts[0][1]) * (1 - smoothstep(9, 10.5, -x)), dBot = (bot(x) - pts[I.end][1]) * (1 - smoothstep(11.5, 13, -x));
    const half = pts.map(([z, y], j) => {
      if (j <= I.sill) return [z, y + dTop * (1 - smoothstep(0, 1, j / I.sill))];
      if (j <= I.ct) { const t = ((j - I.sill) / N.chine) ** 2; return [z + dT[0] * t, y + dT[1] * t]; }
      if (j <= I.cor) { const q = (j - I.cb) / N.corner, t = (1 - q) ** 2; return [z + dB[0] * t, y + dB[1] * t + dBot * q * q]; }
      return [z, y + dBot];
    });
    half[0][0] = half[I.end][0] = 0; return G.ringFromHalf(half, x);
  });
  const m = j => 2 * I.end - j;
  return G.loftRings([[[0, 0, 0]], ...rings], { creaseCols: [I.ct, I.cb, m(I.ct), m(I.cb)], creaseRings: [rings.length], name: 'fuselage' });
}
let vents = [];
export function cut(body, ctx) { vents = cutVents(body, ctx); }

// ---------------------------------------------------------------- parts
const tag = (o, label, info, explode) => { Object.assign(o.userData, { label, info, explode }); return o; };
export function build(ctx, body) {
  const g = new THREE.Group(), { wing, fin } = ctx.shared, ref = ctx.ref, S = ref.surfaces; g.name = 'airframe';
  g.add(tag(body.toObject(ctx, { name: 'fuselage' }), 'Fuselage', 'Blended forebody, intake trunks and engine bay in one continuous chined shell.', [0, 0, 0]));
  const pair = (mesh, name, label, info, ex, pivot = null) => ['right', 'left'].map((side, i) => {
    const o = (i ? mesh.mirrorZ() : mesh).toObject(ctx, { name: `${side}-${name}`, pivot: pivot && [pivot[0], pivot[1], i ? -pivot[2] : pivot[2]] });
    g.add(tag(o, `${i ? 'Left' : 'Right'} ${label}`, info, [ex[0], ex[1], i ? -ex[2] : ex[2]])); return o; });
  pair(ctx.shared.wingMesh, "wing", 'wing', 'Clipped diamond wing, 42 degree leading-edge sweep and 13.56 m span.', [0, 0, 2.2]);
  pair(G.liftingSurface({ surf: fin.surf, spans: fin.spans, nSpan: [3, 18], chords: fin.chords, nChord: [24, 10], round: { 1: -1 }, name: 'fin', mask: (i, k) => !(i === 1 && k === 1) }),
    'fin', 'vertical fin', 'Fin canted 28 degrees outboard, carrying the rudder on its trailing edge.', [0, 1.6, 1]);
  const o = S.htail.outline.value, zR = o[0][1], zT = o[1][1], xL = z => lerp(o[0][0], o[1][0], (z - zR) / (zT - zR)), zb = x => lerp(zR, o[4][1], clamp((-15 - x) / 3.13)) + .015, xT = G.piecewise([[zR, o[4][0]], [o[3][1], o[3][0]], [o[2][1], o[2][0]]]);
  const th = G.naca64A(S.htail.thicknessRatio.value), y = (S.htail.y || S.htail.rootY || { value: .39 }).value, yh = typeof y === 'number' ? y : .39;
  const st = G.liftingSurface({ surf: (s, z) => { const c = xL(z) - xT(z), x = xL(z) - s * c, h = th(s) * c; const q = z + (zb(x) - zR) * clamp((o[3][1] - z) / (o[3][1] - zR)) ** 2; return { u: [x, yh + h, q], l: [x, yh - h, q] }; }, spans: [zR, o[3][1], zT], nSpan: [6, 12], chords: [() => 0, () => 1], nChord: [26], name: 'stabilator' });
  const sp = pair(st, 'stabilator', 'stabilator', 'All-moving horizontal tail; its leading edge nests behind the flaperon.', [-1.2, 0, 1.2], [S.htail.pivotX.value, yh, S.htail.pivotZ.value]);
  ['stabR', 'stabL'].forEach((n, i) => ctx.joints[n] = { label: `${i ? 'Left' : 'Right'} stabilator`, signed: true, default: 0, set: t => { sp[i].rotation.z = t * 20 * DEG; } }); sp.forEach((o, i) => o.traverse(q => { q.userData.joint = i ? "stabL" : "stabR"; }));
  for (const n of ["aileron", "flaperon"]) pair(ctx.shared.actuatorFairing(n), `${n}-actuator-fairing`, `${n} actuator fairing`, "Teardrop fairing under the wing over the control-surface actuator.", [0, -.6, 2.2]);
  pair(G.revolve([[0, 1.9], [.062, 1.9], [.062, 2.1], [0, 2.1]], { axis: "z", at: [S.htail.pivotX.value, yh, 0], slot: "metalDark", segs: 20, name: "spindle" }), "stabilator-spindle", "stabilator spindle", "Pivot that carries the all-moving horizontal tail.", [-.6, 0, .6]);
  pair(fanFace(ctx.shared.intakeDuct.end), "engine-fan", "engine fan face", "First-stage fan of the F119 engine at the end of the serpentine intake duct (simplified).", [1.2, 0, 0]);
  g.add(tag(hookKeel().toObject(ctx, { name: 'arresting-hook-fairing' }), 'Arresting hook fairing', 'Faceted keel on the centreline between the engines; it hides an emergency arresting hook.', [0, -.6, 0]));
  for (const v of vents) g.add(tag(v.mesh.toObject(ctx, { name: v.name }), v.label, v.info, [0, v.up ? .5 : -.5, 0]));
  { // exact section extents: every skin edge is cut at the reference stations it spans
    const B = ctx.shared.rawBody, ext = new Map(), xs = [...S.planOutline.value, ...S.sideProfileTop.value, ...S.sideProfileBottom.value].map(p => p[0]).sort((p, q) => p - q); for (const x of xs) ext.set(x, [0, -9, 9]);
    for (const t of B.T) if (t && t.s === 'skin') for (let i = 0; i < 3; i++) { let p = B.V[t.v[i]], q = B.V[t.v[(i + 1) % 3]]; if (p[0] > q[0]) [p, q] = [q, p]; if (q[0] - p[0] < 1e-9) continue; let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; xs[m] < p[0] ? lo = m + 1 : hi = m; }
      for (; lo < xs.length && xs[lo] <= q[0]; lo++) { const k = (xs[lo] - p[0]) / (q[0] - p[0]), e = ext.get(xs[lo]), y = p[1] + k * (q[1] - p[1]); e[0] = Math.max(e[0], p[2] + k * (q[2] - p[2])); e[1] = Math.max(e[1], y); e[2] = Math.min(e[2], y); } }
    const half = x => ext.get(x),
      err = (k, i, lo, hi) => { let m = 0, at = 0; for (const [x, v] of k) if (x < hi && x > lo) { const e = Math.abs(half(x)[i] - v); if (e > m) { m = e; at = x; } } return `${(m * 1000).toFixed(0)} mm at x=${at}`; };
    ctx.log(`fuselage against reference, worst error: plan half-width ${err(S.planOutline.value, 0, -8.5, -.2)}, top line ${err(S.sideProfileTop.value, 1, -13.3, -.2)}, bottom line ${err(S.sideProfileBottom.value, 2, -14.9, -.2)}`); }
  g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g), f = v => v.toFixed(3);
  ctx.log(`airframe measured: length ${f(b.max.x - b.min.x)} span ${f(b.max.z - b.min.z)} height over ground ${f(b.max.y - ref.dimensions.groundY.value)}`);
  return g;
}
