// Surface module: exterior lights, sensor windows, air-data probes and low-visibility markings.
// Markings are open patches that reuse the exact skin (userData.surfaceOnly) lifted 1 mm; everything else is a closed solid sunk into the skin.
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { DECALS } from '../surface/markings.js';

const { VIEW, norm3, mad3, cross3, sub3, dot3 } = G, A = Math.PI * 42 / 180;
const D = ref => Object.fromEntries((ref.details.value || ref.details).map(d => [d.id, d]));
const diamond = (a, b, w, h) => [[a + w / 2, b], [a, b + h / 2], [a - w / 2, b], [a, b - h / 2]], round = (a, b, r, n = 20) => Array.from({ length: n }, (_, i) => [a + Math.cos(i / n * G.TAU) * r, b + Math.sin(i / n * G.TAU) * r]);

export function cut(body, ctx) { // small windows, 6 mm deep, dark coated glass on the floor
  const win = (label, view, poly, near) => { try { body.recess(view, poly, { near, depth: .006, bevel: .0025, floor: 'offset', slots: { wall: 'metalDark', floor: 'glassSensor' }, maxShare: .1 }); } catch (e) { ctx.log(`surface window ${label} skipped: ${e.message}`); } };
  win('upper-fwd', VIEW.up, diamond(-2.17, 0, .085, .075), p => p[1] > .4); win('upper-aft', VIEW.up, diamond(-6.4, 0, .1, .085), p => p[1] > .9);
  for (const s of [1, -1]) { const V = s > 0 ? VIEW.right : VIEW.left, on = p => p[2] * s > .2;
    win('side', V, diamond(-7.5, .14, .16, .1), p => on(p) && p[1] < .262); win('lower-fwd', V, [[-1.85, -.285], [-1.95, -.285], [-2.02, -.355], [-1.92, -.355]], p => on(p) && p[1] < .1); }
}

// --- samplers: 2D drawing point -> { p, n } on the finished surface
function bodySampler(raw, view, near) {
  const T = raw.tris().filter(t => { const n = raw.faceN(t); return dot3(n, view.out) > 0 && near(G.mul3(G.add3(G.add3(raw.V[t.v[0]], raw.V[t.v[1]]), raw.V[t.v[2]]), 1 / 3)); }).map(t => ({ t, q: t.v.map(i => view.pair(raw.V[i])) }));
  return q => { let best = null, bd = -1e9; for (const { t, q: [a, b, c] } of T) { if (Math.max(a[0], b[0], c[0]) < q[0] || Math.min(a[0], b[0], c[0]) > q[0]) continue; const ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(ar) < 1e-12) continue;
    const w0 = ((b[0] - q[0]) * (c[1] - q[1]) - (c[0] - q[0]) * (b[1] - q[1])) / ar, w1 = ((c[0] - q[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (c[1] - q[1])) / ar, w2 = 1 - w0 - w1; if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
    const mix = k => [0, 1, 2].map(i => k[0][i] * w0 + k[1][i] * w1 + k[2][i] * w2), p = mix(t.v.map(i => raw.V[i])), d = dot3(p, view.out); if (d > bd) { bd = d; best = { p, n: norm3(t.n ? mix(t.n) : raw.faceN(t)) }; } }
    if (!best) throw new Error(`no skin at ${q.map(v => v.toFixed(2))}`); return best; };
}
const liftSampler = (pt, out) => q => { const e = .01, p = pt(q), a = sub3(pt([q[0] + e, q[1]]), p), b = sub3(pt([q[0], q[1] + e]), p); let n = norm3(cross3(a, b)); if (dot3(n, out) < 0) n = G.mul3(n, -1); return { p, n }; };

// Closed pad on a convex polygon: sunk foot, small chamfer, optional dome.
function pad(poly, sample, { h = .003, sink = .004, bevel = .0015, dome = 0, slot = 'lightStrip', rings = 1, name = 'pad' } = {}) {
  const m = new G.Mesh3(name), n = poly.length, c = poly.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]), P = []; poly.forEach((p, i) => { const q = poly[(i + 1) % n], k = n > 8 ? 1 : Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / .06)); for (let j = 0; j < k; j++) P.push([p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); });
  const R = Math.min(...P.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))), at = (f, o) => P.map(p => { const s = sample([c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f]); return m.v(mad3(s.p, s.n, o)); }), L = [at(1, -sink), at(1, h - bevel), at(1 - bevel / R, h)];
  for (let i = 1; i <= rings; i++) { const f = (1 - bevel / R) * (1 - i / (rings + 1)); L.push(at(f, h + dome * (1 - f * f))); }
  const N = P.length; for (let r = 0; r + 1 < L.length; r++) for (let i = 0; i < N; i++) m.quad(L[r][i], L[r][(i + 1) % N], L[r + 1][(i + 1) % N], L[r + 1][i], slot);
  const s = sample(c), top = m.v(mad3(s.p, s.n, h + dome)), bot = m.v(mad3(s.p, s.n, -sink)); for (let i = 0; i < N; i++) { const j = (i + 1) % N; m.t(L.at(-1)[i], L.at(-1)[j], top, slot); m.t(L[0][j], L[0][i], bot, slot); }
  return m.orient().smooth(28);
}

