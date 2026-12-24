// Four procedural environments: studio, sunset runway, hangar, high altitude.
// Each one supplies: a background shader, an emissive scene prefiltered into scene.environment, one shadow-casting key light,
// a floor that receives shadow, baked ambient occlusion and (at high quality) a faint planar reflection, plus exposure.
//   const env = await applyEnvironment({ renderer, scene, name, lights: { key, fill }, harness })
//   env.update(camera, time)   env.setBelow(k)   env.fitShadow(points)
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = (r, g, b) => new THREE.Color(r, g, b);
export const CENTER = V(-9.46, 0, 0);
export const ENV_NAMES = { studio: 'Studio', sunset: 'Sunset runway', hangar: 'Hangar', altitude: 'High altitude', night: 'Rain at night' };

// ------------------------------------------------------------------------------------------------ tone curve
// AgX with a photographic contrast and saturation "look" (the plain AgX base is deliberately flat). Exposed as CustomToneMapping.
// three's soft shadow uses 5 samples turned by a per-pixel noise, which shows as dots along wide soft edges. This one uses a fixed disc of
// 16 samples and stops after 4 where the light is fully on or off.
function installShadowFilter() {
  const SC = THREE.ShaderChunk, key = 'shadowmap_pars_fragment', a = SC[key].indexOf('float phi = interleavedGradientNoise'), end = ') * 0.2;', b = SC[key].indexOf(end, a); if (a < 0 || b < 0) return;
  const at = i => { const r = Math.sqrt((i + .5) / 16), t = i * 2.399963; return `vec2( ${(Math.cos(t) * r).toFixed(5)}, ${(Math.sin(t) * r).toFixed(5)} )`; }, tap = i => `textureLod( shadowMap, vec3( shadowCoord.xy + ${at(i)} * radius, shadowCoord.z ), 0. )`, first = [15, 14, 13, 12], rest = [...Array(12).keys()];
  SC[key] = SC[key].slice(0, a) + `shadow = ( ${first.map(tap).join(' + ')} ) * .25; if ( shadow > .002 && shadow < .998 ) shadow = ( shadow * 4. + ${rest.map(tap).join(' + ')} ) / 16.;` + SC[key].slice(b + end.length);
}

// A light that is off, out of reach or behind the surface adds nothing: its shadow and gloss are then not worked out at all.
function installLightSkips() {
  const SC = THREE.ShaderChunk, key = 'lights_fragment_begin'; let s = SC[key]; if (s.includes('RAPTOR_SKIP')) return; const direct = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', face = '( directLight.visible && ( dot( geometryNormal, directLight.direction ) > 0. || RAPTOR_COAT ) )';
  s = s.split(direct).join(`if ${face} { ${direct} }`).replace('( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', `( receiveShadow && ${face} ) ? getShadow( directionalShadowMap`);
  SC[key] = `// RAPTOR_SKIP\n#ifdef USE_CLEARCOAT\n#define RAPTOR_COAT true\n#else\n#define RAPTOR_COAT false\n#endif\n` + s;
}

export function installToneCurve() {
  installShadowFilter(); installLightSkips();
  const SC = THREE.ShaderChunk, key = 'tonemapping_pars_fragment'; if (SC[key].includes('RAPTOR_LOOK')) return;
  const m = SC[key].match(/vec3 AgXToneMapping\( vec3 color \) \{[\s\S]*?return color;\s*\}/), stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!m || !SC[key].includes(stub)) return;
  const f = m[0].replace('AgXToneMapping', 'CustomToneMapping').replace('color = agxDefaultContrastApprox( color );', `color = agxDefaultContrastApprox( color ); // RAPTOR_LOOK
    { float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); color = pow( max( color, 0.0 ), vec3( 1.28 ) ) * 1.045; float l2 = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); color = l2 + ( color - l2 ) * 1.22; color = max( color, 0.0 ); }`);
  SC[key] = SC[key].replace(stub, f);
}

// ------------------------------------------------------------------------------------------------ edge quality of the post chain
// Multisampled HDR edges are averaged before the tone curve, which leaves stair steps where a highlight meets something dark. While the
// post chain draws the scene, colours are stored as c / (1 + max c); the average is then taken in display-like space and undone afterwards.
export const PACK = { value: 0 };
// How much of the mirror-like glare at flat angles the matte paint loses (0..1, used by patchMaterial in occlusion.js): bright daylight only
export const GRAZE = { value: 0 };
// Adds light and leaves alpha alone: the mirror picture of the floor keeps the outline of the aircraft in its alpha
export const GLOW = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const PACK_LINE = '#include <colorspace_fragment>\n if( uPack > .5 ){ gl_FragColor.rgb = max( gl_FragColor.rgb, 0. ); gl_FragColor.rgb /= 1.+max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ); }';
export const UNPACK = 'vec3 unpack( vec3 c ){ return c/max( 1.-max( c.r, max( c.g, c.b ) ), .016 ); }';
export const packed = m => { if (m.userData.packed) return m; m.userData.packed = true; if (m.isShaderMaterial) { m.uniforms.uPack = PACK; m.fragmentShader = 'uniform float uPack;\n' + m.fragmentShader.replace('#include <colorspace_fragment>', PACK_LINE); return m; }
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = function (s, r) { prev.call(this, s, r); s.uniforms.uPack = PACK; s.fragmentShader = 'uniform float uPack;\n' + s.fragmentShader.replace('#include <colorspace_fragment>', PACK_LINE); }; m.customProgramCacheKey = function () { return key.call(this) + '|pack'; }; m.needsUpdate = true; return m; };

// ------------------------------------------------------------------------------------------------ tileable noise (baked on the GPU once)
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
let quad = null;
export function fullscreen(renderer, material, target) {
  if (!quad) { quad = new THREE.Mesh(new THREE.BufferGeometry(), null); quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); quad.frustumCulled = false; quad.cam = new THREE.Camera(); }
  quad.material = material; renderer.setRenderTarget(target); renderer.render(quad, quad.cam);
}
const noises = new WeakMap();
export function noiseTexture(renderer) {
  if (noises.has(renderer)) return noises.get(renderer);
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8, depthBuffer: false });
  const m = new THREE.ShaderMaterial({ vertexShader: FS_VERT, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: `varying vec2 vUv;
    vec2 h2( vec2 p ){ p = fract( p * vec2( .1031, .1030 ) + .071 ); p += dot( p, p.yx + 33.33 ); return fract( ( p.xx + p.yx ) * p.xy * vec2( 3.17, 2.71 ) ); }
    float gn( vec2 p, float per ){ vec2 i = floor( p ), f = fract( p ), u = f*f*f*( f*( f*6.-15. )+10. ); float r[4];
      for( int k=0;k<4;k++ ){ vec2 o = vec2( float( k&1 ), float( k>>1 ) ); vec2 g = h2( mod( i+o, per ) + per*1.37 )*2.-1.; r[k] = dot( normalize( g + 1e-4 ), f-o ); }
      return mix( mix( r[0], r[1], u.x ), mix( r[2], r[3], u.x ), u.y ); }
    float fbm( vec2 uv, float per, int oct ){ float a = .5, s = 0.; for( int i=0;i<8;i++ ){ if( i>=oct ) break; s += a*gn( uv*per, per ); per *= 2.; a *= .5; } return s; }
    float cell( vec2 p, float per ){ vec2 i = floor( p ), f = fract( p ); float d = 1.; for( int y=-1;y<=1;y++ ) for( int x=-1;x<=1;x++ ){ vec2 o = vec2( x, y ), q = o + h2( mod( i+o, per )+7.7 ) - f; d = min( d, dot( q, q ) ); } return sqrt( d ); }
    void main(){ float a = fbm( vUv, 4., 8 ), b = fbm( vUv.yx+.37, 6., 7 ); float bil = 1.-( cell( vUv*8., 8. )*.6 + cell( vUv*16., 16. )*.3 + cell( vUv*32., 32. )*.15 ); float g = fbm( vUv+.11, 96., 3 );
      gl_FragColor = vec4( .5+a*.95, .5+b*.95, clamp( bil, 0., 1. ), .5+g*.9 ); }` });
  const old = renderer.getRenderTarget(); fullscreen(renderer, m, rt); renderer.setRenderTarget(old); m.dispose(); noises.set(renderer, rt.texture); return rt.texture;
}

// ------------------------------------------------------------------------------------------------ night: floodlight masts in rain
// Five masts around the ramp. Everything that shows their light (ground, haze, rain, ripples, reflections) works from this one list.
const GY = -1.695, MAST_H = 14.6, MASTS = [[-36, -25, 1.0], [-5, -33, 1.0], [27, -25, .9], [-40, 21, .8], [15, 30, .85]].map(([x, z, k]) => { const p = V(x, GY + MAST_H, z), t = V(CENTER.x + (x - CENTER.x) * .10, GY, z * .10); return { p, a: t.sub(p).normalize(), k }; });
const glv = v => `vec3( ${v.toArray().map(n => n.toFixed(4)).join(', ')} )`, NM = MASTS.length;
const beamOf = c => { const t = Math.min(1, Math.max(0, (c - .70) / .26)); return t * t * (3 - 2 * t); }, floodAt = (p, up = true) => MASTS.reduce((s, m) => { const l = m.p.clone().sub(p), r = l.length(); l.divideScalar(r); return s + m.k * beamOf(-l.dot(m.a)) * (up ? l.y : 1) / (r * r); }, 0), FLOOD = 1 / floodAt(V(CENTER.x, GY, 0));
const MASTGLSL = `
  const vec3 mP[ ${NM} ] = vec3[ ${NM} ]( ${MASTS.map(m => glv(m.p)).join(', ')} ), mA[ ${NM} ] = vec3[ ${NM} ]( ${MASTS.map(m => glv(m.a)).join(', ')} ); const float mK[ ${NM} ] = float[ ${NM} ]( ${MASTS.map(m => m.k.toFixed(3)).join(', ')} );
  float beam( float c ){ return smoothstep( .70,.96, c ); }
  float pool( vec3 p ){ float s = 0.; for( int i=0;i<${NM};i++ ){ vec3 l = mP[ i ]-p; float r2 = dot( l, l ); l *= inversesqrt( r2 ); s += mK[ i ]*beam( -dot( l, mA[ i ] ) )*max( l.y, 0. )/r2; } return s*${FLOOD.toFixed(2)}; }`;
// Light scattered towards the eye by the rain inside the beams, worked out exactly (two nested cones per lamp), so it has no grain and no steps
const AIRGLSL = `
  float cone( vec3 q, vec3 d, vec3 a, float b, float h, float c2, float T ){ float m = dot( q, a ), n = dot( d, a ), A = n*n-c2, B = m*n-c2*b, D = B*B-A*( m*m-c2*dot( q, q ) ); if( D <= 0. ) return 0.; D = sqrt( D ); if( abs( A ) < 1e-4 ) A = A < 0. ? -1e-4 : 1e-4; float r0 = ( -B-D )/A, r1 = ( -B+D )/A, lo = min( r0, r1 ), hi = max( r0, r1 );
    if( A > 0. ){ if( n > 0. ){ lo = hi; hi = 1e4; } else { hi = lo; lo = -1e4; } } else if( m+n*.5*( lo+hi ) <= 0. ) return 0.; lo = clamp( lo, 0., T ); hi = clamp( hi, 0., T ); return hi > lo ? ( atan( ( hi+b )/h )-atan( ( lo+b )/h ) )/h : 0.; }
  vec3 air( vec3 o, vec3 d, float T ){ float s = 0., g = 0.; for( int i=0;i<${NM};i++ ){ vec3 q = o-mP[ i ]; float b = dot( q, d ), h2 = max( dot( q, q )-b*b, .0 ), h = sqrt( h2+.05 ); s += mK[ i ]*( cone( q, d, mA[ i ], b, h, .970, T )*.95+cone( q, d, mA[ i ], b, h, .925, T )*.55+cone( q, d, mA[ i ], b, h, .82, T )*.05 ); if( -b < T ) g += mK[ i ]*step( b, 0. )/( 1.+h2*2.6 )*( .25+.75*smoothstep( -.1,.6, -dot( d, mA[ i ] ) ) ); }
    float az = atan( d.z, d.x ), veil = .80+.40*texture2D( uNoise, vec2( az*.95493, d.y*.9 ) ).r; return vec3( .74,.90,1. )*( s*1.25*veil*veil + g*.75 ); }
  uniform sampler2D uAirMap; uniform vec3 uAirPx; vec3 airAt( vec3 o, vec3 d, float T ){ return uAirPx.z > .5 ? textureLod( uAirMap, gl_FragCoord.xy*uAirPx.xy, 0. ).rgb : air( o, d, T ); }`;
