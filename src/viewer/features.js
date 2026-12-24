// Extra features live in src/viewer/features/<name>.js, one file each, and are loaded after the first picture so they never delay it.
// Each file exports  async function create(v)  and returns (all fields optional except id):
//   { id, title, hint,            // names for the interface
//     start(), stop(), active,    // a feature that is switched on and off; stop() must leave the aircraft, camera and scene as it found them
//     update(dt, time) -> bool,   // every frame; true while it moves something (keeps the page drawing), false when at rest
//     env(environment),           // called whenever the surroundings change
//     key(event, down) -> bool,   // true = handled
//     controls: [{ type: 'range'|'button'|'toggle'|'choice', label, min, max, step, get(), set(v), options, run() }] } // drawn by ui.js in the feature's own strip
// v is the viewer: THREE, renderer, scene, camera, jet, controls, app, state, picker, post, burner, beacons, sound, ref, groundY, q, log, ui, env,
//   put(joint, t) now, move(joint, t, ms) eased, pos (joint values), touch() = draw again, shadows() = shadows changed, extras (all loaded features).
export const FEATURES = ['flight', 'vapour', 'photo', 'tour', 'touch'];
export async function loadFeatures(v, extras, log, only = null) {
  for (const n of only ? only.split(',') : FEATURES) for (let k = 0; ; k++) {
    try { const x = await (await import(`./features/${n}.js${k ? `?r=${k}` : ''}`)).create(v); if (x) { extras.push(x); x.env?.(v.env); } break; }
    catch (e) { if (k < 2 && /fetch|import/i.test(e.message)) { await new Promise(r => setTimeout(r, 400 * (k + 1))); continue; } log(`feature ${n} left out: ${e.message}`); break; }
  }
  log('features:', extras.map(x => x.id).join(' ') || 'none'); v.ui?.features?.(extras); v.ui?.refresh?.();
}
