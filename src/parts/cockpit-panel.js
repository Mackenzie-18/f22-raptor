// Instrument panel, glare shield and HUD. Layout from the public-domain USAF museum cockpit photo;
// display sizes are the published 8x8 in (centre), 6.25 in (three secondary) and 3x4 in (two up-front).
import * as G from '../lib/geo.js';
import { frame, ext, tray, rrect, rect, turned, ringPrism, shellLoft, put, curve2 } from './cockpit-util.js';

const IN = .0254, Z = [0, 0, 1], tilt = d => [Math.sin(d * G.DEG), Math.cos(d * G.DEG), 0]; // +d leans the top forward
export const PANEL = frame([-3.415, .775, 0], Z, tilt(15));
const LOWER = frame([-3.515, .505, 0], Z, tilt(40)), ICP = frame([-3.476, .978, 0], Z, tilt(24)), HUD = frame([-3.536, 1.249, 0], Z, tilt(-20));

export function buildPanel(ctx, group) {
  const fixed = new G.Mesh3('panel'), keys = new G.Mesh3('keys'), screens = ctx.shared.screens = ctx.shared.screens || [];
  const key = (F, a, b, h, s = .0125, slot = 'gearWhite') => keys.merge(ext(F, rect(s, s, a, b), h - .003, h + .004, { bevel: .0008, slot }));
  const knob = (F, a, b, h) => keys.merge(turned(F, a, b, [[0, h - .003], [.0075, h - .003], [.0075, h + .012], [.0062, h + .0145], [0, h + .0145]], { slot: 'gearWhite' }));
  const screen = (F, cx, cy, w, h, top, kind, name, label) => {
    const o = ext(F, rect(w, h, cx, cy), top - .004, top, { bevel: .0004, slot: 'screen' }).toObject(ctx, { name, label }), p = o.geometry.attributes.position, uv = o.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) { const d = G.sub3([p.getX(i), p.getY(i), p.getZ(i)], F.O); uv.setXY(i, (G.dot3(d, F.u) - cx) / w + .5, (G.dot3(d, F.v) - cy) / h + .5); }
    o.userData.info = 'The F-22 has six colour liquid-crystal displays: one primary, three secondary and two up-front.'; o.userData.explode = [-.5, .25, 0];
    group.add(o); screens.push({ mesh: o, w, h, kind });
  };
  const mfd = (F, cx, cy, sw, sh, bw, bh, kind, name, label, nTop = 5, nSide = 5) => {
    fixed.merge(tray(F, rrect(bw, bh, .006, 3, cx, cy), rrect(sw + .006, sh + .006, .003, 2, cx, cy), 0, .022, .006));
    screen(F, cx, cy, sw, sh, .0175, kind, name, label);
    const ex = (sw + bw) / 4 + .0015, ey = (sh + bh) / 4 + .0015;
    for (let i = 0; i < nTop; i++) for (const s of [-1, 1]) key(F, cx + (i - (nTop - 1) / 2) * sw * .165, cy + s * ey, .022);
    for (let i = 0; i < nSide; i++) for (const s of [-1, 1]) key(F, cx + s * ex, cy + (i - (nSide - 1) / 2) * sh * .165, .022);
    for (const s of [-1, 1]) knob(F, cx + s * ex, cy + ey, .022);
  };
  mfd(PANEL, 0, 0, 8 * IN, 8 * IN, .262, .272, 'pmfd', 'display-primary', 'Primary multifunction display');
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'right' : 'left';
    mfd(PANEL, s * .243, -.022, 6.25 * IN, 6.25 * IN, .214, .222, 'smfd-' + side, `${side}-display-secondary`, 'Secondary multifunction display');
    mfd(PANEL, s * .208, .152, 4 * IN, 3 * IN, .152, .124, 'ufd-' + side, `${side}-display-up-front`, 'Up-front display', 4, 2);
    // caution lights under the hood lip
    fixed.merge(ext(ICP, rrect(.062, .034, .004, 2, s * .165, .051), -.01, .012));
    for (const k of [-1, 1]) keys.merge(ext(ICP, rrect(.022, .022, .002, 1, s * .165 + k * .013, .051), .009, .0155, { slot: 'warnRed' }));
  }
  mfd(LOWER, 0, 0, 6.25 * IN, 6.25 * IN, .214, .228, 'smfd-lower', 'display-lower', 'Lower secondary multifunction display');
  // panel backing and centre pedestal
  fixed.merge(ext(PANEL, [[-.350, -.150], [.350, -.150], [.350, .085], [.288, .218], [-.288, .218], [-.350, .085]], -.045, .003, { bevel: .003 }));
  fixed.merge(G.extrude([[-3.447, .615], [-3.593, .4175], [-3.580, .245], [-3.255, .245], [-3.255, .635]], { view: G.VIEW.right, from: -.098, to: .098, bevel: .004, slot: 'cockpitDark' }));
  // integrated control panel: key row, keypad, option windows
  fixed.merge(tray(ICP, rrect(.236, .126, .006, 3), rrect(.226, .116, .004, 2), -.055, .020, .002, { floor: 'cockpitPanel' }));
  for (let i = 0; i < 9; i++) key(ICP, -.098 + i * .0245, .046, .018, .0155);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) key(ICP, -.092 + c * .0205, .021 - r * .0205, .018, .015);
  for (let r = 0; r < 5; r++) {
    screen(ICP, .052, .0245 - r * .0185, .072, .0125, .0205, 'icp-' + r, `control-panel-window-${r + 1}`, 'Integrated control panel');
    keys.merge(turned(ICP, -.012, .0245 - r * .0185, [[0, .015], [.0058, .015], [.0058, .0225], [0, .0235]], { segs: 12, slot: 'gearWhite' }));
    if (r < 3) key(ICP, .102, .0245 - r * .031, .018, .0125);
  }
  put(ctx, group, fixed, { name: 'instrument-panel', label: 'Instrument panel', info: 'The F-22 introduced an all-glass cockpit with no traditional round-dial instruments.', explode: [-.4, .2, 0] });
  put(ctx, group, keys, { name: 'instrument-panel-keys', label: 'Display bezel keys', info: 'Each display is ringed by push-button keys, with more keys on the integrated control panel under the HUD.', explode: [-.45, .22, 0] });

  // glare shield: a padded hood whose side cheeks shade the displays
  const st = [[-2.68, .822, .095, .775], [-2.80, .875, .15, .812], [-2.90, .918, .205, .81], [-3.02, .962, .262, .80], [-3.18, 1.004, .318, .775], [-3.33, 1.040, .356, .745], [-3.45, 1.062, .376, .715], [-3.535, 1.074, .386, .695]];
  const half = (yt, w, yb, t) => { // top centre round the shoulder to the cheek's lower edge; t = inset for the inner face
    const r = Math.min(.075, (yt - yb) * .6), W = w - t, Y = yt - t, o = [[0, Y], [W * .35, Y - .002], [W * .62, Y - .007]];
    for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 * (1 - i / 6); o.push([W - .012 - r + Math.cos(a) * r, Y - .012 - r + Math.sin(a) * r]); }
    o.push([W - .004, G.lerp(Y - .012 - r, yb, .5)], [W, yb]); return o;
  };
  const rings = st.map(([x, yt, w, yb], k) => {
    const lean = k / (st.length - 1), P = ([z, y]) => [x + lean * .34 * (yt - y), y, z], out = half(yt, w, yb, 0), inn = half(yt, w, yb, .009);
    const loop = [...out.slice(1).reverse().map(([z, y]) => [-z, y]), ...out, ...inn.slice().reverse(), ...inn.slice(1).map(([z, y]) => [-z, y])]; return loop.map(P);
  });
  const hood = shellLoft(rings, G.VIEW.rear), lip = rings.at(-1), nO = half(1, .3, .7, 0).length * 2 - 1;
  hood.merge(G.tube(lip.slice(0, nO).map(p => [p[0] - .002, p[1] - .004, p[2] * .988]), .0085, { segs: 8, slot: 'rubber' }));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = -2.98 - i * .1, k = st.findIndex(q => q[0] < x), a = st[k - 1], b = st[k], t = (x - a[0]) / (b[0] - a[0]); hood.merge(turned(frame([x, G.lerp(a[1], b[1], t) - .003, s * G.lerp(a[2], b[2], t) * .5], [0, 0, 1], [1, 0, 0]), 0, 0, [[0, -.002], [.0055, -.002], [.0045, .0035], [0, .004]], { segs: 8, slot: 'metalDark' })); }
  put(ctx, group, hood, { name: 'glare-shield', label: 'Glare shield', info: 'A matt black hood keeps sunlight off the displays and stops their glow reflecting in the canopy.', explode: [.2, .55, 0] });

  // HUD (photos a18 and b01): a dark hood stands on the projector housing and wraps round the glass. Its cheeks are narrow at the top and run far aft at the foot. The whole glass is about
  // 0.21 m tall and 0.19 m wide: in b01 it is 168 x 153 pixels against 715 for the canopy sill, which gives 0.23 x 0.21 m, and the canopy above allows no more (the hood stays 16 mm clear of it). The published display height of
  // about 4.5 inches is the picture, not the glass. A lower pane under a thin bar fills the opening down to the housing (the paler band at the foot of the glass in b01).
  // Seen from the pilot's eye (about x -4.06, y 1.335) the combiner covers the view from about 2 degrees above the horizon to some 15 degrees below it. Widths follow the proportions of b01; depths of the cheeks are estimated from a18.
  const HB = b => -.086 + (b + .086) * 1.215, BAR = -.055, side = [[.066, -.086], [.0725, -.075], [.080, -.049], [.0855, -.022], [.088, .006], [.0855, .032], [.076, .060], [.063, .0775], [.042, .0855]].map(([a, b]) => [a * 1.07, HB(b)]), open = curve2([...side, [0, HB(.087)], ...side.slice().reverse().map(([a, b]) => [-a, b])], 60, false), hud = new G.Mesh3('hud');
  const clip = (poly, s, b0) => { const r = [], ins = p => (p[1] - b0) * s >= 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; if (ins(p)) r.push(p); if (ins(p) !== ins(q)) r.push([G.lerp(p[0], q[0], (b0 - p[1]) / (q[1] - p[1])), b0]); }); return r; };
  hud.merge(ringPrism(HUD, G.offsetPoly(open, .0055), G.offsetPoly(open, -.0025), -.007, .007, { slot: 'metalDark' }));
  hud.merge(ext(HUD, rect(.166, .0035, 0, BAR), -.0045, .0045, { slot: 'metalDark', bevel: .0008 }));
  { // hood: rings of eight points along the arch from the right foot over the top to the left foot
    const arch = [[.064, -.112], [.0645, -.100], ...open, [-.0645, -.100], [-.064, -.112]], N = arch.map((p, i) => { const a = arch[Math.max(0, i - 1)], b = arch[Math.min(arch.length - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return [d[1] / l, -d[0] / l]; });
    const thick = G.monotone([[-.115, .024], [-.05, .025], [.03, .020], [.09, .012], [.125, .009]]), deep = b => .034 + .086 * Math.pow(G.clamp((.112 - b) / .212), 2.1);
    hud.merge(G.loftRings(arch.map((p, i) => { const e = .0025, t0 = .002, t1 = thick(p[1]), D = deep(p[1]), P = (t, d) => G.add3(HUD.at(p[0] + N[i][0] * t, p[1] + N[i][1] * t, -.013), [-d, 0, 0]); return [P(t0, e), P(t0 + e, 0), P(t1 - e * 1.6, 0), P(t1, e * 1.6), P(t1, D - e), P(t1 - e, D), P(t0 + e, D), P(t0, D - e)]; }), { slot: 'cockpitDark', angle: 34, name: 'hood' }));
    for (const s of [-1, 1]) for (const [b, d] of [[-.070, .028], [-.070, .068], [.010, .024]]) { const a = open.find(q => q[1] > b)[0], c = G.add3(HUD.at(s * (a + thick(b)), b, -.013), [-d, 0, 0]); hud.merge(turned(frame(c, [0, 0, -s], [0, 1, 0]).n[2] * s > 0 ? frame(c, [0, 0, 1], [0, 1, 0]) : frame(c, [s, 0, 0], [0, 1, 0]), 0, 0, [[0, -.004], [.0042, -.004], [.0042, .0010], [.0034, .0018], [0, .0018]], { segs: 10, slot: 'metalDark' })); }
  }
  { // projector housing: widens towards the front and grows out of the glare shield; the hood stands on its flat rear part
    const H = [[-3.095, .127, .960, .991], [-3.405, .114, 1.040, 1.122], [-3.450, .112, 1.050, 1.152], [-3.600, .112, 1.080, 1.152], [-3.630, .109, 1.098, 1.149]], c = .006;
    hud.merge(G.loftRings(H.map(([x, w, y0, y1]) => { const b = Math.min(c, (y1 - y0) * .3); return [[w - b, y0], [w, y0 + b], [w, y1 - b], [w - b, y1], [b - w, y1], [-w, y1 - b], [-w, y0 + b], [b - w, y0]].map(([z, y]) => [x, y, z]); }), { slot: 'cockpitDark', angle: 24, name: 'housing' }));
  }
  put(ctx, group, hud, { name: 'hud-frame', label: 'Head-up display', info: 'The head-up display shows flight symbols at eye level. Its picture is about 4.5 inches tall; the glass that carries it is taller.', explode: [.1, .8, 0] });
  const pane = G.offsetPoly(open, -.001);
  put(ctx, group, ext(HUD, clip(pane, 1, BAR + .001), -.003, .003, { bevel: .0008, slot: 'hudGlass' }), { name: 'hud-combiner', label: 'HUD combiner glass', info: 'The combiner reflects projected symbols to the pilot while staying see-through.', explode: [.1, .95, 0] });
  put(ctx, group, ext(HUD, clip(pane, -1, BAR - .001), -.003, .003, { bevel: .0008, slot: 'hudGlass' }), { name: 'hud-lower-pane', label: 'HUD combiner glass', info: 'The combiner reflects projected symbols to the pilot while staying see-through.', explode: [.1, .9, 0] });
  const LV = G.norm3([.310, -.131, 0]), LENS = frame([-3.250, 1.0565, 0], Z, LV); // projector window in the sloping front of the housing, wider at the front as in b01
  put(ctx, group, ext(LENS, [[-.088, -.116], [.088, -.116], [.100, .108], [-.100, .108]], -.004, .0035, { slot: 'hudGlass', bevel: .001 }), { name: 'hud-projector-lens', label: 'HUD projector window', info: 'The HUD image is projected upwards from a unit buried in the glare shield.', explode: [.1, .7, 0] });
}
