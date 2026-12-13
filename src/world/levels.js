// The worlds. Each is a strip of zones; each zone is a pattern, described as numbers.
import { plane, ring, logring, spokes, spiral, checks, triLattice, TAU } from './kit.js';

export const LEVELS = [
  {
    id: 'test', name: 'TEST', sub: 'a first look',
    palette: { paper: '#f2efe6', ink: '#101014', void: '#e8442a', void2: '#d63a22', fringe: '#12c9ff', accent: '#19c3ff' },
    space: { pitch: 0.8, dist: 15, K: 0, kind: 0 },
    back: { kind: 1, depth: 46, scale: 9, speed: 0.04 },
    tide: { speed: 2.4 },
    hw: 8,
    zones: [
      { name: 'pad', len: 14, g: { fams: [plane(0.07, 90, { d: -0.86 })] } },
      { name: 'bars', len: 30, g: { fams: [plane(0.2, 90)] }, edge: { amp: 0.5, freq: 0.6 } },
      { name: 'checks', len: 30, g: { fams: checks(2.4, 0) }, flow: { 'f0.ph': 0.08 }, edge: { amp: 0.8, freq: 0.4, slope: 0.08 } },
      { name: 'dots', len: 30, g: { fams: checks(1.7, 45), round: 1, theta: 0.3 }, arcs: [{ path: 'theta', from: 0.45, to: -0.45, period: 9 }], edge: { amp: 0.4, freq: 0.9 } },
      { name: 'vega', len: 34, g: { fams: checks(1.1, 0), bulge: { a: 5, r: 5.5, cx: 0, cy: 0 } }, arcs: [{ path: 'bulge.cx', from: -4, to: 4, period: 11 }], edge: { amp: 0.6, freq: 0.5 } },
      { name: 'eye', len: 30, g: { fams: [ring(0.28), spokes(10, { d: -0.6 })] }, flow: { 'f0.ph': -0.25 }, edge: { amp: 0.5, freq: 0.7 } },
    ],
  },
];
