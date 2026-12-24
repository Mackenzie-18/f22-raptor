// Small doors: gun muzzle door (right side only), refuelling receptacle, flare dispenser doors.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
import { bay, levelOf } from './mechanical-bays.js';
const { VIEW, DEG, TAU, lerp, add3, mul3, sub3, norm3, dot3, cross3, offsetPoly, Mesh3 } = G, D = {};
const out = (ref, id) => { const d = ref.details.find(e => e.id === id); return (d.outline.value ?? d.outline).map(p => p.slice()); };
const guard = (ctx, what, fn) => { try { return fn(); } catch (e) { ctx.log(`mechanical small doors: ${what} skipped: ${e.message}`); return null; } };
const p3 = (V, q, l) => add3(add3(mul3(V.a, q[0]), mul3(V.b, q[1])), mul3(V.out, l));

export function cut(body, ctx) {
  for (const k of Object.keys(D)) delete D[k]; const ref = ctx.ref;
  K.safeCut(ctx, 'gun door', [body], () => { D.gun = bay(body, VIEW.up, out(ref, 'gun-door'), { depth: .50, lip: .022, seal: 0, under: p => lerp(.085, .020, G.smoothstep(1.62, 1.69, p[2])) + .055 * Math.max(0, 1 - Math.hypot(p[0] + 8.376, p[2] - 1.535) / .10) /* more room behind the tooth of the front edge, where the open door hangs; hardly any along the outboard edge, where the skin falls away and the corner of the bay came out through it */, near: p => p[1] > .2 && p[2] > 0 }); /* wider inside, so the door can swing in */ });
  K.safeCut(ctx, 'refuelling doors', [body], () => { D.aar = body.recess(VIEW.up, out(ref, 'aar-door'), { depth: .20, bevel: .0025, near: p => p[1] > .5, slots: { wall: 'gearWhite', floor: 'gearWhite' } }); });
  K.safeCut(ctx, 'flare doors', [body], () => { const o = out(ref, 'flare-dispenser-door'), slots = { wall: 'rubber', floor: 'rubber' }; /* dark: this door never opens, and the white paint behind it drew a bright line round it */ D.flare = body.recess(VIEW.right, o, { depth: .055, bevel: .002, floor: 'offset', slots, near: p => p[2] > 1 }); body.recess(VIEW.left, o, { depth: .055, bevel: .002, floor: 'offset', slots, near: p => p[2] < -1 }); });
  Object.assign(ctx.shared.bays, Object.fromEntries(Object.entries(D).map(([k, c]) => [k, { poly: c.poly, view: k === 'flare' ? 'xy' : 'xz' }])));
}

function swing(ctx, mesh, P0, P1, free, dir, deg, name, label, info, ex) {
  const o = K.tag(mesh.toObject(ctx, { name, pivot: P0 }), label, info, ex), ax = norm3(sub3(P1, P0)), s = Math.sign(dot3(cross3(ax, sub3(free, P0)), dir)) || 1, v = new THREE.Vector3(...ax); return { o, set: k => o.quaternion.setFromAxisAngle(v, s * deg * DEG * k) };
}

