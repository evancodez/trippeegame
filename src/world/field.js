// The sheet's ink, worked out on the CPU: the same arithmetic as gl/shader.js, number for number.
// The picture is drawn from a zone's floats by the GPU; the rules ask this file what colour is under the blot.
import { OFF as O, ZF, FAMS, DEFAULTS } from './layout.js';

const TAU = Math.PI * 2;
const fract = x => x - Math.floor(x);
const tri = x => 1 - 4 * Math.abs(fract(x) - 0.5);
const mod = (x, y) => x - y * Math.floor(x / y);
const smooth01 = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

// A slow boil, for hand-cut edges. The same sum of sines as the shader's.
export function boil(x, y, t, seed) {
  return 0.34 * (Math.sin(x * 1.9 + y * 0.7 + t * 0.6 + seed) + Math.sin(-x * 0.9 + y * 2.1 - t * 0.45 + seed * 2.3)
    + 0.6 * Math.sin(x * 3.3 - y * 2.6 + t * 1.05 + seed * 3.1) + 0.4 * Math.sin(y * 4.1 + x * 1.3 - t * 0.85 + seed * 0.6));
}

// A readable description -> the flat floats. `fams` is a list of up to four families.
export function flatten(spec, into = new Float32Array(ZF)) {
  into.fill(0);
  for (const k in DEFAULTS) into[O[k]] = DEFAULTS[k];
  (spec.fams || []).slice(0, FAMS).forEach((f, i) => {
    into[O[`f${i}.on`]] = 1;
    for (const key in f) {
      const name = `f${i}.${key}`;
      if (!(name in O)) throw new Error(`no such family number: ${key}`);
      into[O[name]] = f[key];
    }
  });
  for (const k in spec) {
    if (k === 'fams') continue;
    const v = spec[k];
    if (v && typeof v === 'object') {
      for (const c in v) {
        const name = `${k}.${c}`;
        if (!(name in O)) throw new Error(`no such number: ${name}`);
        into[O[name]] = v[c];
      }
    } else {
      if (!(k in O)) throw new Error(`no such number: ${k}`);
      into[O[k]] = v;
    }
  }
  return into;
}

const oFold = O['fold.n'], oLens = O['lens.c'], oSwirl = O['swirl.a'], oBulge = O['bulge.a'], oSq = O['squeeze.a'], oBow = O['bowtie.a'],
  oB1 = O['bend1.a'], oB2 = O['bend2.a'], oRip = O['ripple.a'], oRipC = O['ripple.cx'], oZig = O['zig.a'], oP1 = O['p1.x'], oP2 = O['p2.x'],
  oF0 = O['f0.x'], oView = O.ox, oShape = O.round, oShape2 = O.wobF;

// rho, ln rho for a pole. q: 0 round, 1 square, -1 diamond.
const pole = { r: 0, l: 0, t: 0 };
function poleOf(S, p, X, Y) {
  const vx = X - S[p], vy = Y - S[p + 1], q = S[p + 2];
  let r = Math.hypot(vx, vy);
  if (q !== 0) {
    const ax = Math.abs(vx), ay = Math.abs(vy), alt = q > 0 ? Math.max(ax, ay) : (ax + ay) * 0.70710678;
    r += (alt - r) * Math.abs(q);
  }
  r = Math.max(r, 1e-5);
  pole.r = r; pole.l = Math.log(r); pole.t = Math.atan2(vy, vx) / TAU;
}