export function build(ctx, body) {
  const g = new THREE.Group(); g.name = 'surface'; const d = D(ctx.ref), raw = ctx.shared.rawBody || body, { wing, fin } = ctx.shared, W2 = [0, 0, 2.2], F2 = [0, 1.6, 1];
  const tag = (o, label, info, ex = [0, 0, 0]) => { Object.assign(o.userData, { label, info, explode: ex }); g.add(o); return o; }, attempt = (n, f) => { try { f(); } catch (e) { ctx.log(`surface ${n} skipped: ${e.message}`); } };
  const both = (mesh, name, label, info, ex = [0, 0, 0], mats = null) => ['right', 'left'].forEach((s, i) => { const m = i ? mesh.mirrorZ() : mesh; if (mats) m.slot(mats[i]); tag(m.toObject(ctx, { name: `${s}-${name}` }), `${i ? 'Left' : 'Right'} ${label}`, info, [ex[0], ex[1], i ? -ex[2] : ex[2]]); });
  const wingAt = f => liftSampler(q => wing.surf(G.clamp(wing.sAt(q[0], q[1])), q[1])[f], [0, f === 'u' ? 1 : -1, 0]), finOut = fin && liftSampler(q => fin.surf(G.clamp((fin.xLE(q[1]) - q[0]) / (fin.xLE(q[1]) - fin.xTE(q[1]))), q[1]).l, G.mul3(fin.normal, -1));

  // --- lights
  const slim = (o, k = .42) => { const [a, b, c, e] = o, mx = (p, q, s) => [(p[0] + q[0]) / 2 + (p[0] - q[0]) / 2 * s, (p[1] + q[1]) / 2 + (p[1] - q[1]) / 2 * s]; return [mx(a, b, k), mx(b, a, k), mx(c, e, k), mx(e, c, k)]; };
  const stripInfo = 'Electroluminescent strip that glows pale green for night formation flying.', nav = d['nav-light-upper'].outline;
  attempt('nose strip', () => { const s = bodySampler(raw, VIEW.right, p => p[2] > .2 && p[1] < .29 && p[0] > -4.2 && p[0] < -2.9); both(pad([[-3.35, .195], [-3.73, .215], [-3.73, .16], [-3.35, .14]], s, { rings: 0 }), 'formation-light-nose', 'formation light, nose', stripInfo); });
  if (wing) attempt('wing lights', () => {
    both(pad(slim(d['formation-light-wing'].outline), wingAt('u'), { rings: 0 }), 'formation-light-wing', 'formation light, wing', stripInfo, W2);
    const c = nav.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]), info = 'Port lights are red and starboard lights are green, so other pilots can tell which way the aircraft is heading.';
    for (const [f, n] of [['u', 'upper'], ['l', 'lower']]) { const s = wingAt(f); both(pad(nav, s, { h: .0025, slot: 'metalDark' }), `navigation-light-${n}-base`, `navigation light base, ${n}`, info, W2); both(pad(round(c[0], c[1], .046, 24), s, { h: .004, sink: .002, dome: .013, rings: 4 }), `navigation-light-${n}`, `navigation light, ${n}`, info, W2, ['lightGreen', 'lightRed']); }
  });
  if (fin) attempt('fin strip', () => both(pad(slim(d['formation-light-fin'].outline), finOut, { rings: 0 }), 'formation-light-fin', 'formation light, fin', stripInfo, F2));
  attempt('beacons', () => { const lamp = ctx.mat('lightRed'), strobe = lamp.userData.makeStrobe ? lamp.userData.makeStrobe() : lamp, info = 'Flashing red beacon, believed to be an anti-collision light.', c2 = { ...ctx, mat: s => s === 'lightRed' ? strobe : ctx.mat(s) };
    tag(pad(round(-6.5, .145, .036, 24), bodySampler(raw, VIEW.up, p => p[1] > .9 && Math.abs(p[0] + 6.5) < .4), { h: .004, dome: .014, rings: 4, slot: 'lightRed' }).toObject(c2, { name: 'beacon-upper' }), 'Upper beacon', info);
    tag(pad(round(-11.55, 0, .05, 24), bodySampler(raw, VIEW.down, p => p[1] < -.3 && Math.abs(p[0] + 11.55) < .4), { h: .006, dome: .026, rings: 5, slot: 'lightRed' }).toObject(c2, { name: 'beacon-lower' }), 'Lower beacon', info); });

  // --- small fittings: raised rims round the wing-tip lamps, the triangular fairing on the spine (outline from the reference, height estimated), and the flush port on the nose side that photo c14 shows (place read from the photo, size estimated)
  const rim = (c, R, s, segs = 20) => { const m = new G.Mesh3('rim'), pr = [[1.02, -.003], [1.30, -.003], [1.28, .0035], [1.16, .0075], [1.06, .0060]], L = Array.from({ length: segs }, (_, i) => { const a = G.TAU * i / segs; return pr.map(([k, h]) => { const q = s([c[0] + Math.cos(a) * R * k, c[1] + Math.sin(a) * R * k]); return m.v(mad3(q.p, q.n, h)); }); }); for (let i = 0; i < segs; i++) { const a = L[i], b = L[(i + 1) % segs]; for (let j = 0; j < pr.length; j++) { const k = (j + 1) % pr.length; m.quad(a[j], a[k], b[k], b[j], 'metalBare'); } } return m.orient().smooth(34); };
  if (wing) attempt('lamp rims', () => { const c = nav.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]); for (const [f, n] of [['u', 'upper'], ['l', 'lower']]) both(rim(c, .046, wingAt(f)), `navigation-light-${n}-rim`, `navigation light rim, ${n}`, 'Metal rim that holds the coloured lens of the wing-tip light.', W2); });
  attempt('spine fairing', () => tag(pad(d['spine-blade'].outline, bodySampler(raw, VIEW.up, p => p[1] > .7 && Math.abs(p[0] + 11.3) < .5), { h: .020, bevel: .012, slot: 'skin', rings: 0 }).toObject(ctx, { name: 'spine-fairing' }), 'Spine fairing', 'Small triangular fairing on the spine; what it covers is not published.', [0, .4, 0]));
  attempt('nose ports', () => { const s = bodySampler(raw, VIEW.right, p => p[2] > .05 && p[0] > -1.9 && p[0] < -.9 && p[1] > .1), m = rim([-1.36, .30], .0095, s, 14); m.merge(pad(round(-1.36, .30, .0098, 14), s, { h: .0008, sink: .003, bevel: .0004, slot: 'metalDark', rings: 0 })); both(m, 'nose-port', 'flush port, nose', 'Small flush opening on the nose, believed to be an air-pressure port.', [.25, .1, .2]); });

  // --- air-data probes: base plate, short mast, forward-pointing tube
  attempt('probes', () => { const s = bodySampler(raw, VIEW.right, p => p[2] > .2 && p[1] < .15 && p[0] > -2.6 && p[0] < -1.3), b = s([-2.02, -.03]), m = pad(round(-2.02, -.03, .034, 20).map(p => [p[0] * 1.6 + 2.02 * .6, p[1]]), s, { h: .004, slot: 'metalBare', rings: 0 });
    const a = mad3(b.p, b.n, -.02), k = mad3(b.p, b.n, .062); m.merge(G.tube([a, mad3(b.p, b.n, .03), mad3(b.p, b.n, .052), [k[0] + .014, k[1], k[2]], [k[0] + .04, k[1], k[2]], [k[0] + .12, k[1], k[2]], [k[0] + .205, k[1], k[2]], [k[0] + .215, k[1], k[2]]], t => t < .3 ? .0105 : t > .97 ? .0032 : .0105 - (t - .3) * .0075, { segs: 14, slot: 'metalBare', name: 'probe', smoothPath: 2 }));
    both(m, 'air-data-probe', 'air data probe', 'Small heated tube that senses air pressure for speed and altitude.', [.25, 0, .3]); });

  // --- markings
  const groups = {}, put = (key, meta) => groups[key] ||= { pos: [], nor: [], uv: [], idx: [], ...meta }, uvOf = (n, a, b) => { const [, , x, y, w, h] = DECALS[n]; return [(x + a * w) / 2048, 1 - (y + (1 - b) * h) / 2048]; };
  // c centre, eu / ev unit directions of the artwork's right and up in the 2D drawing plane, ku / kv drawing metres per true metre
  const grid = (G0, name, c, eu, ev, sample, mir = false, kv = 1, sc = 1) => { const [w, h] = DECALS[name], nu = Math.max(2, Math.ceil(w * sc / .06)), nv = Math.max(2, Math.ceil(h * sc / .06)), o = G0.pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu, b = j / nv, x = (a - .5) * w * sc, y = (b - .5) * h * sc, s = sample([c[0] + eu[0] * x + ev[0] * y, c[1] + (eu[1] * x + ev[1] * y) * kv]), p = mad3(s.p, s.n, .0011); G0.pos.push(p[0], p[1], mir ? -p[2] : p[2]); G0.nor.push(s.n[0], s.n[1], mir ? -s.n[2] : s.n[2]); G0.uv.push(...uvOf(name, a, b)); }
    const v = i => G0.pos.slice((o + i) * 3, (o + i) * 3 + 3), q = nu + 1, f = dot3(cross3(sub3(v(1), v(0)), sub3(v(q), v(0))), G0.nor.slice(o * 3, o * 3 + 3)) > 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * q + i, b = a + 1, e = a + q, t = e + 1; f ? G0.idx.push(a, b, t, a, t, e) : G0.idx.push(a, t, b, a, e, t); } };
  const work = raw.clone(), patch = (G0, name, c, eu, ev, view, near, sc = 1) => attempt(`marking ${name}`, () => { const [w, h] = DECALS[name], W = w * sc, H = h * sc, poly = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([a, b]) => [c[0] + eu[0] * a * W + ev[0] * b * H, c[1] + eu[1] * a * W + ev[1] * b * H]); const { patch: m } = work.open(view, poly, { near, maxShare: .1 }), map = new Map();
    for (const t of m.tris()) for (let i = 0; i < 3; i++) { const n = t.n ? t.n[i] : norm3(m.faceN(t)), key = `${t.v[i]}|${n.map(v => v.toFixed(2))}`; if (!map.has(key)) { const p = m.V[t.v[i]], q = view.pair(p), dx = q[0] - c[0], dy = q[1] - c[1]; map.set(key, G0.pos.length / 3); G0.pos.push(...mad3(p, n, .0011)); G0.nor.push(...n); G0.uv.push(...uvOf(name, (dx * eu[0] + dy * eu[1]) / W + .5, (dx * ev[0] + dy * ev[1]) / H + .5)); } G0.idx.push(map.get(key)); } });
  if (wing) attempt('wing markings', () => {
    const S = Math.sin(A), K = Math.cos(A), ins = 'Low-visibility star-and-bar in grey: generic artwork, not a specific aircraft.', wl = put('left-wing-markings', { label: 'Left wing markings', info: ins, ex: [0, 0, -2.2] }), wr = put('right-wing-markings', { label: 'Right wing markings', info: ins, ex: W2 });
    // artwork right runs along the leading edge; z in the sampler is |z|, so left and right differ only by the sign of the z axis
    grid(wl, 'insigniaPale', [-12.75, 5.15], [S, -K], [K, S], wingAt('u'), true); grid(wr, 'insignia', [-12.75, 5.15], [S, -K], [K, S], wingAt('l'));
    for (const [G1, mir] of [[wl, true], [wr, false]]) { const r = mir ? -1 : 1; for (const [x, z] of [[-14.05, 3.1], [-13.62, 5.0], [-10.35, 3.0], [-12.2, 5.05]]) grid(G1, 'nostep', [x, z], [0, r], [1, 0], wingAt('u'), mir); for (const [n, x, z] of [['nopush', -14.2, 3.4], ['fuel', -11.6, 3.05], ['ground', -12.4, 2.75], ['nopush', -13.7, 5.2]]) grid(G1, n, [x, z], [0, -r], [1, 0], wingAt('l'), mir); for (let i = 0; i < 6; i++) grid(G1, 'line', [-10.25 - i * .6, 2.22], [1, 0], [0, 1], wingAt('u'), mir); }
  });
  if (fin) attempt('fin markings', () => { for (const mir of [false, true]) { const r = mir ? -1 : 1, G1 = put(`${mir ? 'left' : 'right'}-fin-markings`, { label: `${mir ? 'Left' : 'Right'} fin markings`, info: 'Fictional tail code RX and serial number 07-2186; they belong to no real aircraft.', ex: [0, 1.6, r] }), k = Math.cos(28 * G.DEG); grid(G1, 'code', [-14.78, 1.78], [r, 0], [0, 1], finOut, mir, k); grid(G1, 'serial', [-14.72, 1.3], [r, 0], [0, 1], finOut, mir, k); grid(G1, 'nostep', [-13.95, .72], [r, 0], [0, 1], finOut, mir, k); } });
  for (const r of [1, -1]) {
    const G1 = put(`${r > 0 ? 'right' : 'left'}-side-markings`, { label: `${r > 0 ? 'Right' : 'Left'} side markings`, info: 'Small rescue, warning and service stencils plus an invented unit badge.', ex: [0, 0, 0] }), V = r > 0 ? VIEW.right : VIEW.left, eu = [r, 0], ev = [0, 1], up = p => p[2] * r > .15 && p[1] > .4, lo = p => p[2] * r > .15 && p[1] < .3;
    patch(G1, 'nose', [-3.05, .12], eu, ev, V, lo); patch(G1, 'triangle', [-5.45, .79], eu, ev, V, up); patch(G1, 'arrow', [-4.98, .8], eu, ev, V, up); patch(G1, 'badge', [-6.62, -.27], eu, ev, V, lo, .8); patch(G1, 'warn', [-2.62, -.2], eu, ev, V, lo, .8); patch(G1, 'ground', [-1.62, .03], eu, ev, V, lo, .7); patch(G1, 'nopush', [-3.9, .2], eu, ev, V, lo); patch(G1, 'insignia', [-12.95, -.1], eu, ev, V, p => p[2] * r > 1 && p[1] < .15 && p[1] > -.5, .36);
    // plan views use the true sign of z, so the artwork's right is always +z seen from above and -z seen from below
    const G2 = put('upper-markings', { label: 'Upper surface markings', info: 'Service stencils and a hoist point symbol; wording is generic.', ex: [0, 0, 0] }), U = p => p[1] > .3; patch(G2, 'air', [-7.52, .55 * r], [0, 1], [1, 0], VIEW.up, U); patch(G2, 'nostep', [-6.28, .98 * r], [0, 1], [1, 0], VIEW.up, U); patch(G2, 'hoist', [-8.9, .75 * r], [0, 1], [1, 0], VIEW.up, U); patch(G2, 'nostep', [-10.9, 1.05 * r], [0, 1], [1, 0], VIEW.up, U);
    const G3 = put('lower-markings', { label: 'Lower surface markings', info: 'Jacking and service stencils; wording is generic.', ex: [0, 0, 0] }), B = p => p[1] < -.2; patch(G3, 'jack', [-13.1, .85 * r], [0, -1], [1, 0], VIEW.down, B); patch(G3, 'fuel', [-12.95, .3 * r], [0, -1], [1, 0], VIEW.down, B); patch(G3, 'air', [-11.75, .52 * r], [0, -1], [1, 0], VIEW.down, B, .8);
  }
  { const G4 = put('refuelling-marking', { label: 'Refuelling alignment marking', info: 'A white ladder between two dark bars, and a bow-tie behind the receptacle door, guide a tanker boom operator.', ex: [0, 0, 0] }), top = p => p[1] > .7;
    patch(G4, 'aar', [-9.232, 0], [-1, 0], [0, -1], VIEW.up, top); patch(G4, 'bowtie', [-10.33, 0], [-1, 0], [0, -1], VIEW.up, top); }
  patch(put('port-vent-ring', { label: 'Port shoulder vent surround', info: 'A white hexagon painted around the diamond-shaped port shoulder exhaust.', ex: [0, 0, 0] }), 'ventring', [-10.803, -1.588], [-1, 0], [0, -1], VIEW.up, p => p[1] > .3);
  for (const [n, q] of Object.entries(groups)) { if (!q.idx.length) continue; const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(q.nor, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2)); b.setIndex(q.idx); const o = new THREE.Mesh(b, ctx.mat('decal')); o.name = n; o.renderOrder = 1; o.receiveShadow = true; o.userData.slots = ['decal']; o.userData.surfaceOnly = o.userData.noAudit = true; tag(o, q.label, q.info, q.ex); }

  const ms = ctx.mat('screen').userData.makeScreen; if (ms && ctx.shared.screens) for (const s of ctx.shared.screens) s.mesh.material = ms(s.kind);
  return g;
}