export function build(ctx) {
  const root = [];
  if (D.gun) guard(ctx, 'gun door parts', () => {
    const c = D.gun, V = c.view, L = levelOf(c.patch, V), P = c.poly, zi = Math.min(...P.map(p => p[1])), xs = P.filter(p => Math.abs(p[1] - zi) < .01).map(p => p[0]), xa = Math.max(...xs), xb = Math.min(...xs), t = .014, m = G.doorFromPatch(c, { name: 'gun-door', gap: .003, bevel: .0015, thickness: t, slots: { back: 'gearWhite' } });
    const h = x => p3(V, [x, zi + .020], L([x, zi + .020]) - t - .008); for (const x of [lerp(xa, xb, .15), lerp(xa, xb, .85)]) m.merge(K.ring(h(x), [1, 0, 0], .010, .05, { slot: 'metalBare', segs: 12 }));
    const g = swing(ctx, m, h(xa), h(xb), p3(V, [(xa + xb) / 2, zi + .2], L([(xa + xb) / 2, zi + .2])), mul3(V.out, -1), 86, 'right-gun-door', 'Gun door', 'Covers the muzzle of the M61A2 cannon and opens inwards just before firing; right side only.', [0, .6, .2]); root.push(g.o);
    const home = g.o.position.clone(), DROP = .042; // the door first sinks clear of the 22 mm skin lip, then swings: turning about a hinge below the skin pushed its slanted ends through the edge of the opening
    ctx.joints.gunDoor = { label: 'Gun door', signed: false, default: 0, set: k => { g.o.position.copy(home); g.o.position.y -= DROP * G.smoothstep(0, .22, k); g.set(G.smoothstep(.16, 1, k)); } }; ctx.joints.gunDoor.set(0);
    const b = new Mesh3('gun'), yf = -c.floor + .0015, y = L([-8.8, 1.6]) - .325, z = 1.640, x0 = -8.50, x1 = -9.13; for (let i = 0; i < 6; i++) { const a = TAU * i / 6, e = [0, Math.cos(a) * .042, Math.sin(a) * .042], p = [x0, y + e[1], z + e[2]]; b.merge(K.lathe(p, [x1, p[1], p[2]], [[.0100, .06], [.0100, 0], [.0145, .002], [.0150, .03], [.0135, .035], [.0135, x0 - x1]], { segs: 16, slot: 'metalDark' })); }
    for (const x of [-8.62, -8.86, -9.08]) b.merge(K.ring([x, y, z], [1, 0, 0], .064, .024, { slot: 'metalBare', segs: 28 })); for (const x of [-8.62, -9.08]) b.merge(K.block([x, (y - .052 + yf) / 2, z], [.07, y - .052 - yf, .07], { slot: 'metalDark' })); /* saddles stand on the bay floor */
    root.push(K.tag(b.toObject(ctx, { name: 'right-gun-barrels' }), 'M61A2 cannon', 'Six-barrel 20 mm rotary cannon in the right wing root.', [.6, .4, .2]));
  });
  if (D.aar) guard(ctx, 'refuelling parts', () => {
    const c = D.aar, V = c.view, L = levelOf(c.patch, V), P = c.poly, z = Math.max(...P.map(p => p[1])), side = P.filter(p => p[1] > z - .01).map(p => p[0]), xa = Math.max(...side), xb = Math.min(...side), xf = Math.max(...P.map(p => p[0])), xr = Math.min(...P.map(p => p[0])), t = .014, sets = [];
    for (const s of [1, -1]) {
      const z = Math.max(...P.map(p => p[1] * s)) /* the traced outline is 3 mm narrower on the left */, poly = [[xf, 0], [xa, s * z], [xb, s * z], [xr, 0]], m = G.doorFromPatch({ ...c, poly }, { name: 'aar-door', gap: .0035, bevel: .0015, thickness: t, slots: { back: 'gearWhite' } }), h = x => p3(V, [x, s * (z - .014)], L([x, s * (z - .014)]) - t - .006);
      for (const x of [xa - .05, xb + .05]) m.merge(K.ring(h(x), [1, 0, 0], .009, .05, { slot: 'metalBare', segs: 12 })); m.merge(K.block(add3(h((xa + xb) / 2), [0, -.005, -s * .07]), [.20, .016, .018], { slot: 'gearWhite' }));
      const [h0, h1] = K.hingeLine(V, L, x => [x, s * z], xa, xb, G.linspace(xa, xb, 6), [0, -s]), g = swing(ctx, m, h0, h1, p3(V, [(xa + xb) / 2, 0], L([(xa + xb) / 2, 0])), V.out, 105, `${s > 0 ? 'right' : 'left'}-refuelling-door`, 'Refuelling door', 'One of two doors over the boom receptacle on the spine.', [0, .7, s * .25]); root.push(g.o); sets.push(g.set);
    }
    ctx.joints.refuelDoor = { label: 'Refuelling doors', signed: false, default: 0, set: k => sets.forEach(f => f(k)) }; ctx.joints.refuelDoor.set(0);
    const y = L([(xa + xb) / 2, 0]) - .20, m = new Mesh3('receptacle'), cx = xb + .10; // slipway and socket
    m.merge(K.slab([[xf - .06, -.012], [xf - .09, .115], [cx + .06, .012], [cx + .06, -.012]].map(([x, h]) => [x, y + h + .010]), [0, 0, 0], [1, 0, 0], [0, 1, 0], .17, { slot: 'gearWhite', bevel: .004 }));
    m.merge(G.revolve([[.040, -.050], [.044, .062], [.052, .072], [.066, .072], [.072, .060], [.072, -.050]], { segs: 36, axis: 'y', at: [cx - .02, y + .045, 0], slot: 'metalBare', closedProfile: true })); m.merge(G.revolve([[0, -.048], [.0405, -.048], [.0405, -.030], [.018, -.028], [.014, .006], [0, .010]], { segs: 28, axis: 'y', at: [cx - .02, y + .045, 0], slot: 'metalDark' }));
    for (const s of [-1, 1]) { m.merge(K.rod([xf - .16, y + .070, s * .098], [cx + .08, y + .030, s * .098], .008, { slot: 'metalBare' })); m.merge(K.pipe([[xa - .04, y + .03, s * .15], [(xa + xb) / 2, y + .035, s * .160], [xb + .06, y + .02, s * .13]], .008, { clips: [.3, .7] })); }
    root.push(K.tag(m.toObject(ctx, { name: 'refuelling-receptacle' }), 'Refuelling receptacle', 'Socket for a tanker boom, on the spine behind the cockpit.', [0, .35, 0]));
  });
  if (D.flare) guard(ctx, 'flare door parts', () => { const m = G.doorFromPatch(D.flare, { name: 'flare-door', gap: .003, bevel: .0012, thickness: .020, slots: { edge: 'rubber' } }); for (const s of [1, -1]) root.push(K.tag((s > 0 ? m : m.mirrorZ()).toObject(ctx, { name: `${s > 0 ? 'right' : 'left'}-flare-door` }), 'Countermeasures door', 'Covers a small countermeasures bay behind the side weapon bay.', [0, 0, s * .6])); });
  return root;
}
