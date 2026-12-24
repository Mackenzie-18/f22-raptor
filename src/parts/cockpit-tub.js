// Cockpit furniture: side consoles, sidestick, throttles, pedals, coaming fittings and the riveted deck behind the seat.
import * as G from '../lib/geo.js';
import { frame, ext, tray, rrect, rect, turned, put, prober, strap } from './cockpit-util.js';

export const STICK = [-3.735, .782, .336], THROTTLE = [-3.725, .765, -.336];
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], TOP = .655;
// Rounded hand grip lofted along a tilted axis. secs [[height, halfLength(x), halfWidth(z), forward shift]...]
function grip(at, secs, slot = 'rubber') {
  return G.loftRings(secs.map(([h, a, b, dx, dz = 0]) => Array.from({ length: 20 }, (_, k) => { const t = G.TAU * k / 20, c = Math.cos(t), s = Math.sin(t); return [at[0] + dx + Math.sign(c) * Math.abs(c) ** .8 * a, at[1] + h, at[2] + dz + Math.sign(s) * Math.abs(s) ** .8 * b]; })), { slot, angle: 50, name: 'grip' });
}
export function buildTub(ctx, group, body) {
  const con = new G.Mesh3('consoles'), sw = new G.Mesh3('switches'), ctl = new G.Mesh3('controls'), ped = new G.Mesh3('pedals'), dk = new G.Mesh3('deck');
  for (const s of [-1, 1]) {
    // console body with raised forward box (air vent) as in the museum photo
    con.merge(G.extrude([[-3.505, .30], [-3.505, .688], [-3.530, .697], [-3.592, TOP], [-4.52, TOP], [-4.52, .30]], { view: G.VIEW.right, from: s * .262, to: s * .408, bevel: .004, slot: 'cockpitDark' }));
    con.merge(turned(frame([-3.561, .676, s * .335], Z, G.norm3([.062, .042, 0])), 0, 0, [[0, -.004], [.026, -.004], [.026, .006], [.021, .009], [.018, .004], [0, .004]], { segs: 20, slot: 'metalDark' }));
    const F = frame([0, TOP, s * .335], Z, X), P = [[-3.745, .27], [-3.975, .16], [-4.145, .16], [-4.33, .19]];
    P.forEach(([x, l], i) => {
      const stick = i < 1; con.merge(tray(F, rrect(.132, l - .006, .005, 2, 0, x), rrect(.122, l - .016, .004, 2, 0, x), -.004, .0045, .0018, { floor: 'cockpitPanel' }));
      for (const a of [-1, 1]) for (const b of [-1, 1]) sw.merge(turned(F, a * .056, x + b * (l / 2 - .012), [[0, .0015], [.0034, .0015], [.0030, .0042], [0, .0045]], { segs: 8, slot: 'metalBare' }));
      if (stick) return;
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
        const u = (q - 1) * .036, v = x + (r - 1) * l * .27, kind = (r * 5 + q * 3 + i * 2 + (s > 0 ? 1 : 0)) % 4;
        if (kind === 0) sw.merge(turned(F, u, v, [[0, .002], [.0115, .002], [.0110, .014], [.0095, .0155], [0, .0155]], { segs: 16, slot: 'rubber' })), sw.merge(ext(F, rrect(.0022, .0085, .0005, 1, u, v + .004), .0148, .0166, { slot: 'gearWhite', bevel: .0004 })); // knob with a white pointer
        else if (kind === 1) { sw.merge(turned(F, u, v, [[0, .002], [.0058, .002], [.0058, .0055], [0, .006]], { segs: 8, slot: 'metalBare' })); if ((r + q) % 2) for (const e of [-1, 1]) sw.merge(ext(F, rrect(.0022, .024, .0008, 1, u + e * .0092, v + .003), .001, .013, { slot: 'cockpitDark', bevel: .0006 })); /* guards */ sw.merge(G.tube([F.at(u, v, .004), F.at(u, v + .004, .013), F.at(u, v + .006, .020)], t => .0018 + .0012 * t, { segs: 8, slot: 'metalBare' })); }
        else if (kind === 2) sw.merge(ext(F, rrect(.024, .017, .002, 1, u, v), .001, .0085, { slot: 'cockpitDark' }));
        else sw.merge(ext(F, rrect(.013, .013, .0015, 1, u, v), .001, .007, { slot: 'gearWhite' }));
      }
    });
    // fixed armrest pad
    con.merge(ext(F, rrect(.080, .235, .014, 4, -s * .012, -4.045 - .165), .028, .052, { slot: 'seatFabric', bevel: .006 }));
    for (const d of [-.07, .07]) con.merge(ext(F, rrect(.022, .022, .003, 1, -s * .012, -4.21 + d), -.003, .034, { slot: 'metalDark' }));
  }
  put(ctx, group, con, { name: 'side-consoles', label: 'Side consoles', info: 'Consoles on each side carry the few remaining manual switches.', explode: [0, -.35, 0] });
  put(ctx, group, sw, { name: 'side-console-switches', label: 'Console switches', info: 'Most systems are managed through the displays, so the consoles hold comparatively few switches.', explode: [0, -.30, 0] });
  // sidestick: bellows boot, stem, contoured grip with hand rest and top switches
  const a = [STICK[0], TOP, STICK[2]], b = [THROTTLE[0], TOP, THROTTLE[2]], boot = (c, r) => ctl.merge(G.revolve([[0, .002], [r, .002], [r, .008], [r * .80, .014], [r * .86, .019], [r * .62, .025], [r * .68, .030], [r * .42, .037], [0, .037]], { axis: 'y', segs: 20, at: c, slot: 'rubber' }));
  boot(a, .046); ctl.merge(grip(a, [[.034, .015, .013, 0], [.052, .017, .014, .001], [.060, .034, .030, -.004], [.067, .035, .031, -.004], [.074, .021, .017, 0], [.095, .020, .0165, .003], [.115, .0225, .018, .003], [.135, .0205, .0165, .004], [.155, .0225, .018, .006], [.172, .027, .022, .010], [.187, .026, .021, .012], [.194, .018, .014, .012]]));
  for (const [dx, dz, r] of [[.002, .008, .0055], [.002, -.010, .0045], [.022, 0, .005]]) ctl.merge(G.revolve([[0, -.004], [r, -.004], [r * .7, .003], [r, .007], [0, .009]], { axis: 'y', segs: 10, at: [a[0] + dx, a[1] + .193, a[2] + dz], slot: 'metalBare' }));
  ctl.merge(G.extrude([[a[0] + .022, a[1] + .160], [a[0] + .036, a[1] + .152], [a[0] + .038, a[1] + .128], [a[0] + .031, a[1] + .118], [a[0] + .029, a[1] + .140], [a[0] + .018, a[1] + .146]], { view: G.VIEW.right, from: a[2] - .006, to: a[2] + .006, bevel: .002, slot: 'warnRed' }));
  { // four-way hat, side button and the guard over the trigger; shapes estimated
    const h = [a[0] + .010, a[1] + .194, a[2] - .001]; ctl.merge(G.revolve([[0, -.004], [.0040, -.004], [.0036, .004], [.0078, .0055], [.0082, .0085], [.0060, .0100], [0, .0080]], { axis: 'y', segs: 8, at: [h[0], h[1], h[2] - .0005], slot: 'metalDark' }));
    ctl.merge(G.revolve([[0, -.003], [.0055, -.003], [.0055, .0015], [.0040, .0030], [0, .0032]], { axis: 'z', segs: 10, at: [a[0] + .012, a[1] + .172, a[2] - .0225], slot: 'metalDark' }).map(p => [p[0], p[1], 2 * (a[2] - .0225) - p[2]]).orient()); }
  // split throttles in a slotted quadrant
  con.name; ctl.merge(tray(frame([b[0], TOP + .004, b[2]], Z, X), rrect(.112, .190, .006, 2), rrect(.050, .165, .005, 2), -.004, .010, .008, { floor: 'rubber' }));
  for (const s of [-1, 1]) { const c = [b[0], TOP, b[2] + s * .0155]; ctl.merge(G.extrude([[c[0] - .010, TOP + .004], [c[0] + .012, TOP + .004], [c[0] + .008, TOP + .080], [c[0] - .008, TOP + .080]], { view: G.VIEW.right, from: c[2] - .004, to: c[2] + .004, bevel: .001, slot: 'metalDark' }));
    ctl.merge(grip(c, [[.072, .022, .0085, 0], [.080, .034, .0128, 0], [.098, .040, .0140, .002], [.116, .041, .0138, .004], [.128, .035, .0120, .004], [.133, .024, .0080, .004]]));
    for (let i = 0; i < 3; i++) ctl.merge(G.box([c[0] + .043, TOP + .092 + i * .0115, c[2]], [.006, .0055, .018], { slot: 'cockpitDark', bevel: .0012 })); // ribbed front edge
    ctl.merge(G.revolve([[0, -.003], [.0070, -.003], [.0070, .0018], [.0054, .0036], [0, .0036]], { axis: 'z', segs: 10, at: [c[0] + .018, TOP + .112, c[2] + s * .0135], slot: 'metalDark' }).map(p => [p[0], p[1], s > 0 ? p[2] : 2 * (c[2] + s * .0135) - p[2]]).orient()); // slide switch on the outer face
    for (const d of [-.016, .008]) ctl.merge(G.revolve([[0, -.003], [.0045, -.003], [.0045, .003], [0, .004]], { axis: 'y', segs: 10, at: [c[0] + d, TOP + .132, c[2]], slot: 'metalBare' })); }
  put(ctx, group, ctl, { name: 'sidestick-and-throttles', label: 'Sidestick and throttles', info: 'The pilot flies with a sidestick on the right and two throttles on the left.', explode: [0, .45, 0] });
  // rudder pedals on hanging arms
  for (const s of [-1, 1]) { const F = frame([-3.045, .405, s * .155], Z, G.norm3([.70, .71, 0])); ped.merge(ext(F, rrect(.098, .150, .010, 3), -.007, .003, { slot: 'metalBare', bevel: .002 })); for (let i = 0; i < 5; i++) ped.merge(ext(F, rect(.080, .006, 0, -.05 + i * .025), .001, .007, { slot: 'metalDark' })); ped.merge(G.tube([F.at(0, .02, -.004), F.at(0, .07, -.030), [-2.985, .60, s * .155]], .011, { segs: 10, slot: 'metalDark', smoothPath: 10 })); }
  ped.merge(G.tube([[-2.985, .60, -.225], [-2.985, .60, .225]], .013, { segs: 12, slot: 'metalDark' }));
  put(ctx, group, ped, { name: 'rudder-pedals', label: 'Rudder pedals', info: 'Pedals steer the nose wheel on the ground and drive the rudders in flight.', explode: [.3, -.25, 0] });
  // deck behind the seat
  const probe = prober(body, p => p[0] < -2.4 && p[0] > -5.85 && Math.abs(p[2]) < .56), on = (x, z) => probe(G.VIEW.up, [x, z]), at = (x, z, yaw = 0) => { const q = on(x, z); if (!q) return null; const u = G.norm3(G.cross3([1, 0, yaw], q.n)); return frame(q.p, u, G.cross3(q.n, u)); };
  const rivet = (x, z) => { const F = at(x, z); if (F) dk.merge(turned(F, 0, 0, [[0, -.002], [.0050, -.002], [.0038, .0022], [0, .0028]], { segs: 6, slot: 'metalDark' })); };
  for (const s of [-1, 1]) for (const k of [.90, .74]) for (let x = -5.02; x > -5.70; x -= .05) rivet(x, s * k * .455 * Math.pow(Math.max(0, (x + 5.79) / .80), .62));
  for (const s of [-1, 1]) {
    const F = at(-5.17, s * .165); if (F) { dk.merge(tray(F, rrect(.135, .175, .008, 3), rrect(.115, .155, .005, 2), -.004, .010, .006, { floor: 'rubber' })); for (let i = 0; i < 8; i++) dk.merge(ext(F, rect(.112, .009, 0, -.063 + i * .018), .003, .0095, { slot: 'metalBare' })); }
    dk.merge(G.box([-4.838, .80, s * .325], [.276, .34, .17], { slot: "cockpitDark", bevel: .008 })); dk.merge(G.box([-4.80, .985, s * .325], [.15, .04, .12], { slot: 'metalDark', bevel: .003 }));
    for (const [dx, dz] of [[.05, .03], [-.05, .03], [0, -.035]]) dk.merge(G.revolve([[0, .995], [.013, .995], [.013, 1.022], [.010, 1.030], [0, 1.030]], { axis: 'y', segs: 12, at: [-4.80 + dx, 0, s * (.325 + dz)], slot: 'brass' }));
    dk.merge(G.tube([[-4.85, 1.022, s * .355], [-4.93, 1.075, s * .345], [-5.03, 1.085, s * .29], [-5.09, 1.070, s * .24], [-5.14, 1.085, s * .185]], .0055, { segs: 8, slot: 'gearWhite', smoothPath: 28 }));
    dk.merge(G.tube([[-4.75, 1.022, s * .355], [-4.86, 1.092, s * .325], [-4.99, 1.105, s * .25], [-5.07, 1.080, s * .19], [-5.13, 1.082, s * .145]], .0045, { segs: 8, slot: s > 0 ? 'warnRed' : 'hose', smoothPath: 28 }));
    dk.merge(G.tube([[-5.03, .96, s * .062], [-5.03, 1.150, s * .062]], .026, { segs: 18, slot: 'metalBare' }));
  }
  const pl = at(-5.32, -.215); if (pl) dk.merge(ext(pl, rrect(.060, .040, .003, 2), -.002, .0035, { slot: 'gearWhite' }));
  put(ctx, group, dk, { name: 'cockpit-aft-deck', label: 'Aft cockpit deck', info: 'A riveted deck behind the seat carries the canopy actuator, wiring and cooling louvres.', explode: [-.4, .6, 0] });
}
