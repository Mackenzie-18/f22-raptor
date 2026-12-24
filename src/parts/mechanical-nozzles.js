// Two-dimensional thrust-vectoring nozzles: exhaust tunnel with flame holder, convergent ramps, thick pentagonal
// divergent flaps and faceted side walls. Built for the right engine, mirrored for the left.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
const { Mesh3, DEG, TAU, lerp, linspace } = G;

// OVERRIDE (one constant): reference nozzle.centreY = 0.155 is an estimate. The body sections S14-S16 are centred on
// y = 0.23 and photo a07 shows the stinger's mid-height (y = 0.21) level with the middle of the nozzle opening.
const AXIS_Y = 0.21;
const GAP = .006; // flap surface below the airframe's sunken nozzle band (ctx.shared.nozzleBand, itself 18 mm below the skin); the flap nose turns inside that shell

export function layout(ref) {
  const n = ref.surfaces.nozzle, z = n.upperFlap.value.map(p => p[1]), zc = n.centreZ.value, xh = n.flapHingeX.value, xc = n.upperFlap.value[1][0], xt = n.exitX.value;
  return { zc, z0: Math.min(...z), z1: Math.max(...z), xh, xc, xt, yc: AXIS_Y, exitH: n.exitHeight.value, front: xh + 1.55, half: (Math.max(...z) - Math.min(...z)) / 2 };
}
// Height of the skin at station x for several z; sign +1 upper, -1 lower surface.
export function skinHeights(body, x, zs, sign) {
  const tri = body.tris().map(t => t.v.map(v => body.V[v])).filter(p => Math.min(p[0][0], p[1][0], p[2][0]) <= x && Math.max(p[0][0], p[1][0], p[2][0]) >= x);
  return zs.map(z => { let best = null; for (const [a, b, c] of tri) {
    const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(d) < 1e-12) continue;
    const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]); if (best === null || (y - best) * sign > 0) best = y; } return best; });
}
const profile = (ctx, N, sign) => { // outer skin line across the nozzle, just ahead of the hinge
  const zs = linspace(N.z0 + .035, N.z1 - .046, 10), h = skinHeights(ctx.shared.rawBody, N.xh + .004, zs, sign), fb = z => { const t = Math.abs(z - N.zc) / N.half; return sign > 0 ? lerp(.75, .57, t * t) : lerp(-.28, -.07, t * t); };
  return G.monotone(zs.map((z, i) => [z, h[i] ?? fb(z)]));
};

// Cavity for each nozzle in the aft end face of the body (skipped if the airframe already opened it).
export function cut(body, ctx) {
  const N = layout(ctx.ref), up = profile(ctx, N, 1), lo = profile(ctx, N, -1), zs = linspace(N.z0 + .002, N.z1 - .002, 12), wall = .016;
  const poly = [...zs.map(z => [z, lo(z) + wall]), ...zs.slice().reverse().map(z => [z, up(z) - wall])];
  for (const s of [1, -1]) body.recess(G.VIEW.rear, s > 0 ? poly : poly.map(p => [-p[0], p[1]]).reverse(), { depth: 1.62, bevel: .002, near: p => p[2] * s > 0 && p[0] < N.xh + .02, slots: { bevel: 'skin', wall: 'nozzleInner', floor: 'nozzleInner' } });
}

const FACET = .50; // half-width of the centre panel at the hinge line, as a fraction of the half-width of the flap (estimate)
const LIM = 20.5 * DEG, AFT = .022; // largest flap rotation; distance from the hinge back to the rear edge of the body skin
const noseR = (sk, sign, py, z, ex, eo) => { // radius of the flap nose: when the flap swings outwards its flat face must still pass inside the rear edge of the skin
  const S = sign * (sk(z) - py) - GAP, D = Math.hypot(ex, eo); let R = S; for (let i = 0; i < 4; i++) { const b = Math.max(0, LIM + Math.PI / 2 - ((Math.PI + Math.atan2(-eo, -ex)) - Math.acos(R / D))); R = Math.min(S, S * Math.cos(b) - AFT * Math.sin(b)); } return Math.max(.040, R); };

