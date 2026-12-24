// Cockpit module (Agent 4). Publishes ctx.shared.screens = [{ mesh, w, h, kind }] with 0..1 UVs across each display.
import * as THREE from 'three';
import { buildPanel } from './cockpit-panel.js';
import { buildSeat } from './cockpit-seat.js';
import { buildTub } from './cockpit-tub.js';
import { buildPilot } from './cockpit-pilot.js';
import { cutCanopy, buildCanopy } from './cockpit-canopy.js';

export function cut(body, ctx) { try { cutCanopy(body, ctx); } catch (e) { ctx.log(`cockpit cut skipped: ${e.stack}`); } }
export function build(ctx, body) {
  const g = new THREE.Group(); g.name = 'cockpit';
  for (const [n, f] of [['panel', buildPanel], ['seat', buildSeat], ['tub', buildTub], ['pilot', buildPilot], ['canopy', buildCanopy]]) try { f(ctx, g, body); } catch (e) { ctx.log(`cockpit ${n} skipped: ${e.stack}`); }
  const tri = []; g.traverse(o => { if (o.isMesh) tri.push([o.geometry.index.count / 3, o.name]); }); tri.sort((a, b) => b[0] - a[0]);
  ctx.log(`cockpit: ${tri.length} meshes, ${tri.reduce((s, t) => s + t[0], 0)} triangles; largest ${tri.slice(0, 9).map(t => t[1] + " " + t[0]).join(", ")}`);
  return g;
}
