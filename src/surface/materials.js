// All materials of the aircraft. createMaterials() -> { get(slot), setTime(t), setWear(x), setLights(x), setWet(k), setHud(o), exportMaps(size), dispose() }.
// setWet(k), 0..1: rain film and drops on skin, glass, tyres and gear. 0 removes the code from the shaders (three keeps both programs, so switching back is free).
// setHud({ on, pitch, roll, heading, throttle }), radians, throttle 0..1: live head-up symbols and cockpit pages. Nose up, right wing down and turning right are positive. Call it every frame; { on: false } puts everything back.
import * as THREE from 'three';
import { createLayout } from './layout.js';
import { bakeLines, bakeRegions, bakeCamo, bakeNoise, bakeFine } from './bake.js';
import { createSkin } from './skin.js';
import { extend } from './detail.js';
import { decalAtlas, screenTexture, livePage, digitStrip } from './markings.js';
import { HUD_PARS, HUD_DRAW } from './hud.js';

// Overrides of reference.json hex values, judged beside photos b25, c14 and c04: the sheet's greys look too blue once the sky reflects in them.
// b25 in full sun: light grey about 152,149,137, dark grey 90,87,85. nozzleMetal is the outer flap skin (a07, c10); the sheet's brown belongs to the inner tiles.
const TUNE = { bayInterior: '#c2c0b6', camoLight: '#949591', camoDark: '#747375', heatPanel: '#8e8d82', edgeTreatment: '#90918c', nozzleBand: '#7c7168', radome: '#949594', nozzleMetal: '#8a857c' };
const Q = { high: { line: 2048, region: 2048, noise: 512, decal: 2048, layers: 2 }, medium: { line: 2048, region: 1024, noise: 256, decal: 1024, layers: 2 }, low: { line: 1024, region: 1024, noise: 256, decal: 1024, layers: 1 } };