// Far lights along the edge of the field; the same list is used for the lights and for their long streaks on the wet concrete
const TOWNGLSL = `
  float h1( float n ){ return fract( sin( n*12.9898 )*43758.5453 ); }
  vec3 town( float az, float el, float wet ){ vec3 c = vec3( 0. ); for( int k=0;k<2;k++ ){ float N = k==0 ? 46. : 119., x = az/6.283185*N+.37*float( k ), i = floor( x ), f = fract( x ), r = h1( i+float( k )*71. ), at = .25+.5*h1( i*1.7+3. ), up = ( k==0 ? .0045+.0135*h1( i*2.3+9. ) : .0012+.004*h1( i*3.1 ) ); if( r < ( k==0 ? .46 : .38 ) ) continue; float q = h1( i*5.3+1. ); vec3 col = q < .55 ? vec3( 1.,.52,.18 ) : q < .80 ? vec3( .80,.92,1. ) : q < .92 ? vec3( .25,.75,1. ) : vec3( 1.,.10,.06 );
      float dx = ( f-at )/N*6.283185; if( wet < .5 ) c += col*( 1.5/( 1.+( dx*dx+( el-up )*( el-up ) )*( k==0 ? 1.6e6 : 4.5e6 ) )+.05/( 1.+( dx*dx+( el-up )*( el-up ) )*3.5e4 ) ); else { float w = .0016+el*.10, fall = exp( -max( el-up, 0. )*( k==0 ? 15. : 30. ) ); c += col*fall*exp( -dx*dx/( w*w ) )*( k==0 ? .34 : .13 ); } } return c; }`;

// ------------------------------------------------------------------------------------------------ time of day on the runway
// k: 0 night, .5 sunset (exactly the picture this place has always had), 1 midday. Colours are mixed between these moments.
// c: zenith, middle, horizon away from / towards the sun, wide glow, narrow glow, clouds away / towards, sun disc, haze, light thrown back by the ground, ground
const DAY = [
  { k: 0, c: [[.0040, .0062, .0120], [.0085, .0128, .0215], [.021, .027, .038], [.036, .038, .048], [0, 0, 0], [0, 0, 0], [.016, .021, .030], [.032, .040, .052], [0, 0, 0], [.003, .005, .008], [.013, .014, .017], [.012, .0135, .0165]], exposure: 2.05, key: [.70, .82, 1, 1.15], fill: [.55, .68, 1, .22], lamps: 1.5, moon: 1, burn: [.62, .6, 0, .9, .9, .6] },
  { k: .30, c: [[.026, .046, .098], [.070, .086, .126], [.132, .120, .144], [.74, .34, .20], [.32, .13, .06], [0, 0, 0], [.085, .085, .118], [.60, .25, .17], [0, 0, 0], [.03, .031, .042], [.030, .029, .032], [.032, .031, .034]], exposure: 1.50, key: [1, .40, .15, 0], fill: [1, .78, .66, 1.15], lamps: 1.35, moon: 0, burn: [.56, .55, .15, .85, .6, .52] },
  { k: .5, c: [[.055, .105, .235], [.235, .245, .345], [.40, .27, .31], [1.55, .70, .27], [1.045, .44, .143], [3.2, 1.55, .55], [.33, .27, .34], [2.1, .86, .40], [60, 34, 15], [.05, .05, .07], [.060, .050, .044], [.060, .055, .055]], exposure: 1.12, key: [1, .60, .30, 6.2], fill: [.56, .62, .92, .46], lamps: 1, moon: 0, burn: [.5, .5, .4, .8, .36, .45] },
  { k: .72, c: [[.060, .150, .370], [.20, .33, .56], [.50, .57, .68], [.98, .88, .74], [.36, .28, .18], [2.4, 2.0, 1.5], [.62, .66, .74], [1.60, 1.46, 1.26], [110, 95, 75], [.04, .05, .07], [.105, .098, .088], [.135, .130, .122]], exposure: .94, key: [1, .86, .69, 6.6], fill: [.75, .84, 1, .36], lamps: 0, moon: 0, burn: [.34, .25, .9, .85, .08, .16] },
  { k: 1, c: [[.048, .140, .380], [.150, .310, .600], [.48, .62, .82], [.68, .76, .86], [.20, .19, .165], [1.5, 1.42, 1.28], [.82, .87, .95], [1.46, 1.43, 1.38], [160, 150, 135], [.03, .05, .08], [.150, .143, .132], [.165, .158, .147]], exposure: .86, key: [1, .955, .89, 6.9], fill: [.85, .92, 1, .30], lamps: 0, moon: 0, burn: [.28, .16, 1, .85, .03, .10] },
], MOON = V(.40, .58, .71).normalize();
function dayAt(k) {
  k = Math.min(1, Math.max(0, k)); let i = 0; while (i < DAY.length - 2 && k > DAY[i + 1].k) i++; const a = DAY[i], b = DAY[i + 1], t = (k - a.k) / (b.k - a.k), m = (x, y) => x + (y - x) * t, v = (x, y) => x.map((n, j) => m(n, y[j]));
  // Below the horizon the sun hands over to the moon. Both are at zero strength at that moment, so the shadow never jumps.
  const el = (k >= .5 ? 9.5 + 50 * Math.pow((k - .5) / .5, 1.15) : 9.5 - 52 * (.5 - k)) * Math.PI / 180, az = Math.atan2(.77, -.62) - (k - .5) * 1.3, sun = k === .5 ? V(-.62, .165, .77).normalize() : V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), up = Math.min(1, Math.max(0, (el * 57.3 - .4) / 6)), night = Math.min(1, Math.max(0, (.27 - k) / .15));
  const key = k > .28 ? [...(k < .5 ? v(a.key, b.key).slice(0, 3) : v(a.key, b.key).slice(0, 3)), (k < .5 ? 6.2 * up * up * (3 - 2 * up) : m(a.key[3], b.key[3]))] : [...DAY[0].key.slice(0, 3), DAY[0].key[3] * night];
  return { k, sun, kd: k > .28 ? sun.clone().setY(Math.max(sun.y, .05)).normalize() : MOON.clone(), c: a.c.map((x, j) => v(x, b.c[j])), exposure: m(a.exposure, b.exposure), key, fill: v(a.fill, b.fill), lamps: m(a.lamps, b.lamps), moon: k < .3 ? m(a.moon, b.moon) : 0, burn: (([flame, body, day, top, light, metal]) => ({ flame, body, day, top, light, metal }))(v(a.burn, b.burn)) };
}

// ------------------------------------------------------------------------------------------------ backgrounds: vec3 sky(vec3 d)
const SKY = {
  studio: `
    vec3 sky( vec3 d ){
      float e = asin( clamp( d.y, -1., 1. ) );
      float wall = exp( -pow( ( e-.10 )/.42, 2. ) ), lo = smoothstep( .02, -.5, e );
      vec3 c = mix( vec3( .017,.019,.0215 ), vec3( .066,.071,.077 ), wall );
      #ifdef ENV_PASS
        c = mix( c, vec3( .345,.333,.320 ), smoothstep( .05, -.45, e ) );
      #else
        c = mix( c, vec3( .020,.022,.0245 ), lo*.85 );
      #endif
      return c; }`,
  sunset: `
    uniform vec3 uS[ 12 ], uMoon; uniform vec2 uNight;
    float ridge( float az, float f, float o ){ return texture2D( uNoise, vec2( az*f/6.28318, o ) ).r; }
    vec3 sky( vec3 d ){
      float h = max( d.y, 0. ), s = max( dot( d, uSun ), 0. ), toward = clamp( .5 + .5*dot( normalize( d.xz + 1e-5 ), normalize( uSun.xz ) ), 0., 1. );
      vec3 zen = uS[ 0 ], mid = uS[ 1 ], hor = mix( uS[ 2 ], uS[ 3 ], toward*toward );
      #ifdef BELOW
        // the runway fading out only ever asks for directions below the horizon, where the haze is all there is
        return mix( uS[ 11 ], ( hor*.62 + uS[ 9 ] )*.75, smoothstep( -.16, .0, d.y ) );
      #endif
      vec3 c = mix( mid, zen, smoothstep( .10, .85, h ) ); c = mix( hor, c, smoothstep( .0, .34, h + .02*( 1.-toward ) ) );
      c += uS[ 4 ]*pow( s, 9. ) + uS[ 5 ]*pow( s, 90. );
      if( uNight.y > 0. ){ float mo = max( dot( d, uMoon ), 0. ); c += vec3( .60,.75,1. )*uNight.y*( .010*pow( mo, 14. )+.05*pow( mo, 400. ) );
        #ifndef ENV_PASS
          vec3 sd = d*170.; vec3 ci = floor( sd ), cf = fract( sd )-.5; float sr = fract( sin( dot( ci, vec3( 12.9898,78.233,37.719 ) ) )*43758.5453 ); if( sr > .985 ) c += vec3( .80,.88,1. )*uNight.y*smoothstep( .03,.25, h )*exp( -dot( cf, cf )*26. )*( sr-.985 )*32.;
          c = mix( c, vec3( 1.5,1.6,1.7 )*uNight.y*( .75+.4*texture2D( uNoise, d.xy*7. ).r ), smoothstep( .99990,.99993, mo ) );
        #endif
      }
      if( d.y > .012 ){ vec2 p = d.xz/( d.y+.10 ); vec4 a = texture2D( uNoise, p*vec2( .030,.075 )+vec2( .13,.02 ) ), b = texture2D( uNoise, p*vec2( .11,.21 )+.4 );
        float dn = smoothstep( .47,.74, a.r*.72 + b.g*.28 )*smoothstep( .012,.13, d.y )*( 1.-smoothstep( .55,1., d.y )*.6 );
        vec3 lit = mix( uS[ 6 ], uS[ 7 ], pow( toward, 1.6 )*( 1.-h*.8 ) ); c = mix( c, lit*( .72+.5*b.r ), dn*.72 ); }
      #ifndef ENV_PASS
        float disk = smoothstep( .99985, .99994, dot( d, uSun ) ); c += uS[ 8 ]*disk;
      #endif
      float az = atan( d.z, d.x ), el = d.y/max( length( d.xz ), 1e-4 );
      float hill = .006 + .020*pow( ridge( az, 2., .21 ), 2. ); vec3 haze = hor*.62 + uS[ 9 ];
      c = mix( c, haze, smoothstep( hill+.0015, hill-.0015, el )*.75 );
      float tree = -.0005 + .0095*ridge( az, 22., .63 )*( .4+ridge( az, 160., .37 ) )*smoothstep( .35,.6, ridge( az, 5., .83 )+.12 );
      vec3 dark = mix( uS[ 11 ]*.5, haze, .30 ); c = mix( c, dark, smoothstep( tree+.0006, tree-.0006, el ) );
      for( int i=0;i<4;i++ ){ float a0 = i==0?1.02: i==1?1.16: i==2?-2.0:-1.2, w = i==0?.052: i==1?.038: i==2?.06:.03, t = i==0?.0135: i==1?.011: i==2?.0125:.017; float x = ( az-a0 )/w; if( abs( x )<1. ){ float roof = i==3 ? t*( .55 + .45*step( abs( x ), .28 ) ) : t*( .80+.20*sqrt( max( 0., 1.-x*x ) ) ); float k = smoothstep( roof+.0006, roof-.0006, el ); vec3 hc = mix( uS[ 11 ]*.76, haze, .26 ); if( i<3 && el>.002 && el<.0052 && fract( x*5. )<.5 && fract( x*2.5+.2 )<.6 ) hc += vec3( 1.1,.75,.32 )*uNight.x; c = mix( c, hc, k ); } }
      vec3 gnd = mix( uS[ 11 ], haze*.75, smoothstep( -.16, .0, d.y ) );
      #ifdef ENV_PASS
        gnd += uS[ 10 ]*smoothstep( .0,-.3, d.y ); // low sun on the concrete, seen by the undersides
      #endif
      c = mix( c, gnd, smoothstep( .0, -.004, el ) );
      return c; }`,
  night: MASTGLSL + AIRGLSL + TOWNGLSL + `
    vec3 sky( vec3 d ){
      float h = max( d.y, 0. ), az = atan( d.z, d.x ), el = d.y/max( length( d.xz ), 1e-4 ), tw = .5+.5*cos( az+2.55 ); tw *= tw; float tc = .5+.5*cos( az-.9 ); tc *= tc*tc;
      vec3 hor = vec3( .0085,.0145,.024 ) + vec3( .070,.030,.011 )*tw + vec3( .010,.026,.034 )*tc;
      #ifdef BELOW
        return hor*.42;
      #endif
      vec3 c = mix( hor, vec3( .0075,.0115,.0185 ), smoothstep( .0,.55, h ) );
      if( d.y > .004 ){ vec2 p = d.xz/( d.y+.20 ); vec4 a = texture2D( uNoise, p*.055+.31 ), b = texture2D( uNoise, p*.17+a.rg*.09 ); float dn = smoothstep( .34,.72, a.r*.62+b.g*.26+b.b*.14 ); // low cloud, lit from below by the ramp and the town
        c += ( hor*1.0 + vec3( .020,.028,.037 )*exp( -dot( p, p )*.045 ) )*( dn*1.35-.30 )*smoothstep( .004,.10, d.y ); c = max( c, vec3( .004,.006,.010 ) ); }
      #ifdef ENV_PASS
        c = mix( c*1.5, vec3( .150,.158,.168 ), smoothstep( .02,-.12, d.y ) ); // the wet, lit ramp seen by the undersides
        return c;
      #endif
      c *= .54; // darker than the aircraft in the floodlights; its reflections above keep their light
      float line = .0035 + .010*texture2D( uNoise, vec2( az*1.27324, .63 ) ).r*smoothstep( .3,.62, texture2D( uNoise, vec2( az*.63662, .17 ) ).r+.08 );
      for( int i=0;i<3;i++ ){ float x = ( az-( i==0?-2.62: i==1?-1.72: 1.25 ) )/( i==0?.085: i==1?.05:.07 ); if( abs( x )<1. ) line = max( line, ( i==0?.026: i==1?.018:.021 )*( .82+.18*sqrt( 1.-x*x ) ) ); }
      c = mix( c, hor*.34, smoothstep( line+.0007, line-.0007, el ) ); if( el < .06 ) c += town( az, el, 0. )*( 1.+hor*2. )*smoothstep( .06,.045, el ); c += vec3( 1.,.62,.26 )*.05*smoothstep( .0045,.0, abs( el-.009 ) )*step( .55, fract( az*46. ) )*step( abs( az+2.62 ), .070 );
      return c*.85 + airAt( cameraPosition, d, 160. )*.44; }`,
  hangar: `
    vec3 sky( vec3 d ){ return mix( vec3( .030,.032,.034 ), vec3( .06,.063,.066 ), smoothstep( -.4,.3, d.y ) ); }`,
  altitude: `
    uniform vec2 uDrift;
    float bs( vec2 p, out vec2 w ){ vec4 a = texture2D( uNoise, p*.115 ), b = texture2D( uNoise, p*.58+a.rg*.10 ); w = b.rg; return a.r*.72 + b.b*.19 + b.g*.05; }
    float dt( vec2 p, vec2 w ){ // ragged edges: none on low, one read on medium, two on high
      #ifdef CHEAP
        return 0.;
      #else
        vec4 c = texture2D( uNoise, p*2.7+w*.05 ); float n = ( c.b-.5 )*.085 + ( c.r-.5 )*.05;
        #ifndef MID
          n += ( texture2D( uNoise, p*9.7 ).b-.5 )*.03;
        #endif
        return n;
      #endif
    }
    vec3 sky( vec3 d ){
      float h = d.y, s = max( dot( d, uSun ), 0. );
      vec3 hor = vec3( .30,.46,.70 ), c = mix( hor, vec3( .040,.125,.345 ), smoothstep( .0,.20, h ) ); c = mix( c, vec3( .0065,.022,.080 ), smoothstep( .10,.85, h ) );
      c += vec3( 1.,.95,.86 )*( pow( s, 12. )*.08 + pow( s, 160. )*.8 );
      #ifndef ENV_PASS
        c += vec3( 1.,.96,.9 )*( smoothstep( .99990,.99997, dot( d, uSun ) )*160. + pow( s, 1600. )*8. );
      #endif
      if( h < -.002 ){
        float t = 1./( -h+.010 ); vec2 p = d.xz*t*.62 + uDrift, sd = normalize( uSun.xz )*.055, view = d.xz*t*.030;
        vec3 sea = mix( vec3( .0065,.024,.062 ), vec3( .035,.085,.165 ), exp( h*4. ) );
        // the tops stand above the bases: the second sample is pushed along the view, so edges show a lit top and a shaded side
        vec2 w, w2, w3; float base = bs( p, w ), db = dt( p, w ), nf = bs( p-view, w2 ), sun = bs( p-view+sd, w3 ); base += db;
        #ifdef MID
          float top = nf+db;
        #else
          float top = nf+dt( p-view, w2 );
        #endif
        float cov = smoothstep( .455,.560, base ), ct = smoothstep( .495,.610, top );
        float thick = clamp( ( top-.50 )*5., 0., 1. ), lit = clamp( .62 + ( nf-sun )*5.5 + thick*.30, .12, 1.12 );
        vec3 side = mix( vec3( .17,.25,.40 ), vec3( .52,.62,.78 ), clamp( ( base-.46 )*4., 0., 1. ) ), tc = mix( vec3( .30,.39,.56 ), vec3( 1.50,1.46,1.40 ), lit );
        vec3 lower = mix( sea, side, cov*.92 ); lower = mix( lower, tc, ct ); float fog = exp( -t*.050 ); c = mix( hor*1.02, lower, fog*smoothstep( .0,.025,-h ) ); }
      return c; }`,
};

