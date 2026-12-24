// Moving control surfaces, built from the wing and fin definitions the airframe publishes (see the header of airframe.js).
// Signs: flaperons and ailerons + = trailing edge down; rudders + = trailing edge towards the left wing; leading-edge flap 0..1 = up..down.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import * as K from './mechanical-kit.js';
const { DEG, sub3, norm3, lerp } = G, GAP = .008, END = .013; // END: wider gap at the span ends, because the swept hinge moves the ends sideways

export function build(ctx) {
  const root = [], W = ctx.shared.wing, F = ctx.shared.fin, mz = p => [p[0], p[1], -p[2]];
  const both = (mesh, id, label, info, ex, p0, p1) => ['right', 'left'].map((side, i) => {
    const m = i ? mesh.mirrorZ() : mesh, a = i ? mz(p0) : p0, b = i ? mz(p1) : p1, o = K.tag(m.toObject(ctx, { name: `${side}-${id}`, pivot: a }), `${i ? 'Left' : 'Right'} ${label}`, info, [ex[0], ex[1], i ? -ex[2] : ex[2]]); root.push(o);
    return { o, axis: new THREE.Vector3(...norm3(sub3(b, a))), home: a };
  });
  const joint = (name, label, part, deg, signed, sgn) => { ctx.joints[name] = { label, signed, default: 0, set: t => { for (const p of [].concat(part)) { p.o.quaternion.setFromAxisAngle(p.axis, t * deg * DEG * (typeof sgn === 'function' ? sgn(p) : sgn)); } } }; ctx.joints[name].set(0); };
  const down = p => Math.sign(p.axis.z) || 1; // a positive turn about +Z lowers the trailing edge
  const mid = (S, s, r) => { const p = S.surf(s, r); return G.lerp3(p.u, p.l, .5); };

  // `grow` widens the nose gap with thickness: about a swept hinge the round nose is slightly oval and needs more room
  const half = (S, s, r) => { const p = S.surf(s, r); return Math.hypot(...sub3(p.u, p.l)) / 2; };
  const trailing = (S, n, spans, nSpan, nc, name, grow) => { const k0 = S.chords[n.chord[0]], s0 = r => k0(r) + (GAP + grow * half(S, k0(r), r)) / Math.abs(S.xLE(r) - S.xTE(r)), a = spans[0], b = spans.at(-1), A = mid(S, s0(a), a), B = mid(S, s0(b), b);
    // wing twist bows the hinge line; put the straight axis midway through the bow
    let lo = 0, hi = 0; for (let i = 1; i < 20; i++) { const d = mid(S, s0(lerp(a, b, i / 20)), lerp(a, b, i / 20))[1] - lerp(A[1], B[1], i / 20); lo = Math.min(lo, d); hi = Math.max(hi, d); } const dy = (lo + hi) / 2;
    // the nose is set 5 % thinner than its cove and blends back to full thickness over 0.2 m, so the facets of nose and cove never rub
    const slim = (s, r) => { const p = S.surf(s, r), w = .05 * (1 - G.smoothstep(0, .20, (s - s0(r)) * Math.abs(S.xLE(r) - S.xTE(r)))) / 2; return { u: G.lerp3(p.u, p.l, w), l: G.lerp3(p.l, p.u, w) }; };
    return { mesh: G.liftingSurface({ surf: slim, spans, nSpan, chords: [s0, () => 1], nChord: [nc], round: { 0: 1 }, roundSegs: 8, name }), p0: [A[0], A[1] + dy, A[2]], p1: [B[0], B[1] + dy, B[2]] }; };
  const fairing = (t, name, n) => { try { const zc = ctx.ref.details.find(d => d.id === `${name}-actuator-fairing`), c = zc.position.value?.[2] ?? zc.position[2], o = zc.outline.value ?? zc.outline, xh = lerp(t.p0[0], t.p1[0], (c - t.p0[2]) / (t.p1[2] - t.p0[2])), end = Math.min(...o.map(p => p[0])), te = W.xTE(c) + .02; t.mesh.merge(ctx.shared.actuatorFairing(name, xh - .046, Math.max(end, te))); } catch (e) { ctx.log(`mechanical: aft ${name} fairing skipped: ${e.message}`); } void n; };

  const nf = W.notches.flaperon, na = W.notches.aileron, nl = W.notches.leFlap, root0 = nf.span[0] + .055, kink = W.spans.find(z => z > root0 + .1 && z < nf.span[1] - .1 && z > 2.7) ?? 2.825;
  const fl = trailing(W, nf, [root0, kink, nf.span[1] - END], [7, 14], 14, 'flaperon', .22); fairing(fl, 'flaperon');
  const f = both(fl.mesh, 'flaperon', 'flaperon', 'Inboard trailing-edge surface that works as both flap and aileron.', [-.9, 0, .2], fl.p0, fl.p1);
  joint('flaperonR', 'Right flaperon', f[0], 20, true, down); joint('flaperonL', 'Left flaperon', f[1], 20, true, down);
  const ai = trailing(W, na, [na.span[0] + END, na.span[1] - END], [12], 12, 'aileron', .12); fairing(ai, 'aileron');
  const a = both(ai.mesh, 'aileron', 'aileron', 'Outboard trailing-edge surface for roll control.', [-.9, 0, .5], ai.p0, ai.p1);
  joint('aileronR', 'Right aileron', a[0], 25, true, down); joint('aileronL', 'Left aileron', a[1], 25, true, down);

  // The builder closes a hollow end twice (a full cap plus a fan over the hollow), and the wing nose stood in that double sheet: cap the true outline once instead.
  const recap = (m, z) => { for (let i = 0; i < m.T.length; i++) if (m.T[i] && m.T[i].v.every(v => Math.abs(m.V[v][2] - z) < 1e-6)) m.T[i] = null; m._e = m._v = null; const E = new Set(), nx = new Map(); for (const t of m.T) if (t) t.v.forEach((a, i) => E.add(a + "_" + t.v[(i + 1) % 3])); for (const e of E) { const [a, b] = e.split("_").map(Number); if (!E.has(b + "_" + a)) nx.set(b, a); }
    const loop = [nx.keys().next().value]; while (loop.length <= nx.size && nx.get(loop.at(-1)) !== loop[0]) loop.push(nx.get(loop.at(-1))); m.cap(loop, G.VIEW.right, "skin"); };
  const s1 = z => W.chords[1](z) - GAP / W.chordLength(z), z0 = nl.span[0] + .016, z1 = nl.span[1] - .0015, lf = G.liftingSurface({ surf: W.surf, spans: [z0, z1], nSpan: [30], chords: [() => 0, s1], nChord: [12], round: { 1: 1 }, roundSegs: 8, name: 'le-flap' });
  W.shapeNose(lf, s1, GAP, .0012, z0); recap(lf, z0); recap(lf, z1); lf.smooth(32);
  const l = both(lf, 'leading-edge-flap', 'leading-edge flap', 'Full-span flap on the wing leading edge that droops for manoeuvring and landing.', [.8, 0, .5], W.surf(s1(z0), z0).l, W.surf(s1(z1), z1).l); // hinged on the lower skin, so the upper seam opens over the round wing box
  joint('leFlap', 'Leading-edge flaps', l, 30, false, p => -down(p));

  const nr = F.notches.rudder, rd = trailing(F, nr, [nr.span[0] + .030, nr.span[1] - .004], [20], 14, 'rudder', .34);
  const r = both(rd.mesh, 'rudder', 'rudder', 'Hinged rear part of the canted fin; the rudders also act as speed brakes when both turn outwards.', [-.8, .4, .4], rd.p0, rd.p1);
  const yaw = p => Math.sign(p.axis.y) * -1; joint('rudderR', 'Right rudder', r[0], 30, true, yaw); joint('rudderL', 'Left rudder', r[1], 30, true, yaw);
  return root;
}
