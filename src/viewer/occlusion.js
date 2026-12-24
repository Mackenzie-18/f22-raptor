// Ambient occlusion baked on the GPU after the build: how much of the surrounding light reaches each vertex, and each point of the floor.
// It runs in slices between frames, after the aircraft is already on screen; `pause` waits for the next frame, `current` gives the joint
// positions to go back to, `busy` holds the work while the exploded view is open.
// The aircraft is rendered as a depth map from many directions; one full-screen pass per direction adds the visible ones up.
// Two poses are baked (everything shut / everything open) and each vertex keeps the brighter result, so closed bays do not end up black
// when they open. The floor keeps both, blended with the landing gear position.
import * as THREE from 'three';
import { fullscreen, GRAZE } from './environments.js';

const FLOOR = { x: -23, z: -11, w: 26, d: 22, nx: 156, nz: 132 };
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';

export async function bakeOcclusion({ renderer, jet, merged, loose, joints, groundY, directions = 80, size = 1024, isGlass = () => false, log = () => {}, pause = null, current = () => ({}), busy = () => false, slice = 6 }) {
  const t0 = performance.now(), nv = merged.reduce((s, m) => s + m.geometry.attributes.position.count, 0), nf = FLOOR.nx * FLOOR.nz, total = nv + nf, W = 1024, H = Math.ceil(total / W);
  const pos = new Float32Array(W * H * 4), nor = new Float32Array(W * H * 4), tex = d => { const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; return t; }, tp = tex(pos), tn = tex(nor);
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType), shot = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), acc = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const add = new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, uniforms: { tp: { value: tp }, tn: { value: tn }, td: { value: depth }, m: { value: new THREE.Matrix4() }, d: { value: new THREE.Vector3() }, k: { value: 1 } }, fragmentShader: `varying vec2 vUv; uniform highp sampler2D tp, tn, td; uniform mat4 m; uniform vec3 d; uniform float k;
    void main(){ vec3 n = texture2D( tn, vUv ).xyz; float w = max( dot( n, d ), 0. ); vec3 p = texture2D( tp, vUv ).xyz + n*.020 + d*.012; vec3 c = ( m*vec4( p, 1. ) ).xyz*.5+.5; float vis = step( c.z-.00035, texture2D( td, c.xy ).r ); gl_FragColor = vec4( vis*w*k, w*k, 0., 0. ); }` });
  const scene = new THREE.Scene(), parent = jet.parent, ms = () => performance.now(), C = new THREE.Vector3(-9.46, .8, 0), R = 11.8, cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 1 + 2 * R + 4), ov = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); scene.overrideMaterial = ov; let keep = null, tp0 = ms(); const rest = async (min = 9) => { if (pause && ms() - tp0 > min) { await pause(); tp0 = ms(); } };
  // The aircraft leaves the visible scene only within one slice, never across a frame
  const enter = pose => { keep = { t: renderer.getRenderTarget(), s: renderer.shadowMap.enabled, a: renderer.autoClear, c: renderer.getClearColor(new THREE.Color()), l: renderer.getClearAlpha(), v: [...merged, ...loose].map(o => [o, o.visible]) }; for (const [n, t] of Object.entries(pose)) joints[n]?.set(t); scene.add(jet); for (const [o] of keep.v) o.visible = !(isGlass(o) || o.isLine || o.isPoints || o.isSprite); renderer.shadowMap.enabled = false; renderer.setClearColor(0, 0); jet.updateMatrixWorld(true); };
  const leave = () => { const now = current(); for (const n of Object.keys(poses[0])) joints[n]?.set(now[n] ?? joints[n].default ?? 0); for (const [o, v] of keep.v) o.visible = v; if (parent) parent.add(jet); else scene.remove(jet); jet.updateMatrixWorld(true); renderer.setRenderTarget(keep.t); renderer.shadowMap.enabled = keep.s; renderer.autoClear = keep.a; renderer.setClearColor(keep.c, keep.l); keep = null; };
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), G = Math.PI * (3 - Math.sqrt(5)), half = new Uint16Array(W * H * 4), res = [], pv = new THREE.Matrix4();
  const shut = { gear: 0, canopy: 0, bayMain: 0, baySide: 0, gunDoor: 0, refuelDoor: 0 }, poses = [shut, { gear: 1, canopy: 1, bayMain: 1, baySide: 1, gunDoor: 1, refuelDoor: 1 }, { ...shut, gear: 1 }];
  for (const pose of poses) {
    while (busy()) await (pause ? pause() : null);
    enter(pose); const mw = merged.map(m => m.matrixWorld.clone()); leave(); let i = 0;
    for (const [n, m] of merged.entries()) { const P = m.geometry.attributes.position, N = m.geometry.attributes.normal; nm.getNormalMatrix(mw[n]); for (let k = 0; k < P.count; k++, i++) { v.fromBufferAttribute(P, k).applyMatrix4(mw[n]).toArray(pos, i * 4); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize().toArray(nor, i * 4); } await rest(); }
    for (let z = 0; z < FLOOR.nz; z++) for (let x = 0; x < FLOOR.nx; x++, i++) { pos[i * 4] = FLOOR.x + (x + .5) / FLOOR.nx * FLOOR.w; pos[i * 4 + 1] = groundY; pos[i * 4 + 2] = FLOOR.z + (z + .5) / FLOOR.nz * FLOOR.d; nor[i * 4] = 0; nor[i * 4 + 1] = 1; nor[i * 4 + 2] = 0; }
    tp.needsUpdate = tn.needsUpdate = true;
    for (let s = 0; s < directions;) { while (busy()) await (pause ? pause() : null); enter(pose); if (!s) { renderer.setRenderTarget(acc); renderer.clear(); }
      for (const e = pause ? Math.min(directions, s + slice) : directions; s < e; s++) { const y = 1 - 2 * (s + .5) / directions, r = Math.sqrt(1 - y * y), d = add.uniforms.d.value.set(Math.cos(G * s) * r, y, Math.sin(G * s) * r); cam.position.copy(C).addScaledVector(d, R + 3); cam.up.set(0, Math.abs(y) > .95 ? 0 : 1, Math.abs(y) > .95 ? 1 : 0); cam.lookAt(C); cam.updateMatrixWorld(); renderer.setRenderTarget(shot); renderer.clear(); renderer.render(scene, cam); add.uniforms.m.value.copy(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); add.uniforms.k.value = 4 / directions; renderer.autoClear = false; fullscreen(renderer, add, acc); renderer.autoClear = true; }
      leave(); if (pause) { await pause(); tp0 = ms(); } }
    renderer.readRenderTargetPixels(acc, 0, 0, W, H, half); const out = new Float32Array(total), f = THREE.DataUtils.fromHalfFloat; for (let k = 0; k < total; k++) { const w = f(half[k * 4 + 1]); out[k] = w > 1e-4 ? Math.min(1, f(half[k * 4]) / w) : 1; } res.push(out); await rest();
  }
  // Vertices buried inside a neighbour see nothing: take the average of the visible vertices they are connected to
  let i = 0; for (const m of merged) { await rest(); const n = m.geometry.attributes.position.count, a = new Float32Array(n), ix = m.geometry.index.array; for (let k = 0; k < n; k++) a[k] = Math.max(res[0][i + k], res[1][i + k]); i += n;
    for (let pass = 0; pass < 3; pass++) { const s = new Float32Array(n), c = new Uint8Array(n); let any = false; for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const p = ix[t + e], q = ix[t + (e + 1) % 3], bp = a[p] < .025, bq = a[q] < .025; if (bp && !bq && c[p] < 255) { s[p] += a[q]; c[p]++; any = true; } if (bq && !bp && c[q] < 255) { s[q] += a[p]; c[q]++; any = true; } } if (!any) break; for (let k = 0; k < n; k++) if (c[k]) a[k] = s[k] / c[k] * .72; }
    const u = new Uint8Array(n); for (let k = 0; k < n; k++) u[k] = Math.round((1 - a[k]) * 255); m.userData.vis = [res[0].slice(i - n, i), res[2].slice(i - n, i), res[1].slice(i - n, i)]; m.geometry.setAttribute('aOcc', new THREE.BufferAttribute(u, 1, true)); }
  const fl = new Uint8Array(nf * 4); for (let k = 0; k < nf; k++) { fl[k * 4] = (1 - res[0][nv + k]) * 255; fl[k * 4 + 1] = (1 - res[1][nv + k]) * 255; fl[k * 4 + 3] = 255; } const floor = new THREE.DataTexture(fl, FLOOR.nx, FLOOR.nz, THREE.RGBAFormat); floor.minFilter = floor.magFilter = THREE.LinearFilter; floor.needsUpdate = true;
  [tp, tn, depth, shot, acc, add, ov].forEach(o => o.dispose());
  log(`occlusion: ${nv} vertices, ${directions} directions x 3 poses, ${(performance.now() - t0).toFixed(0)} ms`);
  return { floor, box: [FLOOR.x, FLOOR.z, FLOOR.w, FLOOR.d] };
}