// ------------------------------------------------------------------------------------------------ floors: void ground(vec2 p, inout vec3 alb, inout float rough, inout float bump)
const LINE = `
  float ln( float x, float w ){ float fw = fwidth( x )+1e-5; float c = 1.-smoothstep( w-fw*.5, w+fw*.5, abs( x ) ); return c*min( 1., 2.*w/fw+.0 ); }
  float rep( float x, float per ){ return ( fract( x/per+.5 )-.5 )*per; }
  float band( float x, float a, float b ){ float fw = fwidth( x )+1e-5; return smoothstep( a-fw*.5, a+fw*.5, x )-smoothstep( b-fw*.5, b+fw*.5, x ); }`;
const GROUND = {
  studio: LINE + `void ground( vec2 p, inout vec3 alb, inout float rough, inout float bump ){ vec4 n = texture2D( uNoise, p*.045 ), f = texture2D( uNoise, p*.7 ); alb = vec3( .047,.050,.054 )*( .93+.14*n.r )*( .985+.03*f.a ); rough = .40 + .07*n.g + .04*f.a; bump = .0; }`,
  sunset: LINE + `uniform float uGndK; void ground( vec2 p, inout vec3 alb, inout float rough, inout float bump ){
      vec4 a = texture2D( uNoise, p*.012 ), b = texture2D( uNoise, p*.09 ), f = texture2D( uNoise, p*1.7 ), g = texture2D( uNoise, p*9. );
      vec2 q = p; float slabX = 7.62, slabZ = 7.62; vec2 id = floor( vec2( q.x/slabX, q.y/slabZ+.5 ) ); float tone = fract( sin( dot( id, vec2( 12.99,78.23 ) ) )*43758.5 );
      vec3 con = vec3( .225,.215,.200 )*( .80+.18*tone )*( .72+.34*a.r+.22*b.g )*( .86+.30*f.a )*( .90+.22*g.a );
      float joint = max( ln( rep( q.x+slabX*.5, slabX ), .012 ), ln( rep( q.y+slabZ*.5, slabZ ), .012 ) ); float wear = max( ln( rep( q.x+slabX*.5, slabX ), .07 ), ln( rep( q.y+slabZ*.5, slabZ ), .07 ) )*smoothstep( .45,.7, b.r );
      con = mix( con, con*.55, wear*.6 ); con = mix( con, vec3( .022 ), joint*.92 );
      float crack = 1.-smoothstep( .0,.010+fwidth( b.g )*1.2, abs( b.g-.5 ) ); con *= 1.-.22*crack*smoothstep( .60,.74, a.g );
      float rub = ( smoothstep( 5.5,1.5, abs( abs( p.y )-3.1 ) ) )*smoothstep( .35,.75, texture2D( uNoise, p*vec2( .006,.35 ) ).r+.12 ); con = mix( con, vec3( .035,.034,.034 ), rub*.34 );
      float worn = .55+.45*smoothstep( .32,.62, f.r*.5+b.g*.5 );
      float mk = ln( p.y, .45 )*step( fract( p.x/60.96+.28 ), .60 ); mk = max( mk, band( abs( p.y ), 21.4,22.3 ) ); mk = max( mk, band( p.x, 27.,72. )*band( abs( p.y ), 6.,12. ) );
      con = mix( con, vec3( .56,.55,.52 )*( .85+.2*f.a ), mk*worn*.88 );
      float wet = smoothstep( .54,.74, a.g*.82+b.r*.18 )*( 1.-mk*.4 );
      rough = mix( .60-.12*f.a, .20, wet ); rough = mix( rough, .4, rub*.4 ); con *= mix( 1., .60, wet ); bump = mix( 1., .10, wet );
      float grass = smoothstep( 29.6, 30.2, abs( p.y )+b.r*.5 ); vec4 g2 = texture2D( uNoise, p*.55 ); vec3 gr = mix( vec3( .040,.052,.018 ), vec3( .135,.108,.048 ), smoothstep( .3,.7, b.r*.6+g2.b*.4 ) )*( .35+.8*f.b+.5*g.a ); gr = mix( gr, vec3( .078,.074,.031 )*( .80+.40*a.b ), smoothstep( .03,.45, length( fwidth( p ) ) )*.8 ); alb = mix( con, gr, grass ); rough = mix( rough, 1., grass ); bump = mix( bump, 2.5, grass ); }`,
  night: LINE + `
    float puddle( vec2 p ){ vec4 a = texture2D( uNoise, p*.021+.13 ), b = texture2D( uNoise, p*.10 ); return smoothstep( .498,.545, a.g*.66+b.r*.27+b.a*.07+.028*exp( -dot( p-vec2( -7.,3. ), p-vec2( -7.,3. ) )*.006 ) ); }
    void ground( vec2 p, inout vec3 alb, inout float rough, inout float bump ){
      vec4 a = texture2D( uNoise, p*.017 ), b = texture2D( uNoise, p*.13 ), f = texture2D( uNoise, p*1.9 ), g = texture2D( uNoise, p*8.3 ); vec2 id = floor( p/5.+.5 ); float tone = fract( sin( dot( id, vec2( 12.99,78.23 ) ) )*43758.5 );
      vec3 con = vec3( .150,.152,.155 )*( .82+.2*tone )*( .70+.36*a.r+.26*b.g )*( .84+.32*f.a )*( .90+.2*g.a ); float jx = rep( p.x+2.5, 5. ), jz = rep( p.y+2.5, 5. ), joint = max( ln( jx, .011 ), ln( jz, .011 ) );
      con = mix( con, con*.55, smoothstep( .58,.72, a.b*.5+b.b*.45 )*.6 ); con = mix( con, vec3( .02 ), joint*.9 );
      float yl = ln( p.y, .075 ), edge = ln( p.y, .15 ); yl = max( yl, ln( abs( p.x+7.6 )-.9, .075 )*step( abs( p.y ), .9 ) ); vec2 bx = abs( p-vec2( -9.4,0. ) )-vec2( 13.2,10.4 ); float dd = max( bx.x, bx.y ); yl = max( yl, ln( dd, .06 )*step( .34, fract( ( p.x+p.y )*.31 ) ) );
      con = mix( con, vec3( .016 ), edge*.6 ); con = mix( con, vec3( .50,.31,.03 )*( .75+.4*f.r ), yl*( .55+.45*smoothstep( .33,.6, b.r ) ) );
      float pd = puddle( p ), seam = max( exp( -jx*jx*90. ), exp( -jz*jz*90. ) )*smoothstep( .38,.52, b.g ); pd = max( pd, seam*.75 );
      alb = con*mix( .62,.40, pd ); rough = mix( .235+.10*f.a+.05*b.b, .035, pd ); bump = mix( .55,.03, pd ); float fa = length( p-vec2( -9.,0. ) ); alb = mix( alb, vec3( .017,.021,.015 )*( .7+.6*b.g ), smoothstep( 52.,74., fa ) ); rough = mix( rough, .66, smoothstep( 30.,70., fa ) ); }`,
  hangar: LINE + `void ground( vec2 p, inout vec3 alb, inout float rough, inout float bump ){
      vec4 a = texture2D( uNoise, p*.03 ), b = texture2D( uNoise, p*.21 ), f = texture2D( uNoise, p*1.9 );
      alb = vec3( .108,.109,.108 )*( .74+.30*a.r+.20*b.g )*( .93+.14*f.a ); rough = .07+.11*b.r+.06*a.g;
      float joint = max( ln( rep( p.x+3., 6. ), .006 ), ln( rep( p.y+3., 6. ), .006 ) ); alb = mix( alb, vec3( .03 ), joint*.85 ); rough = mix( rough, .8, joint );
      float stain = smoothstep( .60,.74, a.g*.6+b.b*.35 ); alb *= 1.-.35*stain; rough += .12*stain;
      float yl = ln( p.y, .075 )*step( -40., p.x ); vec2 bx = abs( p-vec2( -9.4,0. ) )-vec2( 12.2,9.2 ); float d = max( bx.x, bx.y ); float hatch = step( .5, fract( ( p.x+p.y )/.8 ) );
      yl = max( yl, ln( d, .05 ) ); alb = mix( alb, vec3( .55,.36,.035 )*( .8+.3*f.r ), yl*( .62+.38*smoothstep( .35,.6, b.r ) ) ); rough = mix( rough, .34, yl ); bump = .06; }`,
};

