// "Fly the controls": stick, rudder and throttle move every control surface together, the way the aircraft's flight computer does it.
// The jet itself never turns (shadows, baked shading and picking depend on its place): the surroundings turn about it instead, through
// env.setAttitude(q). Attitude q takes aircraft axes (X nose, Y up, Z right wing) to the world; body rates: +x roll right, -y yaw right, +z nose up.
//
// What the other files see, as v.flow (vapour.js is driven by it):
//   on, att (quaternion), rate (body rates, rad/s), alpha, beta (rad), load 0..1.2, speed 0..1, roll (rad/s), cone 0..1, throttle 0..1, moist (switch)
// Test pictures (only with ?flightpose): seq=altitude/hero/fly-turn-26:1 plays "turn" for 2.6 s and holds it there.
const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sst = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const S5 = x => { const u = clamp(x, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };                       // eased 0..1
const RAMP = (t, T, e) => { t = clamp(t, 0, T); const A = x => x <= 0 ? 0 : x >= e ? x - e / 2 : x * x / (2 * e); return (A(t) - A(t - T + e)) / (T - e); }; // 0..1 at an even rate with soft ends
const LIM = { p: 2.5, q: .62, r: .30 }, W = { p: 9, q: 5.5, r: 4.5 }, Z = .85, CRUISE = .6, FIRE = .92;
const CSS = `#fly{position:absolute;right:16px;bottom:16px;display:grid;grid-template-columns:46px 104px;padding:7px 10px 5px 2px;touch-action:none}
#fly .thr{position:relative;height:144px}#fly .n{position:absolute;left:0;right:0;font-size:11px;line-height:14px;pointer-events:none}#fly .thr .n{top:-1px;bottom:auto}#fly .pad .n{left:5px;right:auto;top:2px}#fly .yaw .n{top:26px}#fly .thr input{position:absolute;left:50%;top:50%;width:104px;margin:-31px 0 0 -52px;transform:rotate(-90deg);touch-action:none}#fly span{font-size:12.5px;line-height:18px;color:var(--dim);text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}#fly .thr span{position:absolute;left:0;right:0;bottom:0}#fly .cap{grid-column:1/3;display:flex;justify-content:space-between;padding:0 0 0 9px;gap:8px}
#fly .pad{position:relative;height:104px;cursor:grab;touch-action:none;background:linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 50% 50%/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 50% 50%/100% 1px no-repeat,rgba(255,255,255,.045)}
#fly .pad i{position:absolute;left:50%;top:50%;width:30px;height:30px;margin:-15px;background:var(--ink);clip-path:polygon(7px 0,100% 0,100% calc(100% - 7px),calc(100% - 7px) 100%,0 100%,0 7px);pointer-events:none}#fly .pad.held{cursor:grabbing}#fly .pad.held i,#fly .yaw.held i{background:var(--on)}
#fly .yaw{position:relative;height:26px;margin-bottom:14px;cursor:ew-resize;touch-action:none}#fly .yaw::before{content:"";position:absolute;left:0;right:0;top:14px;height:2px;background:rgba(255,255,255,.3)}#fly .yaw::after{content:"";position:absolute;left:0;right:0;top:0;bottom:-16px}#fly .yaw i{position:absolute;left:50%;top:6px;width:14px;height:18px;margin-left:-7px;background:var(--ink);clip-path:polygon(4px 0,100% 0,calc(100% - 4px) 100%,0 100%);pointer-events:none}
@media (min-width:641px) and (max-width:1250px){#strip[data-id=flight]{max-width:calc(100% - 392px);flex-wrap:wrap}}
@media (max-width:640px){#fly{right:8px;bottom:62px}.sheet #fly{display:none}#strip[data-id=flight]{top:98px;bottom:auto;max-height:none}}`;

export async function create(v) {
  const { THREE, app, pos } = v, Q = () => new THREE.Quaternion(), V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ONE = Q(), X = V3(1, 0, 0), Y = V3(0, 1, 0), ZZ = V3(0, 0, 1);
  const TOUCH = matchMedia('(pointer: coarse)').matches, GENTLE = !!v.reduced; // reduced motion: small, slow changes of attitude, and the scenery neither rolls over nor streams past
  // ---- state
  const flow = v.flow = { on: false, moving: false, att: Q(), rate: V3(), alpha: 0, beta: 0, load: 0, speed: CRUISE, roll: 0, cone: 0, throttle: CRUISE, moist: true };
  const q = flow.att, w = { p: 0, q: 0, r: 0 }, a = { p: 0, q: 0, r: 0 }, cmd = { p: 0, q: 0, r: 0 }, stick = { x: 0, y: 0, z: 0 }, want = { x: 0, y: 0, z: 0 }, keys = new Set(), J = {}, NAMES = ['stabL', 'stabR', 'aileronL', 'aileronR', 'flaperonL', 'flaperonR', 'rudderL', 'rudderR', 'leFlap', 'nozzlePitch', 'nozzleOpen'];
  let phase = 'off' /* off, on, end */, mode = 'level' /* hands, level, play */, level = Q(), lastHead = 0, idleT = 0, show = null, showT = 0, next = null, cone = 0, alphaTo = 0, saved = null, throttle = CRUISE, endT = 0, endFrom = Q(), endDur = 1, resting = false, busy = false, box = null, frozen = false, hudAt = 0, sent = {};
  // ---- attitude helpers. heading and roll positive to the right, pitch positive nose up
  const pose = (h, p, r, out = Q()) => out.setFromAxisAngle(Y, -h).multiply(qa.setFromAxisAngle(ZZ, p)).multiply(qa.setFromAxisAngle(X, r)), qa = Q(), qb = Q(), qc = Q(), f = V3(), u = V3(), s = V3(), t3 = V3();
  function angles() { f.copy(X).applyQuaternion(q); u.copy(Y).applyQuaternion(q); s.copy(ZZ).applyQuaternion(q); const pitch = Math.asin(clamp(f.y, -1, 1)); if (Math.abs(f.y) < .95) lastHead = Math.atan2(f.z, f.x) + (u.y < -.2 && Math.abs(f.y) > .5 ? Math.PI : 0); return { pitch, roll: Math.atan2(-s.y, u.y), heading: Math.atan2(f.z, f.x) }; }
  const logq = (d, out) => { if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const n = Math.hypot(d.x, d.y, d.z), k = n < 1e-6 ? 2 : 2 * Math.atan2(n, d.w) / n; return out.set(d.x * k, d.y * k, d.z * k); };
  // Slower flight needs a larger angle of attack for the same lift, so the nose rides a little higher
  const lift1 = V => (2.4 + 8.5 * (1 - clamp(V, 0, 1)) ** 2) * D;
  let side = 1; const pickSide = () => { side = v.camera.position.z > 0 ? -1 : 1; }; // the turn goes away from the camera, which then looks past the aircraft at the clouds instead of into an empty sky
  // ---- manoeuvres: attitude over time from level flight on heading h; the same control law as the stick then finds the surface positions
  const SHOWS = GENTLE ? {
    turn: { label: 'Slow bank', T: 14, thr: () => CRUISE, at: (t, h, o) => pose(h, 0, 25 * D * side * (S5(t / 5) - S5((t - 8.5) / 5)), o) },
    alpha: { label: 'Slow nose-up', T: 14, thr: () => CRUISE, slow: t => .5 * (sst(0, 5, t) - sst(8.5, 13.5, t)), alpha: t => 16 * D * (S5(t / 5) - S5((t - 8.5) / 5)), at: (t, h, o) => pose(h, 13 * D * (S5(t / 5) - S5((t - 8.5) / 5)), 0, o) },
    pass: { label: 'Fast pass', T: 10, thr: t => t < 6.4 ? 1 : .6, cone: t => sst(2.0, 4.6, t) * (1 - sst(5.8, 8.4, t)), at: (t, h, o) => pose(h, 0, 0, o) },
  } : {
    roll: { label: 'Aileron roll', T: 4.4, thr: () => .8, at: (t, h, o) => pose(h, 9 * D * (S5(t / 1.1) - S5((t - 1.9) / 2.2)), 2 * Math.PI * RAMP(t - .7, 2.7, .7), o) },
    turn: { label: 'Hard turn', T: 8.2, thr: t => t < 6.6 ? 1 : .7, at: (t, h, o) => { const b = 79 * D * (S5(t / 1.3) - S5((t - 6.3) / 1.6)); return pose(h + 2.75 * side * RAMP(t - .75, 6.6, 1.5), 3 * D * Math.sin(Math.PI * clamp(t / 8.2, 0, 1)), b * side, o); } },
    loop: { label: 'Loop', T: 10.6, thr: t => t < 6.6 ? 1 : .55, at: (t, h, o) => { pose(h, 0, 0, o); return o.multiply(qa.setFromAxisAngle(ZZ, 2 * Math.PI * RAMP(t - .4, 9.8, 1.6))); } },
    alpha: { label: 'High angle of attack', T: 11.5, thr: t => t < 3 ? .12 : t < 8.6 ? .8 : .7, slow: t => sst(.6, 3, t) - sst(8.4, 11.3, t), alpha: t => 56 * D * (S5((t - 1.6) / 2.8) - S5((t - 7.6) / 2.6)), at: (t, h, o) => { const k = S5((t - 1.6) / 2.8) - S5((t - 7.6) / 2.6); return pose(h, 58 * D * k, k * 5 * D * Math.sin(t * 1.9), o); } },
    pass: { label: 'Fast pass', T: 8.4, thr: t => t < 5.6 ? 1 : .6, cone: t => sst(2.0, 3.6, t) * (1 - sst(5.0, 6.6, t)), at: (t, h, o) => pose(h, 0, 0, o) },
  };
  // ---- one small step of the aircraft. Rates follow the command as a second-order system; the surfaces move first and lead the aircraft
  function step(h) {
    for (const k of ['x', 'y', 'z']) stick[k] += (want[k] - stick[k]) * (1 - Math.exp(-h * (keys.size ? 7 : 16)));
    const using = Math.abs(want.x) + Math.abs(want.y) + Math.abs(want.z) > 0, soft = x => x * (.45 + .55 * Math.abs(x)); let slow = 0, forced = null; cone = 0; const V = flow.speed;
    const lim = (x, m) => m * Math.tanh(x / m), hold = (p, q1, r) => { logq(qa.copy(q).conjugate().multiply(qb), t3); cmd.p = lim(1.9 * t3.x, p); cmd.r = -lim(1.9 * t3.y, r); cmd.q = lim(1.9 * t3.z, q1); };
    if (mode === 'hands' && GENTLE) { // the stick sets the attitude itself, at most 28 degrees of bank; let go and it returns to level
      pose(level.h + 8 * D * stick.z, lift1(V) - lift1(CRUISE) + 13 * D * stick.y, 28 * D * stick.x, qb); hold(.45, .2, .12); idleT = using ? 0 : idleT + h; if (idleT > 1.8) mode = 'level';
    } else if (mode === 'hands') {
      cmd.p = soft(stick.x) * LIM.p * (.45 + .55 * V); cmd.q = soft(stick.y) * LIM.q; cmd.r = soft(stick.z) * LIM.r;
      idleT = using ? 0 : idleT + h; if (idleT > 1.8) goLevel();
      // banked and pulling, the flight path bends sideways: heading drifts towards the low wing
      const A = angles(), drift = .10 * Math.sin(A.roll) * Math.cos(A.pitch) * sst(0, .5, 1 - Math.abs(f.y)); t3.set(0, -drift, 0).applyQuaternion(qa.copy(q).conjugate()); cmd.p += t3.x; cmd.r -= t3.y; cmd.q += t3.z;
    } else {
      const M = mode === 'play' ? show : null; let ff = null;
      if (M) { showT += h; M.at(showT, show0, qb); M.at(showT + .22, show0, qc); const d = qa.copy(q).conjugate().multiply(qb); logq(d, t3); const e = t3.clone(); M.at(showT + .24, show0, qb); logq(qc.conjugate().multiply(qb), t3); ff = t3.clone().multiplyScalar(1 / .02); want.x = want.y = want.z = 0;
        cmd.p = ff.x + 2.6 * e.x; cmd.r = -(ff.y + 2.6 * e.y); cmd.q = ff.z + 2.6 * e.z; setThrottle(M.thr(showT), false); slow = M.slow?.(showT) || 0; forced = M.alpha ? M.alpha(showT) : null; cone = M.cone?.(showT) || 0; if (showT >= M.T) { goLevel(); throttle = CRUISE; } }
      else { pose(level.h, Math.min(8 * D, lift1(V) - lift1(CRUISE)), 0, qb); GENTLE ? hold(.35, .15, .12) : hold(1.25, .5, .3);
        if (next && t3.length() < 2.5 * D && Math.hypot(w.p, w.q, w.r) < .06) { show = SHOWS[next]; next = null; showT = 0; mode = 'play'; pickSide(); show0 = level.h; } }
    }
    for (const k of ['p', 'q', 'r']) { a[k] += (W[k] * W[k] * (cmd[k] - w[k]) - 2 * Z * W[k] * a[k]) * h; w[k] += a[k] * h; }
    const n = Math.hypot(w.p, w.r, w.q) * h; if (n > 1e-9) q.multiply(qa.setFromAxisAngle(t3.set(w.p, -w.r, w.q).multiplyScalar(h / n), n)).normalize();
    flow.rate.set(w.p, -w.r, w.q); flow.roll = w.p;
    // air: speed follows the throttle, angle of attack follows the pull
    flow.throttle += (throttle - flow.throttle) * (1 - Math.exp(-h * 7)); const Vto = clamp(.12 + .88 * flow.throttle, 0, 1) * (1 - .72 * slow); flow.speed += (Vto - flow.speed) * (1 - Math.exp(-h * (slow ? 1.5 : .75))); if (Math.abs(Vto - flow.speed) < .003) flow.speed = Vto;
    const al = forced !== null ? Math.max(lift1(V), forced) : clamp(lift1(V) + w.q / LIM.q * 19 * D * (1.35 - .6 * V), -10 * D, 34 * D); alphaTo = al; flow.alpha += (al - flow.alpha) * (1 - Math.exp(-h * 5)); flow.beta += (-w.r / LIM.r * 5 * D - flow.beta) * (1 - Math.exp(-h * 4)); flow.load = clamp(Math.sin(flow.alpha - lift1(V)) * 3.6 * (.12 + V * V * 1.25), 0, 1.2); flow.cone = cone;
    // control law: a share of the demand, a kick while the aircraft lags behind it (and back when it has to stop), and trim for the angle of attack
    const law = (k, c, lag) => clamp(c * cmd[k] / LIM[k] + lag * (cmd[k] - w[k]) / LIM[k], -1, 1), P = law('p', .55, .6), K = clamp(law('q', .25, .55) + .70 * Math.sin(flow.alpha - lift1(V)), -1, 1), R = clamp(law('r', .75, .4) + .10 * P, -1, 1), droop = sst(5 * D, 24 * D, flow.alpha), slowK = 1 - sst(.38, .85, V);
    const tail = -K, B = v.burner?.level || 0;                                                                   // stabilator +1 = trailing edge down
    aim('stabL', tail + .30 * P); aim('stabR', tail - .30 * P); aim('aileronL', P + .12 * droop); aim('aileronR', -P + .12 * droop); aim('flaperonL', .72 * P + .22 * droop); aim('flaperonR', -.72 * P + .22 * droop);
    aim('rudderL', -R); aim('rudderR', -R); /* +1 = trailing edge to the left */ aim('leFlap', droop); aim('nozzlePitch', K * (.22 + 1.2 * slowK)); aim('nozzleOpen', .24 + .16 * flow.throttle + .60 * B);
    for (const k of NAMES) J[k] += clamp((J[k + '>'] - J[k]) * (k === 'nozzleOpen' ? 3.2 : 15), -6, 6) * h;
  }
  const aim = (k, x) => { J[k + '>'] = clamp(x, k === 'nozzleOpen' || k === 'leFlap' ? 0 : -1, 1); };
  let show0 = 0; level.h = 0;
  function goLevel() { angles(); mode = 'level'; show = null; level.h = lastHead; idleT = 0; }
  function hands() { next = null; if (mode !== 'hands') { if (GENTLE && mode === 'play') goLevel(); mode = 'hands'; if (show) { show = null; } } idleT = 0; resting = false; }
  function play(id) { if (phase !== 'on') { app.feature ? app.feature('flight', true) : start(); starting?.then(() => { if (phase === 'on') play(id); }); return; } want.x = want.y = want.z = 0; keys.clear(); goLevel(); next = SHOWS[id] ? id : 'turn'; resting = false; }
  function setThrottle(x, mine = true) { throttle = clamp(x, 0, 1); if (mine) { if (mode === 'play') goLevel(); resting = false; } }
  // ---- the picture: joints, surroundings, burner, numbers
  function apply(force = false) {
    for (const k of NAMES) { const x = clamp(J[k], k === 'nozzleOpen' || k === 'leFlap' ? 0 : -1, 1); if (force || Math.abs(x - (pos[k] ?? 9)) > .0012) v.put(k, x); }
    const e = v.env; if (e?.name === 'altitude' || !e) { if (force || !sent.q || sent.q.angleTo(q) > 2e-5) { e?.setAttitude?.(q); (sent.q ||= Q()).copy(q); } const S = flow.speed, k = GENTLE ? 0 : S < CRUISE ? .3 + .7 * (S / CRUISE) : 1 + 5 * ((S - CRUISE) / (1 - CRUISE)) ** 1.4; if (force || Math.abs(k - (sent.k ?? -1)) > .004) { e?.setSpeed?.(k); sent.k = k; } }
    const hot = flow.throttle > FIRE; if (hot || sent.hot) { v.burner.target = hot ? .55 + .45 * (flow.throttle - FIRE) / (1 - FIRE) : 0; if (hot !== sent.hot) { sent.hot = hot; v.state.burner = hot; v.ui?.refresh?.(); } }
  }
  function numbers(now, force) {
    const A = angles(); v.mats?.set?.setHud?.({ on: phase === 'on', pitch: A.pitch, roll: A.roll, heading: A.heading, throttle: flow.throttle }); /* every frame: the horizon must not trail in a fast roll */ if (!force && now - hudAt < 70) return; hudAt = now; if (!box) return;
    const deg = x => Math.round(Math.abs(x) / D), r = deg(A.roll), p = deg(A.pitch), by = mode === 'hands' ? stick : { x: clamp(cmd.p / LIM.p, -1, 1), y: clamp(cmd.q / LIM.q, -1, 1), z: clamp(cmd.r / LIM.r, -1, 1) }, k = (box.pad.clientWidth - 30) / 2, m = Math.max(1, Math.hypot(by.x, by.y));
    box.knob.style.transform = `translate(${(by.x / m * k).toFixed(1)}px,${(by.y / m * k).toFixed(1)}px)`; box.tick.style.transform = `translateX(${(by.z * (k + 10)).toFixed(1)}px)`;
    const text = `${r ? `Bank ${r}° ${A.roll > 0 ? 'right' : 'left'}` : 'Wings level'}`, text2 = p ? `Nose ${p}° ${A.pitch > 0 ? 'up' : 'down'}` : 'Nose level', T = Math.round(flow.throttle * 100); if (box.a.textContent !== text) box.a.textContent = text; if (box.b.textContent !== text2) box.b.textContent = text2; if (box.t.textContent !== T + ' %') box.t.textContent = T + ' %'; if (document.activeElement !== box.range || mode === 'play' || Math.abs(box.range.value - throttle) > .3) box.range.value = throttle;
  }
  // The glass of the head-up display has a shader of its own while flying. app.js makes it behind the veil when the surroundings change; when the page is at
  // altitude already there is no veil, so its panes are left out for the moment the driver needs, instead of holding up the picture.
  async function glass() {
    const set = v.mats?.set, R = v.renderer, panes = []; if (!set?.setHud || R.info.programs.some(p => /F22_HUD/.test(p.cacheKey))) return; v.scene.traverse(o => { if (o.isMesh && o.material?.name === 'hudGlass') panes.push([o, o.layers.mask]); }); // by layer: app.js sets 'visible' of every part itself
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), old = R.getRenderTarget(); set.setHud({ on: true, throttle: flow.throttle });
    try { R.setRenderTarget(rt); for (const [o] of panes) { R.compile(o, v.camera, v.scene); o.layers.mask = 0; } R.setRenderTarget(old); for (const end = performance.now() + 1500; performance.now() < end && R.info.programs.some(p => !p.isReady());) await new Promise(r => setTimeout(r, 10)); } catch (e) { v.log('head-up display:', e.message); } finally { for (const [o, mask] of panes) o.layers.mask = mask; rt.dispose(); v.touch(); }
  }
  function calm() { // everything has arrived: set the exact values and let the page rest
    if (mode !== 'level' || next || keys.size || want.x || want.y || want.z) return false; if (Math.hypot(w.p, w.q, w.r) > .0015 || Math.hypot(a.p, a.q, a.r) > .01) return false; pose(level.h, Math.min(8 * D, lift1(flow.speed) - lift1(CRUISE)), 0, qb);
    if (q.angleTo(qb) > .0012 || Math.abs(throttle - flow.throttle) > .002 || Math.abs(flow.speed - (.12 + .88 * throttle)) > .004 || Math.abs(alphaTo - flow.alpha) > .001) return false; for (const k of NAMES) if (Math.abs(J[k] - J[k + '>']) > .004) return false; if (v.burner.level !== v.burner.target) return false;
    q.copy(qb); for (const k of ['p', 'q', 'r']) w[k] = a[k] = cmd[k] = 0; stick.x = stick.y = stick.z = 0; flow.rate.set(0, 0, 0); flow.roll = flow.cone = flow.load = 0; flow.beta = 0; flow.throttle = throttle; flow.speed = .12 + .88 * throttle; for (const k of NAMES) J[k] = J[k + '>']; return true;
  }
  function run(dt) { for (let n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; n > 0; n--) step(h); }

  // ---- input
  const MAP = { KeyW: ['y', -1], KeyS: ['y', 1], KeyA: ['x', -1], KeyD: ['x', 1], KeyZ: ['z', -1], KeyX: ['z', 1] }, LET = { w: 'KeyW', s: 'KeyS', a: 'KeyA', d: 'KeyD', z: 'KeyZ', x: 'KeyX', c: 'KeyC', Shift: 'ShiftLeft' };
  const codeOf = e => { const c = (e.code || '').replace('ShiftRight', 'ShiftLeft') || LET[e.key?.length === 1 ? e.key.toLowerCase() : e.key]; return MAP[c] || c === 'ShiftLeft' || c === 'KeyC' ? c : null; };
  function sum() { for (const k of ['x', 'y', 'z']) want[k] = 0; for (const c of keys) if (MAP[c]) want[MAP[c][0]] += MAP[c][1]; }
  function press(e, down) { if (phase !== 'on' || (down && (e.ctrlKey || e.metaKey || e.altKey))) return false; const c = codeOf(e); if (!c) return false; if (down === keys.has(c)) return true; down ? keys.add(c) : keys.delete(c); if (MAP[c]) { if (down) hands(); sum(); } else resting = false; return true; }
  const onKey = e => { if (e.target?.matches?.('input:not([type=range]), textarea')) return; const down = e.type === 'keydown'; if (press(e, down) && down) { e.preventDefault(); e.stopImmediatePropagation(); } }, drop = () => { if (keys.size) { keys.clear(); sum(); } };
  function drag(el, move, end) { let id = null; const go = e => { const r = el.getBoundingClientRect(); move((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1); }, up = e => { if (e.pointerId !== id) return; id = null; el.classList.remove('held'); end(); }; el.addEventListener('pointerdown', e => { if (id !== null || e.button > 0) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* synthetic event */ } el.classList.add('held'); e.preventDefault(); e.stopPropagation(); keys.clear(); hands(); go(e); }); el.addEventListener('pointermove', e => { if (e.pointerId === id) { idleT = 0; resting = false; go(e); } }); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up); }
  function draw() {
    if (box || app.noUI) return; const E = (t, c, p) => { const e = document.createElement(t); if (c) e.className = c; p?.append(e); return e; }, st = E('style'); st.textContent = CSS; document.head.append(st);
    const el = E('div', 'ui plate'); el.id = 'fly'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Flight controls'); const thr = E('div', 'thr', el), range = E('input', '', thr); Object.assign(range, { type: 'range', min: 0, max: 1, step: .01, value: throttle, title: TOUCH ? '' : 'Throttle (Shift and C). The burner lights at the top.' }); range.setAttribute('aria-label', 'Throttle'); const t = E('span', '', thr), name = (p, text) => { const e = E('span', 'n', p); e.textContent = text; e.setAttribute('aria-hidden', 'true'); }; name(thr, 'Throttle');
    const col = E('div', '', el), pad = E('div', 'pad', col), knob = E('i', '', pad); if (!TOUCH) pad.title = 'Stick (W A S D). Down pulls the nose up.'; pad.setAttribute('role', 'img'); pad.setAttribute('aria-label', TOUCH ? 'Control stick. Drag it.' : 'Control stick. Drag it, or use the keys W, A, S and D.'); const yaw = E('div', 'yaw', col), tick = E('i', '', yaw); if (!TOUCH) yaw.title = 'Rudder (Z and X)'; name(pad, 'Stick'); name(yaw, 'Rudder'); const cap = E('div', 'cap', el), A = E('span', '', cap), B = E('span', '', cap);
    range.addEventListener('input', () => setThrottle(+range.value)); drag(pad, (x, y) => { const k = pad.clientWidth / (pad.clientWidth - 30), m = Math.max(1, Math.hypot(x, y) * k); want.x = x * k / m; want.y = y * k / m; }, () => { want.x = want.y = 0; }); drag(yaw, x => { want.z = clamp(x * 1.1, -1, 1); }, () => { want.z = 0; }); document.querySelector('#stage').append(el); box = { el, st, pad, knob, tick, range, t, a: A, b: B };
  }
  const listen = on => { const g = (on ? window.addEventListener : window.removeEventListener).bind(window); g('keydown', onKey, true); g('keyup', onKey, true); g('blur', drop); };

  // ---- on and off
  const KEEP = ['canopy', 'bays', 'explode', 'surfaces'];
  let starting = null; const start = () => (starting = begin());
  async function begin() {
    if (phase === 'on' || busy) return; if (phase === 'off') { const s = v.state; saved = { env: s.env, gear: !!s.gear, burner: !!s.burner, vector: s.vector, set: Object.fromEntries(KEEP.map(k => [k, !!s[k]])), pos: Object.fromEntries(NAMES.map(k => [k, pos[k] ?? 0])) }; if (saved.set.surfaces) for (const k of NAMES) saved.pos[k] = k === 'nozzleOpen' ? pos[k] : 0; q.identity(); reset(); }
    busy = true; phase = 'on'; for (const k of KEEP) if (v.state[k]) app.set(k, false); draw(); listen(true); flow.on = true;
    try { if (v.state.env !== 'altitude') { let open; const veil = new Promise(r => { open = r; }); if (flow.moist) v.extras?.find(x => x.id === 'vapour')?.start?.(veil); /* its shaders are made behind the veil too */ try { await app.setEnv('altitude'); } finally { open(); } for (const p of v.renderer.info.programs) if (/F22_HUD/.test(p.cacheKey) || /^vapour/.test(p.name)) p.getUniforms(); /* the first use can still hold the page up: now, in the last moment before the veil opens */ } else if (!frozen) glass(); } finally { busy = false; } if (phase !== 'on') return; if (v.state.gear) app.set('gear', false); if (v.state.burner) { v.state.burner = false; v.burner.target = 0; } for (const k of NAMES) J[k] = pos[k] ?? 0; sent = {}; resting = false; apply(true);
    if (flow.moist) v.extras?.find(x => x.id === 'vapour')?.start?.(); v.ui?.refresh?.(); v.touch();
  }
  function reset() { for (const k of ['p', 'q', 'r']) w[k] = a[k] = cmd[k] = 0; for (const k of ['x', 'y', 'z']) stick[k] = want[k] = 0; keys.clear(); Object.assign(flow, { alpha: lift1(CRUISE), beta: 0, load: 0, roll: 0, cone: 0, speed: .12 + .88 * CRUISE, throttle: CRUISE }); throttle = CRUISE; flow.rate.set(0, 0, 0); mode = 'level'; show = next = null; level.h = lastHead = 0; for (const k of NAMES) J[k] = J[k + '>'] = pos[k] ?? 0; }
  function stop() { // eases back first, then puts the surroundings and the switches back
    if (phase !== 'on') return; phase = 'end'; listen(false); keys.clear(); show = next = null; box?.el.remove(); box?.st.remove(); box = null; endT = 0; endFrom.copy(q); endDur = saved.env === 'altitude' ? (GENTLE ? 1.4 + q.angleTo(ONE) * 2.5 : 1.1 + q.angleTo(ONE) * .45) : .8; v.extras?.find(x => x.id === 'vapour')?.stop?.(); v.mats?.set?.setHud?.({ on: false, pitch: 0, roll: 0, heading: 0, throttle: 0 }); if (v.state.env !== 'altitude' || frozen) finish(); v.ui?.refresh?.(); v.touch();
  }
  function finish() {
    phase = 'off'; q.identity(); reset(); Object.assign(flow, { on: false, load: 0, alpha: 0 }); const e = v.env, here = v.state.env === 'altitude', o = saved; saved = null; e?.setAttitude?.(ONE); e?.setSpeed?.(1); for (const k of NAMES) v.put(k, o.pos[k]); sent = {};
    const back = instant => { if (o.gear !== !!v.state.gear) app.set('gear', o.gear, instant); if (o.burner !== !!v.state.burner || v.burner.target !== +o.burner) app.set('burner', o.burner, instant); if (o.vector) app.set('vector', o.vector, true); for (const k of KEEP) if (o.set[k] && !v.state[k]) app.set(k, true); v.ui?.refresh?.(); v.touch(); };
    if (here && o.env !== 'altitude') { busy = true; app.setEnv(o.env).then(() => back(true)).finally(() => { busy = false; }); } else if (here) back(false); else { for (const k of KEEP) if (o.set[k] && !v.state[k]) app.set(k, true); v.touch(); } // left by choosing other surroundings: their own gear and burner settings stand
  }
  const feature = {
    id: 'flight', title: 'Fly the controls', hint: TOUCH ? 'Drag the stick and the rudder, slide the throttle, or pick a manoeuvre' : 'Stick W A S D, rudder Z X, throttle Shift and C, Escape leaves', get active() { return phase === 'on'; }, start, stop,
    update(dt) {
      if (phase === 'off' || frozen || busy) return false;
      if (phase === 'end') { endT += dt; const k = S5(endT / endDur); q.slerpQuaternions(endFrom, ONE, k); for (const n of NAMES) J[n] += (saved.pos[n] - J[n]) * Math.min(1, dt * 7); throttle = CRUISE; flow.throttle += (CRUISE - flow.throttle) * Math.min(1, dt * 6); flow.speed += (.12 + .88 * CRUISE - flow.speed) * Math.min(1, dt * 4); flow.load *= Math.exp(-dt * 5); flow.cone *= Math.exp(-dt * 5); flow.rate.multiplyScalar(Math.exp(-dt * 6)); flow.roll = flow.rate.x; apply(); if (endT >= endDur) finish(); return true; }
      if (keys.has('ShiftLeft')) setThrottle(throttle + dt * .55); if (keys.has('KeyC')) setThrottle(throttle - dt * .55);
      if (resting) return flow.moving = false; flow.moving = true; run(Math.min(dt, .1)); if (calm()) { resting = true; flow.moving = false; apply(true); numbers(performance.now(), true); v.touch(); return false; } apply(); numbers(performance.now()); return true;
    },
    env(e) { if (phase === 'off' || busy || !e) return; if (e.name !== 'altitude') { if (phase === 'on') stop(); else finish(); return; } e.setAttitude?.(q); if (sent.k !== undefined) e.setSpeed?.(sent.k); },
    key: (e, down) => press(e, down),
    controls: [...Object.entries(SHOWS).map(([id, s]) => ({ type: 'button', label: s.label, run: () => play(id) })), { type: 'toggle', label: 'Vapour', get: () => flow.moist, set: x => { flow.moist = !!x; const f = v.extras?.find(o => o.id === 'vapour'); if (phase === 'on') { flow.moist ? f?.start?.() : f?.stop?.(); v.touch(); } } }],
  };
  flow.play = play;
  // ---- test switches: fixed states without a running clock, and a table of what each joint does to its trailing edge
  if (v.q.has('flightpose')) {
    const HOLD = { pull: [0, 1, 0], push: [0, -1, 0], right: [1, 0, 0], left: [-1, 0, 0], yawright: [0, 0, 1], level: [0, 0, 0] };
    flow.pose = (name, T, each) => { frozen = true; if (phase === 'off') { saved ||= { env: v.state.env, set: {}, pos: { ...pos } }; phase = 'on'; } q.identity(); reset(); flow.begin?.(); flow.on = true; if (HOLD[name]) { [want.x, want.y, want.z] = HOLD[name]; mode = name === 'level' ? 'level' : 'hands'; } else { show = SHOWS[name]; pickSide(); showT = 0; show0 = 0; mode = 'play'; } const h = 1 / 120, sum = {}; for (let t = 0; t < T; t += h) { step(h); each?.(h); for (const k of NAMES) sum[k] = [Math.min(sum[k]?.[0] ?? 9, J[k]), Math.max(sum[k]?.[1] ?? -9, J[k])]; } v.burner.target = 0; apply(true); v.burner.level = v.burner.target; flow.after?.(); const A = angles(); v.log(`fly ${name} ${T}s: pitch ${(A.pitch / D).toFixed(1)} roll ${(A.roll / D).toFixed(1)} heading ${(A.heading / D).toFixed(1)} alpha ${(flow.alpha / D).toFixed(1)} load ${flow.load.toFixed(2)} speed ${flow.speed.toFixed(2)} mode ${mode} | ${NAMES.map(k => `${k} ${J[k].toFixed(2)} [${sum[k].map(x => x.toFixed(2)).join('..')}]`).join(', ')}`); };
    const set = app.set; app.set = (n, x, i) => { const m = /^fly-([a-z]+)-(\d+)$/.exec(n); if (!m) return set(n, x, i); flow.pose(m[1], +m[2] / 10, flow.each); };
  }
  return feature;
}
