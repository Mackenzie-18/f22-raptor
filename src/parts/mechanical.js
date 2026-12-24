// Mechanical module: landing gear, gear bays and doors, weapon bays, nozzles, control surfaces, small doors.
// Split by subject into mechanical-*.js. Every step is guarded: a failing cut is logged and skipped, never fatal.
// Publishes: ctx.shared.gearLayout (wheel, pivot and stowed positions), ctx.shared.bays (cut outlines and depths), ctx.shared.nozzles.
import * as THREE from 'three';
import * as K from './mechanical-kit.js';
import * as gear from './mechanical-gear.js';
import * as nozzles from './mechanical-nozzles.js';
import * as bays from './mechanical-bays.js';
import * as surfaces from './mechanical-surfaces.js';
import * as small from './mechanical-small.js';

const guard = (ctx, what, fn) => { try { return fn(); } catch (e) { ctx.log(`mechanical: ${what} skipped: ${e.stack || e.message}`); return null; } };

export function cut(body, ctx) {
  ctx.shared.gearLayout = gear.gearLayout(ctx.ref); ctx.shared.bays = {};
  if (!body.T.some(t => t && t.s === 'nozzleInner')) K.safeCut(ctx, 'nozzle cavities', [body], () => nozzles.cut(body, ctx)); // normally the airframe has already opened them
  guard(ctx, 'bays', () => bays.cut(body, ctx));
  guard(ctx, 'small doors', () => small.cut(body, ctx));
}

export function build(ctx, body) {
  const root = new THREE.Group(); root.name = 'mechanical'; const add = l => { for (const o of l || []) if (o) root.add(o); };
  const swing = [], doors = [];
  add(guard(ctx, 'nozzles', () => nozzles.build(ctx)));
  const ng = guard(ctx, 'nose gear', () => gear.noseGear(ctx)); if (ng) { add(ng.root); swing.push(ng.swing); }
  const mg = guard(ctx, 'main gear', () => gear.mainGear(ctx)); if (mg) { add(mg.root); swing.push(mg.swing); }
  add(guard(ctx, 'control surfaces', () => surfaces.build(ctx))); add(guard(ctx, 'small doors', () => small.build(ctx)));
  const bb = guard(ctx, 'bays', () => bays.build(ctx)); if (bb) { add(bb.root); doors.push(...bb.gearDoors); }
  // gear: doors open first (t 0..0.3), then the legs swing (0.3..1)
  const ease = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  ctx.joints.gear = { label: 'Landing gear', signed: false, default: 1, set: t => { const d = ease(0, .3, t), k = ease(.3, 1, t); doors.forEach(f => f(d)); swing.forEach(f => f(k)); } };
  ctx.joints.gear.set(1);
  // userData.joint: the joint that moves this node, so that a click or a drag on the part finds its control (nozzle flaps also follow nozzleOpen)
  const side = n => n.startsWith('left') ? 'L' : 'R', MOVES = [[/(nose|main)-gear(?!-bay)/, () => 'gear'], [/main-bay-(outer|inner)-door/, () => 'bayMain'], [/side-bay-(upper-door|lower-door|missile)/, () => 'baySide'], [/gun-door/, () => 'gunDoor'], [/refuelling-door/, () => 'refuelDoor'], [/flaperon/, n => 'flaperon' + side(n)], [/aileron/, n => 'aileron' + side(n)], [/leading-edge-flap/, () => 'leFlap'], [/stabilator/, n => 'stab' + side(n)], [/rudder/, n => 'rudder' + side(n)], [/nozzle-(upper|lower)-flap/, () => 'nozzlePitch']];
  root.traverse(o => { const m = o.name && MOVES.find(([r]) => r.test(o.name)); if (m && ctx.joints[m[1](o.name)]) o.userData.joint = m[1](o.name); });
  const count = []; root.traverse(o => { if (o.isMesh) count.push([o.name, (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3]); });
  ctx.log(`mechanical: ${count.length} meshes, ${count.reduce((s, c) => s + c[1], 0)} triangles`);
  if (globalThis.location?.search.includes('list=1')) ctx.log(count.sort((a, b) => b[1] - a[1]).slice(0, 40).map(c => `${c[0]} ${c[1]}`).join('; '));
  return root;
}