// ------------------------------------------------------------------------------------------------ emissive cards for the light tent
const card = (w, h, pos, look, col, soft = .25, grad = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ side: THREE.FrontSide, toneMapped: false, transparent: true, depthWrite: false, uniforms: { c: { value: col }, s: { value: soft }, g: { value: grad } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4( position, 1. ); }', fragmentShader: 'varying vec2 vUv; uniform vec3 c; uniform float s,g; void main(){ vec2 e = min( vUv, 1.-vUv ); float a = smoothstep( 0., s, e.x*2. )*smoothstep( 0., s, e.y*2. ); gl_FragColor = vec4( c*mix( 1., vUv.y*2., g ), a ); }' })); m.position.copy(pos); m.lookAt(look); return m; };

const SPEC = {
  studio: {
    exposure: 1.14, envIntensity: 1, envSigma: .012, below: 1, defaults: { gear: 1, burner: 0 }, accent: 'dark',
    // burn: how the afterburner shows against this light. flame = strength, body = smooth plume against the diamonds, day = 1 in full daylight,
    // top = brightest value of the plume, light = engine light on the aircraft, metal = glow inside the nozzles
    burn: { flame: .8, body: .30, day: 0, top: .95, light: .55, metal: .7 },
    key: { dir: V(.42, .80, .78), color: C(1, .985, .965), intensity: 2.3, radius: 5 }, fill: { dir: V(-.7, .15, -.8), color: C(.75, .87, 1), intensity: .55 },
    ground: { fade: [9, 34], reflect: 1.1, spec: 1 },
    tent(g, glass) { // softboxes laid along the aircraft, so highlights run down the length of the skin
      // The canopy gets its own version: there the two side boxes would lie as a milky band right across the pilot, so they are replaced by
      // slim faint ones higher up, whose reflection runs along the top of the glass
      const O = V(0, 0, 0); if (glass) g.add(card(30, 2.4, V(0, 11, -4), O, C(2.6, 2.6, 2.55), .8), card(28, 1.6, V(0, 11, 5.5), O, C(1.5, 1.5, 1.48), 1)); else g.add(card(30, 5.0, V(0, 10.5, -8.5), O, C(5.2, 5.15, 5.05), .45), card(28, 3.0, V(0, 6.8, 12.0), O, C(7.6, 7.5, 7.3), .85), card(28, 2.2, V(0, 5.4, -12.6), O, C(5.6, 6.0, 6.5), .85));
      g.add( card(26, 3.6, V(0, 1.0, 14.5), O, C(1.25, 1.24, 1.22), .7), card(26, 3.6, V(0, .8, -14.5), O, C(.95, 1.02, 1.10), .7), card(5, 9, V(16, 4.5, 6), O, C(2.6, 2.6, 2.6), .7), card(7, 5, V(-17, 5, -5), O, C(3.0, 3.4, 4.0), .6), card(30, 9, V(0, -9, 7), O, C(.88, .85, .815), .8), card(30, 9, V(0, -9, -7), O, C(.76, .74, .715), .8)); },
  },
  sunset: {
    exposure: 1.12, envIntensity: 1.0, envSigma: .006, below: 1, defaults: { gear: 1, burner: 0 }, accent: 'light', sun: V(-.62, .165, .77).normalize(), burn: { flame: .5, body: .5, day: .4, top: .8, light: .36, metal: .45 },
    key: { dir: V(-.62, .165, .77), color: C(1, .60, .30), intensity: 6.2, radius: 2.2, soft: .006 }, fill: { dir: V(.40, .42, -.81), color: C(.56, .62, .92), intensity: .46 }, ground: { fade: [60, 520], reflect: .9, spec: 1 },
  },
  hangar: {
    exposure: 1.04, envIntensity: .82, envSigma: .008, below: 1, defaults: { gear: 1, burner: 0 }, accent: 'dark', burn: { flame: .7, body: .42, day: .2, top: .85, light: .55, metal: .6 },
    key: { dir: V(.86, .52, .40), color: C(.94, .975, 1), intensity: 2.15, radius: 6 }, fill: { dir: V(-.3, .5, -.9), color: C(1, .93, .82), intensity: .35 }, ground: { fade: [400, 500], reflect: 1, spec: 1 },
  },
  altitude: {
    exposure: 1.0, envIntensity: 1.0, ambient: [.22, .62, .14], envSigma: .006, graze: .85, below: 0, defaults: { gear: 0, burner: 1 }, accent: 'light', sun: V(.34, .62, .70).normalize(), burn: { flame: .36, body: .62, day: 1, top: 1.0, light: .02, metal: .10 },
    key: { dir: V(.34, .62, .70), color: C(1, .965, .915), intensity: 9.9, radius: 1.6 }, fill: { dir: V(-.25, -.30, -.92), color: C(.90, .94, 1), intensity: .42 },
  },
  night: {
    exposure: 1.12, envIntensity: 1, envSigma: .006, graze: -1.1, below: 1, wet: 1, defaults: { gear: 1, burner: 0, lights: 1 }, accent: 'light', burn: { flame: .6, body: .6, day: 0, top: .9, light: .9, metal: .6 },
    key: { dir: MASTS[0].p.clone().sub(CENTER).normalize(), color: C(.80, .92, 1), intensity: 2.7, radius: 2.4, soft: .004 }, fill: { dir: MASTS[4].p.clone().sub(CENTER).normalize(), color: C(.88, .95, 1), intensity: 2.1 }, ground: { fade: [80, 420], reflect: 2.0, spec: 1 },
    tent(g) { const O = V(0, 0, 0); for (const m of MASTS) { const d = m.p.clone().sub(CENTER).normalize(); g.add(card(3.8, 1.5, d.multiplyScalar(18), O, C(17, 19.5, 21), .5)); }
      // The lit rain between the masts works like two long faint light strips: they draw the lines along the chines and the leading edges
      g.add(card(34, 2.0, V(0, 8.6, -13), O, C(1.9, 2.25, 2.5), .9), card(34, 1.8, V(0, 5.2, 13.5), O, C(2.0, 2.35, 2.6), .9), card(34, 3.2, V(0, .4, 15), O, C(.42, .49, .56), .9), card(34, 3.2, V(0, .4, -17), O, C(.42, .42, .45), .9), card(3, 26, V(16, 7, 0), O, C(.7, .85, 1), .9), card(34, 1.4, V(-6, 1.2, -16), O, C(1.0, .50, .20), .9)); },
  },
};
export const ENV_SPEC = SPEC;

// ------------------------------------------------------------------------------------------------ hangar building (unlit, light worked out in the shader)
function buildHangar(noise) {
  const g = new THREE.Group(); g.name = 'hangar'; const L = 58, W = 46, H = 13.5, gy = -1.695, cx = -9.5, top = new THREE.Group(); top.name = 'hangar-roof'; g.add(top); g.userData.top = top;
  const strips = []; for (const z of [-15, -7.5, 0, 7.5, 15]) for (let i = 0; i < 6; i++) strips.push([cx - 23 + i * 9.2, z]);
  const lightGLSL = `vec3 lit( vec3 p, vec3 n ){ float e = 0.; for( int j=0;j<5;j++ ){ float z = ( float( j )-2. )*7.5; vec3 q = vec3( clamp( p.x, ${(cx - 25).toFixed(1)}, ${(cx + 25).toFixed(1)} ), ${(gy + 10.6).toFixed(2)}, z )-p; float r = length( q ); e += max( dot( n, q/r ), 0. )*5.5/( r*r*.18+r*1.1+1. ) + .06/( r*.4+1. ); }
      vec3 dq = vec3( ${(cx + L / 2).toFixed(1)}, ${(gy + 4).toFixed(2)}, clamp( p.z,-13.,13. ) )-p; float dr = length( dq ); vec3 door = vec3( .80,.92,1.08 )*( .25+max( dot( n, dq/dr ), 0. ) )*26./( dr*dr*.35+22. ); return vec3( 1.,.965,.90 )*e*1.0 + door*1.7 + .07; }`;
  const vert = `varying vec3 vP, vN; void main(){ mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m*instanceMatrix;
    #endif
    vec4 w = m*vec4( position, 1. ); vP = w.xyz; vN = normalize( mat3( m )*normal ); gl_Position = projectionMatrix*viewMatrix*w; }`;
  const mk = (body, side = THREE.FrontSide) => new THREE.ShaderMaterial({ side, uniforms: { uNoise: { value: noise } }, vertexShader: vert, fragmentShader: `varying vec3 vP, vN; uniform sampler2D uNoise; ${lightGLSL} void main(){ vec3 n = normalize( vN )*( gl_FrontFacing ? 1. : -1. ); vec3 alb; vec3 p = vP; ${body} gl_FragColor = vec4( alb*lit( p, n ), 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const wall = mk(`vec2 uv = abs( n.y )>.7 ? p.xz : vec2( abs( n.x )>.7 ? p.z : p.x, p.y ); float fw = fwidth( uv.x )*4.; float rib = mix( .5+.5*sin( uv.x*20.94 ), .5, clamp( fw, 0., 1. ) ); vec4 t = texture2D( uNoise, uv*.06 ); float lower = smoothstep( ${(gy + 2.55).toFixed(2)}, ${(gy + 2.5).toFixed(2)}, p.y )*step( abs( n.y ), .5 );
      alb = mix( vec3( .46,.47,.46 ), vec3( .13,.165,.195 ), lower )*( .72+.34*rib )*( .78+.42*t.r ); float seam = smoothstep( .03+fwidth( uv.x ), .03, abs( fract( uv.x/6.+.5 )-.5 )*6. ); alb *= 1.-.4*seam; alb *= .55+.45*smoothstep( 0., 1.2, p.y-( ${gy.toFixed(3)} ) );`, THREE.BackSide);
  const steel = mk(`float xe = p.x-( ${cx.toFixed(2)} ), ce = cameraPosition.x-( ${cx.toFixed(2)} ); if( cameraPosition.z*sign( p.z ) > 20.5 && abs( p.z ) > 21. || ce*sign( xe ) > 26.5 && abs( xe ) > 27. ) discard; vec4 t = texture2D( uNoise, vec2( p.x+p.z, p.y )*.15 ); alb = vec3( .30,.31,.31 )*( .75+.4*t.r );`);
  // Shell: single-sided and facing inwards, so walls between the camera and the jet disappear
  const shell = new THREE.Mesh(new THREE.BoxGeometry(L, H, W), wall); shell.position.set(cx, gy + H / 2, 0); shell.geometry.deleteAttribute('uv'); { const idx = shell.geometry.index, keep = []; for (const gr of shell.geometry.groups) if (gr.materialIndex !== 0 && gr.materialIndex !== 3) for (let i = gr.start; i < gr.start + gr.count; i++) keep.push(idx.getX(i)); shell.geometry.setIndex(keep); shell.geometry.clearGroups(); } g.add(shell);
  // Front wall around the door opening
  const S = new THREE.Shape(); S.moveTo(-W / 2, 0); S.lineTo(W / 2, 0); S.lineTo(W / 2, H); S.lineTo(-W / 2, H); S.closePath(); const Hh = new THREE.Path(); Hh.moveTo(-14.5, .001); Hh.lineTo(-14.5, 8.6); Hh.lineTo(14.5, 8.6); Hh.lineTo(14.5, .001); Hh.closePath(); S.holes.push(Hh);
  const fw = new THREE.Mesh(new THREE.ShapeGeometry(S), mk('vec4 t = texture2D( uNoise, p.zy*.06 ); alb = vec3( .36,.37,.36 )*( .75+.4*t.r );', THREE.FrontSide)); fw.rotation.y = -Math.PI / 2; fw.position.set(cx + L / 2, gy, 0); g.add(fw);
  // Outside, seen through the door: bright, slightly out of focus apron and sky
  const out = new THREE.Mesh(new THREE.PlaneGeometry(60, 26), new THREE.ShaderMaterial({ side: THREE.FrontSide, uniforms: { uNoise: { value: noise } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4( position,1. ); }', fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; void main(){ float y = ( vUv.y-.31 )*26.; vec3 c = mix( vec3( 3.4,3.5,3.6 ), vec3( 1.9,2.5,3.5 ), smoothstep( 0.,12., y ) ); float t = .5+1.5*texture2D( uNoise, vec2( vUv.x*1.7,.3 ) ).r; c = mix( c, vec3( .62,.72,.70 ), smoothstep( t+.25, t-.25, y ) ); c = mix( c, vec3( 2.3,2.25,2.15 ), smoothstep( .1,-.1, y ) ); gl_FragColor = vec4( c,1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); out.rotation.y = -Math.PI / 2; out.position.set(cx + L / 2 + 14, gy + 5, 0); g.add(out);
  // Trusses, purlins, columns
  const boxes = [], bar = (a, b, t, d = t) => boxes.push([a, b, t, d]);
  for (let i = 0; i <= 6; i++) { const x = cx - L / 2 + .8 + i * (L - 1.6) / 6, y0 = gy + 10.9, y1 = gy + 12.9; bar([x, y0, -W / 2], [x, y0, W / 2], .16, .2); bar([x, y1, -W / 2], [x, y1, W / 2], .16, .2); const n = 18; for (let k = 0; k < n; k++) { const za = -W / 2 + k * W / n, zb = za + W / n / 2, zc = za + W / n; bar([x, y0, za], [x, y1, zb], .085); bar([x, y1, zb], [x, y0, zc], .085); } for (const s of [-1, 1]) bar([x, gy, s * (W / 2 - .25)], [x, y1, s * (W / 2 - .25)], .32, .34); }
  for (let k = 0; k <= 12; k++) { const z = -W / 2 + k * W / 12; bar([cx - L / 2, gy + 13.05, z], [cx + L / 2, gy + 13.05, z], .11, .2); }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, boxes.length), mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), X = V(1, 0, 0); boxes.forEach(([a, b, t, d], i) => { const A = V(...a), B = V(...b), D = B.clone().sub(A), l = D.length(); qq.setFromUnitVectors(X, D.normalize()); mm.compose(A.add(B).multiplyScalar(.5), qq, V(l, d, t)); im.setMatrixAt(i, mm); }); im.frustumCulled = false; top.add(im);
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(6.4, .09, .34), new THREE.MeshBasicMaterial({ color: C(15, 14.4, 13.2) }), strips.length); g.userData.lamp = lm.material; strips.forEach(([x, z], i) => lm.setMatrixAt(i, mm.makeTranslation(x, gy + 10.6, z))); lm.frustumCulled = false; top.add(lm);
  const hd = new THREE.InstancedMesh(new THREE.BoxGeometry(6.6, .16, .5), steel, strips.length); strips.forEach(([x, z], i) => hd.setMatrixAt(i, mm.makeTranslation(x, gy + 10.74, z))); hd.frustumCulled = false; top.add(hd);
  g.traverse(o => { o.castShadow = o.receiveShadow = false; if (o.material) packed(o.material); }); return g;
}

// ------------------------------------------------------------------------------------------------ night: what glows in the floor, the masts, and the rain
const WETLIGHT = `{ float pl = pool( vG ); reflectedLight.directDiffuse *= .18+.82*pl; reflectedLight.indirectDiffuse *= .30+.70*pl; reflectedLight.directSpecular = vec3( 0. ); vec3 vw = normalize( uCamG-vG ), nw = normalize( inverseTransformDirection( normal, viewMatrix ) ), rw = reflect( -vw, nw ); rw.y = max( rw.y, .01 ); float nv = max( dot( nw, vw ), .03 ), a1 = max( material.roughness*material.roughness, .0035 ), a2 = a1*a1, fz = .02+.98*pow( 1.-nv, 5. ); vec3 sp = vec3( 0. );
        for( int i=0;i<${NM};i++ ){ vec3 l = mP[ i ]-vG; float r2 = dot( l, l ); l *= inversesqrt( r2 ); vec3 hv = normalize( l+vw ); float nh = dot( nw, hv ), q = nh*nh*( a2-1. )+1., fh = .02+.98*pow( 1.-max( dot( l, hv ), 0. ), 5. ); sp += min( a2/( 3.1416*q*q ), 700. )*fh*mK[ i ]*( .10+beam( -dot( l, mA[ i ] ) ) )/( r2*4.*max( nv, l.y ) ); }
        float raz = atan( rw.z, rw.x ), rt = .5+.5*cos( raz+2.55 ); ownSpec = ( ( vec3( .014,.020,.027 ) + vec3( .050,.028,.013 )*rt*rt*smoothstep( .6,.0, rw.y ) )*( 1.-material.roughness )*1.25 )*fz + vec3( .80,.93,1. )*min( sp*${(FLOOD * 1.15).toFixed(1)}, 14. ); }`;

function buildMasts(uniforms) {
  const g = new THREE.Group(); g.name = 'masts'; const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), n = 8, inst = (geo, mat, k) => { const m = new THREE.InstancedMesh(geo, mat, k); m.frustumCulled = false; g.add(m); return m; };
  const shade = c => packed(new THREE.ShaderMaterial({ uniforms: { c: { value: c } }, vertexShader: 'varying vec3 vN; varying float vY; void main(){ vec4 p = modelMatrix*instanceMatrix*vec4( position, 1. ); vN = mat3( instanceMatrix )*normal; vY = p.y; gl_Position = projectionMatrix*viewMatrix*p; }', fragmentShader: 'varying vec3 vN; varying float vY; uniform vec3 c; void main(){ gl_FragColor = vec4( c*( .5+.3*normalize( vN ).x )*( .55+.9*smoothstep( 13.,-2., vY ) ), 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  const steel = shade(C(.050, .056, .062)), pole = inst(new THREE.CylinderGeometry(.085, .19, MAST_H - .5, 10).translate(0, (MAST_H - .5) / 2, 0), steel, NM), rail = inst(new THREE.BoxGeometry(3.3, .10, .10), steel, NM * 3), box = inst(new THREE.BoxGeometry(.62, .46, .20).translate(0, 0, -.115), steel, NM * n), lamp = inst(new THREE.PlaneGeometry(.52, .36), packed(new THREE.MeshBasicMaterial({ color: C(26, 29, 31) })), NM * n);
  // The glare of a lamp in wet air, seen in a lens: round glow with faint rays; it is only strong for somebody who stands in the beam
  const flare = inst(new THREE.PlaneGeometry(2, 2), packed(new THREE.ShaderMaterial({ ...GLOW, vertexShader: `attribute vec3 aAim; varying vec2 vQ; varying float vK; void main(){ vQ = position.xy; vec3 p = instanceMatrix[ 3 ].xyz, e = cameraPosition-p; float d = length( e ); e /= d; vK = .10+.90*smoothstep( .05,.95, dot( e, aAim ) ); vec4 c = viewMatrix*vec4( p+e*.5, 1. ); c.xy += position.xy*( 2.1+d*.035 ); gl_Position = projectionMatrix*c; }`, fragmentShader: 'varying vec2 vQ; varying float vK; void main(){ float r = length( vQ ); if( r > 1. ) discard; float a = atan( vQ.y, vQ.x ), ray = pow( .5+.5*cos( a*6.+.35 ), 26. )*.8+pow( .5+.5*cos( a*14.+1.1 ), 14. )*.22, f = 1.-smoothstep( .35,1., r ); gl_FragColor = vec4( vec3( .78,.92,1. )*vK*f*( .055/( r*r*7.+.05 )+ray*.16/( r*3.+.25 ) ), 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })), NM), aim = new Float32Array(NM * 3); flare.renderOrder = 1200;
  MASTS.forEach((m, i) => { const flat = V(m.a.x, 0, m.a.z).normalize(); q.setFromUnitVectors(Z, flat); pole.setMatrixAt(i, mm.compose(V(m.p.x, GY, m.p.z).addScaledVector(flat, -.35), q, V(1, 1, 1))); const side = V(1, 0, 0).applyQuaternion(q); for (let r = 0; r < 3; r++) rail.setMatrixAt(i * 3 + r, mm.compose(m.p.clone().addScaledVector(flat, -.28).add(V(0, (r - 1) * .62, 0)), q, V(1, 1, 1)));
    const tilt = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.asin(-m.a.y))); for (let k = 0; k < n; k++) { const at = m.p.clone().addScaledVector(side, ((k % 4) - 1.5) * .80).add(V(0, k < 4 ? .32 : -.32, 0)); box.setMatrixAt(i * n + k, mm.compose(at, tilt, V(1, 1, 1))); lamp.setMatrixAt(i * n + k, mm); } m.a.toArray(aim, i * 3); flare.setMatrixAt(i, mm.makeTranslation(m.p.x, m.p.y, m.p.z)); }); flare.geometry.setAttribute('aAim', new THREE.InstancedBufferAttribute(aim, 3));
  // Blue edge lights of the taxiway, low on the ground
  const edge = []; for (let x = -190; x <= 170; x += 15) for (const z of [-46, 46]) edge.push([x, z]); const blue = inst(new THREE.SphereGeometry(.11, 8, 6), packed(new THREE.MeshBasicMaterial({ color: C(.25, 1.1, 7.5) })), edge.length); edge.forEach(([x, z], i) => blue.setMatrixAt(i, mm.makeTranslation(x, GY + .24, z)));
  g.traverse(o => { o.castShadow = o.receiveShadow = false; }); return g;
}

// Falling drops, rain curtains farther away, rings and splashes on the ground. All of it moves in the vertex shader from a few fixed random numbers;
// over a held picture it is drawn alone, hidden by the stored depth of that picture (HELD). Nothing falls under the wings: the baked shade of the
// floor tells where the aircraft keeps the rain off.
export const HELD = { t: { value: null }, k: { value: new THREE.Vector3() } };
const SEEN = 'uniform highp sampler2D tHeld; uniform vec3 uHeld; float seen(){ return uHeld.z < .5 ? 1. : step( gl_FragCoord.z, textureLod( tHeld, gl_FragCoord.xy*uHeld.xy, 0. ).r ); }';
function buildRain(ground, uniforms) {
  const g = new THREE.Group(); g.name = 'rain'; const G = ground.userData.uniforms, res = { value: new THREE.Vector2(1, 1) }, U = { uTime: uniforms.uTime, uNoise: uniforms.uNoise, uAO: G.uAO, uAOBox: G.uAOBox, uHasAO: G.uHasAO, uRes: res, tHeld: HELD.t, uHeld: HELD.k }, END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const HEAD = `uniform float uTime, uHasAO; uniform sampler2D uNoise, uAO; uniform vec4 uAOBox; uniform vec2 uRes; ${MASTGLSL} ${GROUND.night.slice(GROUND.night.indexOf('float puddle'), GROUND.night.indexOf('void ground'))}
    vec2 h2( vec2 p ){ vec3 q = fract( vec3( p.xyx )*vec3( .1031,.1030,.0973 ) ); q += dot( q, q.yzx+33.33 ); return fract( ( q.xx+q.yz )*q.zy ); }
    float dry( vec2 p ){ if( uHasAO < .5 ) return 0.; vec2 u = ( p-uAOBox.xy )/uAOBox.zw; if( u != clamp( u, 0., 1. ) ) return 0.; return smoothstep( .32,.52, textureLod( uAO, u, 0. ).r ); }
    // light on a drop at p, seen from the direction e: water throws most of it forwards, so rain in front of a lamp is brightest
    float wetlight( vec3 p, vec3 e ){ float s = 0.; for( int i=0;i<${NM};i++ ){ vec3 l = mP[ i ]-p; float r2 = dot( l, l ); l *= inversesqrt( r2 ); float f = max( -dot( l, e ), 0. ); s += mK[ i ]*( .05+beam( -dot( l, mA[ i ] ) ) )*( .35+2.6*f*f*f*f )/( r2+6. ); } return s*${(FLOOD * .5).toFixed(2)}; }`;
  const mat = (vertexShader, fragmentShader) => packed(new THREE.ShaderMaterial({ ...GLOW, side: THREE.DoubleSide, uniforms: U, vertexShader: HEAD + vertexShader, fragmentShader: SEEN + fragmentShader.replace(/END/, END) }));
  const layer = (count, seedN, material, order, geo) => { const b = new THREE.InstancedBufferGeometry(); if (geo) { b.index = geo.index; b.attributes.position = geo.attributes.position; b.attributes.uv = geo.attributes.uv; } else { b.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); b.setIndex([0, 1, 2, 0, 2, 3]); } const s = new Float32Array(count * 4); let r = seedN; for (let i = 0; i < s.length; i++) { r = (r * 16807) % 2147483647; s[i] = r / 2147483647; } b.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); b.instanceCount = count; const m = new THREE.Mesh(b, material); m.frustumCulled = false; m.renderOrder = order; m.userData.full = count; m.onBeforeRender = r => { const t = r.getRenderTarget(); if (t) res.value.set(t.width, t.height); else r.getDrawingBufferSize(res.value); }; g.add(m); return m; };
  // 1 drops: each keeps its own place in the world while the block of rain goes along with the camera; thinner than a pixel means fainter, not broken
  layer(3700, 7, mat(`attribute vec4 aS; varying vec2 vQ; varying float vL; void main(){ vec3 box = vec3( 46.,14.5,46. ), v = vec3( 1.5,-9.2,.6 )*( .82+.36*aS.w ); vec3 q = aS.xyz*box*1.37+v*uTime, f = vec3( -viewMatrix[ 0 ].z, 0., -viewMatrix[ 2 ].z ); vec2 c = cameraPosition.xz+f.xz*17.-23., w = mod( q.xz-c, box.xz ); vec3 p = vec3( c.x+w.x, ${GY.toFixed(3)}+mod( q.y, box.y ), c.y+w.y ), e = cameraPosition-p; float d = length( e ); e /= d; vec2 ed = min( w, box.xz-w );
      float L = wetlight( p, e )*mix( .70, 1., smoothstep( 8.,24., d ) )*smoothstep( 0.,5., min( ed.x, ed.y ) )*smoothstep( .9,2.6, d ); if( p.y < ${(GY + 2.3).toFixed(3)} ) L *= 1.-dry( p.xz ); vec4 A = projectionMatrix*viewMatrix*vec4( p, 1. ), B = projectionMatrix*viewMatrix*vec4( p-normalize( v )*( .34+.30*aS.w ), 1. ); vQ = position.xy; if( A.w < .3 || B.w < .3 || L < .004 ){ gl_Position = vec4( 2.,2.,2.,1. ); return; }
      vec2 s = ( B.xy/B.w-A.xy/A.w )*uRes, nrm = normalize( vec2( -s.y, s.x )+1e-6 ); float wide = .0042*projectionMatrix[ 1 ][ 1 ]*uRes.y/A.w, px = max( wide, 1.35 ); vL = min( L, 9. )*min( 1., wide/px+.10 ); vec4 P = mix( A, B, position.y ); P.xy += nrm*position.x*px/uRes*P.w; gl_Position = P; }`,
    `varying vec2 vQ; varying float vL; void main(){ float a = ( 1.-vQ.x*vQ.x )*smoothstep( 0.,.25, vQ.y )*smoothstep( 1.,.45, vQ.y ); gl_FragColor = vec4( vec3( .78,.92,1. )*vL*a*.255*seen(), 1. );END}`), 1300);
  // 2 curtain: a ring around the camera carries the rain too far away to draw drop by drop; only visible where a beam lights them
  const tube = R => new THREE.CylinderGeometry(R, R, 1, 72, 12, true); [[27, .080, 1]].forEach(([R, k, i]) => layer(1, 3 + i, mat(`varying vec3 vC; varying float vL; void main(){ vec3 p = vec3( cameraPosition.x+position.x, ${GY.toFixed(3)}+uv.y*16., cameraPosition.z+position.z ); vec3 e = normalize( cameraPosition-p ); vL = wetlight( p, e )*smoothstep( 0.,.12, uv.y )*smoothstep( 1.,.75, uv.y ); vC = vec3( uv.x*${(R * .8).toFixed(0)}.+uv.y*.22, uv.y*.11+uTime*.066, uv.y ); gl_Position = projectionMatrix*viewMatrix*vec4( p, 1. ); }`,
    `varying vec3 vC; varying float vL; uniform sampler2D uNoise; void main(){ if( vL < .01 ) discard; float n = texture2D( uNoise, vC.xy ).a*.6+texture2D( uNoise, vC.xy*vec2( 2.,1.3 )+.37 ).a*.4, s = smoothstep( .54,.70, n ); gl_FragColor = vec4( vec3( .72,.88,1. )*min( vL, 6. )*s*s*${k.toFixed(2)}*seen(), 1. );END}`), 1290 + i, tube(R)));
  // 3 rings where drops meet the water, 4 the small crowns they throw up
  const PLACE = `float per = .55+.5*aS.z, cyc = uTime/per+aS.w*37., id = floor( cyc ), t = cyc-id; vec2 at = vec2( -31.,-19. )+vec2( 44.,38. )*h2( aS.xy*431.+id*vec2( 7.13,3.71 ) ); float pd = puddle( at ), open = 1.-dry( at );`;
  layer(1800, 77, mat(`attribute vec4 aS; varying vec2 vQ; varying vec3 vD; varying float vL, vT; void main(){ ${PLACE} vec3 p = vec3( at.x, ${(GY + .006).toFixed(3)}, at.y ), e = cameraPosition-p; float d = length( e ); vQ = vec2( position.x, position.y*2.-1. ); p.xz += vQ*( .05+.24*sqrt( t ) ); vT = t; vD = e/d; vL = pool( p )*open*( .12+.88*pd )*smoothstep( 46.,14., d ); gl_Position = vL < .01 ? vec4( 2.,2.,2.,1. ) : projectionMatrix*viewMatrix*vec4( p, 1. ); }`,
    `varying vec2 vQ; varying vec3 vD; varying float vL, vT; void main(){ float r = length( vQ ); if( r > 1. ) discard; float w = max( .10, fwidth( r )*1.1 ), a = exp( -pow( ( r-.86 )/w, 2. ) )+.5*exp( -pow( ( r-.52 )/w, 2. ) ); vec2 u = vQ/max( r, .05 ); float side = .30+.70*max( 0., -dot( u, normalize( vD.xz ) ) ), fr = .10+.90*pow( 1.-vD.y, 3. ); gl_FragColor = vec4( vec3( .75,.90,1. )*vL*a*side*fr*( 1.-vT )*( 1.-vT )*min( 1., .10/w )*.30*seen(), 1. );END}`), 1280);
  layer(1000, 1234, mat(`attribute vec4 aS; varying vec2 vQ; varying float vL, vT; void main(){ ${PLACE} t = min( t*per/.24, 1.001 ); float sz = ( .022+.034*aS.x )*( .55+.45*t ); vec3 p = vec3( at.x, ${(GY + .004).toFixed(3)}, at.y ), e = cameraPosition-p; float d = length( e ); vec2 r = normalize( vec2( viewMatrix[ 0 ].x, viewMatrix[ 2 ].x )+1e-5 ); p.xz += r*position.x*sz; p.y += position.y*sz*2.1; vQ = position.xy; vT = t; float px = sz*projectionMatrix[ 1 ][ 1 ]*uRes.y*.5/d; vL = min( wetlight( p, e/d ), 6. )*open*smoothstep( 1.,.0, t )*min( 1., px*.55 )*smoothstep( 50.,20., d ); gl_Position = t > 1. || vL < .01 ? vec4( 2.,2.,2.,1. ) : projectionMatrix*viewMatrix*vec4( p, 1. ); }`,
    `varying vec2 vQ; varying float vL, vT; void main(){ float top = mix( .35,1., sin( min( vT*1.4, 1. )*2.2 ) ), y = vQ.y/max( top, .1 ), rim = exp( -pow( ( abs( vQ.x )-.10-.32*y )*4., 2. ) )*( 1.-smoothstep( .3,1., y ) )*.5, mid = exp( -vQ.x*vQ.x*9. )*( 1.-smoothstep( .2,.95, y ) ), foot = exp( -pow( vQ.y*7., 2. ) )*( 1.-abs( vQ.x ) ); gl_FragColor = vec4( vec3( .80,.93,1. )*vL*( rim+mid+foot*.7 )*.55*seen(), 1. );END}`), 1310);
  // Slower graphics: fewer drops; with a coarser picture both look just as dense
  g.userData.cheap = on => { for (const m of g.children) m.geometry.instanceCount = m.userData.full > 1 ? Math.round(m.userData.full * (on ? .45 : 1)) : 1; }; return g;
}

// The light in the rain changes slowly across the picture, so it is worked out once in a small picture and looked up by sky and ground.
// Without the post chain (tiled 4K pictures) both work it out themselves.
class AirMap {
  constructor(uniforms) { this.u = uniforms; uniforms.uAirMap = { value: null }; uniforms.uAirPx = { value: new THREE.Vector3() }; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uNoise: uniforms.uNoise, uInv: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } }, fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; uniform mat4 uInv; uniform vec3 uEye; ${MASTGLSL}${AIRGLSL.slice(0, AIRGLSL.indexOf('uniform sampler2D uAirMap'))} void main(){ vec4 f = uInv*vec4( vUv*2.-1., 1., 1. ); vec3 d = normalize( f.xyz/f.w-uEye ); float t = ( ${GY.toFixed(3)}-uEye.y )/( abs( d.y ) < 1e-5 ? 1e-5 : d.y ); gl_FragColor = vec4( air( uEye, d, t > 0. ? min( t, 160. ) : 160. ), 1. ); }` }); }
  draw(r, camera, w, h, k) { const a = Math.max(2, Math.round(w / k)), b = Math.max(2, Math.round(h / k)); if (this.rt.width !== a || this.rt.height !== b) this.rt.setSize(a, b); const U = this.mat.uniforms; U.uEye.value.setFromMatrixPosition(camera.matrixWorld); U.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); fullscreen(r, this.mat, this.rt); this.u.uAirMap.value = this.rt.texture; this.u.uAirPx.value.set(1 / w, 1 / h, 1); }
  off() { this.u.uAirPx.value.z = 0; }
  dispose() { this.rt.dispose(); this.mat.dispose(); }
}

