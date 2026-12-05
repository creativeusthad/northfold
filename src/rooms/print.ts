/**
 * Print room (the reference's follow-up-room pattern): five print pieces fly out of the screen in
 * the render with a spring, spread out and float; each can be grabbed and thrown. When a piece
 * lands it comes alive (foil catches the light, the brochure opens, the label turns in ...).
 */
import content from '../../content/en.json';
import { clamp, Hint, inline, lerp, spring, st, Throw, vis } from './kit';
import type { RoomCtx } from './rooms';

const P = content.printRoom;
/* Landing spots on desktop (fractions of the viewport), and the small resting angle of each. */
const SPOTS: Array<[number, number]> = [
  [0.64, 0.5],
  [0.87, 0.44],
  [0.6, 0.79],
  [0.85, 0.74],
  [0.675, 0.22],
];
const REST = [-0.03, 0.025, -0.02, 0.03, -0.015];

const t = (s: string) => inline(s);

export class Print {
  private host: HTMLElement;
  private cards: HTMLElement[];
  private throws: Throw[];
  private hint: Hint;
  private k = 0;
  private touched = false;

  constructor(parent: HTMLElement) {
    const [lCard, lBro, lLabel, lBox, lPoster] = P.labels;
    this.host = document.createElement('div');
    this.host.className = 'prc';
    this.host.setAttribute('aria-hidden', 'true');
    this.host.innerHTML = `
      <div class="pc pc-card"><p class="pcl mono">${t(lCard)}</p>
        <div class="bc"><b class="mk">H</b><div><strong>${t(P.card.name)}</strong><small>${t(P.card.role)}</small></div></div>
        <p class="bc-l mono">${t(P.card.line)}</p><i class="foil"></i></div>
      <div class="pc pc-bro"><p class="pcl mono">${t(lBro)}</p>
        <div class="tri"><i class="p1"></i><div class="p2"><p>${t(P.brochure.title)} <em>${t(P.brochure.em)}</em></p></div><div class="p3"><i></i><i></i><i></i><i></i></div></div>
        <p class="pcn">${t(P.brochure.note)}</p></div>
      <div class="pc pc-label"><p class="pcl mono">${t(lLabel)}</p>
        <div class="lab"><div class="disc"><small class="mono">${t(P.label.top)}</small><b>${t(P.label.no)}</b><small>${t(P.label.origin)}</small></div>
        <p>${t(P.label.weight)}</p></div></div>
      <div class="pc pc-box"><p class="pcl mono">${t(lBox)}</p>
        <div class="box"><div class="lid"></div><div class="front"><b>Halden</b><small>${t(P.box.title)}</small></div></div>
        <p class="pcn">${t(P.box.note)}</p><i class="foil"></i></div>
      <div class="pc pc-poster"><p class="pcl mono">${t(lPoster)}</p>
        <div class="pst"><p>${t(P.poster.title)}<br><em>${t(P.poster.em)}</em></p><i class="dots"></i></div>
        <p class="pcn">${t(P.poster.note)}</p></div>`;
    parent.appendChild(this.host);
    this.cards = [...this.host.querySelectorAll<HTMLElement>('.pc')];
    this.throws = this.cards.map((c) => new Throw(c, () => (this.touched = true)));
    this.hint = new Hint(parent, P.hint, 'hint-print');
  }

  update(c: RoomCtx, on: boolean, l: number): void {
    const want = on && l < 0.97;
    this.k = clamp(this.k + (want ? c.dt / 2.6 : -c.dt / 0.8), 0, 1);
    const show = on && this.k > 0.001;
    vis(this.host, show);
    this.hint.set(
      show && this.k > 0.95 && !this.touched,
      c.portrait ? c.vw / 2 : c.vw * 0.72,
      c.portrait ? c.sheet - (this.hint.el.offsetHeight || 32) - 10 : c.vh * 0.1,
    );
    if (!show) return;

    const q = c.quad('screen');
    let ox0 = c.vw * 0.51;
    let oy0 = c.vh * 0.35;
    if (q) {
      ox0 = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
      oy0 = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    }

    // Phones show the first three pieces, stacked above the panel.
    let stack: { sc: number; y: number[] } | null = null;
    if (c.portrait) {
      const ks = this.cards.slice(0, 3);
      const hs = ks.map((w) => w.offsetHeight || 130);
      const gap = 8;
      const avail = c.sheet - 54 - c.top;
      const sc = Math.min(0.92, (avail - gap * 2) / hs.reduce((a, b) => a + b, 0));
      let yy = c.top;
      stack = {
        sc,
        y: hs.map((h) => {
          const y = yy + (h * sc) / 2;
          yy += h * sc + gap;
          return y;
        }),
      };
    }

    this.cards.forEach((w, i) => {
      if (stack && i > 2) {
        st(w, 'opacity', '0');
        st(w, 'pointerEvents', 'none');
        return;
      }
      const e = clamp(this.k * 2.1 - i * 0.27, 0, 1);
      const sp = spring(e);
      const D = this.throws[i];
      D.step(c.now);
      const ww = w.offsetWidth || 280;
      const hh = w.offsetHeight || 130;
      const scP = stack ? stack.sc : 1;
      const fl = c.reduced ? 0 : Math.sin(c.now / 1700 + i * 1.7) * 4;
      const tx =
        clamp(c.vw * (stack ? 0.5 : SPOTS[i][0]) - ww / 2, 14, Math.max(14, c.vw - ww * scP - 14)) +
        D.x;
      const ty = (stack ? stack.y[i] : c.vh * SPOTS[i][1]) - hh / 2 + D.y + fl * (stack ? 0.4 : 1);
      const x = lerp(ox0 - ww / 2, tx, sp);
      const y = lerp(oy0 - hh / 2, ty, sp);
      const sc = lerp(0.18, 1, Math.min(1, sp)) * (1 + 0.04 * D.lift) * scP;
      const rot = D.tilt + (1 - e) * (i % 2 ? 0.2 : -0.2) + (stack ? 0 : REST[i]);
      const lean = D.lean;
      st(
        w,
        'transform',
        `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) perspective(900px) rotateY(${lean.ry.toFixed(2)}deg) rotateX(${lean.rx.toFixed(2)}deg) rotate(${rot.toFixed(3)}rad) scale(${(sc * (1 + 0.02 * D.lift)).toFixed(3)})`,
      );
      st(w, 'opacity', Math.min(1, e * 3).toFixed(3));
      st(w, 'pointerEvents', 'auto');
      st(w, 'zIndex', String(D.held ? 50 : 10 + i));
      const live = e >= 1;
      if (w.classList.contains('live') !== live) w.classList.toggle('live', live);
    });
  }
}
