// The painted skin: MeshPhysicalMaterial extended with GLSL. Seven texture reads (four in the low path), plus one on high for pixels finer than 2 mm.
// F22_FINE (high): close-up layer. F22_WET (set.setWet above 0): rain film. Both are defines, so the plain dry shader stays as it was.
// All analytic detail is box-filtered with its own pixel footprint, so it fades to its average instead of shimmering.
import * as THREE from 'three';
import { TYPES } from './layout.js';
import { SIZE, SDF, FIN_Y0, FIN_H, FINE } from './bake.js';
export const BELLY_EDGE = .70, F90 = [.16, 1.45];
const f = x => { const s = (+x).toFixed(6); return s; }, v4 = a => `vec4(${a.map(f).join(',')})`;

const PARS = `
uniform sampler2D tLineA;
#ifndef F22_LOW
uniform sampler2D tLineB;
#endif
uniform sampler2D tRegion, tCamo, tNoise; uniform vec3 cLight, cDark, cEdge, cRadome, cHeat, cTitan; uniform float uWear;
varying vec2 vAtl; varying vec3 vRootP, vObjN;
const vec4 TY1[${TYPES.length}] = vec4[${TYPES.length}](${TYPES.map(t => v4(t.slice(0, 4))).join(',')}); const vec2 TY2[${TYPES.length}] = vec2[${TYPES.length}](${TYPES.map(t => `vec2(${f(t[4])},${f(t[5])})`).join(',')});
#ifdef F22_FINE
uniform sampler2D tFine; vec4 gF; float gNear, gHand, gGrime;
#define REACH 1.7
#else
#define REACH 1.
#endif
struct F22 { vec3 col; float rough, metal; vec2 dH; } sf;
vec2 qx, qy; float gSide, gChart, gStain; vec3 gN;
float cov(float d, float h, float w) { return clamp((d + h) / w + .5, 0., 1.) - clamp((d - h) / w + .5, 0., 1.); }
// Chart metres to metres on the slanted skin, for a line along t with normal n: x length along the line, y shift along it per metre beside it, z distance from it.
vec3 metric(vec2 t, vec2 n) { float o = gChart < 1.5 ? abs(gN.y) : abs(gN.z), a = dot(t, gChart < 1.5 ? vec2(-gN.x, gSide * gN.z) : vec2(-gN.x, gN.y)) / max(o, .25), b = dot(n, gChart < 1.5 ? vec2(-gN.x, gSide * gN.z) : vec2(-gN.x, gN.y)) / max(o, .25), l = sqrt(1. + a * a); return vec3(l, a * b / l, sqrt(1. + b * b / (l * l))); }
float hash1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec2 hash2(vec2 p) { return vec2(hash1(p), hash1(p + 17.31)); }
#ifdef F22_WET
uniform float uWet, uWetT; vec2 gWetH; float gFilm, gFilmR;
// One layer of beads: round caps in jittered cells. Returns coverage, adds the slope of the cap (metres per metre) to gWetH.
float beads(vec2 q, float cellW, float fill, float px) {
  float fade = smoothstep(cellW * .30, cellW * .10, px); if (fade <= 0.) return 0.; vec2 g = mat2(.8, .6, -.6, .8) * q / cellW, c = floor(g), h = hash2(c); float z = hash1(c + 9.7); if (z > fill) return 0.;
  vec2 e = g - c - .5 - (h - .5) * .5; float r = .10 + .17 * z / max(fill, .01), d = length(e) / r, a = clamp((1. - d) * r * cellW / px + .5, 0., 1.) * fade; vec2 s = -e / r * (.35 + .65 * d) * a * step(d, 1.2); gWetH += mat2(.8, -.6, .6, .8) * s; return a; }
// Water running off the sides: trails that lean aft on their way down, each a string of runs with a fat drop in front.
float runs(vec2 q, float dn, float W, float px) {
  float u = (q.x - .34 * dn) / W, id = floor(u), h = hash1(vec2(id, 3.1)), h2 = hash1(vec2(id, 8.7)); if (h > .62) return 0.; float L = .22 + .5 * h2, v = dn / L + h * 7. - uWetT * (.05 + .12 * h2) / L, k = hash1(vec2(id, floor(v) + .5)), t = fract(v), len = .25 + .6 * k; if (t > len) return 0.;
  float w = (.0011 + .0016 * h2) * smoothstep(0., .5 * len, t) + .0016 * smoothstep(len - .012 / L, len - .003 / L, t), x = (u - id - .5 - (h2 - .5) * .4) * W - (sin(dn * (17. + 14. * h2) + h * 40.) + .45 * sin(dn * (47. + 30. * h) + h2 * 60.)) * .0036, ww = w + px * .6, a = smoothstep(ww, ww * .45, abs(x)) * w / ww; gWetH += vec2(1., -.34) * (-x / ww * .8) * a * step(abs(x), ww); return a; }
void f22wet(vec2 q, float px, vec4 N1, vec4 N3) {
  gWetH = vec2(0.); float up = gN.y, dn = gChart < .5 ? q.y : -q.y, open = smoothstep(-.55, -.10, up), side = open * smoothstep(.93, .70, abs(up)); // the belly stays dry
  float sheet = smoothstep(.30, .62, N1.r * .55 + N3.r * .45), k = uWet * open; gFilm = k * mix(.55, 1., sheet); gFilmR = mix(.22, .075, sheet * k);
  float b = 0.; if (k > .02) { b = beads(q, .0085, .75 * (1. - .75 * sheet), px); b = max(b, beads(q + 3.7, .021, .42 * (1. - .6 * sheet), px)); gWetH *= k; b *= k; }
  float s = 0.; if (side * k > .02) { vec2 keep = gWetH; gWetH = vec2(0.); s = runs(q, dn, .023, px); s = max(s, runs(q + .31, dn, .061, px)); s *= side * k; gWetH = mix(keep, gWetH * side * k, s); }
  // water in the pores of the matt paint: darker and a little smoother below, the film itself reflects on top
  float drop = max(b, s); gFilm = max(gFilm, drop); gFilmR = mix(gFilmR, .055, drop); sf.col *= 1. - k * (.20 + .10 * sheet) - .10 * s; sf.rough = mix(sf.rough, max(.30, sf.rough - .12), k); sf.metal *= 1. - .12 * k; }
#endif
// res: x groove darkness, y tone shift, z fastener coverage, w slot darkness
void f22line(vec4 L, vec2 dl, inout vec4 res) {
  if (L.w < .5) return; float side = floor(L.w / 16. + .01); int ty = int(L.w - side * 16. + .5);
  if (side > .5 && ((side < 1.5) != (gSide > 0.))) return;
  vec2 t = vec2(cos(L.y), sin(L.y)), n = vec2(-t.y, t.x); vec3 M = metric(t, n); float d0 = L.x + dot(dl, n), d = d0 * M.z; vec2 qn = vec2(dot(qx, n), dot(qy, n)), dn = qn * M.z; float w = length(dn) * 1.15 + 1e-7;
  vec4 A = TY1[ty]; vec2 B = TY2[ty];
  if (B.x > 0.) {
    float R = B.x, s = L.z + (dot(dl, t) * M.x + d0 * M.y) / B.y;
#ifndef F22_LOW
    if (abs(t.y) > .3) { // rain and hydraulic film drawn aft from single heads: the head straight ahead of this point, how far behind it we are and how far beside its wake
      float aft = -d / t.y, sk = s + d * n.y / (B.y * t.y), k = hash1(vec2(floor(sk) + .5, L.y * 7. + B.y * 40.)); if (aft > 0. && aft < .052 && k > .35) { float ww = R * .7 + aft * .13; sf.col *= 1. - gStain * (k - .35) * smoothstep(1., .2, abs((fract(sk) - .5) * B.y * t.y) / (ww + w)) * smoothstep(.052, .008, aft) * ww / (ww + w); } }
#endif
    if (abs(d) > R * REACH + w * 2. + .002) return; float u = (fract(s) - .5) * B.y; vec2 dt = vec2(dot(qx, t), dot(qy, t)) * M.x + qn * M.y; float wp = max(w, length(dt) * 1.15), r = length(vec2(u, d)) + 1e-7;
    float k = smoothstep(.24 * B.y, .5 * B.y, wp), hw = R + .5 * wp, dots = clamp((R - r) / wp + .5, 0., 1.) * min(1., 3. * R * R * wp / (hw * hw * hw)), strip = cov(d, R, w) * 1.571 * R / B.y; res.z = max(res.z, mix(dots, strip, k));
    float ring = cov(r - R, .00055, wp) * (1. - k) * smoothstep(1.6 * R, .5 * R, wp); res.x = max(res.x, ring * .55); float e = (r - R) / .0011; if (abs(e) < 1.) sf.dH += (u * dt + d * dn) / r * sign(e) * .4 * 6. * abs(e) * (1. - abs(e)) * clamp(1. - wp / .0014, 0., 1.);
#ifdef F22_FINE
    if (gNear > 0.) { // paint worn off round the heads that are turned most often: a thin broken ring of primer; a dark film of dirt against the others
      float a = floor(s), hk = hash1(vec2(a + .5, L.y * 11. + B.y * 70.)), wo = clamp((R * (1.12 + .55 * gF.a) - r) / max(wp, .0003) + .5, 0., 1.) * clamp((r - R * .96) / wp + .5, 0., 1.) * (1. - k) * gNear; sf.col = mix(sf.col, vec3(.225, .222, .150), wo * smoothstep(.80, .92, hk) * .55); sf.metal *= 1. - wo * step(.86, hk) * .5; gGrime = max(gGrime, wo * (1. - hk) * .5); }
#endif
    float near = clamp(1.4 - wp / (R * .16), 0., 1.); if (near > 0.) { // recessed hex drive on the large heads, cross on the small ones
      float a = floor(s) * 2.4 + L.y * 3.; mat2 M = mat2(cos(a), -sin(a), sin(a), cos(a)); vec2 h = abs(M * vec2(u, d)); float sd = R > .004 ? max(h.x * .866 + h.y * .5, h.y) - R * .4 : max(min(h.x, h.y) - R * .13, max(h.x, h.y) - R * .62);
      res.w = max(res.w, clamp(.5 - sd / wp, 0., 1.) * near); }
    return;
  }
  float h = A.x;
#ifdef F22_FINE
  if (A.z > 0. && A.z < .25 && w > .006) return; // tape edges of touched-up patches fade out with distance
  if (gNear > 0. && A.z > .5) { float ad = abs(d); gHand = max(gHand, smoothstep(.050, .006, ad)); gGrime = max(gGrime, smoothstep(.0085, h, ad + .006 * gF.a) * gNear); } // handled zone and thin dirt along real joints
#else
  if (A.z > 0. && A.z < .25) return; // and are left out below high
#endif
  if (abs(d) > h + w * 1.5 + .002) return; float c = cov(d, h, w);
#ifndef F22_LOW
  if (abs(L.z) > .1) { float e = abs(L.z) - .25 - sign(L.z) * dot(dl, t) * M.x; if (e < -w) return; c *= clamp(e / w + .5, 0., 1.); }
#endif
  c *= 1. - .7 * smoothstep(.008, .022, w);
#ifdef F22_FINE
  if (A.z > 0. && A.z < .25) c *= 1. - smoothstep(.0025, .006, w);
#endif
  res.x = max(res.x, c * A.z);
  if (abs(A.w) > 0.) { float v = c * A.w; if (abs(v) > abs(res.y)) res.y = v;
#ifdef F22_FINE
    res.x = max(res.x, cov(abs(d) - h, .00035, w) * .20 * gNear); // cut edge of the absorber strip under the paint
#endif
    float e = (abs(d) - h) / .0012; if (abs(e) < 1.) sf.dH += dn * sign(d) * -.07 * (1. - e * e) * clamp(1. - w / .002, 0., 1.); }
  else { float x = abs(d) / h; if (x < 1.) sf.dH += dn * sign(d) * A.y * 6. * x * (1. - x) / h * clamp(1.3 - w / h, 0., 1.); }
}
vec3 f22bump(vec3 p, vec3 N, vec2 dH, float fd) { vec3 sx = dFdx(p), sy = dFdy(p), R1 = cross(sy, N), R2 = cross(N, sx); float det = dot(sx, R1) * fd; return normalize(abs(det) * N - sign(det) * (dH.x * R1 + dH.y * R2)); }
// fin outline in side projection: distance inside the leading edge, the tip and the trailing edge (x, y in metres, continuous over the whole fin)
float finBand(float x, float y) { vec2 a = vec2(x + 13.045, y - .53), b = vec2(x + 17.15, y - .53); return max(max(.215 - dot(a, vec2(-.9021, -.4315)), .16 - (3.384 - y) * 1.13), .235 - dot(b, vec2(.9021, -.4315))); }
void f22surface() {
  vec2 q = vAtl * ${f(SIZE)}; qx = dFdx(q); qy = dFdy(q); gChart = q.y < 6.8 ? 0. : q.y < 13.6 ? 1. : 2.; gSide = vRootP.z < 0. ? -1. : 1.; gN = normalize(vObjN);
  float X = -q.x, m = gChart < .5 ? q.y : gChart < 1.5 ? q.y - 6.8 : q.y - 15.7, az = abs(vRootP.z); sf.dH = vec2(0.);
  // The nose and tip of a fin face up or down enough to land in a plan chart: carry them back to the side chart, so paint runs on without a break.
  bool fin = X < -12.9 && az > 1.3 && (gChart > 1.5 ? m > .5 : vRootP.y > .74);
  if (fin && gChart < 1.5) { m = .53 + (m - 1.49) * 1.8807; qx.y *= 1.8807; qy.y *= 1.8807; q.y = 15.7 + m; gChart = 2.; }
  vec2 at = q / ${f(SIZE)}; float px = max(length(qx), length(qy)) * 1.1 + 1e-7;
  float lie = smoothstep(-.3, .3, gN.y), girth = fin ? q.y : az > 2.05 && X < -8.4 ? m : az - vRootP.y * (2. * lie - 1.); // runs round the body without a jump where the charts change
  vec4 R = texture2D(tRegion, at), N1 = texture2D(tNoise, vec2(q.x, girth) * .27 + .31), N3 = vec4(.5);
#ifndef F22_LOW
  N3 = texture2D(tNoise, vec2(q.x * .55 + girth * .06, (girth + gSide * az * .23) * 1.6) + .17); // long thin cloud lying along the airflow, different on the two sides
#endif
  // camouflage: plan projection for the body, own rows for the four fin faces
  float zz = gChart < 1.5 ? gSide * m : vRootP.z, face = (gSide > 0. ? 0. : 2.) + (gN.z * gSide > 0. ? 0. : 1.);
  vec4 C = texture2D(tCamo, vec2(q.x / ${f(SIZE)}, fin ? (face + .04 + clamp((m - ${f(FIN_Y0)}) / ${f(FIN_H)}, 0., 1.) * .92) * .25 : (zz + 6.8) / 13.6));
  float up = gChart < .5 ? 1. : gChart < 1.5 ? 0. : smoothstep(-.12, .2, gN.y), camo = fin ? C.b : mix(.42, C.r, up); camo = clamp(camo + (N1.g - .5) * .9 * camo * (1. - camo), 0., 1.);
  // satin paint full of metal flake: most of its light is a broad reflection, so a face turned to the mirror direction of the sun goes bright and its neighbour stays dark
  sf.col = mix(cLight, cDark, camo); sf.metal = .8; sf.rough = .53 + camo * .03;
  float tone = R.g - .50196, dirt = max(0., R.b - .506) * 2. * uWear, rub = max(0., .498 - R.b) * 2. * uWear, soft = (N1.r - .5) * .6 + (N1.g - .5) * .4, streak = N3.r - .5, fine = N3.g - .5;
  sf.col *= 1. + tone * .85 + soft * .10 + streak * .08 + fine * .05; sf.rough += soft * .14 + streak * .07 + fine * .08 - tone * .7; sf.metal += tone * .5 + soft * .06;
  // pale edge treatment, plain paint without flake: the band, a thin dark sealed line and, along the wing's leading edge, the strip over the flap hinge
  float es = (R.r - .50196) * ${f(2 * SDF)};
  if (fin) es = finBand(X, m); else if (X < -16.9 && az < 1.98 && az > .95) es = max(es, .2 - (X + az + 16.2) * .7071); // tail booms: straight 42 degree edge
  float ed = clamp(es / px + .5, 0., 1.);
#ifdef F22_FINE
  gNear = smoothstep(.0020, .0008, px); gHand = 0.; gGrime = 0.; gF = vec4(.50196, 0., 0., .50196); if (gNear > 0.) { mat2 T = mat2(.9871, .1602, -.1602, .9871) / ${f(FINE)}; gF = mix(gF, textureGrad(tFine, T * q, T * qx, T * qy), gNear); } // the read is skipped wherever a pixel is wider than 2 mm
#endif
  if (!fin && X < -8.3 && az > 1.95) { // rounded noses of wings and stabilators; the body side beside the root faces straight outwards and keeps its own paint
    vec2 h = vec2(gN.x, gN.z * gSide); bool nose = dot(h, vec2(.7432, .6691)) > .9 * length(h); if (gChart > 1.5 && m > -.2 && (az > 6.62 || nose)) { ed = 1.; es = .06; } else if (!nose && az < 2.35 && X > -9.7 && dot(h, h) > .1) { ed = 0.; es = -.06; } }
  bool frame = X > -5.86 && X < -2.3 && az < .62 && m > 0. && gChart != 1.; // the canopy frame ends at a real gap, so it gets no painted seal
  float behind = (-6.6 - .9004 * az - X) * .7432, seal = frame ? 0. : cov(es + .009, .0045, px) * (1. - smoothstep(.006, .015, px)), slim = !fin && gChart < 1.5 && az > 2.3 && behind < .4 && X > -13.2 ? cov(es + .037, .02, px) : 0.;
  float lite = max(ed, slim * .6); sf.col = mix(sf.col, cEdge * ((1. + soft * .06 + streak * .06) * (fin ? 1. : mix(${f(BELLY_EDGE)}, 1., smoothstep(-.85, -.5, gN.y)))), lite); /* underneath the bands are as dark as the paint or darker (a11, a25) */ sf.metal = mix(sf.metal, .1, lite); sf.rough = mix(sf.rough, .58 + soft * .08 + streak * .08, lite);
  // tail beam between the nozzles: darker strip along the top, pale edges beside it
  if (gChart < .5 && X < -15.86 && az < .155) { float e = px + .002, st = 1. - smoothstep(.081 - e, .081 + e, az), a0 = smoothstep(-15.86, -16.0, X); sf.col = mix(sf.col, mix(cEdge * .92, cDark * .8, st), a0 * .85); sf.metal = mix(sf.metal, mix(.12, .55, st), a0); }
  // special surfaces
  float sp = clamp((R.a - .50196) * ${f(2 * SDF)} / px + .5, 0., 1.), heat = 0.;
  if (sp > 0.) {
    if (X > -1.7) { sf.col = mix(sf.col, cRadome * (1. + soft * .03), sp); sf.metal = mix(sf.metal, .55, sp); sf.rough = mix(sf.rough, .5 + soft * .05, sp); }
    else if (X < -15.2) { } // the sealing band ahead of the nozzles is modelled, not painted
    else if (gChart < .5 && X < -10.) heat = sp;
    else { sf.col = mix(sf.col, vec3(.012, .011, .012), sp); sf.metal = mix(sf.metal, 0., sp); sf.rough = mix(sf.rough, .2, sp); } }
  if (gChart < .5 && gSide < 0.) heat = max(heat, clamp((C.g - .50196) * ${f(2 * SDF)} / px + .5, 0., 1.));
  sf.col = mix(sf.col, cHeat * (1. + soft * .06), heat); sf.metal = mix(sf.metal, .08, heat); sf.rough = mix(sf.rough, .56, heat);
  // light staining, drawn out along the airflow, and rubbed traffic areas
  sf.col *= 1. - dirt * (.05 + .05 * N1.g + .11 * N3.r); sf.rough += dirt * (.03 + .1 * N3.r); sf.metal -= dirt * .08; sf.col *= 1. + rub * .05 * N1.g; sf.rough -= rub * .03; gStain = 0.;
#ifndef F22_LOW
  vec4 N2 = texture2D(tNoise, q * 2.63); vec2 sl = (N2.ba - .50196) * .012 * (1. - .5 * ed); sf.dH += sl.x * vec2(qx.x, qy.x) + sl.y * vec2(qx.y, qy.y); sf.rough += (N2.g - .5) * .06; sf.col *= 1. + (N2.r - .5) * .035;
  float scuff = rub * smoothstep(.55, .72, N2.r * .5 + N3.g * .5); sf.col *= 1. + scuff * .09; sf.rough += scuff * .07; gStain = (.17 + .35 * dirt + .12 * streak) * (1. - .5 * ed);
#ifdef F22_FINE
  // Single flakes are only seen from a hand's breadth away: small round glints, scattered, each inside its own cell so that nothing shows the cell pattern.
  float fk = smoothstep(.0003, .0001, px) * sf.metal; if (fk > 0.) { vec2 g = mat2(.8387, .5446, -.5446, .8387) * q / .0012, cell = floor(g), h = hash2(cell), e = g - cell - .5 - (h - .5) * .6; float z = hash1(cell + 5.), dt = z > .5 ? 0. : clamp((.08 + .22 * z - length(e)) * .0012 / px + .5, 0., 1.) * fk; sf.col *= 1. + (h.x - .4) * .2 * dt; sf.dH += (h - .5).x * vec2(qx.x, qy.x) * .16 * dt + (h - .5).y * vec2(qx.y, qy.y) * .16 * dt; }
#endif
#endif
  // joints and fasteners
  ivec2 sz = textureSize(tLineA, 0), tc = clamp(ivec2(at * vec2(sz)), ivec2(0), sz - 1); vec2 dl = q - (vec2(tc) + .5) * ${f(SIZE)} / vec2(sz); vec4 res = vec4(0.); f22line(texelFetch(tLineA, tc, 0), dl, res);
#ifndef F22_LOW
  f22line(texelFetch(tLineB, tc, 0), dl, res);
#endif
#ifdef F22_FINE
  if (gNear > 0.) { // sharp close-up layer: hairlines, rub marks near doors and in traffic areas, overspray specks, wipe edges, dirt drawn into the joints
    float hand = clamp(max(gHand * .8, rub * 1.6), 0., 1.), hair = (gF.r - .50196) * (.45 + .55 * smoothstep(.40, .68, N1.r) + .7 * hand), dry = gF.b * smoothstep(.46, .66, N3.r * .5 + N1.g * .5), wipe = gF.a - .50196, sc = gF.g * (.10 + .90 * hand);
    sf.col *= 1. + hair * .42 + sc * .17 + dry * .10 + wipe * .085; sf.rough += -hair * .30 - sc * .14 + dry * .16 + wipe * .16; sf.metal += sc * .06 - dry * .12; sf.col *= 1. - gGrime * (.10 + .26 * gF.a) * (.5 + .8 * dirt + .5 * N1.g); sf.rough += gGrime * .10; }
#endif
  sf.col *= (1. + clamp(res.y, -.3, .5) * (1. - ed)) * (1. - res.z * .62) * (1. - max(res.x, seal * .5) * .72) * (1. - res.w * .8); sf.rough += abs(res.y) * .2 + res.x * .2 + res.z * .05; sf.metal = mix(sf.metal, .3, res.z * .6) * (1. - res.x * .5);
  sf.rough = clamp(sf.rough, .3, .92); sf.metal = clamp(sf.metal, 0., .95);
#ifdef F22_WET
  f22wet(q, px, N1, N3);
#endif
}
// Second lobe of the direct light: flakes lying within some 30 degrees of the surface (Beckmann slope spread FLAKE_M). Unlike the long tail of GGX it ends, so faces
// turned towards the mirror direction flash and the others stay dark. The pale edge paint has no flake and keeps one even tone, as in b25. The flakes lie under the pigment,
// light passes it twice: the lobe falls faster than the paint colour itself, which keeps the dark patches readable inside the flash.
#define FLAKE_M .56
#define FLAKE_K 1.05
#define GRAZE .08
void RE_Direct_F22(const in IncidentLight directLight, const in vec3 gp, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  // Looking towards the sun over a shallow wing, light crosses the pigment on a long way, twice: both lobes fall there, on dark paint faster than on light. Without it the wing turned white and lost its pattern.
  float nv = saturate(dot(n, v)), pig = max(dot(sf.col, vec3(.333)), .01) / .296, dim = 1., lv = dot(directLight.direction, v); if (lv < .15) dim = mix(1., GRAZE * pig, sqrt(1. - nv) * smoothstep(.15, -.5, lv) * smoothstep(-.2, .7, sf.metal)); vec3 s0 = reflectedLight.directSpecular;
  RE_Direct_Physical(directLight, gp, n, v, cn, material, reflectedLight); reflectedLight.directSpecular = s0 + (reflectedLight.directSpecular - s0) * dim;
  float nl = saturate(dot(n, directLight.direction)); if (nl > 0.) { float nh = saturate(dot(n, normalize(directLight.direction + v))), c2 = max(nh * nh, .02);
  reflectedLight.directSpecular += directLight.color * material.specularColorBlended * (FLAKE_K * dim * pow(pig, 1.2) * smoothstep(.3, .8, sf.metal) * nl / (4. * max(max(nl, nv), .1)) * exp((c2 - 1.) / (c2 * FLAKE_M * FLAKE_M)) / (PI * FLAKE_M * FLAKE_M * c2 * c2)); }
}
#undef RE_Direct
#define RE_Direct RE_Direct_F22
`;