// ------------------------------------------------------------------------------------------------ assembly
const skyMesh = (name, uniforms, envPass, amb) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: !envPass, depthFunc: THREE.LessEqualDepth, uniforms, defines: envPass ? { ENV_PASS: 1 } : {}, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*vec4( mat3( viewMatrix )*position, 1. ); gl_Position = p.xyww; }', fragmentShader: `varying vec3 vD; uniform vec3 uSun; uniform float uTime; uniform sampler2D uNoise; ${SKY[name]} uniform mat3 uAtt; uniform vec2 uSat; void main(){ vec3 c = sky( normalize( uAtt*vD ) ); c = clamp( c, 0., 400. );${envPass && name === 'sunset' ? ' c = mix( vec3( dot( c, vec3( .2126,.7152,.0722 ) ) ), c, uSat.x )*uSat.y;' : ''} if( !( c.r+c.g+c.b >= 0. ) ) c = vec3( 0. );${amb ? ` c = mix( vec3( dot( c, vec3( .2126,.7152,.0722 ) ) ), c, ${amb[0].toFixed( 3 )} )*${amb[1].toFixed( 3 )} + ${amb[2].toFixed( 3 )};` : ''}\n#ifndef ENV_PASS\n c += ( fract( 52.9829189*fract( dot( gl_FragCoord.xy, vec2( .06711056,.00583715 ) ) ) )-.5 )*.004*( .2+c );\n#endif\n gl_FragColor = vec4( c, 1. );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = envPass ? -1000 : 1000; m.name = 'sky'; if (!envPass) packed(m.material); return m; };

