// Small helpers for writing patterns as data. Distances are in sheet units: the blot is about 0.8 across and runs about 5.5 a second.
const rad = d => d * Math.PI / 180;

// Stripes: k cycles per unit, their lines square to the direction deg (90: bars lying across the way forward).
export const plane = (k, deg = 90, o = {}) => ({ x: k * Math.cos(rad(deg)), y: k * Math.sin(rad(deg)), ...o });
// Rings even in radius / in log radius, spokes and spirals, about pole 1 unless j = 2.
export const ring = (k, o = {}, j = 1) => ({ [`r${j}`]: k, ...o });
export const logring = (k, o = {}, j = 1) => ({ [`l${j}`]: k, ...o });
export const spokes = (n, o = {}, j = 1) => ({ [`t${j}`]: n, ...o });
export const spiral = (k, n, o = {}, j = 1) => ({ [`l${j}`]: k, [`t${j}`]: n, ...o });
// A checker: two stripe families at right angles. w is the width of a square.
export const checks = (w, deg = 0, o = {}) => [plane(0.5 / w, deg, o), plane(0.5 / w, deg + 90)];
// Three stripe families whose waves concur: triangles.
export const triLattice = (k, deg = 90, o = {}) => {
  const a = rad(deg), b = rad(deg + 120);
  const c1 = [k * Math.cos(a), k * Math.sin(a)], c2 = [k * Math.cos(b), k * Math.sin(b)];
  return [{ x: c1[0], y: c1[1], ph: 0.25, ...o }, { x: c2[0], y: c2[1], ...o }, { x: -c1[0] - c2[0], y: -c1[1] - c2[1], ...o }];
};

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const smoother = x => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };

// A small seeded generator, so a level lays its specks the same way every time.
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = list => list[Math.floor(next() * list.length)];
  return next;
}
