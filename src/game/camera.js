// The eye. It hangs behind and above a target point on the sheet, and the sheet can curl away from that point into
// a roll or a ball. The shader turns a pixel into a sheet point with these numbers; project() goes the other way,
// for everything drawn on top (the blot, specks, marks).
import { F } from '../world/layout.js';
import { clamp, lerp } from '../world/kit.js';

export class Camera {
  constructor() {
    this.tx = 0; this.ty = 0;           // the sheet point under the target
    this.pitch = 0.8; this.dist = 15; this.lens = 1.6;
    this.K = 0; this.kind = 0;          // curvature, and 0 flat / 1 rolled / 2 a ball
    this.roll = 0; this.zoom = 1;
    this.shake = 0; this.sx = 0; this.sy = 0;
    this.want = { pitch: 0.8, dist: 15, K: 0, kind: 0 };
    this.E = [0, 0, 0]; this.fwd = [0, 0, -1]; this.up = [0, 1, 0];
    this.w = 1; this.h = 1;
  }

  snap(x, y) { this.tx = x; this.ty = y; const w = this.want; this.pitch = w.pitch; this.dist = w.dist; this.K = w.K; this.kind = w.kind; this._frame(); }

  // Ease towards what the level wants here. A change of kind goes by way of flat.
  update(dt, fx, fy, calm) {
    const k = 1 - Math.exp(-dt * 5.5);
    this.tx += (fx - this.tx) * k; this.ty += (fy - this.ty) * k;
    const w = this.want, s = 1 - Math.exp(-dt * 1.4);
    this.pitch += (w.pitch - this.pitch) * s;
    this.dist += (w.dist - this.dist) * s;
    if (w.kind !== this.kind && w.K !== 0) {
      this.K += (0 - this.K) * (1 - Math.exp(-dt * 3));
      if (Math.abs(this.K) < 0.002) { this.K = 0; this.kind = w.kind; }
    } else {
      this.K += (w.K - this.K) * s;
      if (w.K === 0 && Math.abs(this.K) < 0.0005) { this.K = 0; this.kind = 0; }
    }
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const a = calm ? 0 : this.shake * this.shake * 0.5;
    this.sx = a * Math.sin(performance.now() * 0.071); this.sy = a * Math.cos(performance.now() * 0.093);
    this._frame();
  }

  _frame() {
    const sp = Math.sin(this.pitch), cp = Math.cos(this.pitch), d = this.dist * this.zoom;
    this.E[0] = this.sx; this.E[1] = -d * sp + this.sy; this.E[2] = d * cp;
    // inside a roll or a ball the eye has to stay inside it
    if (this.K < 0) this.E[2] = Math.min(this.E[2], 1.55 / -this.K);
    this.fwd[1] = sp; this.fwd[2] = -cp; this.up[1] = cp; this.up[2] = sp;
  }

  // The sheet between these two ys can be seen, roughly: what the level packs for the shader.
  range() {
    const back = this.dist * Math.sin(this.pitch) + 14;
    return [this.ty - back, this.ty + (this.K < 0 ? 120 : 95)];
  }

  write(Fr) {
    let o = F.cam * 4;
    Fr[o] = this.E[0]; Fr[o + 1] = this.E[1]; Fr[o + 2] = this.E[2]; Fr[o + 3] = this.lens;
    o = F.cam2 * 4;
    const flat = Math.abs(this.K) < 1e-4;
    Fr[o] = this.pitch; Fr[o + 1] = this.roll; Fr[o + 2] = flat ? 0 : this.K; Fr[o + 3] = flat ? 0 : this.kind;
    o = F.origin * 4;
    Fr[o] = this.tx; Fr[o + 1] = this.ty;
  }

  // A sheet point (and a height above it) -> where it is on the screen, in CSS pixels, and how many pixels a unit is there.
  project(x, y, h = 0, out = {}) {
    const dx = x - this.tx, dy = y - this.ty, K = Math.abs(this.K) < 1e-4 ? 0 : this.K, kind = K === 0 ? 0 : this.kind;
    let X, Y, Z, nx = 0, ny = 0, nz = 1;
    if (kind === 0) { X = dx; Y = dy; Z = 0; }
    else if (kind === 1) {
      const a = K * dx; nx = Math.sin(a); nz = Math.cos(a);
      X = nx / K; Y = dy; Z = (nz - 1) / K;
    } else {
      const s = Math.hypot(dx, dy), a = K * s, ux = s > 1e-6 ? dx / s : 0, uy = s > 1e-6 ? dy / s : 0, sa = Math.sin(a), ca = Math.cos(a);
      X = ux * sa / K; Y = uy * sa / K; Z = (ca - 1) / K;
      nx = ux * sa; ny = uy * sa; nz = ca;
      if (Math.abs(a) > Math.PI) { out.ok = false; return out; }
    }
    X += nx * h; Y += ny * h; Z += nz * h;
    const vx = X - this.E[0], vy = Y - this.E[1], vz = Z - this.E[2];
    const depth = vy * this.fwd[1] + vz * this.fwd[2];
    // on a hill, what's over the brow is hidden
    const facing = K > 0 ? -(vx * nx + vy * ny + vz * nz) : 1;
    if (depth < 0.2 || facing < -0.02 * depth) { out.ok = false; return out; }
    let sx = vx / depth * this.lens, sy = (vy * this.up[1] + vz * this.up[2]) / depth * this.lens;
    if (this.roll) { const c = Math.cos(-this.roll), s = Math.sin(-this.roll), t = sx * c - sy * s; sy = sx * s + sy * c; sx = t; }
    out.x = this.w * 0.5 + sx * this.h * 0.5; out.y = this.h * 0.5 - sy * this.h * 0.5;
    out.s = this.lens / depth * this.h * 0.5; out.depth = depth; out.ok = true;
    return out;
  }

  // How much a flat circle on the sheet is squashed where the target is: 1 from straight above.
  get squash() { return Math.cos(this.pitch); }
}

export { clamp, lerp };