function groundMesh(name, spec, uniforms, groundY) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5, metalness: 0, side: THREE.FrontSide }), G = spec.ground, wet = name === 'night';
  Object.assign(uniforms, { uFade: { value: new THREE.Vector2(...G.fade) }, uAO: { value: null }, uAOBox: { value: new THREE.Vector4(-23, -11, 26, 22) }, uAOMix: { value: 1 }, uHasAO: { value: 0 }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflK: { value: 0 }, uScreen: { value: new THREE.Vector2(1, 1) }, uCamG: { value: new THREE.Vector3() }, uKeyL: { value: new THREE.Vector3(0, 1, 0) }, uPen: { value: 0 }, uTyre: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, .1, 1)) }, uTyreK: { value: 0 } });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <project_vertex>', '#include <project_vertex>\n vG = ( modelMatrix*vec4( transformed, 1. ) ).xyz;')
      // The floor casts no shadow, so it needs no offset against shadowing itself: with one, a low sun moves the shadow away from the tyres
      .replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', '0.'));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nfloat gCov = 0.; varying vec3 vG; uniform vec3 uSun, uCamG; uniform float uTime, uReflK, uAOMix, uHasAO; uniform sampler2D uNoise, uRefl, uAO; uniform vec2 uFade, uScreen; uniform mat4 uReflM; uniform vec4 uAOBox, uTyre[ 3 ]; uniform vec3 uKeyL; uniform float uPen, uTyreK; vec3 gAlb; float gRough, gBump;\n#define BELOW\n${SKY[name]} ${GROUND[name]}`)
      // Edges get softer with the distance to the aircraft (measured to its long axis), as under a real sun
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord', '0., min( directionalLightShadow.shadowRadius+uPen*max( 0., -vG.z*sign( uKeyL.z ) )/max( abs( uKeyL.z ), .2 ), 18. ), vDirectionalShadowCoord'))
      .replace('#include <map_fragment>', 'gAlb = vec3( .2 ); gRough = .5; gBump = 0.; ground( vG.xz, gAlb, gRough, gBump ); diffuseColor.rgb = gAlb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( gRough, .04, 1. );')
      .replace('#include <normal_fragment_maps>', `if( gBump > .001 ){ vec2 bp = vG.xz*3.1; float dz = clamp( 1.-length( vViewPosition )/45., 0., 1. ); vec2 e = vec2( .004,0. ); float h0 = texture2D( uNoise, bp ).a, hx = texture2D( uNoise, bp+e.xy ).a, hy = texture2D( uNoise, bp+e.yx ).a; normal = normalize( normal + mat3( viewMatrix )*vec3( h0-hx, 0., h0-hy )*gBump*.9*dz ); }`)
      .replace('#include <aomap_fragment>', `float gao = 1.; if( uHasAO > .5 ){ vec2 au = ( vG.xz-uAOBox.xy )/uAOBox.zw; vec2 ed = smoothstep( vec2( 0. ), vec2( .06 ), au )*smoothstep( vec2( 0. ), vec2( .06 ), 1.-au ); vec2 t = texture2D( uAO, au ).rg; gao = 1.-mix( t.r, t.g, uAOMix )*ed.x*ed.y; }
        // where the tyres stand: the gap closes to nothing there, much finer than the baked map above can show
        float core = 0., near = 0.; if( uTyreK > 0. && abs( vG.z ) < 3. && abs( vG.x+7.8 ) < 6. ) for( int i=0;i<3;i++ ){ vec2 q = vG.xz-uTyre[ i ].xy; float R = uTyre[ i ].w, gap = R-sqrt( max( R*R-q.x*q.x, 0. ) ), side = max( abs( q.y )-uTyre[ i ].z, 0. ), d = length( vec2( max( abs( q.x )-R*.18, 0. )*.75, side ) ); core = max( core, exp( -gap*22.-side*side*900. )*step( abs( q.x ), R ) ); near = max( near, exp( -d*d/( R*R*.26 ) ) ); }
        core *= uTyreK; near *= uTyreK; gao *= ( 1.-.65*near )*( 1.-.92*core ); reflectedLight.directDiffuse *= ( 1.-.9*core )*( 1.-.45*near ); reflectedLight.directSpecular *= ( 1.-.95*core )*( 1.-.88*near ); /* the tyre itself is in the way of the lamp mirrored under it */
        reflectedLight.indirectDiffuse *= gao; float fr = .04+.96*pow( 1.-saturate( dot( geometryNormal, geometryViewDir ) ), 5. ); vec3 ownSpec = reflectedLight.indirectSpecular*mix( .35+.65*gao, 1., smoothstep( .1,.0, material.roughness ) );
        ${name === 'night' ? WETLIGHT : name === 'hangar' ? `{ vec3 rw = reflect( normalize( vG-uCamG ), normalize( inverseTransformDirection( normal, viewMatrix ) ) ); rw.y = max( rw.y, .02 ); float tt = 10.6/rw.y; vec2 hp = vG.xz+rw.xz*tt; float bl = .06+material.roughness*tt*.16; vec2 cell = vec2( abs( mod( hp.x+32.5+4.6, 9.2 )-4.6 ), abs( mod( hp.y+3.75, 7.5 )-3.75 ) ); vec2 bx = smoothstep( vec2( 3.2,.17 )+bl, vec2( 3.2,.17 )-bl, cell )*vec2( min( 1., 3.2/bl ), min( 1., .17/bl*1.1 ) ); float inside = step( abs( hp.x+9.5 ), 27.6 )*step( abs( hp.y ), 18.7 ); float dt2 = ( 19.5-vG.x )/max( rw.x, 1e-3 ); vec3 dp = vG+rw*dt2; float dr = rw.x > .001 ? smoothstep( 14.5+bl, 14.5-bl, abs( dp.z ) )*smoothstep( 6.9+bl, 6.9-bl, dp.y ) : 0.; float fz = .04+.96*pow( 1.-saturate( dot( geometryNormal, geometryViewDir ) ), 5. ); ownSpec = ( vec3( 13.,12.5,11.5 )*bx.x*bx.y*inside + vec3( 2.6,2.9,3.3 )*dr + vec3( .16,.165,.16 ) )*fz*( 1.-material.roughness*.8 ); }` : ''}
        #ifdef PLANAR
          ${wet ? 'vec4 rp_ = uReflM*vec4( vG, 1. ); vec2 su = rp_.xy/rp_.w*.5+.5;' : 'vec2 su = gl_FragCoord.xy/uScreen;'} su.x = 1.-su.x; vec2 wob = ( texture2D( uNoise, vG.xz*2.3 ).ag-.5 )*gBump*.02${wet ? ' + ( texture2D( uNoise, vG.xz*3.7 ).rg-.5 )*.006' : ''}; float lod = clamp( material.roughness*7.5, .0, 6. ); vec4 R = vec4( 0. ); float px = exp2( lod )/uScreen.y; ${wet ? 'for( int i=0;i<4;i++ ){ vec2 o = vec2( float( i&1 )-.5, ( float( i )-1.5 )*1.6 ); R += textureLod( uRefl, su+wob+o*px*1.3, lod )*.25; } gCov = R.a;' : 'for( int i=0;i<4;i++ ){ vec2 o = vec2( float( i&1 )-.5, float( i>>1 )-.5 ); R += textureLod( uRefl, su+wob+o*px*vec2( 1.,1.6 ), lod )*.25; }'}
          ${name === 'studio' ? 'reflectedLight.directSpecular *= 1.-.92*R.a*pow( near, .12 ); /* around the tyres: where the floor mirrors a wheel it cannot mirror the lamp behind it */ ' : ''}float k = fr*( 1.-material.roughness*.65 )*uReflK; ownSpec = ownSpec*( 1.-R.a ) + R.rgb*k;
        #endif
        reflectedLight.indirectSpecular = ownSpec*( 1.-.95*core )*( 1.-.82*near );${name === 'sunset' ? ' reflectedLight.indirectSpecular *= uGndK; reflectedLight.indirectDiffuse *= uGndK; if( uGndK > 1. ){ vec3 sh_ = reflectedLight.indirectDiffuse; reflectedLight.indirectDiffuse = mix( vec3( dot( sh_, vec3( .2126,.7152,.0722 ) ) ), sh_, .45 ); }' : ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n { vec3 rd = vG-uCamG; float dist = length( vG.xz-vec2( -9.46,0. ) ); float f = smoothstep( uFade.x, uFade.y, dist ); vec3 dd = normalize( rd ); vec3 far = sky( normalize( vec3( dd.x, ${name === 'sunset' ? 'max( min( dd.y, -.0045 ), -.05 )' : 'dd.y'}, dd.z ) ) ); gl_FragColor.rgb = mix( gl_FragColor.rgb, far, ${name === 'sunset' ? '1.-exp( -max( dist-40., 0. )*.0022 )*( 1.-f )' : wet ? '1.-exp( -max( dist-45., 0. )*.0075 )*( 1.-f )' : 'f'} );${wet ? ' { float el = -dd.y/max( length( dd.xz ), 1e-4 ); if( el < .24 && dist < 58. && gRough < .34 && gCov < .99 ) gl_FragColor.rgb += town( atan( dd.z, dd.x ), el, 1. )*( 1.-gCov )*( .85+.3*texture2D( uNoise, vG.xz*.35 ).r )*smoothstep( 58.,24., dist )*smoothstep( .34,.02, gRough )*smoothstep( .24,.19, el )*1.1; gl_FragColor.rgb += airAt( uCamG, dd, length( rd ) )*.35; }' : ''} }`); };
  packed(m); const g = new THREE.Mesh(new THREE.CircleGeometry(name === 'sunset' ? 1500 : wet ? 900 : name === 'hangar' ? 70 : 60, 96), m); g.rotation.x = -Math.PI / 2; g.position.y = groundY; g.receiveShadow = true; g.castShadow = false; g.name = 'ground'; g.renderOrder = 900; g.userData.uniforms = uniforms; return g;
}

