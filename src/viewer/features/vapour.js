// Moisture made visible by the airflow, driven by v.flow from flight.js: a cloud over the wing roots and the intake edges in a hard pull, thin
// trails from the wingtips and the forebody edges, a soft cone in the fast pass and light contrails well behind the aircraft.
// Two draws: one box in which the clouds are ray-marched, and one ribbon mesh for all trails. Nothing exists before start() and nothing after stop().
// The scene is drawn into a multisampled target whose depth cannot be read while drawing, so the depth is copied (blitted) just before the first of the
// two draws. That puts every wisp exactly in front of or behind the wing, the fins and the moving surfaces. Without the post chain there is no such
// copy: then only the trails are drawn, with the ordinary depth test.
import { packed, noiseTexture } from '../environments.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sst = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const COMMON = `uniform highp sampler2D tD; uniform sampler2D uNoise; uniform vec3 uSun, uSunC, uSky, uFwd; uniform vec2 uSize, uNF; uniform float uHas, uT, uK;
  float far( vec2 px ){ float z = textureLod( tD, px/uSize, 0. ).r; return uNF.x*uNF.y/( uNF.y-z*( uNF.y-uNF.x ) ); }
  // droplets scatter mostly forwards: bright against the sun, soft white elsewhere
  vec3 light( vec3 dir, float sun ){ float c = max( dot( dir, uSun ), 0. ); return uSunC*sun*( .165+.04*c+.30*pow( c, 9. ) )+uSky; }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
