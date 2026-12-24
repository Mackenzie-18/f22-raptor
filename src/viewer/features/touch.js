// Hands on: the moving parts of the aircraft can be worked directly. Pointing at one shows a soft outline and says what it does; a click opens or
// shuts a door, a drag moves the part under the pointer along its own hinge. Fixed parts behave as always: a click names them, a drag turns the view.
// How a joint moves is not written down here: the joint is run through its travel once when it is taken hold of, and the path of the grabbed point is
// followed on the screen from then on. So this works for every joint the aircraft has, seen from any side.
import * as THREE from 'three';
import { packed } from '../environments.js';

const DOORS = { gear: 'gear', canopy: 'canopy', bayMain: 'bays', baySide: 'bays', gunDoor: null, refuelDoor: null }, STEPS = 40; // doors stay where they are put (open or shut); everything else eases back
const VERBS = { gear: ['raise it', 'lower it'], canopy: ['close it', 'open it'] };

export async function create(v) {
  const { model, controls, app, joints } = v, tip = document.querySelector('#tip'), jet = v.jet, home = n => joints[n]?.default ?? 0, coarse = () => matchMedia('(pointer: coarse)').matches; if (!model) return null;
  // Outline: the shape again, blown up by a few pixels and drawn from the inside, plus a faint tint over the part itself
  const size = { value: new THREE.Vector2(1, 1) }, rim = packed(new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uR: size, uC: { value: new THREE.Color(0xe0b45c) } }, vertexShader: 'uniform vec2 uR; void main(){ vec4 p = projectionMatrix*modelViewMatrix*vec4( position, 1. ); vec2 n = ( projectionMatrix*vec4( normalMatrix*normal, 0. ) ).xy*uR; p.xy += n/max( length( n ), 1e-5 )*2.4*2./uR*p.w; gl_Position = p; }', fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4( uC*1.15, .62 ); #include <colorspace_fragment>\n }'.replace('#include', '\n#include') }));
  const tint = packed(new THREE.MeshBasicMaterial({ color: 0xe0b45c, transparent: true, opacity: .06, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const shells = []; let node = null, at = null, seen = null, held = null, tipText = '', tipOff = 0;
  const outline = n => { if (n === node) return; node = n; for (const m of shells.splice(0)) m.removeFromParent(); if (n) for (const m of model.merged) { if (/decal/.test(m.userData.slot || '')) continue; let o = m.parent; while (o && o !== n && o !== jet) o = o.parent; if (o !== n) continue; for (const [mat, order] of [[tint, 38], [rim, 39]]) { if (mat === rim && m.material.transparent) continue; const s = new THREE.Mesh(m.geometry, mat); s.renderOrder = order; s.castShadow = s.receiveShadow = false; s.frustumCulled = m.frustumCulled; m.add(s); shells.push(s); } } v.touch(); };
  const taken = n => { const r = app.running?.(); return !!r && r.id === 'flight' && !(n in DOORS); }; // in flight the stick has the control surfaces
  // Which joint moves the thing under the pointer: the nearest moving ancestor decides
  const find = (x, y) => { if (v.state.explode) return null; const h = controls.cast(x, y); if (!h) return null; for (let o = h.mesh; o && o !== jet; o = o.parent) { const set = model.movers.get(o); if (!set?.size) continue; const names = [...set].filter(n => joints[n]), n = names.find(k => k === 'nozzlePitch') || names[0]; return n && !taken(n) ? { joint: n, node: o, mesh: h.mesh, point: h.point } : null; } return null; };
  const say = (text, x, y) => { if (text !== tipText) { tipText = text; if (text) tip.textContent = text; tip.classList.toggle('show', !!text); } if (text) { const w = tip.offsetWidth, r = controls.rect(); tip.style.transform = `translate(${Math.min(innerWidth - w - 8, Math.max(8, x - r.left + 16))}px, ${Math.max(8, y - r.top - 38)}px)`; } };
  const open = n => v.pos[n] > .5, name = f => joints[f.joint].label || f.joint;
  const words = f => { const n = f.joint, press = coarse() ? 'tap' : 'click'; if (n in DOORS) return `${name(f)}: ${press} to ${(VERBS[n] || ['close', 'open'])[open(n) ? 0 : 1]}, or drag`; return `${name(f)}: drag to move`; };
  const settle = n => { if (!(n in DOORS)) return; const k = DOORS[n]; if (k) v.state[k] = n === 'gear' || n === 'canopy' ? goal(n) > .5 : goal('bayMain') > .5 || goal('baySide') > .5; v.ui?.refresh(); }, goals = {}, goal = n => goals[n] ?? v.pos[n];
  const send = (n, t, ms) => { goals[n] = t; v.move(n, t, ms); settle(n); };
  const toggle = n => { const to = goal(n) > .5 ? 0 : 1; send(n, to); };

  const me = {
    id: 'touch', title: 'Hands on', hint: 'Drag flaps, click doors, work the aircraft directly', active: false, alongside: true, keys: [['Click a door', 'open or shut it'], ['Drag a flap', 'move it']],
    note: () => ({ text: coarse() ? 'Drag a flap, tap a door.' : 'Drag a flap or a nozzle, click a door.' }),
    start() { me.active = true; for (const k in goals) delete goals[k]; }, stop() { if (!me.active) return; me.active = false; held?.end({ cancel: true }); held = null; outline(null); say(''); seen = at = null; const c = controls.el; c.style.cursor = ''; for (const n of ['gunDoor', 'refuelDoor']) if (joints[n] && v.pos[n] !== home(n)) v.move(n, home(n)); },
    find, // for the tests
    clear() { if (node || tipText) { outline(null); say(''); controls.el.style.cursor = ''; } }, // before a picture is saved: no outline and no tip in it
    hover(x, y) { at = { x, y }; }, // looked up once per frame at most
    update() { if (!me.active) return false; if (app.running?.()?.freeze && !held) { me.clear(); at = null; return false; } /* photo mode: a click sets the focus there */ if (tipOff && performance.now() > tipOff) { tipOff = 0; if (!held) say(''); }
      if (held || !at || controls.pointers.size || controls.anim) { if ((controls.pointers.size || controls.anim) && !held && node) { outline(null); say(''); controls.el.style.cursor = ''; } at = null; return !!held; }
      const f = find(at.x, at.y); seen = f; v.renderer.getSize(size.value); outline(f?.node || null); say(f ? words(f) : '', at.x, at.y); controls.el.style.cursor = f ? (f.joint in DOORS ? 'pointer' : 'move') : ''; at = null; return false; },
    grab(x, y) { if (app.running?.()?.freeze) return null; const f = find(x, y); if (!f) return null; const n = f.joint, j = joints[n], door = n in DOORS, lo = j.signed ? -1 : 0, t0 = v.pos[n]; f.node.updateWorldMatrix(true, false); const local = f.point.clone().applyMatrix4(f.node.matrixWorld.clone().invert());
      if (v.state.surfaces && !door) app.set('surfaces', false); v.move(n, t0, 0); v.renderer.getSize(size.value); outline(f.node); say(words(f), x, y);
      // The path of the grabbed point over the whole travel, in metres
      const path = []; for (let i = 0; i <= STEPS; i++) { const t = lo + (1 - lo) * i / STEPS; j.set(t); f.node.updateWorldMatrix(true, false); path.push({ t, p: local.clone().applyMatrix4(f.node.matrixWorld), s: new THREE.Vector2() }); } j.set(t0); f.node.updateWorldMatrix(true, true);
      const r = controls.rect(), q = new THREE.Vector3(), project = () => { let l = 0; for (const [i, a] of path.entries()) { q.copy(a.p).project(v.camera); a.s.set(r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height); if (i) l += a.s.distanceTo(path[i - 1].s); } return l; };
      let t = t0, len = project(), far = false; const off = new THREE.Vector2(x, y), m = new THREE.Vector2(), at0 = (() => { const i = Math.round((t0 - lo) / (1 - lo) * STEPS); return path[i].s.clone(); })(); off.sub(at0); const flat = len < 46; // seen along its path a part has nowhere to go on the screen: then up and down on the screen moves it
      held = { joint: n, node: f.node,
        move(px, py) { far = true; if (flat) t = THREE.MathUtils.clamp(t0 + (y - py) / 190 * (1 - lo), lo, 1); else { if (app.running?.()?.id === 'flight') project(); m.set(px, py).sub(off); let best = 1e9, to = t; for (let i = 0; i < STEPS; i++) { const a = path[i], b = path[i + 1]; if (Math.abs((a.t + b.t) / 2 - t) > (1 - lo) * .3) continue; /* no jumps where the path crosses itself */ const dx = b.s.x - a.s.x, dy = b.s.y - a.s.y, l = dx * dx + dy * dy, k = l > 1e-6 ? THREE.MathUtils.clamp(((m.x - a.s.x) * dx + (m.y - a.s.y) * dy) / l, 0, 1) : 0, d = Math.hypot(a.s.x + dx * k - m.x, a.s.y + dy * k - m.y); if (d < best - 1e-6) { best = d; to = a.t + (b.t - a.t) * k; } } t = to; } goals[n] = undefined; v.put(n, t); say(door ? `${name(f)}: ${Math.round((t - lo) / (1 - lo) * 100)} % open` : name(f), px, py); },
        end({ cancel = false, tapped = false, x: ex, y: ey } = {}) { held = null; if (tapped || (!far && !cancel)) { if (door && tapped) toggle(n); else if (!door && tapped) controls.onPick(x, y); /* a click on a flap names it */ else if (door) send(n, t0 > .5 ? 1 : 0); } else if (door) send(n, cancel ? (t0 > .5 ? 1 : 0) : t > .5 ? 1 : 0, 900); else v.move(n, home(n), 650); if (coarse()) { outline(null); tipOff = performance.now() + 900; } else { say(''); at = ex === undefined ? null : { x: ex, y: ey }; } v.touch(); } };
      return held; },
    controls: [
      { type: 'toggle', id: 'gun', label: 'Gun door', get: () => goal('gunDoor') > .5, set: x => send('gunDoor', x ? 1 : 0) },
      { type: 'toggle', id: 'refuel', label: 'Refuelling doors', get: () => goal('refuelDoor') > .5, set: x => send('refuelDoor', x ? 1 : 0) },
      { type: 'button', id: 'back', label: 'Put all back', run: () => { const d = v.env?.spec?.defaults?.gear ?? 1; app.set('surfaces', false); app.set('gear', !!d); app.set('canopy', false); app.set('bays', false); app.set('vector', 0); for (const k in goals) delete goals[k]; for (const n of Object.keys(joints)) if (!['gear', 'canopy', 'bayMain', 'baySide', 'nozzlePitch', 'nozzleOpen'].includes(n)) v.move(n, home(n), 700); } },
    ].filter(c => (c.id === 'gun' ? joints.gunDoor : c.id === 'refuel' ? joints.refuelDoor : true)),
  };
  return me;
}
