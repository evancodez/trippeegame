// A level at run time: a long strip of sheet, cut into zones end to end. Each zone is a pattern (plain numbers that
// move with time), and the level answers one question for the rules: what is under this point, now?
import { OFF as O, ZF, NZ, F } from './layout.js';
import { flatten, inkAt } from './field.js';
import { TAU } from './kit.js';

const fract = x => x - Math.floor(x);

// flow: { path: rate per second }. arcs: [{ path, from, to, period, phase, mode }]. Both compiled to float offsets.
function compile(spec, cx, cy) {
  const base = flatten(spec.g || {});
  base[O.ox] += cx; base[O.oy] += cy;
  const anim = [];
  for (const path in spec.flow || {}) {
    if (!(path in O)) throw new Error(`flow: no such number ${path}`);
    anim.push({ off: O[path], rate: spec.flow[path], wrap: /^f\d\.ph$/.test(path) });
  }
  for (const a of spec.arcs || []) {
    if (!(a.path in O)) throw new Error(`arc: no such number ${a.path}`);
    anim.push({ off: O[a.path], arc: true, from: a.from, to: a.to, period: a.period ?? 8, phase: a.phase ?? 0, saw: a.mode === 'saw', add: a.path === 'ox' ? cx : a.path === 'oy' ? cy : 0 });
  }
  return { base, cur: new Float32Array(base), anim, drive: spec.drive || null, lastT: -1 };
}

function animate(P, t, cx, cy) {
  if (P.lastT === t) return;
  P.lastT = t;
  if (!P.anim.length && !P.drive) return;
  const cur = P.cur, base = P.base;
  cur.set(base);
  for (const a of P.anim) {
    if (a.arc) {
      const u = t / a.period + a.phase, k = a.saw ? fract(u) : 0.5 - 0.5 * Math.cos(TAU * u);
      cur[a.off] = a.from + (a.to - a.from) * k + a.add;
    } else {
      const v = base[a.off] + a.rate * t;
      cur[a.off] = a.wrap ? fract(v) : v;
    }
  }
  if (P.drive) P.drive(cur, t, O, cx, cy);
}

export class Level {
  constructor(def) {
    this.def = def;
    this.name = def.name;
    this.zones = [];
    this.islands = [];
    this.holes = [];
    this.specks = [];
    this.checkpoints = [];
    this.knots = [];
    this.t = 0;
    this.tideY = -1e6;
    const hw0 = def.hw ?? 8;
    let y = 0;
    def.zones.forEach((z, i) => {
      const cx = z.cx ?? 0, hw = z.hw ?? hw0, e = z.edge || {};
      const Z = { i, def: z, y0: y, y1: y + z.len, cx, hw, eLo: [e.amp ?? 0, e.freq ?? 0.5, e.ph ?? 0, e.slope ?? 0], ...compile(z, cx, y + z.len / 2) };
      Z.pad = Math.abs(Z.eLo[0]) + Math.abs(Z.eLo[3]) * (hw + Math.abs(cx));
      this.zones.push(Z);
      this.knots.push([y, cx, hw]);
      for (const k of z.strip || []) this.knots.push([y + k[0] * z.len, k[1], k[2]]);
      for (const s of z.islands || []) this.islands.push({ x: s.x ?? 0, y: y + s.y, r: s.r, zone: i, ...compile(s, s.x ?? 0, y + s.y) });
      for (const h of z.holes || []) this.holes.push({ x: h.x, y: y + h.y, rx: h.rx ?? h.r, ry: h.ry ?? h.rx ?? h.r });
      for (const s of z.specks || []) this.specks.push({ x: s[0], y: y + s[1], big: !!s[2], got: false, t: 0 });
      if (z.checkpoint || i === 0) this.checkpoints.push({ x: z.cpx ?? cx, y: y + (z.cpy ?? 3), zone: i, hit: i === 0 });
      y += z.len;
    });
    this.len = y;
    // a rounded nose and tail, so the strip is a strip of paper and not a road
    const first = this.knots[0], last = this.zones[this.zones.length - 1];
    this.knots.unshift([-9, first[1], first[2] * 0.3], [-6.5, first[1], first[2] * 0.82]);
    this.knots[2] = [-3, first[1], first[2]];
    this.knots.push([y + 2.5, last.cx, last.hw], [y + 6, last.cx, last.hw * 0.82], [y + 8.5, last.cx, last.hw * 0.3]);
    this.knots.sort((a, b) => a[0] - b[0]);
    this.yMin = this.knots[0][0]; this.yMax = this.knots[this.knots.length - 1][0];
    this.exit = { x: last.cx + (last.def.exitX ?? 0), y: last.y0 + (last.def.exitY ?? last.def.len / 2), r: 1.5 };
    this.spawn = { x: first[1], y: 1.5 };
    this.update(0, 0);
  }

  // Bring every zone near y to time t.
  update(t, y) {
    this.t = t;
    for (const Z of this.zones) if (Z.y1 > y - 40 && Z.y0 < y + 110) animate(Z, t, Z.cx, (Z.y0 + Z.y1) / 2);
    for (const I of this.islands) if (I.y > y - 50 && I.y < y + 120) animate(I, t, I.x, I.y);
  }

  edgeY(i, x) { const Z = this.zones[i], e = Z.eLo; return Z.y0 + e[3] * x + e[0] * Math.sin(e[1] * x + e[2]); }