function flap(N, skin, sign) { // sign +1 upper, -1 lower. Rest pose: exit height as in the reference.
  const m = new Mesh3(), yIn = N.yc + sign * .200, py = N.yc + sign * .262, px = N.xh - .012, r0 = Math.abs(py - yIn), yTip = N.yc + sign * N.exitH / 2;
  const a = N.z0 + .034, b = N.z1 - .034, xE = z => lerp(N.xt, N.xc, Math.abs(z - N.zc) / N.half), inner = x => lerp(yIn, yTip, (x - px) / (N.xt - px)), te = .017, sk = z => skin(z) - (z > b - .001 ? sign * .009 : 0); // the skin edge drops away at the outer corner
  // Photo a07: the outer face is made of flat panels. Five stations carry it: a centre triangle from the hinge line to the tip and two flat panels on each side.
  const zk = [a, N.zc - FACET * N.half, N.zc, N.zc + FACET * N.half, b], up = [];
  const rings = zk.map(z => { // local (x, h): h measured away from the engine axis
    const ex = xE(z) - px, ei = sign * (inner(xE(z)) - py), eo = ei + te, R = noseR(sk, sign, py, z, ex, eo), D = Math.hypot(ex, eo), th = (Math.PI + Math.atan2(-eo, -ex)) - Math.acos(R / D), p = [];
    for (const t of linspace(50 * DEG, th, 7)) p.push([Math.cos(t) * R, Math.sin(t) * R]);
    p.push([ex + .012, eo + .0005], [ex + .001, eo - .004], [ex + .001, ei + .004], [ex + .008, ei]);
    p.push([0, sign * (inner(px) - py)]);
    for (const t of [-70, -45, -20]) p.push([Math.cos(t * DEG) * r0, Math.sin(t * DEG) * r0]);
    return p.map(([x, h]) => [px + x, py + sign * h, z]);
  });
  {
    for (let j = 0; j < 8; j++) rings[2][j] = G.lerp3(rings[1][j], rings[3][j], .5); // hinge edge of the centre panel is straight
    const f = new Mesh3('flap'), nr = rings[0].length, facets = [], quad = (i, j, first) => { const k = (j + 1) % nr, A = f.ringIds[i], B = f.ringIds[i + 1], t = first ? [[A[j], B[j], B[k]], [A[j], B[k], A[k]]] : [[A[j], B[j], A[k]], [A[k], B[j], B[k]]]; return t.map(q => f.t(...q, 'nozzleMetal')); };
    f.ringIds = rings.map(r => r.map(p => f.v(p)));
    for (let i = 0; i < 4; i++) for (let j = 0; j < nr; j++) { const ids = quad(i, j, j === 7 && i % 2 === 1); if (j === 7) facets.push(...ids); }
    f.cap(f.ringIds[0], G.VIEW.right, 'nozzleMetal'); f.cap(f.ringIds.at(-1), G.VIEW.right, 'nozzleMetal', { flip: true }); // concave profile: ear clipping, no fan
    f._e = f._v = null; f.orient(); for (const id of facets) { const t = f.T[id], q = G.norm3(f.faceN(t)); t.n = [q, q.slice(), q.slice()]; } m.merge(f.smooth(26));
  }
  { // side plates with real lightening holes, one per flap edge
    const ei = sign * (inner(xE(a)) - py), R = Math.min(...[a, b].map(z => noseR(sk, sign, py, z, xE(z) - px, ei + te))), x1 = -.30, top = x => lerp(R * .94, ei + te, G.clamp(-x / (px - xE(a)))) - .010, bot = x => sign * (inner(px + x) - py) + .006;
    for (const [z, w] of [[b + .005, 1], [a - .005, -1]]) {
      const pl = K.slab([[.045, bot(0) + .012], [.045, top(0) - .012], [0, top(0)], [x1, top(x1)], [x1, bot(x1)], [0, bot(0)]].map(([x, h]) => [px + x, py + sign * h]), [0, 0, z], [1, 0, 0], [0, 1, 0], .016, { slot: 'nozzleMetal', bevel: .0015 });
      for (let i = 0; i < 4; i++) { const x = .010 - i * .068, r = Math.min(.024, (top(x) - bot(x)) * .30), cy = py + sign * (top(x) + bot(x)) / 2; pl.recess(w > 0 ? G.VIEW.right : G.VIEW.left, Array.from({ length: 14 }, (_, k) => [px + x + Math.cos(TAU * k / 14) * r, cy + Math.sin(TAU * k / 14) * r]), { depth: .0065, bevel: .0012, near: p => (p[2] - z) * w > .004, slots: { bevel: 'nozzleMetal', wall: 'metalDark', floor: 'metalDark' } }); }
      m.merge(pl);
    }
  }
  // liner tiles: lengthwise strips with open seams, one cross seam near the hinge
  const U = G.norm3([N.xt - px, yTip - yIn, 0]), n = 6, w = (b - a - .036) / n, seam = .0035;
  for (let i = 0; i < n; i++) {
    const z0 = a + .018 + i * w + seam / 2, z1 = a + .018 + (i + 1) * w - seam / 2, L = z => (px - xE(z) - .030) / -U[0], poly = (s0, s1) => [[s0, z0 - N.zc], [s1(z0), z0 - N.zc], [s1(z1), z1 - N.zc], [s0, z1 - N.zc]];
    for (const q of [poly(.012, () => .098), poly(.102, L)]) m.merge(K.slab(q, [px, yIn - sign * .0011, N.zc], U, [0, 0, 1], .0052, { slot: 'nozzleInner', bevel: .0011 }));
    for (const s of [.020, .088, .112]) for (const z of [z0 + .012, z1 - .012]) { const p = G.mad3([px, yIn - sign * .0034, z], U, s); m.merge(K.lathe(p, G.add3(p, [0, -sign, 0]), [[.0042, 0], [.0036, .0016], [0, .0020]], { segs: 6, slot: 'nozzleMetal', angle: 60 })); }
  }
  // hinge knuckles between flap and frame
  for (const z of [a + .05, N.zc - .16, N.zc + .16, b - .05]) m.merge(K.ring([px, py, z], [0, 0, 1], .030, .05, { slot: 'metalDark', segs: 16 }));
  m.name = sign > 0 ? 'nozzle-upper-flap' : 'nozzle-lower-flap'; return { mesh: m, pivot: [px, py, N.zc], note: up };
}

