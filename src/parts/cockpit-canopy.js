// Canopy cut, cockpit tub (part of the closed fuselage shell), glass, frame, hinge arms and actuator.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { put, bead, thicken, frame, turned, prober, insetOnSkin, fixNormals, simplify, thinLoop } from './cockpit-util.js';

// OVERRIDE of reference surfaces.canopy front points: photos b01 and a18 show a shallow W with a low centre cusp and a drooped
// corner, which the reference simplifies to straight lines. End points (cusp and corner) are the reference values.
const FRONT = { sill: [[-2.35, 0], [-2.42, .045], [-2.475, .092], [-2.525, .145], [-2.565, .20], [-2.605, .26], [-2.645, .31], [-2.695, .355], [-2.76, .40]], glass: [[-2.54, 0], [-2.612, .058], [-2.665, .118], [-2.702, .182], [-2.735, .255]] };
const LIFT = .030; // the hinge rises this much more while the canopy opens: the thick rear tip of the frame swings aft about it and cut the spine lip from half open
export const PIVOT = [-5.815, 1.352, 0], OPEN = 42 * G.DEG, FLOOR = .235;
const S = { ok: false };

// Half outline from side-view heights: z is solved on the real skin so the edge runs straight in elevation, as in a18.
function outline(front, sideXY, tip, probe) {
  const f = G.monotone(sideXY), x0 = front.at(-1)[0], x1 = sideXY.at(-1)[0], n = Math.round((x0 - x1) / .06);
  const zs = x => { const q = probe(G.VIEW.right, [x, f(x)]); if (!q) throw new Error("no skin at sill x=" + x); return q.p[2]; }, k = zs(x0) / front.at(-1)[1], h = front.map(p => [p[0], p[1] * k]); // widen the W so its corner sits on the reference height
  for (let i = 1; i <= n; i++) { const x = G.lerp(x0, x1, i / n); h.push([x, zs(x)]); }
  const zc = h.at(-1)[1]; for (let i = 1; i <= 7; i++) { const u = i / 7; h.push([G.lerp(x1, tip, u), zc * (1 - Math.pow(u, 1.18))]); }
  h.at(-1)[1] = 0; return [...h, ...h.slice(1, -1).reverse().map(p => [p[0], -p[1]])];
}
const GLASS_LIFT = .035; // OVERRIDE: a18, a30 and b01 show the glass edge 30-50 mm higher in side view than the reference points
export function cutCanopy(body, ctx) {
  const c = ctx.ref.surfaces.canopy, sill = c.sill.value.slice(1, 6).map(p => [p[0], p[1]]), gl = c.glassLowerEdge.value.slice(1, 6).map((p, i) => [i ? p[0] : -2.735, p[1] + GLASS_LIFT * (i ? 1 : .5)]), skin = prober(body, p => p[0] < -2.2 && p[0] > -6 && p[1] > .25);
  const sillPoly = outline(FRONT.sill, sill, -5.82, skin);
  const glassPoly = outline(FRONT.glass, gl, -5.55, skin);
  const near = p => p[1] > .3 && p[0] > -6.2, cut = body.open(G.VIEW.up, sillPoly, { near }), N = body.loopOffsets(cut.loop, G.VIEW.up, sillPoly), dn = [0, -1, 0];
  const L0 = body.pts(cut.loop), side = z => z - .075 * Math.sign(z) * Math.min(1, Math.abs(z) / .3);
  let L = body.strip(cut.loop, (p, i) => G.mad3(G.mad3(p, N[i], -.003), dn, .003), 'skin');
  L = body.strip(L, p => G.mad3(p, dn, .040), 'metalDark');
  L = body.strip(L, (p, i) => G.mad3(p, N[i], -.034), 'metalDark'); S.ledge = body.pts(L);
  const tub = i => { // front and rear decks run to bowed tub end walls
    const [x, y, z] = L0[i];
    if (x > -2.92) { const w = z * .355 / .432; return [-2.92 + .03 * (1 - (w / .36) ** 2), y - .050, w]; }
    if (x < -4.94) { const w = z * .455 / .545; return [-4.94 - .03 * (1 - (w / .46) ** 2), .925 + .10 * G.smoothstep(-4.94, -5.82, x), w]; }
    return [x, y - .050, side(z)];
  };
  L = body.strip(L, (p, i) => G.lerp3(p, tub(i), .5), 'cockpitDark'); L = body.strip(L, (p, i) => tub(i), 'cockpitDark'); S.deck = body.pts(L);
  L = body.strip(L, p => [p[0], p[1] - .012, p[2] * .985], 'cockpitDark');
  L = body.strip(L, p => [p[0] < -4.7 ? -4.7 + (p[0] + 4.7) * .25 : p[0], FLOOR, p[2] * .93], 'cockpitDark');
  body.cap(L, G.VIEW.up, 'cockpitDark'); body.smooth(30); const nb = fixNormals(body); ctx.log(`cockpit cut: ${cut.loop.length} edge points, ${nb} sliver normals repaired`); S.sillZ = x => Math.abs(L0.reduce((a, b) => (b[2] > 0 && Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a), [9, 0, 0])[2]);

  // the removed skin becomes frame and glass
  const src = cut.patch, inner = src.embed(G.VIEW.up, insetOnSkin(sillPoly, .0042, skin), { near }), { mesh: fr } = src.extract(src.inside(inner), 'canopy-frame');
  const g = fr.open(G.VIEW.up, glassPoly, { near, maxShare: 0 }); S.joint = fr.pts(g.loop);
  const gp = g.patch, gi = gp.embed(G.VIEW.up, insetOnSkin(glassPoly, .0055, skin), { near }), { mesh: glass } = gp.extract(gp.inside(gi), 'canopy-glass');
  S.band = (x, s, k) => { const f = G.monotone(sillPoly.slice(8, 60).filter(p => p[1] > .3 && p[0] > -5.42).map(p => [p[0], p[1]])), q = G.monotone(glassPoly.slice(4, 60).filter(p => p[1] > .2 && p[0] > -5.24).map(p => [p[0], p[1]])); return s * G.lerp(f(x), q(x), k); };
  const frs = simplify(fr, .07), gls = simplify(glass, .055); S.frameFace = frs.clone(); S.frame = thicken(frs, .028); S.glass = thicken(gls.slot("glassCanopy"), .019, { edge: "glassCanopy", back: "glassCanopy" }); S.ok = true;
  // engraved frame joints (cut after thickening so the inner face stays clean): cross seams and the long lower strip seam seen in a18
  const seam = (a, b, w) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l * w / 2, d[0] / l * w / 2]; return [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]]; };
  const groove = poly => { try { S.frame.recess(G.VIEW.up, poly, { near, bevel: 0, depth: .0022, floor: 'offset', maxShare: 0, slots: { wall: 'metalDark', floor: 'metalDark' } }); } catch (e) { ctx.log('canopy seam skipped: ' + e.message); } };
  for (const s of [-1, 1]) {
    groove(seam([-2.548, s * .150], [-2.725, s * .236], .0032));
    for (const x of [-5.08]) groove(seam([x, S.band(x, s, .30)], [x - .004, S.band(x, s, .94)], .0032));
    const xs = G.linspace(-2.88, -5.26, 40); groove([...xs.map(x => [x, S.band(x, s, .20)]), ...xs.slice().reverse().map(x => [x, S.band(x, s, .20) - s * .0030 * Math.max(.12, skin(G.VIEW.up, [x, S.band(x, s, .20)]).n[1])])]);
  }
}
// Point and normal on the frame's outer face at plan position (x, z).
function onFrame(x, z) {
  let best = null; for (const t of S.frameFace.tris()) { const [a, b, c] = t.v.map(i => S.frameFace.V[i]), ar = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(ar) < 1e-12) continue;
    const w0 = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / ar, w1 = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / ar, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    const y = a[1] * w0 + b[1] * w1 + c[1] * w2; if (!best || y > best.p[1]) best = { p: [x, y, z], n: G.norm3([0, 1, 2].map(k => t.n[0][k] * w0 + t.n[1][k] * w1 + t.n[2][k] * w2)) }; }
  return best;
}
export function buildCanopy(ctx, group) {
  if (!S.ok) { ctx.log('cockpit canopy: no cut, nothing to build'); return; }
  const lid = new THREE.Group(); lid.name = 'canopy'; lid.position.set(...PIVOT); lid.userData.explode = [-.2, 1.5, 0]; group.add(lid);
  const add = (m, o) => { const q = put(ctx, lid, m, { ...o, pivot: PIVOT }); q.position.set(0, 0, 0); return q; };
  const glass = add(S.glass, { name: 'canopy-glass', label: 'Canopy transparency', info: 'A single frameless polycarbonate bubble with no windscreen bow, giving an unbroken view.' }); glass.castShadow = false;
  add(S.frame, { name: 'canopy-frame', label: 'Canopy frame', info: 'The frame has zigzag front and rear edges so its joints reflect radar only in chosen directions.' });
  const fit = new G.Mesh3('fit'), dot = (x, z, inside) => { const q = onFrame(x, z); if (!q) return; const s = inside ? -1 : 1, n = G.mul3(q.n, s), u = G.norm3(G.cross3([0, 0, 1], n)), F = frame(G.mad3(q.p, q.n, inside ? -.028 : 0), u, G.cross3(n, u)); fit.merge(turned(F, 0, 0, inside ? [[0, -.002], [.0055, -.002], [.0045, .003], [0, .0035]] : [[0, -.0015], [.0036, -.0015], [.0036, .0006], [.0030, .0009], [0, .0010]], { segs: 6, slot: inside ? 'metalBare' : 'skin' })); };
  for (const s of [-1, 1]) { for (let x = -2.92; x > -5.3; x -= .06) dot(x, S.band(x, s, .10), false); for (let x = -2.86; x > -5.2; x -= .09) dot(x, S.band(x, s, .62), true); }
  // latch hooks hanging from the frame, hinge arms that are arcs centred on the pivot, actuator lug
  const V = G.VIEW.right, hooks = [-2.98, -3.55, -4.15, -4.72];
  for (const s of [-1, 1]) {
    for (const x of hooks) { const zh = S.sillZ(x) - .096, q = onFrame(x, S.band(x, s, .90)); if (!q) continue; const y = q.p[1] - .034, z1 = Math.abs(q.p[2]) + .004;
      fit.merge(G.extrude([[x + .016, y - .005], [x + .016, y + .005], [x - .016, y + .005], [x - .016, y - .005]], { view: V, from: s * (zh - .005), to: s * z1, bevel: .0015, slot: "metalBare" }));
      fit.merge(G.extrude([[x + .013, y + .003], [x + .013, y - .070], [x + .002, y - .098], [x - .026, y - .098], [x - .026, y - .086], [x - .010, y - .080], [x - .013, y + .003]], { view: V, from: s * (zh - .004), to: s * (zh + .004), bevel: .0015, slot: "metalBare" })); }
    const arc = (r, a) => [PIVOT[0] + Math.cos(a * G.DEG) * r, PIVOT[1] + Math.sin(a * G.DEG) * r], A = G.linspace(-6.5, -86, 22); // the top ends reach into the frame: at -21 degrees they stopped 80 mm short of it
    fit.merge(G.extrude([...A.map(a => arc(.415, a)), ...A.slice().reverse().map(a => arc(.375, a))], { view: V, from: s * .262, to: s * .286, bevel: .002, slot: 'metalDark' }));
  }
  const B = [-5.40, 1.362, 0], Aa = [-4.985, 1.045, 0]; fit.merge(G.extrude([[-5.345, 1.352], [-5.385, 1.338], [-5.425, 1.345], [-5.60, 1.352], [-5.60, 1.372], [-5.40, 1.386], [-5.36, 1.380]], { view: V, from: -.011, to: .011, bevel: .002, slot: 'metalDark' }));
  add(fit, { name: 'canopy-fittings', label: 'Canopy latches and hinge arms', info: 'Hooks along the sill lock the canopy down before flight.' });
  add(bead(thinLoop(S.joint, .03).map(p => G.sub3(p, [0, .0065, 0])), .0052, { segs: 6 }), { name: 'canopy-glass-seal', label: 'Canopy edge seal', info: 'A dark sealant bead joins the transparency to its frame.' });
  put(ctx, group, bead(thinLoop(S.ledge, .03).map(p => G.add3(p, [0, .0075, 0])), .0085, { segs: 7 }), { name: 'cockpit-sill-seal', label: 'Canopy pressure seal', info: 'A seal around the sill holds cabin pressure when the canopy is shut.', explode: [0, .3, 0] });
  // Telescoping actuator between the rear deck and the canopy, solved from its two pins. Pin distance grows from REST (shut) to about 0.83 m (open): cylinder and rod are both as long
  // as the shut distance allows, so 90 mm of rod is still inside the cylinder with the canopy fully open. The check below reports a later hinge change that breaks this.
  const REST = G.len3(G.sub3(B, Aa)), CYL = REST - .058, ROD = REST - .058, dir = G.norm3(G.sub3(B, Aa)), cyl = G.tube([G.mad3(Aa, dir, -.012), G.mad3(Aa, dir, CYL - .006)], .017, { segs: 18, slot: 'metalDark' }), rod = G.tube([B, G.mad3(B, dir, -ROD)], .0095, { segs: 14, slot: 'oleo' });
  cyl.merge(G.tube([G.mad3(Aa, dir, CYL - .030), G.mad3(Aa, dir, CYL)], .0195, { segs: 18, slot: 'metalBare' }));
  for (const [m, p, r, w] of [[cyl, Aa, .021, .021], [rod, B, .0145, .0165]]) m.merge(G.tube([[p[0], p[1], -w], [p[0], p[1], w]], r, { segs: 16, slot: 'metalBare' })); // eye round each pin
  const clevis = new G.Mesh3('clevis'); for (const s of [-1, 1]) clevis.merge(G.extrude([[Aa[0] + .002, .982], [Aa[0] + .022, Aa[1] - .012], [Aa[0] + .022, Aa[1] + .010], [Aa[0] + .010, Aa[1] + .024], [Aa[0] - .010, Aa[1] + .024], [Aa[0] - .022, Aa[1] + .010], [Aa[0] - .058, .990]], { view: V, from: s * .0225, to: s * .0305, bevel: .0015, slot: 'metalDark' })); clevis.merge(G.tube([[Aa[0], Aa[1], -.034], [Aa[0], Aa[1], .034]], .0085, { segs: 12, slot: 'metalBare' }));
  put(ctx, group, clevis, { name: 'canopy-actuator-mount', label: 'Canopy actuator', info: 'One actuator behind the seat raises the canopy about its rear hinge.' });
  const oc = put(ctx, group, cyl, { name: 'canopy-actuator-cylinder', label: 'Canopy actuator', info: 'One actuator behind the seat raises the canopy about its rear hinge.', pivot: Aa }), or = put(ctx, group, rod, { name: 'canopy-actuator-rod', label: 'Canopy actuator', info: 'One actuator behind the seat raises the canopy about its rear hinge.', pivot: B });
  const a0 = Math.atan2(B[1] - Aa[1], B[0] - Aa[0]);
  const pose = t => { const a = OPEN * t, up = .018 * G.smoothstep(0, .09, t) + LIFT * G.smoothstep(.12, .6, t), c = Math.cos(a), s = Math.sin(a), dx = B[0] - PIVOT[0], dy = B[1] - PIVOT[1]; return { a, up, bx: PIVOT[0] + dx * c - dy * s, by: PIVOT[1] + up + dx * s + dy * c }; };
  const span = G.linspace(0, 1, 50).map(t => { const p = pose(t); return Math.hypot(p.bx - Aa[0], p.by - Aa[1]); }), inside = CYL + ROD - Math.max(...span), clear = Math.min(...span) - Math.max(CYL + .015, ROD); if (inside < .05 || clear < .02) ctx.log(`canopy actuator: PROBLEM rod inside cylinder ${inside.toFixed(3)} m, end clearance ${clear.toFixed(3)} m`);
  ctx.joints.canopy = { label: 'Canopy', signed: false, default: 0, set: t => {
    const { a, up, bx, by } = pose(t), r = Math.atan2(by - Aa[1], bx - Aa[0]) - a0;
    lid.rotation.z = a; lid.position.y = PIVOT[1] + up; oc.rotation.z = or.rotation.z = r; or.position.set(bx, by, 0); } };
  ctx.joints.canopy.set(0); Object.assign(lid.userData, { label: 'Canopy', info: 'One-piece canopy without a front bow; it opens about a hinge behind the seat.' }); lid.traverse(o => { o.userData.joint = 'canopy'; });
}