export async function createMaterials({ renderer, ref, quality = 'high', scene } = {}) {
  const timing = {}, step = (n, f) => { const t = performance.now(), v = f(); timing[n] = Math.round(performance.now() - t); return v; };
  const q = Q[quality] || Q.high, layout = step('layout', () => createLayout(ref)), col = k => TUNE[k] || ref.colours[k].hex, phys = o => new THREE.MeshPhysicalMaterial(o);
  const lines = step('lines', () => bakeLines(layout, q.line, q.layers)), region = step('region', () => bakeRegions(layout, q.region)), noise = step('noise', () => bakeNoise(q.noise)), camo = step('camo', () => bakeCamo(layout, noise)), fine = quality === 'high' ? step('fine', () => bakeFine(1024, noise)) : null, decal = step('decals', () => decalAtlas(q.decal));
  const skin = createSkin({ low: quality === 'low', textures: { lineA: lines.a, lineB: lines.b, region, camo, noise, fine }, colours: { cLight: col('camoLight'), cDark: col('camoDark'), cEdge: col('edgeTreatment'), cRadome: col('radome'), cHeat: col('heatPanel'), cTitan: col('nozzleBand') } });
  const shared = { rootInv: skin.userData.uniforms.uRootInv, uWet: skin.userData.uniforms.uWet, uWetT: skin.userData.uniforms.uWetT }, rain = { wet: true }, hud = { value: new THREE.Vector4() }, made = new Map([['skin', skin]]), screens = new Map(), strobes = [], glow = { value: 0 }, dx = (m, key, glsl, o = {}) => { m.userData.wet = o.wet; return extend(m, key, glsl, noise, { shared, ...o }); };
  const weave = (pitch, amp) => `float wf = clamp(1.6 - px / ${(pitch * .3).toFixed(6)}, 0., 1.); vec2 wq = fq * ${(Math.PI / pitch).toFixed(1)}; float wh = max(sin(wq.x) * (.6 + .4 * sin(wq.y * .5 + step(0., sin(wq.x)) * 3.14)), .0) + max(sin(wq.y), 0.) * .8; h += wh * ${amp} * wf; c *= 1. - .22 * wf * (1. - clamp(wh, 0., 1.)); vec4 wn = tri(3.); c *= .88 + wn.r * .24; ro += (wn.g - .5) * .1;`;
  const dusty = (k, r) => `vec4 n = tri(2.1), n2 = tri(11.); c *= 1. - ${k.toFixed(3)} * smoothstep(.45, .9, n.r * .6 + n2.g * .5); ro += (n.g - .5) * ${r.toFixed(3)} + (n2.r - .5) * ${(r * .6).toFixed(3)};`;
  const lens = (color, e) => { const m = phys({ color, roughness: .08, metalness: 0, clearcoat: 1, clearcoatRoughness: .03, emissive: color, emissiveIntensity: e }); m.userData.base = e; m.userData.isLight = true; m.userData.makeStrobe = () => { const s = lens(color, e); strobes.push(s); return s; }; return dx(m, 'lens', 'float rb = sin(fq.x * 1570.) * clamp(1.4 - px / .0009, 0., 1.); h += rb * .00012; c *= .8 + .2 * rb;'); };
  const DEF = {
    bay: () => dx(phys({ color: col('bayInterior'), roughness: .36, metalness: 0 }), 'paint', dusty(.06, .12)),
    gearWhite: () => dx(phys({ color: col('gearWhite'), roughness: .3, metalness: 0 }), 'paint2', dusty(.12, .18), rain),
    missile: () => dx(phys({ color: 0xc6cacd, roughness: .42, metalness: 0 }), 'paint3', dusty(.08, .14)), warnRed: () => dx(phys({ color: 0xa81f1a, roughness: .55, metalness: 0 }), 'paint4', dusty(.15, .2)),
    metalDark: () => dx(phys({ color: 0x54575a, roughness: .46, metalness: .85 }), 'mdark', dusty(.1, .14), rain), metalBare: () => dx(phys({ color: 0xacaeae, roughness: .33, metalness: 1 }), 'mbare', dusty(.12, .18) + 'ro += (nz(vec2(fq.x * 1.2, fq.y * 26.)).g - .5) * .2;', rain),
    oleo: () => dx(phys({ color: 0xe9ecef, roughness: .07, metalness: 1 }), 'oleo', 'vec4 n = tri(9.); ro += max(0., n.r - .6) * .25;'), brass: () => dx(phys({ color: 0xb8924c, roughness: .32, metalness: 1 }), 'brass', dusty(.25, .25)),
    fan: () => dx(phys({ color: 0x0b0b0c, roughness: .5, metalness: .6 }), 'fan', 'sA = .25;'),
    // Outer flap faces: satin heat-tinted metal, silver-grey to straw and brown towards the diagonal aft edges, a trace of blue just inside one clean, straight edge strip (a07, c04, c10).
    // de = distance inside the pentagon's aft edges in the rest pose (the atlas keeps it while the flap turns).
    nozzleMetal: () => dx(phys({ color: col('nozzleMetal'), roughness: .4, metalness: .8 }), 'nozzle', `
      float zr = abs(rp.z), dz = abs(zr - .65), de = (X + 16.82 - dz * .907) * .741, outer = step(0., N.y * (rp.y - .21)) * smoothstep(.25, .5, an.y) * step(X, -15.7), aft = step(X, -15.7);
      vec4 n = tri(.7), g = nz(vec2(X * .45, zr * 5.)); float soft = (n.r - .5) * .7 + (n.g - .5) * .3, hd = de + soft * .10 + (g.r - .5) * .05; c *= 1. + soft * .10; c = mix(c, c * vec3(.99, .895, .745), smoothstep(-.35, .45, soft + (g.r - .5) * .8 - (de - .35) * .5) * .55); ro += soft * .14 + (g.g - .5) * .05; // straw tint over the whole flap, stronger aft
      vec3 hot = mix(c, vec3(.40, .34, .25), smoothstep(.34, .10, hd) * .6); hot = mix(hot, vec3(.25, .185, .135), smoothstep(.15, .03, hd) * .7); hot = mix(hot, vec3(.19, .205, .24), smoothstep(.026, .0, abs(hd - .046)) * .5); hot = mix(hot, vec3(.33, .28, .22), smoothstep(-15.96, -15.86, X) * .4);
      float e1 = clamp((.022 - de) / px + .5, 0., 1.), cut = (clamp((de - .0205) / px + .5, 0., 1.) - clamp((de - .0235) / px + .5, 0., 1.)); hot = mix(hot, vec3(.15, .135, .12), e1 * .8); hot *= 1. - .6 * cut;
      vec3 side = mix(c * .62, mix(vec3(.245, .205, .165), vec3(.30, .28, .25), smoothstep(-16.05, -16.45, X)) * (1. + soft * .3), aft); c = mix(side, hot, outer); me = mix(.5, me, outer); ro = mix(.5 + soft * .1, ro + e1 * .1, outer);
      float inn = aft * step(N.y * (rp.y - .21), 0.) * smoothstep(.4, .7, an.y); float gap = inn * mix(smoothstep(.016, .008, abs(fract((zr - .217) / .1443 + .5) - .5) * .1443), .17, smoothstep(.008, .030, px)) * smoothstep(.028, .040, de); c = mix(c, mix(vec3(.105, .099, .092), vec3(.165, .160, .152), gap) * (1. + soft * .4), inn); me = mix(me, .2, inn); ro = mix(ro, .78, inn); // the carrier behind the inner tiles shows in their seams: nearly the tile colour, or the flap reads as boards
      sA = mix(1., .22, (1. - outer) * smoothstep(-15.7, -14.0, X)) * mix(1., 1.5, gap);`, rain), // the last factor fills the narrow seams between the tiles, which the baked occlusion leaves black
    // Inner faces: brown-grey perforated tiles, thin rust lines along the lengthwise seams, blotches of soot (a07). The side walls are much paler and go dark gradually with depth.
    nozzleInner: () => dx(phys({ color: 0x70675c, roughness: .74, metalness: .12 }), 'tiles', `
      float zr = abs(rp.z), wall = smoothstep(.6, .85, an.z) * step(X, -15.3) * smoothstep(.40, .43, abs(zr - .65)), zl = an.y > an.z ? p.z : p.y, sm = abs(fract((zr - .217) / .1443 + .5) - .5) * .1443;
      vec4 n = tri(1.1), n2 = tri(4.3), g = nz(vec2(p.x * .5, zl * 3.1)); float soft = (n.r - .5) * .6 + (n2.r - .5) * .4;
      c = mix(vec3(.176, .173, .167), vec3(.43, .41, .375), wall) * (1. + soft * mix(.22, .45, wall)); c *= 1. - smoothstep(.44, .86, n.g * .5 + n2.r * .35 + g.g * .15) * mix(.16, .5, wall); // soot, soft-edged and drawn out along the flow
      // Heat streaks run slantwise over the flap, across its seams: broad pale and brown bands with soft ends, and one or two flaked grey patches (a07).
      float flap = (1. - wall) * step(X, -15.3), sg = sign(rp.z) * (zr - .65); vec2 dq = vec2(p.x * .766 + sg * .643, sg * .766 - p.x * .643); vec4 d1 = nz(vec2(dq.x * .30, dq.y * 1.9) + .21), d2 = nz(vec2(dq.x * .55, dq.y * 6.3) + .57);
      float hs1 = smoothstep(.42, .74, d1.r * .7 + d2.r * .3), hs2 = smoothstep(.50, .80, d2.g * .6 + d1.g * .4), fl = smoothstep(.80 - min(px, .1), .83 + min(px, .1), n2.r * .35 + n.g * .65) * smoothstep(-16.2, -16.6, X); c = mix(c, vec3(.272, .268, .258), flap * hs1 * .6); c = mix(c, vec3(.180, .142, .108), flap * hs2 * .24); c = mix(c, vec3(.095, .096, .098), flap * fl * .55); c *= 1. - flap * smoothstep(-16.5, -15.7, X) * .25;
      float seam = flap * smoothstep(.1, .0, abs(an.x)); c = mix(c, vec3(.215, .118, .062), seam * smoothstep(.010, .001, sm) * smoothstep(.46, .72, g.r) * .22);
      vec2 hq = fq / .0098, r = vec2(1., 1.732), a = mod(hq, r) - r * .5, b = mod(hq - r * .5, r) - r * .5; float d = sqrt(min(dot(a, a), dot(b, b))) * .0098, k = smoothstep(.0016, .0040, px), dt = mix(clamp((.0019 - d) / px + .5, 0., 1.), .13, k); // perforations, averaged once they are smaller than a pixel
      float rimT = smoothstep(.93, .82, an.y) * smoothstep(.43, .40, abs(zr - .65)) * step(X, -15.3); // bevels and sides of the flap tiles: sooty, or a low sun draws them as thin bright lines that crawl
      float thin = smoothstep(.005, .014, px), up = step(.21, rp.y); rimT *= 1. - .65 * thin * (1. - up); // seams finer than a pixel fade to their average
      c *= mix(1. - .5 * dt, mix(.16, .62, mix(smoothstep(.016, .006, sm), .15, thin) * flap), rimT); c *= 1. - .88 * thin * rimT * up; // the upper flap looks away from a low sun, only its hair-thin bevels catch it: from afar they would blink h -= smoothstep(.0026, .0014, d) * .0004 * (1. - k) * (1. - rimT); ro += soft * .12 + rimT * .15;
      float dep = smoothstep(-15.95, -14.3, X); c = mix(c, vec3(.062, .053, .046), smoothstep(mix(-15.75, -16.0, wall), -14.4, X) * .85); sA = mix(1., .2, dep) * mix(1., 1.6, rimT * smoothstep(.016, .006, sm) * flap);`),
    // de = depth behind the plane through the four lip corners of the reference. The first 0.3 m behind the raked lip stays pale grey, then the duct turns an even dark grey (a08).
    duct: () => dx(phys({ color: 0xa9aaa6, roughness: .5, metalness: 0, specularIntensity: .35 }), 'duct', 'float de = -4.564 + .9645 * rp.y - .725 * abs(rp.z) - X, q = smoothstep(.05, .42, de); c = mix(c, vec3(.145, .149, .147), q); ro = mix(.62, .92, q); sA = mix(.95, .85, q);'),
    // Flush porous panels of the vents: tan forward of the refuelling door, dark brown on the spine, the shoulder and the belly.
    ventScreen: () => dx(phys({ color: 0xffffff, roughness: .55, metalness: .3 }), 'vent', `
      float aft = smoothstep(-9.9, -10.1, X), obl = smoothstep(-6.02, -6.06, X) * smoothstep(1.1, 1.18, abs(rp.z)); c = mix(vec3(.27, .25, .2), vec3(.118, .11, .094), obl); c = mix(c, vec3(.058, .047, .038), aft);
      vec4 n = tri(1.3), n2 = tri(5.); c *= 1. + (n.r - .5) * .16 + (n2.r - .5) * .08; ro += (n.g - .5) * .08;
      vec2 hq = fq / .0072, r = vec2(1., 1.732), a = mod(hq, r) - r * .5, b = mod(hq - r * .5, r) - r * .5; float d = sqrt(min(dot(a, a), dot(b, b))) * .0072, hole = clamp((.0021 - d) / px + .5, 0., 1.), k = smoothstep(.0007, .0020, px); hole = mix(hole, .31, k); c *= 1. - .82 * hole; me *= 1. - hole; h -= smoothstep(.0028, .0018, d) * .0006 * (1. - k);`),
    handleYellow: () => dx(phys({ color: 0xc99a1e, roughness: .5, metalness: 0 }), 'paint5', dusty(.1, .12)),
    // Used rubber: grey-black sidewalls with a slight sheen, tread paler with dust and runway grit, scuffs drawn round the wheel on the shoulder.
    tyre: () => dx(phys({ color: 0x272728, roughness: .74, metalness: 0, specularIntensity: .6 }), 'tyre', `vec4 n = tri(3.), n2 = tri(17.), n3 = tri(1.1); float tread = smoothstep(.75, .35, abs(N.z)), sh = smoothstep(.97, .85, abs(N.z)) * (1. - tread); c *= 1. + (n.r - .5) * .35 + (n2.r - .5) * .12;
      c = mix(c, mix(vec3(.034, .033, .032), vec3(.072, .067, .059), clamp(.25 + .7 * (n3.r - .3) + .4 * (n2.g - .5), 0., 1.)), tread * .9); c = mix(c, vec3(.045, .043, .040), sh * smoothstep(.2, .9, n.g) * .4); ro += tread * .16 + (n2.r - .5) * .1 + (n.r - .5) * .14; h += n2.g * .00025 * clamp(1.3 - px / .002, 0., 1.);`, rain),
    rubber: () => dx(phys({ color: 0x1b1c1e, roughness: .78, metalness: 0 }), 'rubber', dusty(.2, .2), rain), hose: () => dx(phys({ color: 0x292b2e, roughness: .58, metalness: 0 }), 'hose', dusty(.2, .2), rain),
    cockpitDark: () => dx(phys({ color: 0x26282a, roughness: .72, metalness: 0 }), 'ckd', dusty(.12, .14)), cockpitPanel: () => dx(phys({ color: 0x3d4144, roughness: .56, metalness: 0 }), 'ckp', dusty(.1, .14)),
    seatFabric: () => dx(phys({ color: 0x4d5144, roughness: .93, metalness: 0, sheen: .4, sheenRoughness: .7, sheenColor: 0x8a8d78 }), 'seat', weave(.0021, '.00028')), suit: () => dx(phys({ color: 0x4b5340, roughness: .94, metalness: 0, sheen: .5, sheenRoughness: .65, sheenColor: 0x6f7860 }), 'suit', weave(.0014, '.00018') + `
      { vec4 a = tri(1.7), b = tri(4.1); float wv = (a.r * .7 + b.r * .3) * 30. + dot(rp, vec3(16., 23., 9.)), en = smoothstep(.36, .66, a.g * .5 + b.g * .5), fo = sin(wv), f2 = sin(wv * 1.9 + a.g * 15. + 2.); // wrinkles bunch up in places and run out between them
        h += (fo * (1. - .35 * fo) * .0013 + f2 * .0004) * en * clamp(1.3 - px / .008, 0., 1.); c *= 1. + (fo * .13 + f2 * .05) * en; ro -= .06 * en * max(fo, 0.);
        float az = abs(rp.z), d = 1.; if (rp.y > .93) d = abs(az - .188 + (rp.y - 1.1) * .12); // armhole seam, pockets on thigh and upper arm
        vec2 bx = abs(vec2(rp.x + 3.70, rp.y - .705)) - vec2(.075, .045), bs = abs(vec2(rp.x + 4.10, rp.y - 1.03)) - vec2(.034, .050); if (an.z > .55) { if (az > .10 && az < .27 && rp.y < .80) d = min(d, abs(max(bx.x, bx.y))); if (az > .20 && rp.y > .92) d = min(d, abs(max(bs.x, bs.y))); }
        float ln = clamp((.0011 - d) / px + .5, 0., 1.), st = clamp((.0006 - abs(d - .0052)) / px + .5, 0., 1.) * step(.4, fract((rp.x + rp.y + rp.z) / .0046)) * clamp(1.4 - px / .0012, 0., 1.); h -= smoothstep(.004, .0, d) * .0010 * clamp(1.5 - px / .003, 0., 1.); c *= (1. - .45 * ln) * (1. + .22 * st); }`),
    webbing: () => dx(phys({ color: 0x5c5e50, roughness: .88, metalness: 0 }), 'web', weave(.0026, '.0004')), helmet: () => dx(phys({ color: 0x767b7f, roughness: .52, metalness: 0, clearcoat: .15, clearcoatRoughness: .4 }), 'helmet', dusty(.08, .12)),
    visor: () => phys({ color: 0x1a1d24, roughness: .05, metalness: 1, clearcoat: 1, clearcoatRoughness: .03, iridescence: .5, iridescenceIOR: 1.6, iridescenceThicknessRange: [100, 340] }),
    screen: () => { const m = phys({ color: 0x06080a, roughness: .12, metalness: 0, emissive: 0xffffff, emissiveIntensity: .85 }); m.emissiveMap = tex('pmfd'); m.userData.makeScreen = kind => { if (!screens.has(kind)) { const s = m.clone(); s.emissiveMap = tex(kind); screens.set(kind, s); } return screens.get(kind); }; return m; },
    hudGlass: () => glass('hud', { gain: .16, tint: 'vec3(.022,.075,.038)', f0: 'vec3(.012,.026,.016)', a0: .13, a1: .30, symbols: true }), glassCanopy: () => glass('canopy', { shell: true, rough: .085, tint: 'vec3(.026,.030,.014)', edge: 'vec3(.128,.101,.060)', f0: 'vec3(.038,.036,.027)', warm: 'vec3(1.,.83,.56)', a0: .55, a1: .90 }),
    glassSensor: () => phys({ color: 0x0a0c11, roughness: .07, metalness: 0, clearcoat: 1, clearcoatRoughness: .03, iridescence: .7, iridescenceIOR: 1.7, iridescenceThicknessRange: [100, 300] }),
    lightRed: () => lens(0xc01410, .25), lightGreen: () => lens(0x0b9a4c, .22), lightWhite: () => lens(0xe8eef2, .12),
    lightStrip: () => { const m = phys({ color: col('formationLight'), roughness: .5, metalness: 0, emissive: 0xc8f06a, emissiveIntensity: 0 }); m.userData.base = 0; m.userData.strip = true; m.userData.isLight = true; return m; },
    decal: () => { const m = phys({ map: decal, transparent: true, depthWrite: false, roughness: .55, metalness: .12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); m.opacity = .88; return m; },
  };
  const live = new Map(); let hudOn = false, hudLast = 0, hudTurn = 0; const digits = digitStrip();
  // Wet paint on the stencils: the same darker, smoother look without a second shader.
  const wetDecal = k => { const m = made.get('decal'); if (m) { m.color.setScalar(1 - .22 * k); m.roughness = .55 - .3 * k; } };
  const wetAll = k => { skin.userData.wet(k); wetDecal(k); const on = k > 0; for (const m of made.values()) if (m.userData.wet && m !== skin && on !== ('F22_WET' in m.defines)) { if (on) m.defines.F22_WET = ''; else delete m.defines.F22_WET; m.needsUpdate = true; } };
  const tex = kind => screenTexture(kind, quality === 'low' ? 256 : 512);
  // Glass without a transmission pass: reflections keep their strength, only the tint is blended (premultiplied output).
  // The canopy is a 19 mm shell. Seen from outside, its far half shows the inner skin, which must stay nearly invisible or it reads as a solid card;
  // it is told apart by its normal pointing at the aircraft axis (part-local frame, so an open canopy works too).
  // Coating: the thin film shifts the gold a little towards green or rose as the angle changes. Polishing scratches: seen only where they run across the line to the sun, near its mirror image or near the sun itself.
  const RAIN_GLASS = `
      #ifdef F22_WET
        { float wo = uWet * step(0., dot(vLN.yz, vLP.yz + vec2(.5, 0.))), ang = atan(vLP.z, vLP.y + .5), up = normalize(vLN).y; vec2 wq = vec2(-vLP.x, ang * .62), gr = vec2(0.); gwX = 0.;
          for (int i = 0; i < 2; i++) { float W = i == 0 ? .0075 : .017; vec2 g = mat2(.8, .6, -.6, .8) * wq / W + float(i) * 7.3, ce = floor(g), h2 = vec2(hs(ce), hs(ce + 4.7)); float z = hs(ce + 9.1), r = .12 + .20 * z, k = step(z, i == 0 ? .62 : .34) * smoothstep(.34, .12, px / W); vec2 e = (g - ce - .5 - (h2 - .5) * .45) / r; float d = length(e); if (d < 1. && k > 0.) { gr = mat2(.8, -.6, .6, .8) * -e * (.30 + .45 * d) * smoothstep(1., .8, d) * k * wo; gwX = max(gwX, smoothstep(.35, .95, d) * k * wo); } }
          float dn = abs(wq.y), sd = smoothstep(.10, .34, dn), W = .034, u = (wq.x - .55 * dn) / W + sign(wq.y) * 5.5, id = floor(u), hh = hs(vec2(id, 2.3)), t = fract(dn / .33 + hh * 5. - uWetT * (.06 + .1 * hh)), len = .3 + .5 * hs(vec2(id, 6.1)); if (hh < .55 && t < len) { float w = .0014 + .0012 * hh + .0016 * smoothstep(len - .05, len, t), xs = ((u - id - .5) * W - (sin(dn * 26. + hh * 40.) + .4 * sin(dn * 71. + hh * 90.)) * .0022) / w, x = abs(xs); if (x < 1.) { gr = vec2(1., -.55 * sign(wq.y)) * -xs * .6 * smoothstep(1., .75, x) * sd * wo * smoothstep(0., .1, t) * smoothstep(.006, .002, px); gwX = max(gwX, x * x * sd * wo * smoothstep(.006, .002, px)); } }
          ro = mix(ro, .04, wo * .7); gwD = vec2(dot(gr, dFdx(wq)), dot(gr, dFdy(wq))); }
      #endif
`;
  function glass(key, { tint, edge = tint, f0, a0, a1, shell = false, rough = .025, warm = 'vec3(1.)', gain = 1, symbols = false }) {
    const m = phys({ color: 0x000000, roughness: rough, metalness: 0, transparent: true, side: shell ? THREE.FrontSide : THREE.DoubleSide, depthWrite: false, premultipliedAlpha: true }); m.userData.uniforms = symbols ? { uHud: hud } : {};
    return dx(m, 'glass-' + key, `ro = ${rough.toFixed(3)} + max(0., nz(fq * .9).r - .62) * .1;` + (shell ? RAIN_GLASS : ''), { wet: shell ? 'own' : false, textures: { ...(shell && fine ? { tFine: { value: fine } } : {}), ...(symbols ? { tDig: { value: digits } } : {}) }, after: src => (symbols ? src.replace('float sH, sR, sM, sA = 1.;', 'float sH, sR, sM, sA = 1.;\n' + HUD_PARS) : src.replace('#include <clipping_planes_pars_fragment>', 'float gwX = 0.; vec2 gwD = vec2(0.); float hs(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }\n#include <clipping_planes_pars_fragment>'))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float gv = saturate(dot(normal, normalize(vViewPosition))), gi = ${shell ? 'dot(vLN.yz, vLP.yz + vec2(.5, 0.)) < 0. ? .05 : 1.' : 'gl_FrontFacing ? 1. : .16'}; material.specularColorBlended = ${f0} * gi; material.specularF90 = gi * .8;`)
      .replace('normal = bumpH(-vViewPosition, normal, sH, faceDirection);', shell ? `normal = bumpH(-vViewPosition, normal, sH, faceDirection);
        #ifdef F22_WET
          { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (gwD.x * R1 + gwD.y * R2)); }
        #endif` : 'normal = bumpH(-vViewPosition, normal, sH, faceDirection);')
      .replace('#include <opaque_fragment>', `float gf = pow(1. - gv, 3.2), ga = mix(${a0.toFixed(3)}, ${a1.toFixed(3)}, gf) * gi; vec3 gs = ${gain.toFixed(3)} * totalSpecular * mix(vec3(1.), ${warm}, .15 + .85 * gf); ${shell ? `vec3 film = .5 + .5 * cos(6.2832 * (1.18 * sqrt(1. - (1. - gv * gv) * .44) * vec3(1., 1.19, 1.42) + vec3(.02, .10, .26) + (nz(vec2(vLP.x * .35, vLP.y * .5)).r - .5) * .22)); gs *= mix(vec3(1.), .62 + .76 * film, .34);` : ''}
        gs /= 1. + .3 * max(gs.r, max(gs.g, gs.b));
        ${shell && fine ? `#if NUM_DIR_LIGHTS > 0
        { vec3 L = directionalLights[0].direction, V = normalize(vViewPosition), hv = normalize(L + V); float nh = saturate(dot(normal, hv)), thr = saturate(dot(-V, L)), see = pow(nh, 90.) * .9 + pow(thr, 24.) * .8; vec2 fu = vec2(vLP.x, atan(vLP.z, vLP.y + .5) * .62) * 1.74, fx = dFdx(fu), fy = dFdy(fu); if (see > .004) { vec4 hr = textureGrad(tFine, fu + .13, fx, fy); float ln = max(0., hr.r - .52) * 2.2 + hr.g * .12; gs += min(directionalLights[0].color, vec3(6.)) * ln * see * gi * .16; } }
        #endif` : ''}
        #ifdef F22_WET
        ${shell ? 'ga = mix(ga, min(1., ga + .38), gwX); gs *= 1. - .35 * gwX;' : ''}
        #endif
        gl_FragColor = vec4(gs + mix(${tint}, ${edge}, gf) * ga, ga);
        ${symbols ? HUD_DRAW : ''}`).replace('#include <premultiplied_alpha_fragment>', '') });
  }
  const get = slot => { if (!made.has(slot)) { const f = DEF[slot]; if (!f) console.warn('unknown material slot', slot); const m = f ? f() : phys({ color: 0x8c9296, roughness: .6 }); m.name = slot; made.set(slot, m); if (!m.onBeforeRender.f22 && slot !== 'skin') { const base = skin.onBeforeRender; m.onBeforeRender = (...a) => base(...a); } if (m.userData.isLight) level(m); if (shared.uWet.value > 0) wetAll(shared.uWet.value); if (hudOn && slot === 'hudGlass') { m.defines.F22_HUD = ''; m.needsUpdate = true; } } return made.get(slot); };
  let lights = 0; const level = m => { m.emissiveIntensity = m.userData.strip ? lights * 1.6 : m.userData.base + lights * (m.userData.base ? 5 : 0); };
  if (scene) scene.userData.f22materials = true;
  return {
    get, layout, timing, textures: { lines, region, camo, noise, decal }, strobes,
    setLights(x) { lights = x; for (const m of [...made.values(), ...strobes]) if (m.userData.isLight) level(m); },
    setTime(t) { shared.uWetT.value = t; for (const m of strobes) m.emissiveIntensity = m.userData.base + (lights > 0 ? 14 * lights : 0) * Math.max(0, 1 - ((t % 1.2) / .09)); },
    setWear(x) { skin.userData.uniforms.uWear.value = x; },
    setWet(k = 0) { wetAll(Math.min(1, Math.max(0, +k || 0))); },
    setHud({ on = false, pitch = 0, roll = 0, heading = 0, throttle = 0 } = {}) {
      const g = made.get('hudGlass'); if (on !== hudOn) { hudOn = on; hudLast = 0; if (g) { if (on) g.defines.F22_HUD = ''; else delete g.defines.F22_HUD; g.needsUpdate = true; }
        for (const [kind, m] of screens) { if (on && !live.has(kind)) live.set(kind, Object.assign(livePage(kind, quality === 'low' ? 256 : 512), { off: m.emissiveMap })); const p = live.get(kind); if (p) m.emissiveMap = on ? p.texture : p.off; } }
      if (!on) return; hud.value.set(pitch, roll, heading, Math.min(1, Math.max(0, throttle))); const now = performance.now(), pages = [...live.values()], s = { pitch, roll, heading, throttle, t: now / 1000 };
      if (!hudLast) { for (const p of pages) p.draw(s); hudLast = now; } else if (now - hudLast > 70 && pages.length) { hudLast = now; pages[hudTurn++ % pages.length].draw(s); } // one page at a time, at most 14 uploads a second
    },
    async exportMaps(size = 2048) { const { exportMaps } = await import('./exportmaps.js'); return exportMaps({ colour: col, layout, ref, size, textures: { lines, region, camo, noise }, lineSize: q.line, regionSize: q.region, noiseSize: q.noise, layers: q.layers }); },
    dispose() { for (const m of made.values()) { m.emissiveMap?.dispose(); m.dispose(); } for (const m of screens.values()) { m.emissiveMap?.dispose(); m.dispose(); } for (const p of live.values()) { p.texture.dispose(); p.off.dispose(); } digits.dispose(); fine?.dispose(); lines.a.dispose(); lines.b?.dispose(); region.dispose(); camo.dispose(); noise.dispose(); decal.dispose(); },
  };
}
