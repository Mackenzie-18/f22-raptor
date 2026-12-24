// Builds the whole aircraft from the part modules. Order matters: the fuselage skin is made first, every module
// then cuts its own openings into that one shell, and only then is anything turned into THREE objects.
import * as THREE from 'three';

// k > 0: another try after a failed download, under a new address
const again = k => k ? `?r=${k}` : '';
export const MODULES = {
  airframe: k => import(`./parts/airframe.js${again(k)}`),
  mechanical: k => import(`./parts/mechanical.js${again(k)}`),
  cockpit: k => import(`./parts/cockpit.js${again(k)}`),
  surface: k => import(`./parts/surface.js${again(k)}`),
};

export async function buildJet({ ref, mat, quality = 'high', parts = Object.keys(MODULES), log = console.log, onStep = null }) {
  const jet = new THREE.Group(); jet.name = 'F-22A';
  const ctx = { ref, mat, quality, shared: {}, joints: {}, log }, mods = {}, errors = [];
  const step = async (label, fn) => { const t = performance.now(); if (onStep) await onStep(label); try { return await fn(); } catch (e) { errors.push(`${label}: ${e.stack || e.message}`); log(`ERROR ${label}: ${e.stack || e.message}`); } finally { log(`${label}: ${(performance.now() - t).toFixed(0)} ms`); } };
  const names = [...new Set(['airframe', ...parts])];
  const missing = []; // modules that did not arrive after four tries: the page must not show the aircraft without them
  for (const n of names) for (let k = 0; !mods[n]; k++) try { mods[n] = await MODULES[n](k); } catch (e) { log(`load ${n}, try ${k + 1}: ${e.message}`); if (k < 3) { await new Promise(r => setTimeout(r, [300, 900, 2200][k])); continue; } if (parts.includes(n)) { errors.push(`load ${n}: ${e.message}`); missing.push(n); } break; }
  if (!mods.airframe) { jet.userData = { ctx, errors, missing }; return jet; }
  const body = await step('fuselage loft', () => mods.airframe.makeBody(ctx));
  ctx.shared.rawBody = body && body.clone(); // uncut skin, for conforming markings and lights
  for (const n of names) if (mods[n]?.cut && body) await step(`${n} openings`, () => mods[n].cut(body, ctx));
  for (const n of names) {
    if (!mods[n]?.build || (n === 'airframe' && !parts.includes(n))) continue;
    const g = await step(`${n} parts`, () => mods[n].build(ctx, body)); if (g) { g.name ||= n; jet.add(g); }
  }
  jet.userData = { joints: ctx.joints, errors, missing, modules: mods, shared: ctx.shared };
  return jet;
}

// Joints: ctx.joints[name] = { label, set(t) } with t in 0..1 (or -1..1 when signed:true).
export function setJoint(jet, name, t) { const j = jet.userData.joints[name]; if (j) j.set(t); }