function tunnel(N) { // closed cup: inner wall, lip, outer wall; round at the engine, rectangular at the throat
  const n = 40, xf = N.front, ring = (x, k, grow) => { const e = lerp(2, 9, k), hz = lerp(.455, N.half - .030, k) + grow, hy = lerp(.440, .292, k) + grow; return Array.from({ length: n }, (_, i) => { const t = TAU * (i + .5) / n, c = Math.cos(t), s = Math.sin(t); return [x, N.yc + Math.sign(s) * Math.abs(s) ** (2 / e) * hy, N.zc + Math.sign(c) * Math.abs(c) ** (2 / e) * hz]; }); };
  const xs = linspace(0, 1, 10), xa = N.xh + .36, X = t => lerp(xf - .06, xa, t), k = t => G.smoothstep(.25, 1, t);
  const m = G.loftRings([[[xf - .06, N.yc, N.zc]], ...xs.map(t => ring(X(t), k(t), 0)), ...xs.slice().reverse().map(t => ring(X(t) + (t === 0 ? .02 : 0), k(t), .014)), [[xf - .04, N.yc, N.zc]]], { slot: 'nozzleInner', angle: 30, name: 'nozzle-tunnel' });
  for (const t of [.18, .36, .54, .72, .88]) { const o = ring(X(t), k(t), .002), q = ring(X(t), k(t), -.007), o2 = ring(X(t) - .016, k(t), .002), q2 = ring(X(t) - .016, k(t), -.007); m.merge(closedBand([o, q, q2, o2], 'nozzleMetal')); } // liner hoops
  return m;
}
function closedBand(rings, slot) { const m = new Mesh3(), id = rings.map(r => r.map(p => m.v(p))), n = rings[0].length, q = rings.length; for (let i = 0; i < q; i++) for (let j = 0; j < n; j++) m.quad(id[i][j], id[(i + 1) % q][j], id[(i + 1) % q][(j + 1) % n], id[i][(j + 1) % n], slot); return m.orient().smooth(35); }

