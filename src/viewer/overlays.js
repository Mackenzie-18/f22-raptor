// Things drawn over the picture: part markers with a leader line and card, and the dimension overlay (3D end points, crisp vector lines).
import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg', el = (n, a = {}, p = null) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (p) p.append(e); return e; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), feet = m => { let i = Math.round(m / .0254), f = Math.floor(i / 12); return i % 12 ? `${f} ft ${i - f * 12} in` : `${f} ft`; };

// Places for the figure of a size: how far along its line, and on it (0) or to one side of it (-1, 1), best first
const SPOTS = [[.5, 0], [.4, 0], [.6, 0], [.3, 0], [.7, 0], [.35, -1], [.65, -1], [.35, 1], [.65, 1], [.5, -1], [.5, 1], [.2, 0], [.8, 0], [.2, -1], [.8, -1], [.2, 1], [.8, 1]];

export class Overlays {
  constructor(svg, layer, { ref, groundY }) {
    this.svg = svg; this.layer = layer; this.dims = false; this.labels = false; this.k = 0; this.sel = null; this.marks = []; this.covered = null; this.rects = []; this._v = V(0, 0, 0); this.time = 0;
    const D = ref?.dimensions, g = k => D?.[k]?.value, L = g('length'), S = g('span'), H = g('height'), T = g('htailSpan'), fy = g('finTipY') ?? groundY + H, y = groundY + .01, out = S / 2 + 1.5; this.gd = el('g', { class: 'dims' }, svg); this.gd.style.display = 'none'; this.lead = el('path', { class: 'lead' }, svg); this.dot = el('circle', { class: 'lead-dot', r: 3.5 }, svg); this.dot.style.display = 'none';
    const dim = (name, v) => ({ a: V(0, 0, 0), b: V(0, 0, 0), ext: [], back: el('path', { class: 'dim back' }, this.gd), line: el('path', { class: 'dim' }, this.gd), thin: el('path', { class: 'ext' }, this.gd), text: this.label(name, v) });
    // Lines are laid out on the side facing the camera: z side +1 / -1, and ahead of the nose (1) or behind the tail (-1)
    const tip = -12.4; this.place = (sz, sx) => { const xs = sx > 0 ? 1.7 : -L - 1.9, k = sx > 0 ? .4 : -.4; return [
      [V(0, y, sz * out), V(-L, y, sz * out), [[V(0, 0, 0), V(0, y, 0), V(0, y, sz * (out + .4))], [V(-L, y, sz * (T / 2 - .6)), V(-L, y, sz * (out + .4))]]],
      [V(xs, y, -S / 2), V(xs, y, S / 2), [[V(tip, y, -S / 2), V(xs + k, y, -S / 2)], [V(tip, y, S / 2), V(xs + k, y, S / 2)]]],
      [V(-L - .8, y, -T / 2), V(-L - .8, y, T / 2), [[V(-17.6, y, -T / 2), V(-L - 1.2, y, -T / 2)], [V(-17.6, y, T / 2), V(-L - 1.2, y, T / 2)]]],
      [V(-16.6, y, sz * (T / 2 + 1)), V(-16.6, y + H, sz * (T / 2 + 1)), [[V(-16.6, y, sz * 2.4), V(-16.6, y, sz * (T / 2 + 1.4))], [V(-16.6, fy, sz * 3.6), V(-16.6, fy, sz * (T / 2 + 1.4))]]]]; };
    this.list = !L ? [] : [dim('Length', L), dim('Wingspan', S), dim('Tail span', T), dim('Height', H)]; this.side = '';
  }
  // Which stretches of a line the aircraft hides
  occlude(a, b, eye) { const n = 28, vis = []; for (let i = 0; i < n; i++) { const p = V(0, 0, 0).lerpVectors(a, b, (i + .5) / n), d = p.clone().sub(eye), l = d.length(); vis.push(!this.picker?.cast(eye, d.divideScalar(l), l - .05)); } return vis; }
  label(name, v) { const t = el('text', { class: 'dim-text', 'text-anchor': 'middle' }, this.gd); const a = el('tspan', { x: 0, dy: 0, class: 'dim-name' }, t), b = el('tspan', { x: 0, dy: '1.25em' }, t); a.textContent = name; b.textContent = `${v.toFixed(2)} m / ${feet(v)}`; return t; }
  project(p, cam, w, h) { const v = this._v.copy(p).applyMatrix4(cam.matrixWorldInverse); if (v.z > -cam.near) return null; v.applyMatrix4(cam.projectionMatrix); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }
  seg(a, b, cam, w, h) { const A = a.clone().applyMatrix4(cam.matrixWorldInverse), B = b.clone().applyMatrix4(cam.matrixWorldInverse), n = -cam.near - .01; if (A.z > n && B.z > n) return null; if (A.z > n) A.lerp(B, (n - A.z) / (B.z - A.z)); else if (B.z > n) B.lerp(A, (n - B.z) / (A.z - B.z)); const f = p => { p.applyMatrix4(cam.projectionMatrix); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; }; return [f(A), f(B)]; }
  setDims(on) { this.dims = on; this.seen = 0; this.gd.style.display = on ? '' : 'none'; }
  drawDims(cam, w, h) {
    const P = p => p.map(x => x.toFixed(1)).join(' '), used = [], lens = h / (2 * Math.tan(cam.fov * Math.PI / 360)), fresh = !this.seen || performance.now() - this.seen > 90, eye = V(0, 0, 0).setFromMatrixPosition(cam.matrixWorld), sz = eye.z >= 0 ? 1 : -1, sx = eye.x > -8 ? 1 : -1, side = sz + '|' + sx, now = performance.now(); if (!this.list.length) return;
    if (side !== this.side) { this.side = side; this.seen = 0; this.place(sz, sx).forEach((q, i) => { [this.list[i].a, this.list[i].b, this.list[i].ext] = q; }); }
    if (!this.seen || now - this.seen > 90) { this.seen = now; for (const d of this.list) d.vis = this.occlude(d.a, d.b, eye); }

    if (fresh) this.rects = this.covered?.() || []; // controls lying over the picture: the figures keep clear of them
    for (const d of this.list) { let s = this.seg(d.a, d.b, cam, w, h);
      // Seen nearly end on, a size says nothing: no stub of an arrow then
      if (s) { const l = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]), full = d.a.distanceTo(d.b) * lens / this._v.addVectors(d.a, d.b).multiplyScalar(.5).distanceTo(eye); if (l < full * .25 || (l < 130 && l < full * .5)) s = null; }
      if (!s) d.thin.setAttribute('d', ''); else d.thin.setAttribute('d', d.ext.map(pl => pl.slice(1).map((q, i) => { const e = this.seg(pl[i], q, cam, w, h); return e ? `M${P(e[0])}L${P(e[1])}` : ''; }).join('')).join('')); if (!s) { d.line.setAttribute('d', ''); d.back.setAttribute('d', ''); d.text.style.display = 'none'; continue; }
      const [a, b] = s, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, ar = (p, s2) => `M${P([p[0] + s2 * ux * 11 - uy * 4, p[1] + s2 * uy * 11 + ux * 4])}L${P(p)}L${P([p[0] + s2 * ux * 11 + uy * 4, p[1] + s2 * uy * 11 - ux * 4])}`; { const n = d.vis.length; let f = '', k = ''; for (let i = 0; i < n; i++) { const e = this.seg(V(0, 0, 0).lerpVectors(d.a, d.b, i / n), V(0, 0, 0).lerpVectors(d.a, d.b, (i + 1) / n), cam, w, h); if (!e) continue; const t = `M${P(e[0])}L${P(e[1])}`; if (d.vis[i]) f += t; else k += t; } if (l > 40) { if (d.vis[0]) f += ar(a, 1); if (d.vis[n - 1]) f += ar(b, -1); } d.line.setAttribute('d', f); d.back.setAttribute('d', k); d.hid = d.vis.filter(x => !x).length / n; }

