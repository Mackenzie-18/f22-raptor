// Small-part materials: a physical material plus a few lines of GLSL that vary colour, roughness, metalness and height in part-local metres.
// In the snippet: p part-local position, X aircraft station, rp aircraft position, N part normal, px pixel footprint (m), fq flat 2D coordinate,
// nz(vec2) noise fetch, tri(scale) triplanar noise; write c, ro, me and add to h (height in metres, already faded by the author).
// sA (0..1) dims every kind of reflected light, direct and from the environment: used for the depth of ducts, bays and nozzles.
// shared.uWet / F22_WET: rain on the outside parts (set.setWet). A slot that is in the dry or keeps its own drops says so with wet: false or its own GLSL.
import * as THREE from 'three';
const RAIN = `
#ifdef F22_WET
  { float wu = uWet * smoothstep(-.75, .35, normalize(vWN).y), wn = tri(2.3).r, sheet = smoothstep(.35, .65, wn); c *= 1. - wu * (1. - me) * (.26 + .16 * sheet); ro = mix(ro, min(ro, mix(.30, .10, sheet)), wu * .9); }
#endif
`;
export function extend(m, key, glsl, noise, { after = '', shared = {}, wet = false, textures = {} } = {}) {
  const u = { tNoise: { value: noise }, uRootInv: shared.rootInv || { value: new THREE.Matrix4() }, ...(m.userData.uniforms || {}) }; m.userData.uniforms = u; m.customProgramCacheKey = () => 'f22-' + key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, textures, wet ? { uWet: shared.uWet, uWetT: shared.uWetT } : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRootInv; varying vec2 vAtl; varying vec3 vLP, vLN, vRP;\n#ifdef F22_WET\nvarying vec3 vWN;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef F22_WET\nvWN = mat3(uRootInv * modelMatrix) * normal;\n#endif\nvAtl = uv; vLP = position; vLN = normal; vRP = (uRootInv * modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
      #ifdef F22_WET
        uniform float uWet, uWetT; varying vec3 vWN;
      #endif
      ${Object.keys(textures).map(k => `uniform sampler2D ${k};`).join(' ')} uniform sampler2D tNoise; varying vec2 vAtl; varying vec3 vLP, vLN, vRP; ${Object.keys(m.userData.uniforms).filter(k => !['tNoise', 'uRootInv'].includes(k)).map(k => `uniform ${u[k].value.isColor ? 'vec3' : u[k].value.isVector4 ? 'vec4' : 'float'} ${k};`).join(' ')}
      vec4 nz(vec2 q) { return texture2D(tNoise, q); }
      vec4 tri(float s) { vec3 w = pow(abs(vLN), vec3(4.)); w /= w.x + w.y + w.z + 1e-6; return nz(vLP.zy * s) * w.x + nz(vLP.xz * s) * w.y + nz(vLP.xy * s) * w.z; }
      vec3 bumpH(vec3 q, vec3 N, float h, float fd) { vec3 sx = dFdx(q), sy = dFdy(q), R1 = cross(sy, N), R2 = cross(N, sx); float det = dot(sx, R1) * fd; return normalize(abs(det) * N - sign(det) * (dFdx(h) * R1 + dFdy(h) * R2)); }
      float sH, sR, sM, sA = 1.;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 p = vLP, rp = vRP, N = normalize(vLN); float X = -19. * vAtl.x; if (abs(X - rp.x) > 2.5) X = rp.x; float px = max(length(dFdx(p)), length(dFdy(p))) + 1e-7, h = 0., ro = roughness, me = metalness; vec3 c = diffuseColor.rgb, an = abs(N);
        vec2 fq = an.y > max(an.x, an.z) ? p.xz : an.x > an.z ? p.zy : p.xy; ${glsl}${wet === true ? RAIN : ''}
        diffuseColor.rgb = c; sH = h; sR = clamp(ro, .03, 1.); sM = clamp(me, 0., 1.); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sM;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directDiffuse *= sA; reflectedLight.indirectDiffuse *= sA; reflectedLight.directSpecular *= sA; reflectedLight.indirectSpecular *= sA;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpH(-vViewPosition, normal, sH, faceDirection);');
    if (after) s.fragmentShader = after(s.fragmentShader);
  };
  return m;
}