const pmremCache = new WeakMap();
function environmentMap(renderer, name, spec, uniforms, hangar, size, glass = false) {
  let c = pmremCache.get(renderer); if (!c) pmremCache.set(renderer, c = {}); const k = name + size + (glass ? 'glass' : ''); if (c[k]) return c[k];
  const s = new THREE.Scene(), tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const pm = new THREE.PMREMGenerator(renderer); let rt;
  const sky = skyMesh(name, { ...uniforms, uTime: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uAtt: { value: new THREE.Matrix3() } }, true, spec.ambient); s.add(sky); if (spec.tent) spec.tent(s, glass);
  if (hangar) { const par = hangar.parent; s.add(hangar); const lamp = hangar.userData.lamp; lamp.color.multiplyScalar(3.2); const gm = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: C(.36, .352, .335) /* what the lit floor and the bright apron throw back up: without it the body splits into light and black at the chine */ })); gm.rotation.x = -Math.PI / 2; gm.position.set(-9.5, -1.695, 0); s.add(gm); rt = pm.fromScene(s, spec.envSigma, .1, 200, { size, position: V(-9.5, 1.2, 0) }); lamp.color.multiplyScalar(1 / 3.2); if (par) par.add(hangar); else s.remove(hangar); }
  else rt = pm.fromScene(s, spec.envSigma, .1, 100, { size });
  renderer.toneMapping = tone; pm.dispose(); sky.geometry.dispose(); sky.material.dispose(); c[k] = rt.texture; return c[k];
}

// The runway's own map for any time of day. It keeps one target and one set of compiled passes, so a new time costs a few milliseconds and no
// material has to be set up again.
class DayMap {
  constructor(renderer, spec, uniforms, size) { this.r = renderer; this.size = size; this.pm = new THREE.PMREMGenerator(renderer); this.scene = new THREE.Scene(); this.sky = skyMesh('sunset', { ...uniforms, uTime: { value: 0 } }, true, spec.ambient); this.scene.add(this.sky); this.rt = null;
    const make = this.pm._allocateTargets; if (make) this.pm._allocateTargets = () => { const t = make.call(this.pm); const g = this.pm._ggxMaterial; if (g?.defines && g.defines.GGX_SAMPLES > 24) g.defines.GGX_SAMPLES = 24; /* this sky is smooth, 256 looks look the same and took 200 ms */ if (this.rt) { t.dispose(); return this.rt; } return t; }; }
  // Has the shaders built in the background, so that the first move of the slider does not stall
  warm() { try { const r = this.r, old = r.getRenderTarget(), tone = r.toneMapping; this.pm._setSize(this.size); this.rt ||= this.pm._allocateTargets(); const g = new THREE.Group(), geo = this.sky.geometry; g.add(new THREE.Mesh(geo, this.pm._ggxMaterial), new THREE.Mesh(geo, this.sky.material)); r.setRenderTarget(this.rt); r.toneMapping = THREE.NoToneMapping; r.compileAsync(g, new THREE.PerspectiveCamera()).catch(() => {}); r.setRenderTarget(old); r.toneMapping = tone; } catch { /* only a head start */ } }
  draw() { const r = this.r, tone = r.toneMapping, auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false; const t = this.pm.fromScene(this.scene, 0, .1, 100, { size: this.size }); if (this.rt && this.rt !== t) this.rt.dispose(); this.rt = t; r.toneMapping = tone; r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need; return t.texture; }
  dispose() { this.pm.dispose(); this.rt?.dispose(); this.sky.geometry.dispose(); this.sky.material.dispose(); }
}

// White lights along both edges of the runway; they come on as the sun goes down
function buildEdgeLights() {
  const at = []; for (let x = -480; x <= 480; x += 30) for (const z of [-23.4, 23.4]) at.push([x, z]); const m = new THREE.InstancedMesh(new THREE.SphereGeometry(.10, 8, 6), packed(new THREE.MeshBasicMaterial({ color: C(9, 7.6, 5.2) })), at.length), mm = new THREE.Matrix4(); at.forEach(([x, z], i) => m.setMatrixAt(i, mm.makeTranslation(x, GY + .26, z))); m.frustumCulled = false; m.name = 'edge-lights'; m.visible = false; return m;
}