// The ink at a sheet point, for the zone whose floats start at S[o]: +1 paper, -1 ink.
export function inkAt(S, o, px, py) {
  // the view
  const vr = S[o + oView + 2], sc = Math.max(S[o + oView + 3], 1e-5);
  let c = Math.cos(vr), s = Math.sin(vr);
  const dx = px - S[o + oView], dy = py - S[o + oView + 1];
  let X = (c * dx + s * dy) / sc, Y = (-s * dx + c * dy) / sc;

  // the warps, in the shader's order
  let w = o + oFold;
  if (S[w] >= 2) {
    const cx = S[w + 2], cy = S[w + 3], vx = X - cx, vy = Y - cy, sec = TAU / S[w];
    const th = Math.abs(mod(Math.atan2(vy, vx) + S[w + 1], sec) - 0.5 * sec), r = Math.hypot(vx, vy);
    X = cx + r * Math.cos(th); Y = cy + r * Math.sin(th);
  }
  w = o + oLens;
  if (S[w] !== 1) {
    const cx = S[w + 1], cy = S[w + 2], vx = X - cx, vy = Y - cy, r = Math.max(Math.hypot(vx, vy), 1e-5), k = S[w + 3] * Math.pow(r, S[w]) / r;
    X = cx + vx * k; Y = cy + vy * k;
  }
  w = o + oSwirl;
  const tw = S[o + oShape2 + 2];
  if (S[w] !== 0 || tw !== 0) {
    const cx = S[w + 2], cy = S[w + 3], vx = X - cx, vy = Y - cy, r2 = vx * vx + vy * vy, sg = S[w + 1];
    const a = S[w] * Math.exp(-r2 / Math.max(sg * sg, 1e-5)) + tw * 0.5 * Math.log(r2 + 1e-6);
    c = Math.cos(a); s = Math.sin(a);
    X = cx + c * vx - s * vy; Y = cy + s * vx + c * vy;
  }
  w = o + oBulge;
  if (S[w] !== 0) {
    const cx = S[w + 2], cy = S[w + 3], vx = X - cx, vy = Y - cy, r = S[w + 1];
    const k = 1 / (1 + S[w] * Math.exp(-(vx * vx + vy * vy) / Math.max(r * r, 1e-5)));
    X = cx + vx * k; Y = cy + vy * k;
  }
  w = o + oSq;
  if (S[w] !== 0) {
    c = Math.cos(S[w + 3]); s = Math.sin(S[w + 3]);
    let qx = c * X + s * Y; const qy = -s * X + c * Y;
    qx += S[w] * Math.atan((qx - S[w + 1]) / Math.max(S[w + 2], 1e-4));
    X = c * qx - s * qy; Y = s * qx + c * qy;
  }
  w = o + oBow;
  if (S[w] !== 0) {
    c = Math.cos(S[w + 3]); s = Math.sin(S[w + 3]);
    const qx = c * X + s * Y; let qy = -s * X + c * Y;
    const e = S[w + 1];
    qy += (qy * (1 + e) / (Math.abs(qx - S[w + 2]) + e) - qy) * S[w];
    X = c * qx - s * qy; Y = s * qx + c * qy;
  }
  for (let k = 0; k < 2; k++) {
    w = o + (k ? oB2 : oB1);
    if (S[w] !== 0) {
      const ddx = Math.cos(S[w + 3]), ddy = Math.sin(S[w + 3]), v = S[w] * Math.sin(S[w + 1] * (X * ddx + Y * ddy) + S[w + 2]);
      X += -ddy * v; Y += ddx * v;
    }
  }
  w = o + oRip;
  if (S[w] !== 0) {
    const vx = X - S[o + oRipC], vy = Y - S[o + oRipC + 1], r = Math.max(Math.hypot(vx, vy), 1e-5), v = S[w] * Math.sin(S[w + 1] * r - S[w + 2]) / r;
    X += vx * v; Y += vy * v;
  }
  w = o + oZig;
  if (S[w] !== 0) Y += S[w] * tri(S[w + 1] * X + S[w + 2] * Math.floor(S[w + 3] * Y));

  // the families
  poleOf(S, o + oP1, X, Y);
  const r1 = pole.r, l1 = pole.l, t1 = pole.t;
  poleOf(S, o + oP2, X, Y);
  const r2 = pole.r, l2 = pole.l, t2 = pole.t;
  const rnd = S[o + oShape], th = S[o + oShape + 1], inv = S[o + oShape + 2] > 0.5, wob = S[o + oShape + 3];
  const wobF = S[o + oShape2], wobT = S[o + oShape2 + 1];
  const T = Math.abs(th);
  let P = 1, Q = 1, pr = 1;
  for (let i = 0; i < FAMS; i++) {
    const f = o + oF0 + i * 12;
    if (S[f + 7] < 0.5) continue;
    let x = S[f] * X + S[f + 1] * Y + S[f + 4] * r1 + S[f + 5] * l1 + S[f + 8] * r2 + S[f + 9] * l2;
    if (wob !== 0) x += wob * boil(X * wobF, Y * wobF, wobT, i * 2.3 + 0.7);
    x += S[f + 6] * t1 + S[f + 10] * t2 + S[f + 2];
    const d = S[f + 3];
    if (rnd > 0) {
      const fr = fract(x), a = (1 - 4 * Math.abs(fr - 0.5)) * (1 - rnd) + -Math.cos(TAU * x) * rnd - d;
      pr *= a;
    } else {
      const a = tri(x) - d, t = T * (1 - smooth01((Math.abs(d) - 0.85) / 0.15));
      const sg = a > t ? 1 : a < -t ? -1 : 0;
      P *= Math.abs(sg); Q *= sg;
    }
  }
  let white;
  if (rnd > 0) white = pr > th;
  else white = th >= 0 ? (P + Q) * 0.5 > 0.5 : 1 - (P - Q) * 0.5 > 0.5;
  return white !== inv ? 1 : -1;
}
