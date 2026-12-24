// Airframe secondary forms: under-wing actuator fairings, flush vent screens, arresting-hook keel, engine fan face, stabilator spindle.
import * as G from '../lib/geo.js';
const { lerp, clamp } = G;

// Teardrop fairing under the right wing between stations xa > xb. The fixed half (ahead of the hinge) belongs to the wing;
// the module that builds the flap can ask for the aft half, so both halves share one surface.
export function actuatorFairing(wing, ref, name, xa = null, xb = null) {
  const d = [].concat(...Object.values(ref.details || {}).map(v => Array.isArray(v) ? v : [v])).find(q => q.id === `${name}-actuator-fairing`), o = d.outline;
  const x0 = Math.max(...o.map(p => p[0])), x1 = Math.min(...o.map(p => p[0])), zc = d.position[2], hw = d.size[1] / 2, deep = name === 'aileron' ? .13 : .12;
  const hinge = wing.notches[name].hinge, xh = lerp(hinge[0][0], hinge[1][0], (zc - hinge[0][2]) / (hinge[1][2] - hinge[0][2]));
  xa = xa ?? x0; xb = xb ?? xh + .036; const n = 22, xs = G.linspace(xa, xb, n), prof = x => { const u = clamp((x0 - x) / (x0 - x1)); return Math.pow(Math.sin(Math.PI * Math.pow(u, .8)), .8) * (1 - .15 * u); };
  // the split between the halves follows the swept hinge, so the fixed half keeps the same distance to the flap across its width
  const sweep = (hinge[1][0] - hinge[0][0]) / (hinge[1][2] - hinge[0][2]), skew = x => sweep * clamp(1 - Math.abs(x - xh) / .35);
  const rings = xs.map(xc => { const k = Math.max(.02, prof(xc)); return Array.from({ length: 17 }, (_, i) => { const a = Math.PI * i / 16, z = zc + Math.cos(a) * hw * k, x = xc + skew(xc) * (z - zc), s = clamp(wing.sAt(x, z), .01, .985), q = wing.surf(s, z); return [x, q.l[1] + .008 - Math.sin(a) ** 1.25 * (deep * k + .008), z]; }); });
  return G.loftRings(rings, { name: `${name}-fairing`, angle: 40 });
}

