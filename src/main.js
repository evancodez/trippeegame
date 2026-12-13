// First look: the sheet, a camera flying down it. The game proper replaces this.
import { Renderer, Governor, lin } from './gl/renderer.js';
import { Level } from './world/level.js';
import { LEVELS } from './world/levels.js';
import { Camera } from './game/camera.js';
import { F } from './world/layout.js';

const canvas = document.getElementById('gl');
const R = new Renderer(canvas), gov = new Governor(R), cam = new Camera();
const q = new URLSearchParams(location.search);
const level = new Level(LEVELS[0]);
const put = (i, rgb, a = 0) => { R.Fr.set(rgb, i * 4); R.Fr[i * 4 + 3] = a; };
const pal = level.def.palette;
let t0 = performance.now(), last = t0, y = +(q.get('y') ?? 4);
cam.want.pitch = +(q.get('pitch') ?? 0.8); cam.want.dist = +(q.get('dist') ?? 15); cam.want.K = +(q.get('K') ?? 0); cam.want.kind = +(q.get('kind') ?? 0);
cam.snap(0, y);
window.dbg = { R, cam, level };

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000), t = (now - t0) / 1000;
  gov.frame(now - last); last = now;
  if (!q.has('hold')) y += dt * 3;
  R.resize();
  cam.w = canvas.clientWidth; cam.h = canvas.clientHeight;
  cam.update(dt, 0, y, false);
  level.update(t, y);
  level.tideY = y - 14;
  const [a, b] = cam.range();
  level.pack(R, y, a, b);
  cam.write(R.Fr);
  R.Fr[F.res * 4 + 3] = t;
  put(F.paper, lin(pal.paper)); put(F.ink, lin(pal.ink), +(q.get('plate') ?? 0)); put(F.void, lin(pal.void), 0.6); put(F.fringe, lin(pal.fringe)); put(F.accent, lin(pal.accent));
  const bk = level.def.back;
  R.Fr.set([bk.kind, bk.depth, bk.scale, t * bk.speed], F.back * 4);
  put(F.back2, lin(pal.void2), 0.25);
  R.Fr[F.lim * 4 + 2] = 70; R.Fr[F.lim * 4 + 3] = 110;
  R.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