  zoneAt(x, y) {
    const Zs = this.zones;
    let lo = 0, hi = Zs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (Zs[m].y0 <= y) lo = m; else hi = m - 1; }
    let i = lo;
    while (i > 0 && y < this.edgeY(i, x)) i--;
    while (i < Zs.length - 1 && y >= this.edgeY(i + 1, x)) i++;
    return Zs[i];
  }

  // The strip's middle and half width at y.
  stripAt(y, out) {
    const k = this.knots;
    let i = this._ki ?? 0;
    if (i >= k.length - 1) i = k.length - 2;
    while (i > 0 && k[i][0] > y) i--;
    while (i < k.length - 2 && k[i + 1][0] <= y) i++;
    this._ki = i;
    const a = k[i], b = k[i + 1];
    let u = (y - a[0]) / (b[0] - a[0]); u = u < 0 ? 0 : u > 1 ? 1 : u; u = u * u * (3 - 2 * u);
    out.cx = a[1] + (b[1] - a[1]) * u; out.hw = a[2] + (b[2] - a[2]) * u;
    return out;
  }

  tideEdge(x) { const t = this.t; return this.tideY + 0.55 * (Math.sin(0.5 * x + 1.3 * t) + 0.5 * Math.sin(1.15 * x - 2.1 * t)); }

  // How far inside the sheet a point is (negative: off it). The tide is asked separately.
  inside(x, y) {
    const s = this.stripAt(y, this._s ??= {});
    let sd = Math.min(s.hw - Math.abs(x - s.cx), y - this.yMin, this.yMax - y);
    for (const h of this.holes) {
      if (Math.abs(y - h.y) > h.ry + 1) continue;
      const dx = (x - h.x) / h.rx, dy = (y - h.y) / h.ry;
      sd = Math.min(sd, (Math.hypot(dx, dy) - 1) * Math.min(h.rx, h.ry));
    }
    return sd;
  }

  // What is under a point: +1 paper, -1 ink, 0 nothing at all.
  sample(x, y) {
    if (this.inside(x, y) <= 0 || y <= this.tideEdge(x)) return 0;
    return this.ink(x, y);
  }
  ink(x, y) {
    for (const I of this.islands) {
      const dx = x - I.x, dy = y - I.y;
      if (dx * dx + dy * dy < I.r * I.r) return inkAt(I.cur, 0, x, y);
    }
    return inkAt(this.zoneAt(x, y).cur, 0, x, y);
  }

  // Everything the shader needs to draw what's between yLo and yHi.
  pack(R, focus, yLo, yHi) {
    const Zs = this.zones, bands = Zs.filter(Z => Z.y1 + Z.pad > yLo && Z.y0 - Z.pad < yHi);
    if (!bands.length) bands.push(focus < 0 ? Zs[0] : Zs[Zs.length - 1]);
    const isl = this.islands.filter(I => I.y + I.r > yLo && I.y - I.r < yHi).sort((a, b) => Math.abs(a.y - focus) - Math.abs(b.y - focus));
    while (bands.length + isl.length > NZ) {
      if (bands.length > 2) { if (Math.abs(bands[0].y1 - focus) > Math.abs(bands[bands.length - 1].y0 - focus)) bands.shift(); else bands.pop(); }
      else isl.pop();
    }
    const Zb = R.Z, Fr = R.Fr;
    let n = 0;
    for (const I of isl) {
      const o = n * ZF;
      Zb.set(I.cur, o);
      Zb[o] = 1; Zb[o + 1] = I.x; Zb[o + 2] = I.y; Zb[o + 3] = I.r;
      n++;
    }
    bands.forEach((Z, k) => {
      const o = n * ZF, next = Zs[Z.i + 1];
      Zb.set(Z.cur, o);
      Zb[o] = 0; Zb[o + 1] = k === 0 ? -1e9 : Z.y0; Zb[o + 2] = k === bands.length - 1 ? 1e9 : Z.y1; Zb[o + 3] = 0;
      for (let j = 0; j < 4; j++) { Zb[o + 4 + j] = Z.eLo[j]; Zb[o + 8 + j] = next ? next.eLo[j] : 0; }
      n++;
    });
    Fr[F.origin * 4 + 2] = n;

    // the strip
    const k = this.knots;
    let i = 0;
    while (i < k.length - 1 && k[i + 1][0] <= yLo) i++;
    i = Math.max(0, Math.min(i, k.length - 8));
    for (let j = 0; j < 8; j++) {
      const o = (F.strip + j) * 4, q = k[Math.min(i + j, k.length - 1)], over = Math.max(0, i + j - (k.length - 1));
      Fr[o] = q[0] + over * 1000; Fr[o + 1] = q[1]; Fr[o + 2] = q[2]; Fr[o + 3] = 0;
    }
    Fr[F.lim * 4] = this.yMin; Fr[F.lim * 4 + 1] = this.yMax;
    // holes
    let h = 0;
    for (const H of this.holes) {
      if (h >= 8) break;
      if (H.y + H.ry < yLo || H.y - H.ry > yHi) continue;
      const o = (F.holes + h) * 4;
      Fr[o] = H.x; Fr[o + 1] = H.y; Fr[o + 2] = H.rx; Fr[o + 3] = H.ry;
      h++;
    }
    for (; h < 8; h++) Fr[(F.holes + h) * 4 + 2] = 0;
    // the tide
    const o = F.tide * 4;
    Fr[o] = this.tideY; Fr[o + 1] = 0.55; Fr[o + 2] = 0.5; Fr[o + 3] = this.t;
  }
}
