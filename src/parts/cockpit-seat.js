// ACES II type ejection seat, reclined 15 degrees. Local side-view coordinates: a = forward of the back line, h = up along it.
import * as G from '../lib/geo.js';
import { frame, ext, tray, rrect, turned, put, cushion } from './cockpit-util.js';

const S = [-4.07, .56], C = Math.cos(15 * G.DEG), N = Math.sin(15 * G.DEG);
export const seatPt = (a, h, z = 0) => [S[0] + a * C - h * N, S[1] + a * N + h * C, z];
const side = (poly, z0, z1, slot = 'metalDark', bevel = .002) => G.extrude(poly.map(([a, h]) => seatPt(a, h)), { view: G.VIEW.right, from: z0, to: z1, bevel, slot });

const F = (() => { const v = [-N, C, 0], u = [0, 0, -1]; return frame(seatPt(0, 0), u, v); })(); // n = forward

export function buildSeat(ctx, group) {
  const fr = new G.Mesh3('seat-frame'), cu = new G.Mesh3('seat-cushions'), hd = new G.Mesh3('seat-handles'), rl = new G.Mesh3('seat-rails');
  // bucket: two shaped side walls, front lip, base pan, back panel with stiffeners
  const wall = [[-.10, -.13], [.33, -.10], [.405, -.02], [.425, .115], [.405, .165], [.345, .175], [.28, .115], [.12, .095], [.03, .15], [-.02, .34], [-.10, .36]];
  for (const s of [-1, 1]) {
    fr.merge(side(wall, s * .222, s * .236, 'cockpitPanel', .003));
    fr.merge(side([[-.06, -.08], [.30, -.06], [.36, .0], [.37, .07], [.10, .055], [-.06, .09]], s * .2355, s * .243, 'metalDark', .002)); // raised side equipment panel
    for (const [a, h] of [[-.04, -.06], [.12, -.055], [.28, -.045], [.345, .01], [.355, .055], [.2, .05], [.05, .055], [-.045, .07]]) fr.merge(turned(frame(seatPt(a, h, s * .2425), [s, 0, 0], [0, 1, 0]), 0, 0, [[0, -.001], [.005, -.001], [.004, .003], [0, .0033]], { segs: 8, slot: 'metalBare' }));
    // back side posts and shoulder bolsters
    fr.merge(side([[-.115, .30], [-.02, .30], [-.012, .62], [-.05, .665], [-.115, .665]], s * .186, s * .214, 'metalDark', .003));
    fr.merge(side([[-.10, .56], [.012, .575], [.030, .62], [.024, .70], [-.02, .735], [-.10, .735]], s * .150, s * .206, 'cockpitDark', .006));
  }
  fr.merge(side([[-.10, -.12], [.36, -.075], [.40, -.02], [.41, .055], [.385, .06], [.36, .0], [.02, -.03], [-.10, -.03]], -.2215, .2215, 'cockpitPanel', .003));
  fr.merge(side([[-.105, -.028], [-.030, -.028], [-.030, .66], [-.105, .66]], -.1855, .1855, 'metalDark', .004));
  // cushions
  const PAN = frame(seatPt(.19, -.004), [0, 0, 1], G.norm3([C, N * 1.25, 0]));
  cu.merge(cushion(PAN, 0, 0, .40, .36, .070, { channels: 3 }));
  cu.merge(cushion(F, 0, .24, .35, .36, .042, { channels: 4, base: -.032 })); cu.merge(cushion(F, 0, .52, .33, .20, .040, { channels: 2, base: -.032 }));
  cu.merge(cushion(F, 0, .795, .215, .150, .030, { channels: 0, base: -.005 }));
  // headbox: parachute container behind the head, stepped lid, side brackets
  fr.merge(side([[-.03, .672], [0, .70], [.0, .865], [-.022, .885], [-.150, .885], [-.165, .865], [-.165, .672]], -.128, .128, 'cockpitDark', .006));
  fr.merge(side([[-.170, .56], [-.170, .835], [-.190, .862], [-.325, .862], [-.345, .835], [-.345, .56]], -.142, .142, 'cockpitDark', .006));
  fr.merge(side([[-.15, .30], [-.112, .30], [-.112, .60], [-.166, .60], [-.166, .555], [-.30, .54], [-.30, .22], [-.15, .20]], -.120, .120, 'metalDark', .005));
  for (const s of [-1, 1]) {
    // canopy breaker horn and the folding pitot sensor post beside the headbox
    fr.merge(side([[-.13, .60], [-.045, .60], [-.035, .80], [-.062, .884], [-.092, .902], [-.112, .884], [-.13, .78]], s * .1295, s * .1415, 'metalDark', .002));
    fr.merge(side([[-.30, .50], [-.215, .50], [-.205, .74], [-.225, .875], [-.262, .875], [-.29, .76]], s * .196, s * .212, 'metalDark', .003));
    fr.merge(side([[-.285, .555], [-.225, .555], [-.225, .605], [-.285, .605]], s * .1415, s * .1965, 'metalDark', .002));
    const o = seatPt(-.243, .872, s * .204); fr.merge(G.tube([[o[0] - .03, o[1] - .004, o[2]], [o[0] + .05, o[1] + .016, o[2]], [o[0] + .092, o[1] + .027, o[2]]], t => t > .6 ? .0055 : .0085, { segs: 10, slot: 'metalBare' }));
    for (let i = 0; i < 5; i++) fr.merge(turned(frame(seatPt(-.19 - i * .033, .60 + (i % 2) * .03, s * .1415), [s, 0, 0], [0, 1, 0]), 0, 0, [[0, -.002], [.0055, -.002], [.0045, .003], [0, .0035]], { segs: 8, slot: 'metalBare' }));
    // ejection pull handle at the front of each side wall: striped loop on a pivot block
    const hp = [[.300, .150], [.292, .195], [.318, .238], [.372, .246], [.412, .220], [.420, .172], [.404, .140]].map(([a, h]) => seatPt(a, h, s * .229));
    hd.merge(G.tube(hp, .0095, { segs: 10, smoothPath: 30, slot: i => i > 3 && i < 27 && (i >> 1) % 3 === 0 ? 'rubber' : 'handleYellow' }));
    // guide rails on the bulkhead and rollers
    rl.merge(side([[-.405, -.20], [-.362, -.20], [-.362, .90], [-.405, .90]], s * .098, s * .134, 'metalBare', .003));
    rl.merge(side([[-.372, -.16], [-.350, -.16], [-.350, .86], [-.372, .86]], s * .110, s * .122, 'metalDark', .002));
    for (const h of [.24, .50, .78]) rl.merge(side([[-.366, h - .03], [-.296, h - .022], [-.296, h + .022], [-.366, h + .03]], s * .086, s * .106, 'metalDark', .003));
  }
  // drogue / rocket tubes low on the back, emergency oxygen bottle on the left
  for (const s of [-1, 1]) fr.merge(G.tube([seatPt(-.215, -.08, s * .165), seatPt(-.215, .47, s * .165)], .030, { segs: 18, slot: 'metalDark' }));
  fr.merge(G.tube([seatPt(-.04, .30, -.236), seatPt(-.045, .325, -.236), seatPt(-.055, .50, -.236), seatPt(-.057, .525, -.236)], t => (t < .05 || t > .95 ? .012 : .024), { segs: 14, slot: 'metalBare' }));
  const E = [-.55, .5, 0];
  put(ctx, group, fr, { name: 'ejection-seat', label: 'ACES II ejection seat', info: 'The F-22 uses an improved version of the ACES II zero-zero ejection seat.', explode: E });
  put(ctx, group, cu, { name: 'ejection-seat-cushions', label: 'Seat cushions', info: 'The back and seat cushions sit over the parachute, survival kit and rocket catapult.', explode: E });
  put(ctx, group, hd, { name: 'ejection-seat-handles', label: 'Ejection handles', info: 'Pulling either striped side handle jettisons the canopy and fires the seat.', explode: E });
  put(ctx, group, rl, { name: 'ejection-seat-rails', label: 'Seat guide rails', info: 'The seat rides up these rails as its catapult fires.', explode: [-.75, .3, 0] });
}
