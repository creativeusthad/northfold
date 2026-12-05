/**
 * Text blocks of the walk (hero, story lines, chapter captions, room panels, pick heading).
 *
 * Most blocks live over part of the timeline: they ramp in from `a` over `ri` and out from `z`
 * over `ro`, in the local progress of their segment, like the reference's text blocks. Opacity
 * follows the ramps; the "in" class (which plays the word reveal) switches at thresholds.
 *
 * Chapter captions follow the reference's transition-caption curve instead: in over the first 16%
 * of the transition rising 26 px, out between 80% and 98%. The last caption (E) shrinks and flies
 * up to where the pick board's heading appears.
 */
import { clamp, ramp, smooth, type Timeline } from '../engine/timeline';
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

/* Timings measured from the reference (V2). Captions (kind 'inter') ignore a/z/ri/ro. */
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
  { id: 'A', seg: 'A', a: 0, z: 1, ri: 0, ro: 0, kind: 'inter' },
  { id: 'brand', seg: 'brand', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'B', seg: 'B', a: 0, z: 1, ri: 0, ro: 0, kind: 'inter' },
  { id: 'video', seg: 'video', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'C', seg: 'C', a: 0, z: 1, ri: 0, ro: 0, kind: 'inter' },
  { id: 'web', seg: 'web', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'D', seg: 'D', a: 0, z: 1, ri: 0, ro: 0, kind: 'inter' },
  { id: 'print', seg: 'print', a: -0.06, z: 1.06, ri: 0.1, ro: 0.09, kind: 'still' },
  { id: 'E', seg: 'E', a: 0, z: 1, ri: 0, ro: 0, kind: 'inter' },
];

interface Block extends BlockDef {
  el: HTMLElement;
  lineEls: HTMLElement[];
  state: { op: string; ty: string; sc: string; vis: boolean; inn: boolean; lines: boolean[] };
}

const smoothstep = (x: number): number => x * x * (3 - 2 * x);

export class Blocks {
  private blocks: Block[] = [];
  private introDone = false;
  private phone = false;
  private root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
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
        state: { op: '0', ty: '', sc: '', vis: false, inn: false, lines: lineEls.map(() => false) },
      });
    }
  }

  setPhone(phone: boolean): void {
    this.phone = phone;
    if (!phone) return;
    const fit = () => this.fitPanelTitles();
    void document.fonts.ready.then(fit);
    let rt = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = window.setTimeout(fit, 150);
    });
  }

  /**
   * Phones, as in the reference: each room panel's headline is set as large as it can be
   * (11.5% of the width, 6.2% of the height) while every line still fits on one line.
   */
  private fitPanelTitles(): void {
    const maxS = Math.min(window.innerWidth * 0.115, window.innerHeight * 0.062);
    this.root.querySelectorAll<HTMLElement>('.tx.ch .d1.panel').forEach((h) => {
      h.style.fontSize = `${maxS.toFixed(2)}px`;
      h.style.whiteSpace = 'nowrap';
      const avail = (h.clientWidth || window.innerWidth - 72) * 0.98;
      let widest = 0;
      h.querySelectorAll<HTMLElement>('.ln').forEach((ln) => {
        const r = document.createRange();
        r.selectNodeContents(ln);
        widest = Math.max(widest, r.getBoundingClientRect().width);
      });
      h.style.whiteSpace = '';
      const fs = widest > avail ? Math.max(24, (maxS * avail) / widest) : maxS;
      h.style.fontSize = `${fs.toFixed(2)}px`;
    });
  }

  startIntro(): void {
    this.introDone = true;
  }

  private setVisual(b: Block, vis: number, ty: string, sc = '1'): void {
    const st = b.state;
    const op = vis.toFixed(3);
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
    if (ty && st.ty !== ty) {
      st.ty = ty;
      b.el.style.translate = ty;
    }
    if (st.sc !== sc) {
      st.sc = sc;
      b.el.style.scale = sc;
    }
  }

  private setIn(b: Block, want: boolean): void {
    if (b.state.inn === want) return;
    b.state.inn = want;
    b.el.classList.toggle('in', want && !b.lines);
  }

  update(pc: number, tl: Timeline): void {
    for (const b of this.blocks) {
      const s = tl.seg(b.seg);
      const l = (pc - s.a) / s.length;

      if (b.kind === 'inter') {
        const p = clamp(l / 0.97, 0, 1);
        const last = b.id === 'E';
        const m = last ? smooth(p, 0.3, 0.56) : 0; // E: the fly-up towards the pick heading
        const vis = smooth(p, 0, 0.16) * (1 - (last ? smooth(p, 0.5, 0.62) : smooth(p, 0.8, 0.98)));
        const y =
          (1 - smooth(p, 0.08, 0.3)) * 26 -
          (last ? m * window.innerHeight * 0.37 : smooth(p, 0.8, 0.98) * 26);
        this.setVisual(b, vis, `0 ${y.toFixed(1)}px`, (1 - m * 0.66).toFixed(3));
        this.setIn(b, vis > 0.02 && l > 0 && l < 1);
        continue;
      }

      let kin = ramp(l, b.a, b.a + b.ri);
      const ko = ramp(l, b.z, b.z + b.ro);
      if (b.intro && !this.introDone) kin = 0;
      const vis = smoothstep(kin) * (1 - smoothstep(ko));

      // Plates drift up slowly through their life; room panels and the pick heading stay still.
      let ty = '';
      if (b.kind === 'plate') {
        const dr = Math.min(1, Math.max(0, (l - b.a) / Math.max(0.01, b.z + b.ro - b.a)));
        ty = `0 ${((0.5 - dr) * (this.phone ? 36 : 70)).toFixed(1)}px`;
      }
      this.setVisual(b, vis, ty);

      const want = kin > 0.04 && ko < 0.35;
      this.setIn(b, want);

      if (b.lines) {
        b.lines.forEach((start, i) => {
          const on = want && l >= start;
          if (b.state.lines[i] === on) return;
          const line = b.lineEls[i];
          if (b.state.lines[i] && !on) line.classList.add('gone');
          else if (on) line.classList.remove('gone');
          b.state.lines[i] = on;
          line.classList.toggle('in', on);
        });
      }
    }
  }
}