export async function applyEnvironment({ renderer, scene, name = 'studio', lights = {}, harness = false, groundY = -1.695, quality = 'high' } = {}) {
  if (!SPEC[name]) name = 'studio'; const spec = { ...SPEC[name] }; installToneCurve(); const old = scene.userData.environment; if (old) old.dispose();
  const noise = noiseTexture(renderer), uniforms = { uSun: { value: (spec.sun || V(0, 1, 0)).clone() }, uTime: { value: 0 }, uNoise: { value: noise }, uAtt: { value: new THREE.Matrix3() }, uDrift: { value: new THREE.Vector2() }, uSat: { value: new THREE.Vector2(1, 1) }, uGndK: { value: 1 } }, group = new THREE.Group(); group.name = 'environment'; group.userData.environment = true;
  const airMap = name === 'night' ? new AirMap(uniforms) : null;
  if (name === 'sunset') { const d = dayAt(.5); Object.assign(uniforms, { uS: { value: d.c.map(c => V(...c)) }, uMoon: { value: MOON.clone() }, uNight: { value: new THREE.Vector2(1, 0) } }); }
  const hangar = name === 'hangar' ? buildHangar(noise) : null;
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = spec.exposure; GRAZE.value = spec.graze || 0; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.environment = environmentMap(renderer, name, spec, uniforms, hangar, quality === 'low' ? 256 : 512); scene.environmentIntensity = spec.envIntensity; scene.environmentRotation.set(0, 0, 0); scene.background = null;
  const dome = skyMesh(name, uniforms, false); group.add(dome); if (hangar) group.add(hangar); const ground = spec.ground ? groundMesh(name, spec, { ...uniforms }, groundY) : null; if (ground) group.add(ground); const moving = name === 'night' ? buildRain(ground, uniforms) : null; if (moving) { group.add(buildMasts(uniforms), moving); moving.userData.cheap(quality !== 'high'); } scene.add(group);
  const key = lights.key || new THREE.DirectionalLight(), fill = lights.fill || new THREE.DirectionalLight(); for (const l of [key, fill]) { if (!l.parent) scene.add(l); if (!l.target.parent) scene.add(l.target); l.target.position.copy(CENTER); }
  key.color.copy(spec.key.color); key.intensity = spec.key.intensity; key.castShadow = true; key.shadow.radius = spec.key.radius; key.shadow.bias = -.00025; key.shadow.normalBias = .018; fill.color.copy(spec.fill.color); fill.intensity = spec.fill.intensity; fill.castShadow = false;
  const kd = spec.key.dir.clone().normalize(), fd = spec.fill.dir.clone().normalize(), rot = new THREE.Matrix4(); key.position.copy(CENTER).addScaledVector(kd, 34); fill.position.copy(CENTER).addScaledVector(fd, 34);
  if (harness) { scene.traverse(o => { if (o.isHemisphereLight || o.isAmbientLight) o.intensity = 0; }); Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 4, far: 66 }); key.shadow.camera.updateProjectionMatrix(); }
  let below = 0, dirty = true, day = .5, dayMap = null, dayTimer = 0, dayLast = 0, speed = 1, lastTime = null, cheap = quality !== 'high'; const att = new THREE.Quaternion(), un = new THREE.Quaternion(), shadowAt = V(0, 0, 0), way = V(1, 0, 0), edge = name === 'sunset' ? buildEdgeLights() : null; if (edge) group.add(edge);
  // Lights and reflections follow the roll of the rig (camera underneath) and the attitude of the aircraft
  const rig = () => { rot.makeRotationX(below * Math.PI * .84).multiply(new THREE.Matrix4().makeRotationFromQuaternion(un)); key.position.copy(kd).applyMatrix4(rot).multiplyScalar(34).add(CENTER); fill.position.copy(fd).applyMatrix4(rot).multiplyScalar(34).add(CENTER); scene.environmentRotation.setFromRotationMatrix(rot); };
  const newDay = () => { dayTimer = 0; dayLast = performance.now(); dayMap ||= new DayMap(renderer, spec, uniforms, quality === 'low' ? 256 : 512); scene.environment = dayMap.draw(); };
  const env = { name, spec, group, ground, hangar, moving, /* moving: layers that go on over a held picture (Post.live) */ sky: dome, key, fill, uniforms, below: () => below, glass: spec.tent ? environmentMap(renderer, name, spec, uniforms, hangar, quality === 'low' ? 256 : 512, true) : null,
    // k: 0 = camera above, 1 = camera underneath. Rolls the whole light rig about the aircraft axis, as if the jet had been turned over under the lights.
    setBelow(k) { k *= spec.below; if (Math.abs(k - below) < .002 && !(k !== below && (k === 0 || k === 1))) return false; below = k; rig(); dirty = true; return true; },
    // Attitude of the aircraft in the air (aircraft axes to the world; identity = level): the jet stays where it is and the world turns about it.
    canFly: !ground, setAttitude(q) { if (ground || Math.abs(att.dot(q)) > 1 - 1e-9) return false; att.copy(q); un.copy(q).invert(); uniforms.uAtt.value.setFromMatrix4(rot.makeRotationFromQuaternion(q)); way.set(1, 0, 0).applyQuaternion(q); rig(); const l = key.position.clone().sub(CENTER).normalize(); if (l.distanceTo(shadowAt) > (cheap ? .012 : .003)) { shadowAt.copy(l); dirty = true; } return true; },
    setSpeed(k) { speed = Math.max(0, +k || 0); }, get speed() { return speed; },
    // Time of day on the runway: 0 night, .5 sunset, 1 midday. Light and sky follow at once, the reflections at most every 160 ms (slower graphics
    // 400 ms) and once more after the last change; then the page is asked for one more picture through env.changed.
    canSun: name === 'sunset', get sun() { return name === 'sunset' ? day : null; }, changed: null,
    setSun(k) { if (name !== 'sunset' || !(k >= 0) || Math.abs(k - day) < 1e-4) return false; day = Math.min(1, k); const d = dayAt(day); d.c.forEach((c, i) => uniforms.uS.value[i].set(...c)); uniforms.uSun.value.copy(d.sun); uniforms.uNight.value.set(d.lamps, d.moon); kd.copy(d.kd); fd.set(-d.kd.x * .65, .42, -d.kd.z).normalize(); { // at dusk the glow where the sun went down lights the aircraft, and the runway loses the sheen of the sky; by day the light in the shadows is less blue
      const b = day < .5 ? Math.exp(-(((day - .27) / .10) ** 2)) : 0, t = Math.min(1, Math.max(0, (day - .5) / .22)); fd.lerp(new THREE.Vector3(d.sun.x, .55, d.sun.z).normalize(), b).normalize(); uniforms.uSat.value.set(1 - .50 * t - .45 * b, 1 + .14 * t + .25 * b); uniforms.uGndK.value = 1 - .42 * b + 1.7 * t; }
      if (day === .5) { fd.copy(SPEC.sunset.fill.dir).normalize(); uniforms.uSat.value.set(1, 1); uniforms.uGndK.value = 1; }
      key.color.setRGB(...d.key.slice(0, 3)); key.intensity = d.key[3]; fill.color.setRGB(...d.fill.slice(0, 3)); fill.intensity = d.fill[3]; spec.exposure = renderer.toneMappingExposure = d.exposure; spec.burn = d.burn; GRAZE.value = day > .5 ? (day - .5) * 1.2 : 0; edge.visible = d.lamps > 1.001; edge.material.color.setRGB(9, 7.6, 5.2).multiplyScalar(Math.min(1, (d.lamps - 1) * 4)); spec.accent = 'light'; rig(); dirty = true;
      const gap = cheap ? 400 : 160, wait = performance.now() - dayLast; if (wait >= gap || harness) { clearTimeout(dayTimer); newDay(); } else if (!dayTimer) dayTimer = setTimeout(() => { if (scene.userData.environment !== env) return; newDay(); (env.changed || window.__viewer?.touch)?.(); }, gap - wait); return true; },
    // Shadow camera: square, tight around the given points, snapped to whole texels so the edge does not crawl.
    fitShadow(pts) { const cam = key.shadow.camera; key.updateMatrixWorld(); key.target.updateMatrixWorld(); cam.position.copy(key.position); cam.up.set(0, 1, 0); if (Math.abs(kd.y) > .98) cam.up.set(1, 0, 0); cam.lookAt(key.target.position); cam.updateMatrixWorld(); const inv = cam.matrixWorld.clone().invert(), v = V(0, 0, 0), b = new THREE.Box3(); const L = v.copy(key.position).sub(key.target.position).normalize().clone(); let far = 0; for (const p of pts) { b.expandByPoint(v.copy(p).applyMatrix4(inv)); if (ground && L.y > .05) far = Math.max(far, Math.min(70, Math.max(0, p.y - groundY) / L.y) - v.z); /* down to where its shadow meets the floor */ } const n = key.shadow.mapSize.x, w = Math.ceil((b.max.x - b.min.x + .5) * 4) / 4, h = Math.ceil((b.max.y - b.min.y + .5) * 4) / 4, tx = w / n, ty = h / n, cx = Math.round((b.min.x + b.max.x) / 2 / tx) * tx, cy = Math.round((b.min.y + b.max.y) / 2 / ty) * ty; cam.left = cx - w / 2; cam.right = cx + w / 2; cam.bottom = cy - h / 2; cam.top = cy + h / 2; cam.near = Math.max(1, -b.max.z - 1.5); cam.far = Math.max(far, -b.min.z) + 1.5; key.shadow.bias = -.0055 / (cam.far - cam.near); if (ground) { const u = ground.userData.uniforms; u.uKeyL.value.copy(L); u.uPen.value = (spec.key.soft || 0) / tx; } cam.updateProjectionMatrix(); key.shadow.normalBias = Math.max(tx, ty) * ( 1.2 + .55 * key.shadow.radius ); },
    update(camera, time) { uniforms.uTime.value = time; if (!ground) { const dt = lastTime === null ? time : Math.max(0, time - lastTime); lastTime = time; const l = Math.hypot(way.x, way.z) || 1; uniforms.uDrift.value.x += dt * speed * .012 * way.x / l; uniforms.uDrift.value.y += dt * speed * .012 * way.z / l; } if (ground) { ground.userData.uniforms.uTime.value = time; ground.userData.uniforms.uCamG.value.setFromMatrixPosition(camera.matrixWorld); } if (hangar) { const y = camera.matrixWorld.elements[13]; hangar.userData.top.visible = y < 8.6; } },
    get cheap() { return cheap; }, /* rain and mirror: simpler below high; clouds: only on low, they fill the picture and looked out of focus */ setCheap(on, soft = on) { cheap = !!on; moving?.userData.cheap(on); if (name !== 'altitude') return; const d = dome.material.defines; const mid = cheap && !soft; if (!!d.CHEAP === !!soft && !!d.MID === mid) return; delete d.CHEAP; delete d.MID; if (soft) d.CHEAP = 1; else if (mid) d.MID = 1; dome.material.needsUpdate = true; },
    // Called by the post chain right before and after it draws the scene (w, h: size of that picture)
    before(r, camera, w, h) { airMap?.draw(r, camera, w, h, cheap ? 6 : 5); }, after() { airMap?.off(); },
    takeDirty() { const d = dirty; dirty = false; return d; },
    dispose() { airMap?.dispose(); clearTimeout(dayTimer); dayMap?.dispose(); scene.remove(group); group.traverse(o => { o.geometry?.dispose(); if (o.material) o.material.dispose(); o.dispose?.(); }); if (scene.userData.environment === env) scene.userData.environment = null; } };
  if (env.canSun && !harness) dayTimer = setTimeout(() => { dayTimer = 0; if (scene.userData.environment !== env) return; dayMap ||= new DayMap(renderer, spec, uniforms, quality === 'low' ? 256 : 512); dayMap.warm(); }, 1500);
  scene.userData.environment = env; if (harness) { env.setBelow(0); const u = ground?.userData.uniforms; if (ground) ground.onBeforeRender = (r, s, cam) => { u.uCamG.value.setFromMatrixPosition(cam.matrixWorld); }; if (hangar) { const roof = hangar.userData.top; roof.children.forEach(c => { c.onBeforeRender = () => {}; }); } }
  return env;
}

// ------------------------------------------------------------------------------------------------ planar reflection of the jet in the floor
export class FloorReflection {
  constructor(size = 1024) { this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 }); this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.m = new THREE.Matrix4(); this.s = new THREE.Matrix4().makeScale(-1, 1, 1); }
  // Mirrors the camera in the floor and flips its x axis, so triangles keep their winding; the floor shader reads the result at 1 - x.
  render(renderer, scene, camera, env, exclude) {
    const g = env.ground; if (!g || !g.material.defines?.PLANAR || camera.matrixWorld.elements[13] <= g.position.y) return false; const y = g.position.y, c = this.cam;
    c.matrixWorld.copy(this.m.set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1)).multiply(camera.matrixWorld).multiply(this.s); c.matrix.copy(c.matrixWorld); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.matrixWorldAutoUpdate = false; c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrix.elements[8] *= -1; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.near = camera.near; c.far = camera.far;
    // On slower graphics the mirror on wet ground is drawn for every third picture while things move (those are smaller than the screen). The ground
    // looks it up through the camera it was drawn with, so the mirrored picture stays in its place in between
    const U = g.userData.uniforms, now = performance.now(), wide = renderer.getDrawingBufferSize(this.size ||= new THREE.Vector2()).x; if (env.cheap && env.spec.wet && this.skip > 0 && now - this.at < 100 && U.uScreen.value.x < wide * .9) { this.skip--; return true; } this.skip = 2; this.at = now; U.uReflM.value.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix);
    const old = renderer.getRenderTarget(), vis = exclude.map(o => o.visible), au = renderer.shadowMap.autoUpdate, nu = renderer.shadowMap.needsUpdate, col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha(); exclude.forEach(o => { if (!env.spec.wet || o === env.group) o.visible = false; }); /* wet ground also mirrors the flames */
    // the mirror on wet ground leaves out small pieces, on slower graphics everything but skin, wheels, glass and lamps: rain and ripples hide it anyway
    const lean = !!env.spec.wet, small = env.cheap; if (lean && !this.list) { this.list = []; scene.traverse(o => { if (o.userData.ends) this.list.push(o); }); this.hide = this.list.filter(o => !/^(skin|gearWhite|tyre|light|glassCanopy|nozzleMetal)/.test(o.name.split(':')[2] || 'skin')); } const seen = lean && small ? this.hide.filter(o => o.visible) : []; seen.forEach(o => { o.visible = false; }); const was = lean ? this.list.map(o => o.geometry.drawRange.count) : null; if (lean) this.list.forEach((o, i) => o.geometry.setDrawRange(0, Math.min(was[i], o.userData.ends[small ? 1 : 3])));
    renderer.setClearColor(0, 0); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(old); if (lean) this.list.forEach((o, i) => o.geometry.setDrawRange(0, was[i])); seen.forEach(o => { o.visible = true; }); renderer.setClearColor(col, al); exclude.forEach((o, i) => { o.visible = vis[i]; }); return true;
  }
  bind(env, on, w, h) { this.list = null; this.skip = 0; const g = env.ground; if (!g) return; { const n = env.cheap ? 384 : env.spec.wet ? 768 : 1024; if (this.rt.width !== n) this.rt.setSize(n, n); } if (env.cheap && !env.spec.wet) on = false; /* slower graphics mirror the aircraft only where it is wet */ const u = g.userData.uniforms, was = g.material.defines?.PLANAR; u.uRefl.value = this.rt.texture; u.uReflK.value = on ? env.spec.ground.reflect : 0; u.uScreen.value.set(w, h); if (!!was !== !!on) { g.material.defines = { ...(g.material.defines || {}) }; if (on) g.material.defines.PLANAR = 1; else delete g.material.defines.PLANAR; g.material.needsUpdate = true; } }
  dispose() { this.rt.dispose(); }
}
