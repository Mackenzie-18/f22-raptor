// Photo mode: lens, depth of field, exposure, frame shapes, and the saved picture with exactly these settings.
// The blur is that of a real lens: a point off the plane of focus becomes a disc of diameter A |z - s| / z in the plane of focus, with A = focal
// length / f-number, z its distance and s the distance in focus. An aircraft 19 m long is almost sharp all through at any real f-number, so the
// last stops go further: they blur as if a small model of it had been photographed ("model 1:12" is f/1.4 on a model of that scale).
// The pass sits between the scene and the finishing pass of effects.js: it takes the linear picture and its depth and hands back a picture.
import * as THREE from 'three';
import { fullscreen, UNPACK } from '../environments.js';

const STOPS = [[0, 'off'], [1.4, 'slight'], [1.4 / 3, 'medium'], [1.4 / 8, 'strong'], [1.4 / 24, 'miniature']]; // f-number of the lens and its name. An aircraft this far away is all sharp with a real lens above f/1.4; the last one looks like a photograph of a small model
const SHAPES = [['free', 'Free'], ['16:9', '16:9'], ['1:1', '1:1'], ['4:5', '4:5'], ['21:9', '21:9']], MAXR = .036; // largest blur radius, as a part of the picture height
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), U = v => ({ value: v });
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }', HEAD = `precision highp float; varying vec2 vUv; uniform highp sampler2D tD; uniform vec4 uL; ${UNPACK}
  float coc( vec2 u ){ float z = textureLod( tD, u, 0. ).r, d = uL.x*uL.y/( uL.y-z*( uL.y-uL.x ) ); return clamp( uL.w*( 1.-uL.z/d ), -${MAXR}, ${MAXR} ); }`; // blur radius in picture heights: + behind the plane of focus, - in front of it
const pass = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: HEAD + frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

class Blur {
  constructor() {
    const s = this.s = { tD: U(null), uL: U(new THREE.Vector4()), tC: U(null), tA: U(null), kA: U(0), tP: U(null), tT: U(null), tG: U(null), px: U(new THREE.Vector2()), uH: U(1), asp: U(1) };
    this.pre = pass(`uniform sampler2D tC, tA; uniform float kA; void main(){ vec3 c = min( unpack( texture2D( tC, vUv ).rgb ), vec3( 26. ) ); if( kA > 0. ) c *= mix( 1., texture2D( tA, vUv ).r, kA ); gl_FragColor = vec4( c, coc( vUv ) ); }`, s);
    // Strongest blur in front of the plane of focus, per tile and then from the tiles around, so that it can spread over what is sharp behind it
    this.tile = pass(`uniform sampler2D tP; uniform vec2 px; void main(){ float n = 0.; for( int y=0;y<8;y++ ) for( int x=0;x<8;x++ ) n = min( n, textureLod( tP, vUv+( ( vec2( x,y )+.5 )/8.-.5 )*px, 0. ).a ); gl_FragColor = vec4( n ); }`, s);
    this.wide = pass(`uniform sampler2D tT; uniform vec2 px; void main(){ float n = 0.; for( int y=-1;y<=1;y++ ) for( int x=-1;x<=1;x++ ) n = min( n, textureLod( tT, vUv+vec2( x,y )*px, 0. ).r ); gl_FragColor = vec4( n ); }`, s);
    const gather = `uniform sampler2D tP, tT; uniform float uH, asp; void main(){ vec4 c = textureLod( tP, vUv, 0. ); float near = -textureLod( tT, vUv, 0. ).r, R = max( abs( c.a ), near ), one = 1./uH; if( R < one*.55 ){ gl_FragColor = vec4( c.rgb, 0. ); return; }
      float j = 6.2831853*fract( 52.9829189*fract( dot( gl_FragCoord.xy, vec2( .06711056,.00583715 ) ) ) ), w = 1e-4, a = 0.; vec3 sum = c.rgb*w;
      for( int i=0;i<TAPS;i++ ){ float f = ( float( i )+.5 )/float( TAPS ), r = sqrt( f )*R, g = float( i )*2.39996323+j; vec4 s = textureLod( tP, vUv+vec2( cos( g )/asp, sin( g ) )*r, 0. ); float b = abs( s.a ); if( s.a > c.a ) b = min( b, abs( c.a ) ); /* what lies behind cannot spread over what is in front */ float k = smoothstep( r-one, r+one*.25, b+one*.35 ), e = max( b, one ); k *= min( ( R*R )/( e*e ), 60. ); sum += s.rgb*k; w += k; if( s.a < -one*.5 ) a += k; }
      gl_FragColor = vec4( sum/w, clamp( a/float( TAPS )*1.15, 0., 1. ) ); }`;
    this.gather = { still: pass(gather, s, { TAPS: 110 }), motion: pass(gather, s, { TAPS: 22 }) };
    const comp = `uniform sampler2D tC, tG, tA; uniform vec2 px; uniform float kA, uH; void main(){ vec3 c = unpack( texture2D( tC, vUv ).rgb ); if( kA > 0. ) c *= mix( 1., texture2D( tA, vUv ).r, kA ); vec4 g = texture2D( tG, vUv )*.25;
      for( int i=0;i<4;i++ ){ vec2 o = vec2( float( i&1 )*2.-1., float( i>>1 )*2.-1. ); g += texture2D( tG, vUv+o*px*.75 )*.1875; }
      float m = max( smoothstep( .6, 2.2, abs( coc( vUv ) )*uH ), g.a ); c = mix( c, g.rgb, m ); gl_FragColor = vec4( c/( 1.+max( c.r, max( c.g, c.b ) ) ), 1. ); }`;
    this.comp = pass(comp, s); this.sets = {};
  }
  at(n, w, h, filter = THREE.LinearFilter) { const t = this.sets[n] ||= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: filter, magFilter: filter }); if (t.width !== w || t.height !== h) t.setSize(w, h); return t; }
  run(r, picture, depth, w, h, ao, k, lens, still) { const s = this.s, m = still ? '' : '-m', a = Math.max(2, w >> 1), b = Math.max(2, h >> 1), n = Math.ceil(1 / MAXR), tw = Math.ceil(n * w / h), pre = this.at('pre' + m, a, b, THREE.NearestFilter), t1 = this.at('t1' + m, tw, n, THREE.NearestFilter), t2 = this.at('t2' + m, tw, n), g = this.at('g' + m, a, b), out = this.at('out' + m, w, h), old = r.getRenderTarget();
    s.tD.value = depth; s.uL.value.copy(lens); s.tC.value = picture; s.tA.value = ao; s.kA.value = ao ? k : 0; s.asp.value = w / h; fullscreen(r, this.pre, pre); s.tP.value = pre.texture; s.px.value.set(1 / tw, 1 / n); fullscreen(r, this.tile, t1); s.tT.value = t1.texture; fullscreen(r, this.wide, t2); s.tT.value = t2.texture; s.uH.value = b; fullscreen(r, still ? this.gather.still : this.gather.motion, g); s.tG.value = g.texture; s.px.value.set(1 / a, 1 / b); s.uH.value = h; fullscreen(r, this.comp, out); r.setRenderTarget(old); return out.texture; }
  free() { Object.values(this.sets).forEach(t => t.dispose()); this.sets = {}; }
}

export async function create(v) {
  const { controls, camera, app } = v, $ = s => document.querySelector(s), P = new THREE.Vector3(), F = new THREE.Vector3(), lens4 = new THREE.Vector4(), point = new THREE.Vector3(); let blur = null, wrapped = false, vig = 0, stop = 0, ev = 0, shape = 'free', thirds = true, aimT = 0, W = 0, H = 0;
  const half = () => innerWidth >= innerHeight || v.q.get('shot') === '1' ? 12 : 18; // half the height of a 36 x 24 mm picture, held across or upright
  const toFov = mm => 2 * Math.atan(half() / mm) * 180 / Math.PI, toMm = f => half() / Math.tan(f * Math.PI / 360), touch = () => v.touch();
  const depthOf = (cam = camera) => { F.set(0, 0, -1).transformDirection(cam.matrixWorld); return Math.max(.12, P.copy(point).sub(F2.setFromMatrixPosition(cam.matrixWorld)).dot(F)); }, F2 = new THREE.Vector3();
  // A longer lens steps back so that the aircraft keeps its size, as far as there is room; what changes is the perspective
  const setLens = mm => { const f = toFov(clamp(mm, 24, 200)), old = camera.fov; controls.lens = controls.baseFov = f; app._fd = 0; const far = controls.limit(); controls.anim = null; controls.d = clamp(controls.d * Math.tan(old * Math.PI / 360) / Math.tan(f * Math.PI / 360), .1, far); v.state.view = null; controls.setFov(f); controls.good = null; controls.changed = true; touch(); };
  const autofocus = () => { const e = P.setFromMatrixPosition(camera.matrixWorld).clone(), f = F.set(0, 0, -1).transformDirection(camera.matrixWorld).clone(), c = controls.center.clone(), h = v.picker.cast(e, f, 300) || v.picker.cast(e, c.sub(e).normalize(), 300); point.copy(h ? h.point : controls.center); };
  const lay = () => { W = innerWidth; H = innerHeight; const box = $('#frame .pic'), r = shape === 'free' ? W / H : shape.split(':').reduce((a, b) => a / b), h = Math.min(H, W / r), w = h * r; Object.assign(box.style, { width: `${w}px`, height: `${h}px`, left: `${(W - w) / 2}px`, top: `${(H - h) / 2}px` }); box.classList.toggle('shape', shape !== 'free'); $('#frame .thirds').hidden = !thirds; };
  const post = v.post, F0 = () => post.final?.uniforms;
  function wrap() { if (wrapped) return; wrapped = true; const size = post.size, finish = post.finish; vig = F0()?.vig?.value ?? 0; if (F0()?.vig) F0().vig.value = 0;
    if (size) post.size = function (w, h, samples, depth, ...rest) { return size.call(post, w, h, samples, depth || !!STOPS[stop][0], ...rest); };
    if (finish) post.finish = function (picture, D, cam, w, h, ...rest) { const r = v.renderer, u = F0(), N = STOPS[stop][0], ka = u?.ka?.value || 0, x = r.toneMappingExposure; let pic = picture;
      if (N && D && blur) { const s = depthOf(cam), A = /* a picture cut from the window still has the lens that was set */ toMm(controls.lens || cam.fov) / 1000 / N; lens4.set(cam.near, cam.far, s, A / (4 * s * Math.tan(cam.fov * Math.PI / 360))); pic = blur.run(r, picture, D, w, h, ka ? u.ta.value : null, ka, lens4, post.cur !== 'motion'); if (ka) u.ka.value = 0; }
      r.toneMappingExposure = x * 2 ** ev; try { return finish.call(post, pic, D, cam, w, h, ...rest); } finally { r.toneMappingExposure = x; if (ka) u.ka.value = ka; } }; post.freeAll(); }
  function unwrap() { if (!wrapped) return; wrapped = false; delete post.size; delete post.finish; if (F0()?.vig) F0().vig.value = vig; blur?.free(); post.freeAll(); }
  const size = () => { const r = shape === 'free' ? innerWidth / innerHeight : shape.split(':').reduce((a, b) => a / b), w = Math.min(3840, Math.sqrt(8294400 * r)), e = x => Math.round(x / 2) * 2; return { w: e(w), h: e(w / r), k: Math.min(1, innerWidth / innerHeight / r) }; };
  const me = {
    id: 'photo', title: 'Photo mode', hint: 'Lens, focus, exposure and frame for a picture', active: false, freeze: true, keys: [['Click', 'focus on this point']], note: () => ({ text: `${app.coarse ? 'Tap' : 'Click'} the aircraft to set the focus.` }),
    get picture() { return size(); },
    start() { if (me.active) return; me.active = true; blur ||= new Blur(); stop = 0; ev = 0; shape = 'free'; thirds = true; controls.lens = controls.baseFov = camera.fov; app._fd = 0; autofocus(); wrap(); $('#frame').hidden = false; lay(); touch(); },
    stop() { if (!me.active) return; me.active = false; unwrap(); $('#frame').hidden = true; const f = controls.homeFov || 32, now = camera.fov; controls.lens = 0; controls.baseFov = f; app._fd = 0; if (Math.abs(now - f) > .05) { const d = controls.d * Math.tan(now * Math.PI / 360) / Math.tan(f * Math.PI / 360); controls.go({ P: controls.P, q: controls.q, d: Math.min(d, controls.limit()), fov: f }, 700); } touch(); },
    update() { if (!me.active) return false; if (innerWidth !== W || innerHeight !== H) lay(); if (aimT && performance.now() > aimT) { aimT = 0; $('#frame .aim').classList.remove('show'); } return false; },
    pick(x, y) { const h = controls.cast(x, y); if (!h) return true; point.copy(h.point); if (!stop) { stop = 2; post.freeAll(); } const a = $('#frame .aim'), r = controls.rect(); a.style.left = `${x - r.left}px`; a.style.top = `${y - r.top}px`; a.classList.add('show'); aimT = performance.now() + 700; touch(); v.ui?.refresh(); return true; },
    get focus() { return depthOf(); }, get stopAt() { return STOPS[stop]; }, point,
    controls: [
      { type: 'range', id: 'lens', label: 'Lens', min: Math.log2(24), max: Math.log2(200), step: .01, home: Math.log2(42), get: () => Math.log2(clamp(toMm(controls.lens || camera.fov), 24, 200)), set: x => setLens(x > 9 ? x : 2 ** x), format: x => `${Math.round(2 ** x)} mm` },
      { type: 'range', id: 'blur', label: 'Blur', min: 0, max: STOPS.length - 1, step: 1, home: 0, get: () => stop, set: x => { const had = !!STOPS[stop][0]; stop = clamp(Math.round(x), 0, STOPS.length - 1); if (had !== !!STOPS[stop][0]) post.freeAll(); touch(); }, format: x => STOPS[Math.round(x)][1] },
      { type: 'range', id: 'focus', label: 'Focus', min: -1, max: Math.log2(120), step: .01, show: () => stop > 0, get: () => Math.log2(depthOf()), set: x => { const d = 2 ** x; F.set(0, 0, -1).transformDirection(camera.matrixWorld); point.setFromMatrixPosition(camera.matrixWorld).addScaledVector(F, d); touch(); }, format: x => { const d = 2 ** x; return `${d < 10 ? d.toFixed(1) : Math.round(d)} m`; } },
      { type: 'row' },
      { type: 'range', id: 'light', label: 'Exposure', min: -2, max: 2, step: .1, home: 0, get: () => ev, set: x => { ev = x; touch(); }, format: x => (Math.abs(x) < .05 ? '0' : `${x > 0 ? '+' : '-'}${Math.abs(x).toFixed(1)}`) },
      { type: 'choice', id: 'frame', label: 'Frame', options: SHAPES, get: () => shape, set: x => { shape = x; lay(); } },
      { type: 'toggle', id: 'thirds', label: 'Thirds', get: () => thirds, set: x => { thirds = !!x; lay(); } },
      { type: 'toggle', id: 'vignette', label: 'Dark corners', get: () => (F0()?.vig?.value ?? 0) > .01, set: x => { if (F0()?.vig) F0().vig.value = x ? .45 : 0; touch(); } },
      { type: 'button', id: 'save', label: 'Save picture', run: () => app.screenshot() },
    ],
  };
  return me;
}
