// Head-up symbols in the combiner glass. They are drawn by direction, not by place: the ray from the eye through the glass gives an angle off the nose, so the picture stands
// still against the outside world when the head moves, as a real collimated image does, and disappears when the eye is not behind the glass.
// Invented, plain symbology: bore cross, horizon and pitch ladder every 5 degrees, heading tape with two-digit headings, throttle bar. No speeds, heights or weapon data.
// uHud = pitch, roll, heading (radians), throttle 0..1. All lines are analytic and never thinner than a pixel, so they stay sharp and do not crawl.
export const HUD_PARS = `
#ifdef F22_HUD
uniform mat4 uRootInv;
float hw; // pixel size in degrees
float seg(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, e = b - a; float d = length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)), h = max(r, .5 * hw); return clamp((h - d) / hw + .5, 0., 1.) * min(1., r / h + .35); }
float box(vec2 p, vec2 c, vec2 s, float r) { vec2 q = abs(p - c) - s; float d = abs(length(max(q, 0.)) + min(max(q.x, q.y), 0.)), h = max(r, .5 * hw); return clamp((h - d) / hw + .5, 0., 1.) * min(1., r / h + .35); }
// one digit, height s, centred on c; the strip holds ten cells of 5 x 8
float digit(vec2 p, vec2 c, float s, float n) { vec2 q = (p - c) / vec2(s * .625, s) + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 0.; return textureLod(tDig, vec2((n + q.x) / 10., q.y), clamp(log2(hw / s * 64.), 0., 5.)).r; }
float two(vec2 p, vec2 c, float s, float n) { return digit(p, c - vec2(s * .34, 0.), s, floor(n / 10. + .01)) + digit(p, c + vec2(s * .34, 0.), s, floor(mod(n + .01, 10.))); }
float hudInk(vec2 a) {
  const float R = .045; float ink = 0., pitch = degrees(uHud.x), head = degrees(uHud.z), c = cos(uHud.y), s = sin(uHud.y);
  ink += seg(a, vec2(-.75, 0.), vec2(-.22, 0.), R) + seg(a, vec2(.22, 0.), vec2(.75, 0.), R) + seg(a, vec2(0., .22), vec2(0., .6), R) + seg(a, vec2(0., -.22), vec2(0., -.6), R); // bore cross
  { // horizon and ladder, turned and shifted with the attitude, kept out of the tape below and the cross
    vec2 b = vec2(a.x * c + a.y * s, a.y * c - a.x * s); float e = b.y + pitch, n = clamp(floor(e / 5. + .5), -18., 18.), y = e - 5. * n, x = abs(b.x), l = 0.;
    if (n == 0.) l = seg(vec2(x, y), vec2(1.3, 0.), vec2(9., 0.), R * 1.2);
    else { l = seg(vec2(x, y), vec2(1.3, 0.), vec2(3.1, 0.), R); if (n < 0.) l *= step(.38, fract((x - 1.3) / .47)); l = max(l, seg(vec2(x, y), vec2(3.1, 0.), vec2(3.1, -sign(n) * .32), R));
      vec2 m = vec2(b.x < 0. ? -3.85 : 3.85, 5. * n - pitch), o = vec2(m.x * c - m.y * s, m.x * s + m.y * c); // a number shows whole or not at all, clear of the tape
      l = max(l, two(vec2(b.x, y), vec2(m.x, 0.), .62, abs(n) * 5.) * smoothstep(6., 5.7, o.y) * smoothstep(-5.6, -5.3, o.y) * smoothstep(4.7, 4.4, abs(o.x))); }
    ink = max(ink, l * smoothstep(6.6, 6.2, a.y) * smoothstep(-6.2, -5.8, a.y) * smoothstep(5.1, 4.7, abs(a.x))); }
  { // heading tape: four degrees of heading to one degree of view
    float hd = head + a.x * 4., n = floor(hd / 5. + .5), x = (hd - 5. * n) / 4., w = smoothstep(3.7, 3.3, abs(a.x)); bool ten = mod(abs(n) + .1, 2.) < 1.;
    float t = seg(vec2(x, a.y), vec2(0., -6.95), vec2(0., ten ? -7.35 : -7.15), R); if (ten) t = max(t, two(vec2(x, a.y), vec2(0., -7.8), .55, mod(n * .5, 36.)));
    else { float m = floor(hd / 10. + .5) * 10.; t = max(t, two(vec2((hd - m) / 4., a.y), vec2(0., -7.8), .55, mod(m / 10., 36.))); }
    ink = max(ink, t * w); ink = max(ink, max(seg(a, vec2(0., -6.85), vec2(-.2, -6.6), R), seg(a, vec2(0., -6.85), vec2(.2, -6.6), R))); }
  { // throttle bar on the left
    vec2 q = a - vec2(-4.6, -2.2); ink = max(ink, box(q, vec2(0.), vec2(.16, 1.8), R * .8)); vec2 d = abs(q - vec2(0., -1.8 + 1.8 * uHud.w)) - vec2(.10, 1.8 * uHud.w); ink = max(ink, clamp(.5 - max(d.x, d.y) / hw, 0., 1.) * .4 * step(.004, uHud.w)); }
  return min(ink, 1.); }
#endif
`;
export const HUD_DRAW = `
        #ifdef F22_HUD
        { vec3 eye = (uRootInv * vec4(cameraPosition, 1.)).xyz, d = normalize(vRP - eye); vec2 a = degrees(vec2(atan(d.z, d.x), asin(clamp(d.y, -1., 1.)))); hw = max(max(length(dFdx(a)), length(dFdy(a))), 1e-4); bool pane = vRP.x < -3.43 && gl_FrontFacing;
          float lamp = pane ? 1. : 0.; gl_FragColor.rgb += vec3(.001, .010, .004) * lamp; // faint glow of the coating, also seen from in front
          if (pane && d.x > .9) gl_FragColor.rgb += vec3(.005, .62, .13) * hudInk(a) * smoothstep(11.5, 9.5, length(a)); }
        #endif
`;