// Vents are nearly flush porous screens, 6 to 7 mm below the skin line (photos b25, c10, a02); only the APU exhaust is an open duct. Function labels are guesses in the reference, so the text says "believed to be".
const VENTS = [
  ['ecs-exhaust', 'up', 0, 0, 'Aft-canopy exhaust grille', 'Dark grille behind the canopy, believed to be a heat-exchanger or bleed-air exhaust.'],
  ['bleed-exit-diamond', 'up', 0, 0, 'Bleed exit', 'Opening behind the inner intake lip, believed to be a boundary-layer bleed exit.'],
  ['bleed-exit-strip', 'up', 0, 0, 'Oblique bleed slot', 'Narrow oblique slot on the shoulder, believed to be a bleed-air exit.'],
  ['spine-exhaust', 'up', 0, 0, 'Spine exhaust', 'Pentagonal opening on the spine, believed to be an environmental-control exhaust.'],
  ['apu-exhaust', 'up', .09, 3, 'Port shoulder exhaust', 'Diamond opening on the port shoulder, believed to be the auxiliary power unit exhaust.'],
  ['starboard-hex-vent', 'up', 0, 0, 'Starboard hexagonal vent', 'Dark hexagonal vent at the end of the gun panel, believed to be a gun-gas or cooling vent.'],
  ['belly-vent-1', 'down', 0, 0, 'Large belly vent', 'Diamond vent in the belly, believed to serve a heat exchanger.'],
  ['belly-vent-2', 'down', 0, 0, 'Middle belly vent', 'Diamond vent in the belly, believed to serve a heat exchanger.'],
  ['belly-vent-3', 'down', 0, 0, 'Small belly vent', 'Diamond vent in the belly, believed to serve a heat exchanger.'],
];
export function cutVents(body, ctx) {
  const all = [].concat(...Object.values(ctx.ref.details || {}).map(v => Array.isArray(v) ? v : [v])), out = [];
  for (const [id, v, depth, n, label, info] of VENTS) {
    const d = all.find(q => q.id === id); if (!d) { ctx.log(`vent ${id}: not in reference`); continue; }
    for (const side of d.mirrored ? [1, -1] : [1]) {
      const poly = side > 0 ? d.outline.map(p => p.slice()) : G.mirrorPoly(d.outline), view = G.VIEW[v], up = v === 'up';
      try {
        const near = p => up ? p[1] > .22 : p[1] < -.45, pre = d.mirrored ? (side > 0 ? 'right-' : 'left-') : '';
        if (depth) { const cut = body.recess(view, poly, { near, depth, bevel: .003, floor: 'offset', slots: { wall: 'metalDark', floor: 'metalDark' } }); out.push({ mesh: slats(cut.patch, poly, n, up ? 1 : -1, depth), name: `${pre}${id}-slats`, label, info, up }); continue; }
        const cut = body.recess(view, poly, { near, depth: .008, bevel: .002, floor: 'offset', slots: { wall: 'skin', floor: 'ventScreen' } });
        out.push({ mesh: screen(cut), name: `${pre}${id}-screen`, label, info, up });
      } catch (e) { ctx.log(`ERROR vent ${id}: ${e.message}`); }
    }
  }
  return out;
}
function screen(cut) { // thin perforated plate that follows the skin, standing 3.5 mm clear of the recess floor
  const m = G.doorFromPatch(cut, { gap: .0040, bevel: .0008, thickness: .0025, slots: { edge: 'ventScreen', back: 'ventScreen' } }).slot('ventScreen'), o = G.mul3(cut.view.out, -.004); return m.map(p => G.add3(p, o), n => n);
}
// Arresting-hook keel: a boat-shaped, faceted fairing between the engines (photos a02, a05, a07). It starts in a point on the belly and dives into the stinger.
// Rows: x, half width at the foot, half width of the flat bottom, bottom height, chamfer height, height of the buried top.
const KEEL = [[-14.00, .004, .002, -.405, .003, -.37], [-14.28, .092, .046, -.413, .030, -.34], [-14.55, .156, .096, -.402, .055, -.29], [-15.25, .156, .100, -.336, .062, -.15], [-15.80, .149, .098, -.266, .062, -.03], [-16.32, .147, .096, -.188, .062, .05], [-16.96, .050, .034, .072, .020, .13]];
export function hookKeel() {
  const f = [1, 2, 3, 4, 5].map(k => G.piecewise(KEEL.map(r => [r[0], r[k]]))), xs = [...new Set(KEEL.flatMap((r, i) => i ? [lerp(KEEL[i - 1][0], r[0], .5), r[0]] : [r[0]]))], b = .003;
  const m = G.loftRings(xs.map(x => { const [w, wb, y, c, t] = f.map(g => g(x)), e = Math.min(b, wb * .3), h = [[wb - e, y], [wb + e * .7, y + e * .7], [w - e * .7, y + c - e * .7], [w, y + c + e], [w, t]]; return [...h, ...h.slice().reverse().map(([z, v]) => [-z, v])].map(([z, v]) => [x, v, z]); }), { name: 'arresting-hook-fairing', angle: 16 });
  for (const x of [-14.72, -15.62]) m.recess(G.VIEW.down, [[x, -.088], [x - .004, -.088], [x - .004, .088], [x, .088]], { near: p => p[1] < -.2, depth: .005, bevel: 0, floor: 'offset', maxShare: 0, slots: { wall: 'metalDark', floor: 'metalDark' } }); // ends of the hook door
  for (const s of [-1, 1]) m.recess(G.VIEW.down, [[-14.735, s * .0835], [-14.735, s * .0870], [-15.605, s * .0870], [-15.605, s * .0835]], { near: p => p[1] < -.2, depth: .004, bevel: 0, floor: 'offset', maxShare: 0, slots: { wall: 'metalDark', floor: 'metalDark' } }); // its long edges (a07)
  m.recess(G.VIEW.down, Array.from({ length: 10 }, (_, i) => [-15.50 + Math.cos(i * G.TAU / 10) * .010, Math.sin(i * G.TAU / 10) * .010]), { near: p => p[1] < -.2, depth: .016, bevel: .001, maxShare: 0, slots: { bevel: 'metalBare', wall: 'metalDark', floor: 'metalDark' } }); // hole for the safety pin, which carries the red ribbon in a07 (place estimated)
  return m;
}
function slats(patch, poly, n, up, depth) { // thin blades leaning aft, 4 mm under the skin line, ends sunk 4 mm into the walls
  const tris = patch.tris().map(t => t.v.map(i => patch.V[i])), skinY = (x, z) => { let best = null, bd = 1e9; for (const [a, b, c] of tris) { const ar = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(ar) < 1e-12) continue; const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / ar, w = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / ar, q = 1 - u - w, e = -Math.min(u, w, q); if (e < bd) { bd = e; best = a[1] * u + b[1] * w + c[1] * q; } } return best; };
  const xs = poly.map(p => p[0]), hi = Math.max(...xs), lo = Math.min(...xs), m = new G.Mesh3('slats'), th = .004, lean = Math.min(.03, (hi - lo) / (n + 1) * .7), h = depth - .012;
  for (let i = 1; i <= n; i++) {
    const x = lerp(hi, lo, i / (n + 1)), zs = []; poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length]; if ((a[0] - x) * (b[0] - x) < 0) zs.push(lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))); }); zs.sort((a, b) => a - b); if (zs.length < 2) continue;
    const z0 = zs[0] - .002, z1 = zs.at(-1) + .002, rings = G.linspace(z0, z1, 3).map(z => { const y = skinY(x, clamp(z, z0 + .004, z1 - .004)) - up * .006; return [[x, y, z], [x - th, y, z], [x - th + lean, y - up * h, z], [x + lean, y - up * h, z]]; });
    m.merge(G.loftRings(rings, { slot: 'metalDark', angle: 30 }));
  }
  return m;
}
export function fanFace(end) { // hub and 18 twisted blades in front of the closed duct end
  const x = end.x, m = G.revolve([[0, x + .2], [.05, x + .185], [.1, x + .13], [.125, x + .05], [.125, x - .01], [0, x - .01]], { segs: 28, axis: 'x', at: [0, end.y, end.z], slot: 'metalDark', name: 'fan' });
  for (let i = 0; i < 18; i++) { const a = G.TAU * i / 18, rings = [.115, .22, .32, end.r - .02].map((r, k) => { const tw = lerp(.45, 1.1, k / 3), c = lerp(.05, .075, k / 3), t = .004, e = [Math.cos(tw) * c, Math.sin(tw) * c], w = [-Math.sin(tw) * t, Math.cos(tw) * t];
      return [[e[0], e[1]], [w[0], w[1]], [-e[0], -e[1]], [-w[0], -w[1]]].map(([dx, dt]) => { const b = a + dt / r; return [x + .085 + dx, end.y + Math.cos(b) * r, end.z + Math.sin(b) * r]; }); });
    m.merge(G.loftRings(rings, { slot: 'fan', angle: 50 })); }
  return m;
}