function flameHolder(N) { // rings and radial vanes in front of the turbine face
  const x = N.front - .235, c = [x, N.yc, N.zc], m = new Mesh3('nozzle-flame-holder');
  m.merge(G.revolve([[0, .10], [.10, .085], [.155, .03], [.165, -.02], [.13, -.12], [.07, -.20], [.02, -.235], [0, -.238]], { segs: 36, axis: 'x', at: c, slot: 'nozzleMetal' }));
  for (const [r, w] of [[.250, .024], [.355, .022]]) m.merge(G.revolve([[r - w, -.035], [r, .020], [r + w, -.035], [r + w - .004, -.040], [r, .008], [r - w + .004, -.040]], { segs: 40, axis: "x", at: c, slot: 'metalDark', closedProfile: true }));
  for (let i = 0; i < 20; i++) { const a = TAU * i / 20, e = [0, Math.cos(a), Math.sin(a)], t = [0, -Math.sin(a), Math.cos(a)], P = r => G.mad3(c, e, r), w = i % 2 ? .009 : .014; m.merge(G.loftRings([.14, .29, .432].map(r => [[.055, 0], [.02, w], [-.05, w * .8], [-.058, 0], [-.05, -w * .8], [.02, -w]].map(([dx, q]) => G.add3(G.mad3(P(r), t, q), [dx, 0, 0]))), { slot: i % 2 ? 'metalDark' : 'nozzleMetal', angle: 40 })); }
  m.merge(G.revolve([[0, .125], [.436, .125], [.436, .110], [0, .110]], { segs: 40, axis: "x", at: c, slot: 'nozzleInner' }));
  for (let i = 0; i < 36; i++) { const a = TAU * i / 36, e = [0, Math.cos(a), Math.sin(a)], t = [0, -Math.sin(a), Math.cos(a)]; m.merge(G.loftRings([.165, .428].map((r, k) => [[.112, .010 - .012 * k], [.085, .018 - .006 * k], [.080, .014 - .006 * k], [.107, .004 - .012 * k]].map(([dx, q]) => G.add3(G.mad3(G.mad3(c, e, r), t, q), [dx, 0, 0]))), { slot: 'metalDark', angle: 40 })); }
  return m;
}

function sideWalls(N, up, lo) { // two tilted, tiled panels per wall meet on a mid-height ridge; the aft edge is a chevron. Aft of the hinge they shrink with the stinger (inner) or boom (outer) they stand on.
  const m = new Mesh3('nozzle-side-walls'), H0 = [Math.min(.325, up(N.z0) - .004 - N.yc), Math.min(.325, N.yc - lo(N.z0) - .027)], xf = N.xh + .40, xa = N.xc + .015, xm = N.xc + .33, END = { '-1': [.221, .196], 1: [.312, .142] }; // heights left at the aft end, from the body sections at x = -16.38
  for (const s of [-1, 1]) {
    const zw = s < 0 ? N.z0 + .001 : N.z1 - .001, inn = -s, face = v => zw + inn * (.004 + .016 * (1 - Math.abs(v))), back = zw - inn * .0135, Y = (x, v) => { const q = v < 0 ? 1 : 0; return N.yc + v * lerp(H0[q], END[s][q], G.clamp((N.xh - x) / (N.xh - xa))); }, xe = v => lerp(xm, xa, Math.abs(v)), P = (x, v, z) => [x, Y(x, v), z];
    m.merge(G.loftRings([-1, -.5, 0, .5, 1].map(v => [P(xf, v, back), P(xf, v, face(v)), P(N.xh, v, face(v)), P(xe(v) + .004, v, face(v)), P(xe(v), v, face(v) - inn * .003), P(xe(v), v, back), P(N.xh, v, back)]), { slot: 'nozzleMetal', angle: 8 }));
    const g = .004, th = .003; for (const q of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { // perforated-liner tiles, seams left open
      const v0 = q * (j ? .515 : .035), v1 = q * (j ? .965 : .490), end = v => xe(v) + .024, col = v => [N.xh + .20, N.xh + .002, lerp(N.xh, end(v), .5), end(v)], C = [[col(v0)[i] - g / 2, v0], [col(v0)[i + 1] + g / 2, v0], [col(v1)[i + 1] + g / 2, v1], [col(v1)[i] - g / 2, v1]];
      const f = ([x, v], d) => { const p = P(x, v, face(v) + inn * d); return p; }, c = C.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]), shr = p => [lerp(p[0], c[0], .012), lerp(p[1], c[1], .012)];
      m.merge(G.loftRings([C.map(p => f(p, -.002)), C.map(p => f(p, th - .001)), C.map(p => f(shr(p), th))], { slot: 'nozzleInner', angle: 20 }));
    }
    for (const [a, b] of [[-.965, -.02], [.02, .965]]) m.merge(K.sweepRect([a, b].map(v => P(xe(v) + .001, v, face(v) - inn * .0085)), [0, 0, 1], .012, .012, { slot: 'rubber' })); // dark seal along the chevron, let into the wall edge
  }
  return m;
}