// ---- clouds. Aircraft axes in metres; the numbers follow the plan of the real wing: leading edge from x -8.5 at z 2.2 to x -12.7 at z 6.8
const CLOUD = `varying vec3 vP; uniform vec3 uLo, uHi; uniform vec4 uAmt; uniform vec4 uWa, uWb; uniform float uSteps; ${COMMON}
  float noise( vec3 p ){ float a = textureLod( uNoise, vec2( ( p.x+uT*21. )*.062, p.z*.150+p.y*.17 ), 3.2 ).r, b = textureLod( uNoise, vec2( ( p.x+uT*27. )*.155, p.z*.52-p.y*.43+.3 ), 2.4 ).g; return ( a-.5 )*1.25+( b-.5 )*1.05; }
  float wing( vec3 p, float n ){ float z = abs( p.z ), le = -8.35-max( z-2.0, -.6 )*.90, te = -15.9+max( z-2.4, 0. )*.44, u = ( le-p.x )/max( le-te, .8 ); if( u < .0 || u > 1.25 ) return 0.;
    float y = .30-z*.02+.62*exp( -z*z*.42 ), h = p.y-y, H = ( .16+1.02*sqrt( clamp( u, 0., 1. ) ) )*( 1.-.085*z )*( .55+.60*uAmt.x ); if( h > H*2.1 || h < -.6 ) return 0.;
    float k = smoothstep( .03,.34, u )*( 1.-smoothstep( .60, 1.08, u+n*.22 ) )*( 1.-smoothstep( 2.6+2.6*uAmt.x, 4.4+2.8*uAmt.x, z+n*1.3 ) )*mix( .62, 1., smoothstep( .3, 1.7, z ) );
    float d = k*exp( -1.5*h*h/( H*H ) )*smoothstep( -.5,.05, h ); return smoothstep( .16,.86, d*1.16+n*.98*( .30+.70*u ) )*smoothstep( .0,.12, d ); }
  // most of the box is empty: no noise is read there
  bool close( vec3 p ){ float z = abs( p.z ), le = -8.35-max( z-2.0, -.6 )*.90, h = p.y-.30+z*.02-.62*exp( -z*z*.42 ); return h > -.6 && ( p.x < le && h < 2.6*( 1.-.085*z )*( .55+.60*uAmt.x )*min( 1., .35+( le-p.x )*.2 ) || p.x > -9.7 && p.x < -5.7 && abs( z-2.05 ) < .8 && h < 1.4 ); }
  float edge( vec3 p, float n ){ vec3 a = vec3( -5.75,.32, 1.93 ), b = vec3( -9.6,.92, 2.12 ), q = vec3( p.xy, abs( p.z ) ), ab = b-a; float t = clamp( dot( q-a, ab )/dot( ab, ab ), 0., 1. ), r = mix( .07,.44, t ), e = length( q-a-ab*t )/r; return exp( -e*e*1.3 )*smoothstep( .0,.18, t )*( 1.-smoothstep( .72, 1., t ) )*( .8+n ); }
  // the cone: a bell-shaped shell that opens backwards, with a second, small one behind the canopy. Its radius wanders by about an eighth around the ring, it is weaker below and it ends in rags
  // where the ray is inside r*r < m-n*x (n 0: a tube, otherwise a bowl that opens backwards), r measured from the axis of the cone
  vec2 bowl( vec3 o, vec3 d, float m, float n ){ vec2 q = o.yz-vec2( .18, 0. ); float A = max( dot( d.yz, d.yz ), 1e-4 ), B = dot( q, d.yz )+.5*n*d.x, D = B*B-A*( dot( q, q )-m+n*o.x ); if( D <= 0. ) return vec2( 1e4, -1e4 ); D = sqrt( D ); return vec2( -B-D, -B+D )/A; }
  vec2 box( vec3 o, vec3 i, vec3 l, vec3 h ){ vec3 a = ( l-o )*i, b = ( h-o )*i, lo = min( a, b ), hi = max( a, b ); return vec2( max( max( lo.x, lo.y ), max( lo.z, .3 ) ), min( hi.x, min( hi.y, hi.z ) ) ); }
  float ring( vec3 p ){ float a = atan( p.z, p.y-.18 )*.1591549, x = p.x+uT*23.; return ( textureLod( uNoise, vec2( x*.050, a*3. ), 3.0 ).r-.5 )*1.2+( textureLod( uNoise, vec2( x*.085+.4, a*8. ), 2.6 ).g-.5 )*.8; } // streaks run along the cone; whole turns, so there is no seam
  void main(){ if( uHas < .5 ) discard; vec3 o = cameraPosition, d = normalize( vP-o ), i = 1./d, c = vec3( 0. ); float end = far( gl_FragCoord.xy )/max( dot( d, uFwd ), .05 ), j0 = fract( 52.9829189*fract( dot( gl_FragCoord.xy, vec2( .06711056,.00583715 ) ) ) ), T = 1.;
    if( uAmt.x+uAmt.y > .004 ){ vec2 b = box( o, i, vec3( -16.6, 0., -6.5 ), vec3( -5.5, 1.25+1.3*uAmt.x, 6.5 ) ); float t0 = b.x, t1 = min( b.y, end ); if( t1 > t0 ){ float N = clamp( ceil( ( t1-t0 )*5.5 ), 8., uSteps ), dt = ( t1-t0 )/N, j = .5+.62*( j0-.5 );
      for( int k=0;k<40;k++ ){ if( float( k ) >= N || T < .02 ) break; float t = t0+dt*( float( k )+j ); vec3 p = o+d*t; if( !close( p ) ) continue; float n = noise( p ), s = 0., lit = 1.;
      if( uAmt.x > .004 ){ float w = wing( p, n ); if( w > .003 ){ float up = w > .03 ? wing( p+uSun*.42, n ) : 0., q = 1.9*uAmt.x*w; s += q; lit = exp( -1.5*up ); } }
      if( uAmt.y > .004 ) s += 2.1*uAmt.y*max( edge( p, n ), 0. );
      if( s > .0005 ){ s *= smoothstep( .3, 2.5, t ); float e = 1.-exp( -s*dt ); c += T*e*light( d, lit ); T *= 1.-e; } } } }
    // the cone is thin and its place is known, so the ray takes long steps up to it and short ones only inside it
    if( uAmt.z > .004 ){ vec2 b = box( o, i, uLo, vec3( -5.6, uHi.yz ) ), g1 = bowl( o, d, -29.2, 6.292 ), s1 = box( o, i, vec3( -5.6, -2.3, -2.5 ), vec3( uHi.x, 2.7, 2.5 ) ), g2 = bowl( o, d, 6., 0. ); b = vec2( max( b.x, g1.x ), min( b.y, g1.y ) ); s1 = vec2( max( s1.x, g2.x ), min( s1.y, g2.y ) );
      if( s1.x < s1.y ) b = b.x < b.y ? vec2( min( b.x, s1.x ), max( b.y, s1.y ) ) : s1; float t0 = b.x, t1 = min( b.y, end ); if( t1 > t0 ){ float t = t0+j0*.5;
      for( int k=0;k<48;k++ ){ if( float( k ) >= uSteps+10. || t >= t1 || T < .02 ) break; vec3 p = o+d*t; bool big = p.x < -5.6; float len = big ? 8.9 : 2.9, r0 = big ? .9 : .55, r1 = big ? 5.6 : 1.75, u = clamp( ( ( big ? -5.6 : -2.7 )-p.x )/len, 0., 1.1 ); vec2 yz = p.yz-vec2( .18, 0. ); float r = max( length( yz ), 1e-3 ); vec2 a = yz/r, two = vec2( a.x*a.x-a.y*a.y, 2.*a.x*a.y ), three = vec2( a.x*two.x-a.y*two.y, a.y*two.x+a.x*two.y ), five = vec2( two.x*three.x-two.y*three.y, two.y*three.x+two.x*three.y );
        float su = sqrt( max( u, 1e-3 ) ), pu = .5*( u+su ), wob = .50*dot( two, uWa.xy )+.34*dot( three, uWa.zw )+.24*dot( five, uWb.xy ), R = ( r0+( r1-r0 )*pu )*( 1.+( .15*wob+.045*sin( u*8.-uT*.9+2.*a.x ) )*smoothstep( .05,.5, u ) ), w = max( ( .22+.30*u )*r1*.16, .11 ), e = ( r-R )/w, rate = abs( dot( d.yz, a )+d.x*( r1-r0 )*( .5+.25/max( su, .2 ) )/len ), gap = ( abs( e )-2. )*w;
        float h = ( gap > 0. ? clamp( gap*.85/max( rate, .6 ), .22, e < 0. && u > .4 ? 1.5 : 3.5 ) : clamp( w*1.0/max( rate, .3 ), .14, 1.1 ) )*( .85+.3*j0 ); h = min( h, t1-t+1e-3 );
        float s = ( exp( -e*e )*mix( .30, 1., u )+.16*smoothstep( .45, 1., u )*( 1.-smoothstep( -1., 0., e ) )*smoothstep( .9, 2.2, r ) )*smoothstep( .0,.30, u )*mix( .22, 1., smoothstep( -.95,.4, a.x ) );
        if( s > .008 ){ float n = ring( p ), ue = .84+.12*dot( three, uWb.zw )+.07*dot( five, uWa.yx ); s *= ( 1.-smoothstep( ue-.20, ue+.05, u+n*.34 ) )*max( .76+1.7*n, 0. )*( big ? .62 : .8 )*uAmt.z*smoothstep( .3, 2.5, t ); float g = 1.-exp( -s*h ); c += T*g*light( d, .62+.38*dot( normalize( vec3( .35, yz*.5 )+1e-4 ), uSun ) ); T *= 1.-g; } t += h; } } }
    float al = ( 1.-T ); if( al < .002 ) discard; gl_FragColor = vec4( c/al, al*uK );${END}}`;
