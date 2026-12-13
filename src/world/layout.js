// The one table that says where every number of a zone's pattern lives. The game's physics (field.js) and the
// picture (gl/shader.js) both read a zone as the same flat run of floats, at offsets generated from here, so what
// you see under the blot is exactly what the rules test.

export const FAMS = 4;      // XOR-ed line families per zone
export const NZ = 5;        // zones the picture can show at once
export const FV = 64;       // vec4s in the frame block

const V = [];
const add = (name, comps) => V.push([name, V.length, comps]);

// where the zone is on the sheet
add('shp', ['shp.type', 'shp.a', 'shp.b', 'shp.c']);              // type 0: a band between two edges (a = y0, b = y1). type 1: a disc (a, b = centre, c = radius)
add('eLo', ['eLo.amp', 'eLo.freq', 'eLo.ph', 'eLo.slope']);       // a band's near edge: y0 + slope x + amp sin(freq x + ph)
add('eHi', ['eHi.amp', 'eHi.freq', 'eHi.ph', 'eHi.slope']);       // and its far edge
// how the pattern sits in it
add('view', ['ox', 'oy', 'rot', 'scale']);                       // origin, turn, size (2 = twice as large)
add('shape', ['round', 'theta', 'invert', 'wob']);               // round: 0 sharp bands, 1 dots. theta: the threshold. wob: hand-cut wobble, in cycles
add('shape2', ['wobF', 'wobT', 'twist', 'shape2._']);            // wobble frequency and time; twist: a log spiral about the swirl's centre
add('p1', ['p1.x', 'p1.y', 'p1.q', 'p1._']);                     // pole 1. q: 0 round, 1 square, -1 diamond
add('p2', ['p2.x', 'p2.y', 'p2.q', 'p2._']);
for (let i = 0; i < FAMS; i++) {
  add(`f${i}a`, [`f${i}.x`, `f${i}.y`, `f${i}.ph`, `f${i}.d`]);        // phase = x X + y Y + ph (cycles); d is this family's own duty
  add(`f${i}b`, [`f${i}.r1`, `f${i}.l1`, `f${i}.t1`, `f${i}.on`]);     // + r1 rho1 + l1 ln(rho1) + t1 angle1 / 2pi
  add(`f${i}c`, [`f${i}.r2`, `f${i}.l2`, `f${i}.t2`, `f${i}._`]);      // the same about pole 2
}
// the warps, applied in this order. Each is skipped at its default.
add('fold', ['fold.n', 'fold.rot', 'fold.cx', 'fold.cy']);                // kaleidoscope with n sectors
add('lens', ['lens.c', 'lens.cx', 'lens.cy', 'lens.m']);                  // r -> m r^c
add('swirl', ['swirl.a', 'swirl.sig', 'swirl.cx', 'swirl.cy']);           // angle += a exp(-r^2 / sig^2)
add('bulge', ['bulge.a', 'bulge.r', 'bulge.cx', 'bulge.cy']);             // a lump: lines crowd round its rim
add('squeeze', ['squeeze.a', 'squeeze.x0', 'squeeze.b', 'squeeze.ang']);  // a band that crushes lines
add('bowtie', ['bowtie.a', 'bowtie.eps', 'bowtie.x0', 'bowtie.ang']);     // lines drawn through a waist
add('bend1', ['bend1.a', 'bend1.f', 'bend1.ph', 'bend1.ang']);            // shear along a sine
add('bend2', ['bend2.a', 'bend2.f', 'bend2.ph', 'bend2.ang']);
add('ripple', ['ripple.a', 'ripple.f', 'ripple.ph', 'ripple._']);         // standing rings of displacement
add('rippleC', ['ripple.cx', 'ripple.cy', 'rippleC._1', 'rippleC._2']);
add('zig', ['zig.a', 'zig.c', 'zig.b', 'zig.n']);                         // chevrons
add('spare', ['spare.a', 'spare.b', 'spare.c', 'spare.d']);

export const ZV = V.length;         // vec4s per zone
export const ZF = ZV * 4;           // floats per zone
export const VI = Object.fromEntries(V.map(([name, i]) => [name, i]));      // name -> vec4 index
export const OFF = {};              // 'f0.x' -> float offset within a zone
for (const [, i, comps] of V) comps.forEach((c, k) => { OFF[c] = i * 4 + k; });

export const DEFAULTS = {
  scale: 1, wobF: 1,
  'lens.c': 1, 'lens.m': 1, 'swirl.sig': 1, 'bulge.r': 1, 'squeeze.b': 0.5, 'bowtie.eps': 1,
  'p2.x': 2,
};

// The frame block, after the zones: vec4 indices.
export const F = {
  res: 0,        // w, h, aspect, time
  cam: 1,        // the eye, relative to the point of the sheet under the camera's target: x, y, z; and the lens
  cam2: 2,       // pitch, roll, curvature, kind (0 flat, 1 rolled, 2 a ball)
  origin: 3,     // the sheet point under the target: x, y; zones in the block; how strongly the mask inverts
  paper: 4,      // rgb (linear); a: added to every threshold (the picture growing out of a solid)
  ink: 5,        // rgb; a: how far the second printing is off, in pixels
  void: 6,       // rgb; a: which way it's off
  fringe: 7,     // rgb of one printing alone; a: unused
  accent: 8,     // rgb; a: unused
  player: 9,     // x, y, polarity, bulge
  player2: 10,   // bulge radius, sink, unused, unused
  tide: 11,      // y, wobble size, wobble frequency, time
  lim: 12,       // the sheet's first and last y; haze from; haze to
  strip: 13,     // 8: y, centre x, half width, unused
  holes: 21,     // 8: x, y, rx, ry
  ripples: 29,   // 8: x, y, radius now, height
  back: 37,      // the far sheet under everything: kind, depth, scale, phase
  back2: 38,     // its second tone rgb; a: parallax
  misc: 39,      // 1 = the void takes paper under the mask; unused x3
};

export const GLSL_DEFS = [
  `#define NZ ${NZ}`, `#define ZV ${ZV}`, `#define FV ${FV}`, `#define FAM ${FAMS}`,
  ...V.map(([name, i]) => `#define I_${name} ${i}`),
  ...Object.entries(F).map(([name, i]) => `#define F_${name.toUpperCase()} ${i}`),
].join('\n');