function ramp(N, sign) { // convergent plate, modelled fully open
  const A = [N.xh + .375, N.yc + sign * .272, N.zc], E = [N.xh + .026, N.yc + sign * .176, N.zc], U = G.sub3(E, A), L = G.len3(U), w = N.half - .034, m = new Mesh3(sign > 0 ? 'nozzle-upper-ramp' : 'nozzle-lower-ramp');
  m.merge(K.slab([[0, -w], [L, -w], [L, w], [0, w]], A, U, [0, 0, 1], .014, { slot: 'nozzleMetal', bevel: .004 }));
  const n = G.norm3(G.cross3(U, [0, 0, 1])), up = n[1] * sign > 0 ? -1 : 1; for (let i = 0; i < 6; i++) { const z0 = -w + .008 + i * (2 * w - .016) / 6 + .002, z1 = z0 + (2 * w - .016) / 6 - .004; m.merge(K.slab([[.02, z0], [L - .016, z0], [L - .016, z1], [.02, z1]], G.mad3(A, n, up * .0080), U, [0, 0, 1], .005, { slot: 'nozzleInner', bevel: .001 })); }
  return { mesh: m, pivot: A };
}

export function build(ctx) {
  const N = layout(ctx.ref), root = [], upper = flap(N, profile(ctx, N, 1), 1), lower = flap(N, profile(ctx, N, -1), -1), r1 = ramp(N, 1), r2 = ramp(N, -1), fixed = tunnel(N), fh = flameHolder(N), sw = sideWalls(N, profile(ctx, N, 1), profile(ctx, N, -1)), move = [];
  for (const t of [...upper.note, ...lower.note]) ctx.log('nozzle detail skipped: ' + t); fixed.merge(fh); fixed.name = 'nozzle-tunnel';
  for (const s of [1, -1]) {
    const nm = s > 0 ? 'right' : 'left', q = (mesh, id, label, info, ex, pivot = null) => { const o = K.tag((s > 0 ? mesh : mesh.mirrorZ()).toObject(ctx, { name: `${nm}-${id}`, pivot: pivot && [pivot[0], pivot[1], pivot[2] * s] }), label, info, [ex[0], ex[1], ex[2] * s]); root.push(o); return o; };
    q(fixed, 'nozzle-tunnel', 'Exhaust duct', 'Afterburner duct that changes from round at the engine to rectangular at the nozzle.', [-.4, 0, 0]);
    q(sw, 'nozzle-side-walls', 'Nozzle side walls', 'Fixed, faceted side walls between which the two flaps move.', [-.9, 0, 0]);
    const u = q(upper.mesh, 'nozzle-upper-flap', 'Upper nozzle flap', 'The upper and lower flaps turn together to vector thrust by up to 20 degrees.', [-1.3, .45, 0], upper.pivot), l = q(lower.mesh, 'nozzle-lower-flap', 'Lower nozzle flap', 'The upper and lower flaps turn together to vector thrust by up to 20 degrees.', [-1.3, -.45, 0], lower.pivot);
    const a = q(r1.mesh, 'nozzle-upper-ramp', 'Convergent ramp', 'Inner ramp that sets the throat area of the nozzle.', [-.7, .3, 0], r1.pivot), b = q(r2.mesh, 'nozzle-lower-ramp', 'Convergent ramp', 'Inner ramp that sets the throat area of the nozzle.', [-.7, -.3, 0], r2.pivot);
    move.push((p, o) => { const e = (o - .5) * (o > .5 ? 28 : 16) * DEG; /* rest pose at .5; a07 shows the flaps splayed far wider than the reference exit height, so they open up to 14 degrees each */ u.rotation.z = -Math.min(p + e, lim); l.rotation.z = Math.min(-p + e, lim); const c = (1 - o) * 6 * DEG; a.rotation.z = c; b.rotation.z = -c; });
  }
  const lim = LIM, st = { p: 0, o: .9 }, go = () => move.forEach(f => f(st.p, st.o)), max = ctx.ref.dimensions.nozzleVectorDeg.value * DEG;
  ctx.joints.nozzlePitch = { label: 'Nozzle vectoring', signed: true, default: 0, set: t => { st.p = t * max; go(); } }; ctx.joints.nozzleOpen = { label: 'Nozzle area', signed: false, default: .9, set: t => { st.o = t; go(); } }; go();
  ctx.shared.nozzles = [1, -1].map(s => ({ center: [N.xc, N.yc, N.zc * s], width: N.z1 - N.z0 - .05, height: N.exitH, axis: [-1, 0, 0], throatX: N.xh, tipX: N.xt, flameHolderX: N.front - .235, side: s > 0 ? 'right' : 'left' }));
  return root;
}