// ---- trails: ribbons turned towards the camera. Never thinner than a pixel: below that they fade instead, so nothing crawls or breaks up
const RIB_V = `attribute vec3 aDir; attribute vec4 aDat; attribute vec3 aAlong; uniform float uPx; varying vec4 vR; varying vec3 vP; varying float vL; varying vec2 vX;
  void main(){ vec3 e = position-cameraPosition; float dist = length( e ); vec3 s = cross( aDir, e/dist ); float sn = length( s ); s /= max( sn, 1e-4 ); float r = aDat.y, m = .95*uPx*dist, w = max( r*1.25, m ); vX = vec2( aAlong.z, aDat.w ); vP = position+s*aDat.x*w; vL = r;
    vR = vec4( aDat.x, aAlong.x, aAlong.y, aDat.z*r/w*smoothstep( .03,.22, sn )*smoothstep( 1.5, 6., dist ) ); gl_Position = projectionMatrix*viewMatrix*vec4( vP, 1. ); }`;
const RIB_F = `varying vec4 vR; varying vec3 vP; varying float vL; varying vec2 vX; ${COMMON}
  void main(){ if( vR.w < .002 ) discard; float r = vR.x, g, rim = 1.-smoothstep( .70, 1., abs( r ) );
    if( vX.y > .5 ){ vec2 n = textureLod( uNoise, vec2( vR.y*.005, r*.13+vR.z ), 2.6 ).rg-.5; g = exp( -4.2*r*r )*rim*clamp( .86+n.x*1.5+n.y*1.7*( .3+abs( r ) ), 0., 1.3 ); }
    else { // near the wing: lumps along the trail, slanted strands across it, and thin places further back (whole gaps read as a row of dashes)
      float k = .45+.55*smoothstep( .02,.35, vX.x ); vec2 n = textureLod( uNoise, vec2( vR.y*.07, vR.z ), 1.4 ).rg-.5, m = textureLod( uNoise, vec2( vR.y*.19+r*.080, r*.10+vR.z*1.7+.3 ), 1.2 ).rg-.5; float q = ( r*1.25-n.y*1.5*k )/max( 1.+2.4*n.x*k, .35 );
      g = exp( -4.*q*q )*rim*clamp( 1.+k*( 3.6*n.x+3.6*m.x ), .16, 2.1 )*mix( 1., smoothstep( -.24,.20, n.x+.8*m.y+.30-.46*vX.x ), .86 ); }
    vec3 e = vP-cameraPosition; float dist = length( e ), z = dot( e, uFwd ); if( uHas > .5 ) g *= smoothstep( 0., clamp( vL*1.2, .05, .6 ), far( gl_FragCoord.xy )-z ); float al = 1.-exp( -g*vR.w*2.2 ); if( al < .002 ) discard; gl_FragColor = vec4( light( e/dist, .92 ), al*uK );${END}}`;

