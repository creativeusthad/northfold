/**
 * The walk's single timeline.
 *
 * Positions are in "units": 1 unit = 1% of the viewport height of scroll (as in the reference).
 * Each segment has a desktop and a phone length. Dwells slow the timeline at reading points:
 * over a dwell, w units of timeline take w + e units of scroll.
 */
import type { SceneKey } from './frames';

export type SegKind = 'room' | 'inter' | 'road';

export interface SegDef {
  id: string;
  kind: SegKind;
  len: { desk: number; phone: number };
  scene?: SceneKey; // rooms: the scene whose film plays across the segment
  from?: SceneKey | 'road';
  to?: SceneKey | 'road';
  dwell?: number[]; // local positions (0..1) where reading time is added
  chapter: number; // 0 = welcome, 1..4 = rooms, 5 = you
}

export interface Seg extends SegDef {
  a: number; // start, in timeline units
  b: number; // end
  length: number;
}

/* Lengths follow the reference room whose interaction each Northfold room borrows. */
const DEFS: SegDef[] = [
  {
    id: 'hero',
    kind: 'room',
    scene: 'arrival',
    len: { desk: 130, phone: 171 },
    dwell: [0.62],
    chapter: 0,
  },
  {
    id: 'A',
    kind: 'inter',
    from: 'arrival',
    to: 'brand',
    len: { desk: 80, phone: 80 },
    chapter: 1,
  },
  {
    id: 'brand',
    kind: 'room',
    scene: 'brand',
    len: { desk: 219, phone: 166 },
    dwell: [0.65],
    chapter: 1,
  },
  { id: 'B', kind: 'inter', from: 'brand', to: 'video', len: { desk: 80, phone: 80 }, chapter: 2 },
  {
    id: 'video',
    kind: 'room',
    scene: 'video',
    len: { desk: 153, phone: 117 },
    dwell: [0.6],
    chapter: 2,
  },
  { id: 'C', kind: 'inter', from: 'video', to: 'web', len: { desk: 100, phone: 99 }, chapter: 3 },
  {
    id: 'web',
    kind: 'room',
    scene: 'web',
    len: { desk: 148, phone: 113 },
    dwell: [0.6],
    chapter: 3,
  },
  { id: 'D', kind: 'inter', from: 'web', to: 'print', len: { desk: 90, phone: 90 }, chapter: 4 },
  {
    id: 'print',
    kind: 'room',
    scene: 'print',
    len: { desk: 136, phone: 104 },
    dwell: [0.6],
    chapter: 4,
  },
  { id: 'E', kind: 'inter', from: 'print', to: 'road', len: { desk: 190, phone: 189 }, chapter: 5 },
  { id: 'pull', kind: 'road', len: { desk: 120, phone: 90 }, dwell: [0.45], chapter: 5 },
];

type Dwell = [start: number, w: number, extra: number];

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Linear ramp of p between a and b, clamped to 0..1. */
export const ramp = (p: number, a: number, b: number): number => clamp((p - a) / (b - a), 0, 1);
/** Smoothstep of p between a and b. */
export const smooth = (p: number, a: number, b: number): number => {
  const x = ramp(p, a, b);
  return x * x * (3 - 2 * x);
};

export class Timeline {
  segs: Seg[] = [];
  total = 0;
  rawTotal = 0;
  private dwells: Dwell[] = [];
  private phone = false;

  constructor(phone: boolean) {
    this.build(phone);
  }

  build(phone: boolean): void {
    this.phone = phone;
    let at = 0;
    this.segs = DEFS.map((d) => {
      const length = phone ? d.len.phone : d.len.desk;
      const s: Seg = { ...d, a: at, b: at + length, length };
      at += length;
      return s;
    });
    this.total = at;
    this.dwells = this.segs
      .flatMap((s) =>
        (s.dwell ?? []).map((t): Dwell => {
          const w = Math.min(s.length * 0.26, phone ? 9 : 24);
          return [s.a + s.length * t - w / 2, w, w * (phone ? 0.8 : 2.3)];
        }),
      )
      .sort((x, y) => x[0] - y[0]);
    this.rawTotal = this.total + this.dwells.reduce((sum, d) => sum + d[2], 0);
  }

  get isPhone(): boolean {
    return this.phone;
  }

  /** Scroll units -> timeline units. */
  warp(raw: number): number {
    let off = 0;
    for (const [s0, w, e] of this.dwells) {
      const r0 = s0 + off;
      if (raw < r0) return raw - off;
      if (raw < r0 + w + e) return s0 + ((raw - r0) * w) / (w + e);
      off += e;
    }
    return raw - off;
  }

  /** Timeline units -> scroll units. */
  unwarp(pc: number): number {
    let off = 0;
    for (const [s0, w, e] of this.dwells) {
      if (pc < s0) return pc + off;
      if (pc < s0 + w) return s0 + off + ((pc - s0) * (w + e)) / w;
      off += e;
    }
    return pc + off;
  }

  seg(id: string): Seg {
    const s = this.segs.find((x) => x.id === id);
    if (!s) throw new Error(`timeline: unknown segment ${id}`);
    return s;
  }

  at(pc: number): Seg {
    for (const s of this.segs) if (pc < s.b) return s;
    return this.segs[this.segs.length - 1];
  }

  /** Local progress (unclamped) of pc within a segment. */
  local(pc: number, s: Seg): number {
    return (pc - s.a) / s.length;
  }

  /** Scroll offset in px for a point in a segment. */
  scrollFor(id: string, f: number, unitPx: number): number {
    const s = this.seg(id);
    return this.unwarp(s.a + s.length * f) * unitPx;
  }
}