// Adds the baked occlusion and the engine glow to a material that already exists (keeps any shader patch it already has).
export function patchMaterial(m, shared, { burn = 0, floor = .012 } = {}) {
  if (m.userData.viewerPatched) return; m.userData.viewerPatched = true; const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) { prev.call(this, s, r); s.uniforms.uOcc = shared.uOcc; s.uniforms.uBurn = shared.uBurn; s.uniforms.uGraze = GRAZE;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOcc; varying float vOcc; varying vec3 vRestP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vOcc = aOcc; vRestP = ( modelMatrix*vec4( position, 1. ) ).xyz;');
    // The engine light casts no shadow: what lies deep in the body (wheel wells, bays, the cockpit) must not catch it. The nozzles themselves do
    if (!burn) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= 1.-smoothstep( .22,.62, vOcc*uOcc );'));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOcc; varying vec3 vRestP; uniform float uOcc; uniform float uBurn; uniform float uGraze;\nvec3 bounced( float o, vec3 c ){ c = min( c, vec3( .85 ) ); return max( vec3( o ), ( ( o*( 2.0404*c-.3324 )-4.7951*c+.6417 )*o+2.7552*c+.6903 )*o ); }').replace('#include <aomap_fragment>', `#include <aomap_fragment>
      // Light that reaches a corner after bouncing off its neighbours: strong between pale surfaces (white bays, grey fins), none between black ones
      { float amb = max( 1. - vOcc*uOcc, ${floor.toFixed(3)} ); reflectedLight.indirectDiffuse *= bounced( amb, diffuseColor.rgb ); float nv = saturate( dot( geometryNormal, geometryViewDir ) ); float so = saturate( pow( nv + amb, exp2( -16.*material.roughness-1. ) ) - 1. + amb ); reflectedLight.indirectSpecular *= bounced( so, material.specularColorBlended );
        // a rough coat hides part of itself at flat angles; one simple highlight lobe leaves far too much light there and washes out the camouflage
        { if( uGraze < 0. ){ /* wet paint under floodlights: the glint keeps its shape and stays below white */ vec3 gs_ = reflectedLight.directSpecular+reflectedLight.indirectSpecular; float cap_ = 1./( 1.-uGraze*max( gs_.r, max( gs_.g, gs_.b ) ) ); reflectedLight.directSpecular *= cap_; reflectedLight.indirectSpecular *= cap_;
#ifdef USE_CLEARCOAT
 vec3 film_ = clearcoatSpecularDirect+clearcoatSpecularIndirect; cap_ = 1./( 1.-uGraze*max( film_.r, max( film_.g, film_.b ) ) ); clearcoatSpecularDirect *= cap_; clearcoatSpecularIndirect *= cap_;
#endif
 } float flat_ = max( uGraze, 0. )*smoothstep( .16,.40, material.roughness )*pow( 1.-nv, 2. ); float lit_ = smoothstep( .02,.25, dot( reflectedLight.directDiffuse, vec3( .333 ) ) ); /* the shaded side keeps its sheen */ reflectedLight.indirectSpecular *= 1.-mix( .20,.75, lit_ )*flat_; reflectedLight.directSpecular *= ( 1.-.90*flat_ )/( 1.+max( uGraze, 0. )*smoothstep( .16,.40, material.roughness )*1.7*max( reflectedLight.directSpecular.r, max( reflectedLight.directSpecular.g, reflectedLight.directSpecular.b ) ) ); /* and the peak of the sheen must not cover the pattern */ }
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= so;
      #endif
      ${burn ? `{ vec3 q = vRestP; float into = smoothstep( ${burn === 2 ? '-17.6, -14.7' : '-17.4, -14.6'}, q.x ); totalEmissiveRadiance += uBurn*( vec3( 1., .30, .075 )*${burn === 2 ? '( .07 + 7.*into*into*into*into )' : '( .02+.28*into*into )'} + vec3( .55,.62,1. )*1.2*pow( into, 6. ) ); }` : ''} }`); };
  m.customProgramCacheKey = function () { return key.call(this) + '|viewer' + burn + '|' + floor; }; m.needsUpdate = true;
}