export async function create(v) {
  const { THREE, renderer, scene, camera } = v, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z); let on = false, k = 0, P = null, clock = 0; const amt = { wing: 0, edge: 0, cone: 0 };
  // ---- history of the flight path: one entry every STEP metres, so a trail stays where it was laid and the aircraft moves out of it
  const PACE = v.reduced ? .04 : .20 /* the pattern streams back slower than the air, or it would only flicker */, STEP = 1.25, SIZE = 380, S = 12, H = new Float32Array(SIZE * S), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), qa = new THREE.Quaternion(), pos = V3(), dir = V3(), t1 = V3(), t2 = V3(), prev = new THREE.Quaternion(), O = V3(); let head = 0, rest = 0;
  const put = (o, p, r, a, b, c, m) => { H[o] = p.x; H[o + 1] = p.y; H[o + 2] = p.z; H[o + 3] = r.x; H[o + 4] = r.y; H[o + 5] = r.z; H[o + 6] = r.w; H[o + 7] = a; H[o + 8] = b; H[o + 9] = c; H[o + 10] = m; };
  function clear() { const F = v.flow; pos.set(0, 0, 0); prev.copy(F.att); head = 0; rest = 0; dir.set(1, 0, 0).applyQuaternion(F.att); for (let i = 0; i < SIZE; i++) { t1.copy(dir).multiplyScalar(-i * STEP); put(((SIZE - i) % SIZE) * S, t1, F.att, 0, 0, 1, -i * STEP); } laid = 0; }
  let laid = 0; const tipOf = F => sst(.42, 1.0, F.load), edgeOf = F => Math.max(sst(.22, .8, F.load), .8 * sst(.42, .8, F.alpha));
  function fly(dt) {
    const F = v.flow, m = (62 + 118 * F.speed) * dt; dir.set(Math.cos(F.alpha), -Math.sin(F.alpha), Math.sin(F.beta)).normalize().applyQuaternion(F.att); const from = O.copy(pos), n0 = rest; pos.addScaledVector(dir, m); rest += m; clock += dt * (.35 + .65 * F.speed) * (v.reduced ? .25 : 1);
    for (let i = 1; rest >= STEP; i++) { const u = m > 0 ? clamp((i * STEP - n0) / m, 0, 1) : 1; head = (head + 1) % SIZE; laid += STEP; put(head * S, t1.lerpVectors(from, pos, u), qa.slerpQuaternions(prev, F.att, u), tipOf(F), edgeOf(F), sst(.25, .5, F.throttle), laid); rest -= STEP; } prev.copy(F.att);
    const ease = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r)); amt.wing = ease(amt.wing, Math.max(sst(.30, 1.02, F.load), .42 * sst(.5, .95, F.alpha)), 5); amt.edge = ease(amt.edge, edgeOf(F), 6); amt.cone = ease(amt.cone, F.cone, 6); for (const n in amt) if (amt[n] < .003) amt[n] = 0;
  }
  // ---- ribbons. Each: number of points, length, start, radius and strength along it, and which recorded strength it uses
  const LEX = [[-5.9, .30, 1.94], [-7.4, .52, 2.05], [-9.2, .84, 2.18], [-11.2, 1.08, 2.30], [-13.2, 1.24, 2.42], [-15.4, 1.36, 2.55]], curve = [1, -1].map(s => new THREE.CatmullRomCurve3(LEX.map(p => V3(p[0], p[1], p[2] * s))));
  const RIBS = [1, -1].flatMap((s, i) => [
    { n: 72, L: 88, w: 7, turn: 1, at: [-13.75, .12, 6.74 * s], r: (x, s) => .012 + .0105 * s ** .78, a: (x, s) => .95 * sst(0, .3, s) * (.12 + .88 * sst(.3, 9, s)) * (1 - x) ** 1.15 },
    { n: 60, L: 36, w: 8, turn: 1, path: curve[i], own: 9.8, r: (x, s) => .014 + .017 * s ** .75, a: (x, s) => .85 * sst(0, 1.2, s) * (.10 + .90 * sst(.8, 8, s)) * (1 - x) ** 1.4 },
    { n: 64, L: 440, w: 9, from: 27, at: [-16.8, .16, .65 * s], r: x => .55 + 3.4 * x ** .75, a: x => .30 * sst(0, .09, x) * (1 - sst(.6, 1, x)) },
  ]);
  const count = RIBS.reduce((n, r) => n + r.n, 0);
  function build() {
    const noise = noiseTexture(renderer), U = x => ({ value: x }), shared = { tD: U(null), uNoise: U(noise), uSun: U(V3(0, 1, 0)), uSunC: U(V3(1, 1, 1)), uSky: U(V3()), uFwd: U(V3()), uSize: U(new THREE.Vector2(1, 1)), uNF: U(new THREE.Vector2(.5, 4000)), uHas: U(0), uT: U(0), uK: U(0), uPx: U(.001) };
    const cm = packed(new THREE.ShaderMaterial({ name: 'vapour-cloud', transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, uniforms: { ...shared, uLo: U(V3()), uHi: U(V3()), uAmt: U(new THREE.Vector4()), uSteps: U(30), uWa: U(new THREE.Vector4()), uWb: U(new THREE.Vector4()) }, vertexShader: 'uniform vec3 uLo, uHi; varying vec3 vP; void main(){ vP = mix( uLo, uHi, position+.5 ); gl_Position = projectionMatrix*viewMatrix*vec4( vP, 1. ); }', fragmentShader: CLOUD }));
    const rm = packed(new THREE.ShaderMaterial({ name: 'vapour-trail', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...shared }, vertexShader: RIB_V, fragmentShader: RIB_F }));
    const g = new THREE.BufferGeometry(), A = (n, s) => { const a = new THREE.BufferAttribute(new Float32Array(count * 2 * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }, ap = A('position', 3), ad = A('aDir', 3), at = A('aDat', 4), al = A('aAlong', 3), idx = []; let o = 0; for (const r of RIBS) { for (let i = 0; i < r.n - 1; i++) { const a = (o + i) * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } o += r.n; } g.setIndex(idx);
    const cloud = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cm), trail = new THREE.Mesh(g, rm), group = new THREE.Group(); group.name = 'vapour'; cloud.renderOrder = 44; trail.renderOrder = 45; for (const m of [cloud, trail]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.raycast = () => {}; group.add(m); }
    P = { group, cloud, trail, cm, rm, u: shared, ap, ad, at, al, rt: null }; cloud.onBeforeRender = (r, s, c) => before(c, true); trail.onBeforeRender = (r, s, c) => { if (!cloud.visible) before(c, amt.edge + amt.wing > 0); };
  }
  // Called between two draws of the scene: the aircraft and the sky are in the target, nothing of the vapour yet
  function before(c, want) {
    const u = P.u, t = renderer.getRenderTarget(); c.getWorldDirection(u.uFwd.value); u.uNF.value.set(c.near, c.far); const h = t ? t.height : renderer.domElement.height; u.uSize.value.set(t ? t.width : renderer.domElement.width, h); u.uPx.value = 2 / (c.projectionMatrix.elements[5] * h); u.uHas.value = 0; if (!want || !t || !t.depthBuffer || t.stencilBuffer) return;
    if (!P.rt || P.rt.width !== t.width || P.rt.height !== t.height) { P.rt?.depthTexture.dispose(); P.rt?.dispose(); P.rt = new THREE.WebGLRenderTarget(t.width, t.height, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(t.width, t.height, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    if (!renderer.properties.get(P.rt).__webglFramebuffer) renderer.initRenderTarget(P.rt); const fb = renderer.properties.get(P.rt).__webglFramebuffer; // asked for each time: it is a new one after a lost context
    const gl = renderer.getContext(), st = renderer.state, p = renderer.properties.get(t), src = p.__webglMultisampledFramebuffer || p.__webglFramebuffer; st.bindFramebuffer(gl.READ_FRAMEBUFFER, src); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb); gl.blitFramebuffer(0, 0, t.width, t.height, 0, 0, t.width, t.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); st.bindFramebuffer(gl.FRAMEBUFFER, src); u.tD.value = P.rt.depthTexture; u.uHas.value = 1;
  }
  // ---- lays the ribbons along the recorded path, as seen from the aircraft now
  function lay() {
    const { ap, ad, at, al } = P, M = [7, 8, 9]; qi.copy(prev).conjugate(); let o = 0; const now = ((laid + rest) * PACE) % 4000 /* one offset for the whole trail; every pattern repeats in 4000 m */, a = V3(), b = V3(), end = V3(), tan = V3(), pts = lay.p ||= Array.from({ length: 80 }, () => V3());
    const free = (s, off, out, w) => { const f = clamp((s - rest) / STEP, -1, SIZE - 3), i = Math.max(0, Math.floor(f)), u = f < 0 ? 1 + f * STEP / Math.max(rest, 1e-3) : f - i; let A = ((head - i + SIZE) % SIZE) * S, B = ((head - i - 1 + SIZE) % SIZE) * S, str; // between two entries, or between the newest and the aircraft itself
      if (f < 0) { out.set(H[A], H[A + 1], H[A + 2]).lerp(pos, 1 - u); q.set(H[A + 3], H[A + 4], H[A + 5], H[A + 6]).slerp(prev, 1 - u); str = H[A + w]; } else { out.set(H[A] + (H[B] - H[A]) * u, H[A + 1] + (H[B + 1] - H[A + 1]) * u, H[A + 2] + (H[B + 2] - H[A + 2]) * u); q.set(H[A + 3], H[A + 4], H[A + 5], H[A + 6]).slerp(qa.set(H[B + 3], H[B + 4], H[B + 5], H[B + 6]), u); str = H[A + w] + (H[B + w] - H[A + w]) * u; }
      out.add(t2.copy(off).applyQuaternion(q)).sub(pos).applyQuaternion(qi); return str; };
    for (const [ri, r] of RIBS.entries()) { const own = r.own || 0; let lift = 0; if (r.at) a.set(...r.at); else { lift = 2.6 * Math.sin(v.flow.alpha); r.path.getPointAt(1, a); a.y += lift; end.copy(a); r.path.getTangentAt(1, tan); tan.y += 2 * lift / own; tan.normalize(); } const str = lay.s ||= new Float32Array(80);
      for (let i = 0; i < r.n; i++) { const x = i / (r.n - 1), s = (r.from || 0) + r.L * (r.path ? x : x ** 1.6), p = pts[i]; if (s < own) { r.path.getPointAt(s / own, p); p.y += lift * (s / own) ** 2; str[i] = amt.edge; } else { str[i] = free(s - own, a, p, r.w); if (own && s < own + 14) { const k = (s - own) / 14; b.copy(end).addScaledVector(tan, s - own); p.lerpVectors(b, p, k * k * (3 - 2 * k)); } } }
      if (r.turn) for (let i = 1; i < r.n; i++) { const x = i / (r.n - 1), s = r.L * (r.path ? x : x ** 1.6), A = .9 * r.r(x, s) * sst(own + 1, own + 13, s), g = (now - s) * Math.PI / 2000 + ri * 2.1; if (A > 0) { pts[i].y += A * (Math.sin(g * 280) + .5 * Math.sin(g * 452)); pts[i].z += A * (Math.cos(g * 280) + .5 * Math.cos(g * 452)); } } // the core winds slightly around its own path
      for (let i = 0; i < r.n; i++, o++) { const x = i / (r.n - 1), s = (r.from || 0) + r.L * (r.path ? x : x ** 1.6), p = pts[i]; t1.copy(pts[Math.min(i + 1, r.n - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize(); const rad = r.r(x, s), str2 = r.a(x, s) * str[i]; for (let e = 0; e < 2; e++) { const n = o * 2 + e; ap.setXYZ(n, p.x, p.y, p.z); ad.setXYZ(n, t1.x, t1.y, t1.z); at.setXYZW(n, e ? 1 : -1, rad, str2, r.turn ? 0 : 1); al.setXYZ(n, now - s, ri * .37, x); } } }
    for (const x of [ap, ad, at, al]) x.needsUpdate = true;
  }
  function dress() {
    const F = v.flow, u = P.u, e = v.env, key = e?.key; if (key) { u.uSun.value.copy(key.position).sub(key.target.position).normalize(); u.uSunC.value.set(key.color.r, key.color.g, key.color.b).multiplyScalar(key.intensity); } u.uSky.value.set(.26, .34, .47); u.uT.value = clock % 1000; u.uK.value = k * k * (3 - 2 * k);
    const c = P.cm.uniforms, any = amt.wing + amt.edge + amt.cone > 0, big = amt.cone > 0; P.cloud.visible = any && k > 0; c.uAmt.value.set(amt.wing, amt.edge, amt.cone, F.alpha); c.uLo.value.set(-16.6, big ? -7.12 : 0, big ? -7.3 : -6.5); c.uHi.value.set(big ? -2.6 : -5.5, big ? 7.48 : 1.25 + 1.3 * amt.wing, big ? 7.3 : 6.5); const wave = (o, i, a) => { o.setComponent(i, Math.cos(a)); o.setComponent(i + 1, Math.sin(a)); }; wave(c.uWa.value, 0, clock * .55 + .4); wave(c.uWa.value, 2, 1.3 - clock * .40); wave(c.uWb.value, 0, clock * .80 + .6); wave(c.uWb.value, 2, 2.2 - clock * .50); c.uSteps.value = 38; if (v.level === 'low') c.uSteps.value *= .6; P.trail.visible = k > 0; lay();
  }
  function free() { if (!P) return; scene.remove(P.group); for (const m of [P.cloud, P.trail]) { m.geometry.dispose(); m.material.dispose(); } P.rt?.depthTexture.dispose(); P.rt?.dispose(); P = null; for (const n in amt) amt[n] = 0; }
  async function start(after) { // after: a promise to wait for before anything is drawn
    if (on) return; on = true; if (P) return; build(); clear(); const mine = P, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), old = renderer.getRenderTarget(); // compiled in the background, so the first turn does not stutter
    renderer.setRenderTarget(rt); const job = renderer.compileAsync(mine.group, camera, scene); renderer.setRenderTarget(old); try { await job; } catch (e) { v.log('vapour:', e.message); } rt.dispose(); if (after) { await after; if (P === mine) clear(); } if (P !== mine) return; dress(); scene.add(P.group); v.touch();
  }
  const feature = {
    id: 'vapour', alongside: true, companion: 'flight', get active() { return on; }, start, stop() { on = false; v.touch(); },
    update(dt) {
      if (!P) return false; const F = v.flow; if (!P.group.parent) return on; const want = on && F?.on ? 1 : 0, was = k; k += clamp(want - k, -dt / .7, dt / .9); if (!on && k <= 0) { free(); v.touch(); return false; }
      const moving = F.moving || k !== was || amt.wing + amt.edge + amt.cone > 0; if (!moving) return false; fly(dt); dress(); return true;
    },
  };
  if (v.q.has('flightpose') && v.flow) { v.flow.begin = () => { if (P) { for (const n in amt) amt[n] = 0; clear(); } }; v.flow.each = h => { if (P) fly(h); }; v.flow.after = () => { if (P) { k = 1; dress(); } }; build(); clear(); scene.add(P.group); on = true; }
  return feature;
}
