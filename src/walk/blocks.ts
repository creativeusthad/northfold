/**
 * Text blocks of the walk (hero, story lines, chapter captions, room panels, pick heading).
 * Each block lives over part of the timeline: it ramps in from `a` over `ri` and out from `z`
 * over `ro`, in the local progress of its segment, exactly like the reference's text blocks.
 * Opacity follows the ramps; the "in" class (which plays the word reveal) switches at thresholds.
 */
import { ramp, type Timeline } from '../engine/timeline';
import { prepareReveal } from '../lib/words';

type Kind = 'plate' | 'still' | 'group' | 'inter';

interface BlockDef {
  id: string;
  seg: string;
  a: number;
  z: number;
  ri: number;
  ro: number;
  kind: Kind;
  lines?: number[]; // group: local progress at which each line comes in
  intro?: boolean; // waits for the enter gate
}

/* Timings measured from the reference's tx() calls (V2 desktop). */
const DEFS: BlockDef[] = [
  { id: 'hero', seg: 'hero', a: -0.4, z: 0.04, ri: 0.1, ro: 0.09, kind: 'plate', intro: true },
  {
    id: 'story',
    seg: 'hero',
    a: 0.09,
    z: 0.97,
    ri: 0.1,
    ro: 0.09,
    kind: 'group',
    lines: [0.09, 0.46],
  },
  { id: 'A', seg: 'A', a: 0, z: 0.88, ri: 0.2, ro: 0.12, kind: 'inter' },
  { id: 'brand', seg: 'brand', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'B', seg: 'B', a: 0, z: 0.88, ri: 0.2, ro: 0.12, kind: 'inter' },
  { id: 'video', seg: 'video', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'C', seg: 'C', a: 0, z: 0.88, ri: 0.2, ro: 0.12, kind: 'inter' },
  { id: 'web', seg: 'web', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'D', seg: 'D', a: 0, z: 0.88, ri: 0.2, ro: 0.12, kind: 'inter' },
  { id: 'print', seg: 'print', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'E', seg: 'E', a: 0.04, z: 0.72, ri: 0.16, ro: 0.14, kind: 'inter' },
  { id: 'pull', seg: 'pull', a: -0.1, z: 9, ri: 0.18, ro: 0.1, kind: 'still' },
];

interface Block extends BlockDef {
  el: HTMLElement;
  lineEls: HTMLElement[];
  state: { op: string; ty: string; vis: boolean; inn: boolean; lines: boolean[] };
}

const smoothstep = (x: number): number => x * x * (3 - 2 * x);

export class Blocks {
  private blocks: Block[] = [];
  private introDone = false;
  private phone = false;

  constructor(root: HTMLElement) {
    for (const def of DEFS) {
      const el = root.querySelector<HTMLElement>(`[data-block="${def.id}"]`);
      if (!el) continue;
      const lineEls = Array.from(el.querySelectorAll<HTMLElement>('.cln'));
      if (lineEls.length) lineEls.forEach(prepareReveal);
      else prepareReveal(el);
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      this.blocks.push({
        ...def,
        el,
        lineEls,
        state: { op: '0', ty: '', vis: false, inn: false, lines: lineEls.map(() => false) },
      });
    }
  }

  setPhone(phone: boolean): void {
    this.phone = phone;
  }

  startIntro(): void {
    this.introDone = true;
  }

  update(pc: number, tl: Timeline): void {
    for (const b of this.blocks) {
      const s = tl.seg(b.seg);
      const l = (pc - s.a) / s.length;
      let kin = ramp(l, b.a, b.a + b.ri);
      const ko = ramp(l, b.z, b.z + b.ro);
      if (b.intro && !this.introDone) kin = 0;

      const vis = smoothstep(kin) * (1 - smoothstep(ko));
      const op = vis.toFixed(3);
      const st = b.state;
      if (st.op !== op) {
        st.op = op;
        b.el.style.opacity = op;
      }
      const visible = vis > 0.002;
      if (st.vis !== visible) {
        st.vis = visible;
        b.el.style.visibility = visible ? 'visible' : 'hidden';
        b.el.classList.toggle('on', visible);
      }

      // Plates and captions drift up slowly through their life; room panels stay still.
      if (b.kind === 'plate' || b.kind === 'inter') {
        const dr = Math.min(1, Math.max(0, (l - b.a) / Math.max(0.01, b.z + b.ro - b.a)));
        const ty = `0 ${((0.5 - dr) * (this.phone ? 36 : 70)).toFixed(1)}px`;
        if (st.ty !== ty) {
          st.ty = ty;
          b.el.style.translate = ty;
        }
      }

      const want = kin > 0.04 && ko < (b.kind === 'inter' ? 0.5 : 0.35);
      if (st.inn !== want) {
        st.inn = want;
        b.el.classList.toggle('in', want && !b.lines);
      }

      if (b.lines) {
        b.lines.forEach((start, i) => {
          const on = want && l >= start;
          if (st.lines[i] === on) return;
          const line = b.lineEls[i];
          if (st.lines[i] && !on) line.classList.add('gone');
          else if (on) line.classList.remove('gone');
          st.lines[i] = on;
          line.classList.toggle('in', on);
        });
      }
    }
  }
}
