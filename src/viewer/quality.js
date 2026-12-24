// Quality levels, a first guess from the device, and a governor that steps down when frames take too long.
export const LEVELS = {
  high: { pr: 2, shadow: 4096, post: true, samples: 8, fine: 1.25, ao: true, shimmer: true, reflect: 1024, px: .6, steps: 26, directions: 96 },
  medium: { pr: 1.5, shadow: 2048, post: true, samples: 4, ao: false, shimmer: false, reflect: 512, px: 1.1, steps: 18, directions: 64, still: { samples: 8, fine: 1.3 } },
  low: { pr: 1, shadow: 1024, post: true, samples: 2, ao: false, shimmer: false, reflect: 0, px: 1.8, steps: 12, directions: 32, still: { samples: 4 } },
}; // still: drawn once, when everything has come to rest, so it may cost more; door seams narrower than a pixel break into dashes without it
// Cheaper drawing used only while something moves; the picture at rest is always drawn with the full settings of its level.
// Every step keeps multisampled edges: a smaller picture with clean edges is enlarged well (`grow` in effects.js), stair steps are not.
export const MOTION = [{ scale: 1 }, { scale: .8, samples: 4, lite: true, px: 1.3 }, { scale: .62, samples: 4, lite: true, px: 1.8 }, { scale: .55, samples: 4, lite: true, px: 2.5 }, { scale: .5, samples: 4, lite: true, px: 3.1 }, { scale: .5, samples: 2, lite: true, px: 3.6 }, { scale: .40, samples: 2, lite: true, px: 4.5 }];
// How much longer the graphics chip works at step k - 1 than at step k: about half of its time does not depend on the size of the picture
const dearer = k => { const a = MOTION[k - 1], b = MOTION[k], r = m => m.scale * m.scale * (1 + .06 * (m.samples ?? 4)); return .45 + .55 * r(a) / r(b); };
export const ORDER = ['low', 'medium', 'high'];

export function gpuName(renderer) { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); }
export function detect(renderer) {
  const name = gpuName(renderer), phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 620, mem = navigator.deviceMemory || 8;
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return { level: 'low', build: 'low', name, software: true };
  if (phone) return { step: 2, slow: 30, level: mem <= 4 ? 'low' : 'medium', build: mem <= 4 ? 'low' : 'medium', name };
  if (/nvidia|geforce|rtx|radeon rx|apple m\d|arc/i.test(name)) return { level: 'high', build: 'high', name };
  return { level: 'medium', step: 2, build: 'high', name };
}

// Watches uninterrupted motion. Slow frames alone do not lower the quality: when the browser can time the GPU, the picture is only made
// cheaper if the GPU is what is slow (a busy processor would not get faster from fewer pixels). First come the steps of MOTION, then the level.
// It steps back up when the GPU has a lot of room, and waits longer each time that turns out to be too much.
// Without timer queries (Safari, phones) the frame interval decides, downwards only.
export const median = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
export class Governor {
  constructor({ level, step = 0, slow = 21 }, apply) { Object.assign(this, { top: level, first: step, slow, apply, auto: true, level, step, watching: false, lastDrop: -1e9, wait: 20000, rose: false, fine: true }); this.reset(); }
  get motion() { return MOTION[this.step]; } get scale() { return MOTION[this.step].scale; }
  reset() { this.ms = []; this.skip = 12; this.calm = 0; }
  set(level, auto = false) { this.auto = auto; this.level = level; this.fine = true; this.step = auto ? this.first : 0; this.reset(); this.apply(this.level, this.step); }
  sample(ms, timer) {
    if (!this.auto || ms > 400) return; if (this.skip > 0) { this.skip--; timer?.flush(); return; } this.ms.push(ms); if (timer?.x && !timer.on) { timer.on = this.watching = true; } if (this.ms.length < 45) return;
    const frame = median(this.ms), gpu = timer?.x && timer.done.length > 12 ? median(timer.done) : null; this.ms.length = 0; timer?.flush(); const load = gpu ?? (frame > this.slow ? frame : 0), k = ORDER.indexOf(this.level), end = k === 2 ? 2 : MOTION.length - (load > 17.5 || this.step > 5 ? 1 : 2); /* the smallest picture only where the surroundings really need it (rain at night) */
    if (load > (gpu === null ? this.slow : 15.6)) { if (this.rose) { this.wait *= 2; this.rose = false; } this.lastDrop = performance.now(); if (this.fine && this.level === 'high' && !this.step) { this.fine = false; this.reset(); return; } if (this.step < end) this.step = Math.min(end, this.step + (load > 30 ? 3 : load > 19 ? 2 : 1)); else if (k && (load > 24 || k === 2)) this.level = ORDER[k - 1]; /* a lower level also spoils the picture at rest: only when it stays far too slow */ else return; this.reset(); this.apply(this.level, this.step); return; }
    if (gpu === null || (this.step ? gpu * dearer(this.step) > (this.step > 5 ? 15.2 : 12.5) : gpu > 6) || performance.now() - this.lastDrop < this.wait) { this.calm = 0; return; } if (++this.calm < 4) return; if (this.step) this.step--; else if (this.level !== this.top) this.level = ORDER[k + 1]; else return; this.rose = true; this.reset(); this.apply(this.level, this.step);
  }
}

// Frame statistics: interval between frames and, where the browser offers timer queries, time spent on the GPU
export class GpuTimer {
  constructor(renderer) { this.gl = renderer.getContext(); this.x = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.open = []; this.done = []; this.on = false; this.gen = 0; }
  flush() { this.gen++; this.done.length = 0; } // results of frames drawn before this moment are dropped: they arrive several frames late
  begin() { if (!this.on || !this.x) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.q); }
  end() { if (!this.q) return; this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.q.gen = this.gen; this.open.push(this.q); this.q = null; this.poll(); }
  poll() { const gl = this.gl; while (this.open.length && gl.getQueryParameter(this.open[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.open.shift(); if (!gl.getParameter(this.x.GPU_DISJOINT_EXT) && q.gen === this.gen) this.done.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } }
}