      // The figure sits on the middle of its line. When something is in the way there it slides along the line, then moves beside it.
      let box = null; if (l > 46 && d.hid < .7) { d.text.style.display = ''; const hw = d.hw ||= (d.text.getBBox?.().width / 2 || 62) + 5, at = i => { const [t, o] = SPOTS[i], x = a[0] + dx * t, y = a[1] + dy * t, nx = -uy * o * Math.sign(-uy || 1), ny = ux * o * Math.sign(-uy || 1), k = hw * Math.abs(nx) + 19 * Math.abs(ny) + 9; return { x: x + (o ? nx * k : 0), y: y + (o ? ny * k : 0) }; }, free = (q, g) => q.x - hw > 4 + g && q.x + hw < w - 4 - g && q.y - 20 > 4 + g && q.y + 17 < h - 4 - g && !this.under(q.x - hw - g, q.y - 20 - g, q.x + hw + g, q.y + 17 + g) && !used.some(u => Math.abs(u.x - q.x) < u.hw + hw + 10 + g && Math.abs(u.y - q.y) < 38 + g);
        const old = d.spot ?? -1; if (old >= 0 && free(at(old), 0)) box = at(old); if (!box || (fresh && old > 0)) for (let i = 0; i < (box ? old : SPOTS.length); i++) { const q = at(i); if (free(q, box ? 10 : 0)) { box = q; d.spot = i; break; } } if (!box) d.spot = -1; else { box.hw = hw; used.push(box); } }
      d.text.style.display = box ? '' : 'none'; if (box) d.text.setAttribute('transform', `translate(${box.x.toFixed(1)} ${(box.y - 6).toFixed(1)})`); }
  }
  // ---- part markers
  setParts(nodes, picker, onPick) { this.nodes = nodes.map(n => { const pts = [], b = new THREE.Box3(); n.node.updateWorldMatrix(true, true); n.node.traverse(o => { if (!o.isMesh || !o.geometry?.attributes.position) return; const P = o.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 14)); for (let i = 0; i < P.count; i += st) pts.push({ mesh: o, i }); }); while (pts.length > 26) pts.splice(Math.floor(pts.length * .618) % pts.length, 1); b.setFromObject(n.node); return { ...n, pts, size: b.isEmpty() ? 0 : b.getSize(V(0, 0, 0)).length() }; }).filter(n => n.size > .02); this.picker = picker; this.onPick = onPick; }
  setLabels(on) { this.labels = on; if (!on) this.clearMarks(); this.time = 0; }
  clearMarks() { for (const m of this.marks) m.el.remove(); this.marks = []; }
  // Chooses up to `max` parts that are large on screen, unhidden and not on top of each other
  refreshMarks(cam, w, h, max) {
    this.rects = this.covered?.() || []; // controls lying over the picture: names keep clear of them
    const eye = V(0, 0, 0).setFromMatrixPosition(cam.matrixWorld), fpx = h / (2 * Math.tan(cam.fov * Math.PI / 360)), cand = [];
    for (const n of this.nodes || []) { let best = null; for (const p of n.pts) { const q = V(0, 0, 0).fromBufferAttribute(p.mesh.geometry.attributes.position, p.i).applyMatrix4(p.mesh.matrixWorld), s = this.project(q, cam, w, h); if (!s || s[0] < 24 || s[0] > w - 24 || s[1] < 60 || s[1] > h - 90 || this.under(s[0] - 6, s[1] - 14, s[0] + 6, s[1] + 14)) continue; const c = Math.hypot(s[0] - w / 2, s[1] - h / 2); if (!best || c < best.c) best = { q, s, c, p }; } if (best) { const px = n.size * fpx / eye.distanceTo(best.q); if (px > 34) cand.push({ n, best, px: Math.min(px, 500) - best.c * .12 }); } }
    cand.sort((a, b) => b.px - a.px); const keep = [], dir = V(0, 0, 0); let tests = 0;
    for (const c of cand) { if (keep.length >= max || tests > 60) break; if (keep.some(k => Math.abs(k.best.s[1] - c.best.s[1]) < 30 && Math.abs(k.best.s[0] - c.best.s[0]) < 150)) continue; if (keep.some(k => k.n.label === c.n.label)) continue; tests++; const dist = dir.subVectors(c.best.q, eye).length(); dir.divideScalar(dist); const hit = this.picker.cast(eye, dir, dist + .5); let own = false; if (hit) for (let o = hit.mesh; o; o = o.parent) if (o === c.n.node) own = true; if (hit && hit.distance < dist - .03 && !own) continue; keep.push(c); }
    const old = new Map(this.marks.map(m => [m.n, m])); this.marks = keep.map(k => { let m = old.get(k.n); if (m) old.delete(k.n); else { const e = document.createElement('button'); e.type = 'button'; e.className = 'mark'; const s = document.createElement('span'); s.textContent = k.n.label; e.append(s); e.addEventListener('click', () => this.onPick(k.n, m.p)); this.layer.append(e); m = { n: k.n, el: e }; } m.p = k.best.p; return m; }); for (const m of old.values()) m.el.remove();
  }
  under(x0, y0, x1, y1) { for (const r of this.rects) if (x1 > r.left && x0 < r.right && y1 > r.top && y0 < r.bottom) return true; return false; }
  // Places one name: to the right of its point, to the left when that would run off the picture or under a control, otherwise not at all
  put(m, s, w) { const n = m.width ||= m.el.firstChild.offsetWidth || m.n.label.length * 7.6 + 18, y0 = s[1] - 14, y1 = s[1] + 14, free = (a, b) => a > 4 && b < w - 4 && !this.under(a, y0, b, y1), right = free(s[0] - 5, s[0] + 14 + n), left = !right && free(s[0] - 14 - n, s[0] + 5); m.el.classList.toggle('left', left); m.el.style.visibility = right || left ? '' : 'hidden'; m.el.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`; }
  worldOf(p, o = V(0, 0, 0)) { return o.fromBufferAttribute(p.mesh.geometry.attributes.position, p.i).applyMatrix4(p.mesh.matrixWorld); }
  // Selected part: keeps a point on the mesh so the line follows moving parts
  select(sel, card) { this.sel = sel; this.card = card; const on = !!sel; this.lead.style.display = this.dot.style.display = on ? '' : 'none'; }
  update(cam, w, h, now, max = 14) {
    if (this.dims) this.drawDims(cam, w, h);
    if (this.labels && this.nodes) { if (now - this.time > 260) { this.time = now; this.refreshMarks(cam, w, h, max); } for (const m of this.marks) { const s = this.project(this.worldOf(m.p), cam, w, h); m.el.style.display = s ? '' : 'none'; if (s) this.put(m, s, w); } }
    if (this.sel && this.card) { const p = this.sel.local.clone().applyMatrix4(this.sel.mesh.matrixWorld), s = this.project(p, cam, w, h); if (!s || s[0] < 0 || s[0] > w || s[1] < 0 || s[1] > h) { this.lead.setAttribute('d', ''); this.dot.style.display = 'none'; } else { this.dot.style.display = ''; const r = this.card.getBoundingClientRect(), b = this.svg.getBoundingClientRect(), x0 = r.left - b.left, y0 = r.top - b.top, cx = s[0] < x0 ? x0 : s[0] > x0 + r.width ? x0 + r.width : x0 + r.width / 2, cy = s[1] < y0 ? y0 + 1 : s[1] > y0 + r.height ? y0 + r.height - 1 : y0 + 22, ex = s[0] < x0 ? cx - 22 : s[0] > x0 + r.width ? cx + 22 : cx; this.lead.setAttribute('d', `M${s[0].toFixed(1)} ${s[1].toFixed(1)}L${ex.toFixed(1)} ${cy.toFixed(1)}L${cx.toFixed(1)} ${cy.toFixed(1)}`); this.dot.setAttribute('cx', s[0].toFixed(1)); this.dot.setAttribute('cy', s[1].toFixed(1)); } }
  }
}