export function createSkin({ textures, colours, low = false }) {
  const uniforms = { tLineA: { value: textures.lineA }, tLineB: { value: textures.lineB }, tRegion: { value: textures.region }, tCamo: { value: textures.camo }, tNoise: { value: textures.noise }, uRootInv: { value: new THREE.Matrix4() }, uWear: { value: 1 }, uWet: { value: 0 }, uWetT: { value: 0 } }; if (textures.fine) uniforms.tFine = { value: textures.fine };
  for (const [k, v] of Object.entries(colours)) uniforms[k] = { value: new THREE.Color(v) };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, metalness: .34, ior: 1.45 }); m.name = 'skin'; if (low) m.defines.F22_LOW = ''; if (textures.fine) m.defines.F22_FINE = '';
  m.customProgramCacheKey = () => 'f22-skin' + (low ? '-low' : '');
  m.userData.wet = k => { uniforms.uWet.value = k; const on = k > 0; if (on === ('F22_WET' in m.defines)) return; if (on) m.defines.F22_WET = ''; else delete m.defines.F22_WET; m.clearcoat = on ? 1 : 0; m.needsUpdate = true; }; // three keeps both programs, so only the first change compiles
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRootInv; varying vec2 vAtl; varying vec3 vRootP, vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAtl = uv; vObjN = normal; vRootP = (uRootInv * modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + PARS)
      .replace('#include <map_fragment>', 'f22surface(); diffuseColor.rgb = sf.col;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sf.rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sf.metal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = f22bump(-vViewPosition, normal, sf.dH, faceDirection);')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n#ifdef F22_WET\nclearcoatNormal = f22bump(-vViewPosition, nonPerturbedNormal, vec2(dot(gWetH, qx), dot(gWetH, qy)), faceDirection);\n#endif')
      // metal-flake paint: warm when seen square on, cooler and a little brighter at a shallow angle
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Pigment covers the flakes, so the paint never becomes a mirror at a shallow angle: its edge reflectance stays tied to its colour. Without this limit the upper wing went white towards the sun and the pattern was lost.
        material.specularF90 = mix(material.specularF90, min(1., ${f(F90[0])} + ${f(F90[1])} * dot(sf.col, vec3(.333))), .9 * saturate(sf.metal * 1.8 - .27)); // the plain edge paint keeps its own reflection
        #ifdef F22_WET
          material.clearcoat = gFilm; material.clearcoatRoughness = max(gFilmR, .0525) + geometryRoughness; material.clearcoatF0 = vec3(.026);
        #endif
        { float ndv = saturate(dot(normal, normalize(vViewPosition))); vec3 flop = mix(vec3(1.02, 1.05, 1.09), vec3(1.05, 1., .94), smoothstep(.12, .9, ndv)); material.specularColorBlended *= mix(vec3(1.), flop, min(1., sf.metal * 1.6)); material.diffuseContribution *= mix(vec3(1.), mix(vec3(.84, .87, .92), vec3(1.), ndv), sf.metal); }`);
  };
  // The atlas is mirrored, so the shader needs the aircraft frame to tell left from right, wherever the jet has been turned.
  let frame = -1, root = null; m.onBeforeRender = (r, scene, cam, geo, obj) => {
    if (frame === r.info.render.frame && root) return; frame = r.info.render.frame;
    if (!root || !obj) { let o = obj; while (o && o.name !== 'F-22A' && o.parent && !o.parent.isScene) o = o.parent; root = o; } if (root) uniforms.uRootInv.value.copy(root.matrixWorld).invert();
  };
  m.userData.uniforms = uniforms; return m;
}
