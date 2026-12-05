/**
 * Brand room (the reference's CRM-room pattern).
 *
 * 1. Four identity cards (logo, colour, type, stationery) pop in with a spring and type the brand
 *    name; each can be grabbed and thrown.
 * 2. Further on, the cards are pulled in and the studio screen in the render grows into a large
 *    brand-book window that turns its pages every 4.8 s.
 * 3. Under the window a Try-it card: a visitor types a business name and watches it travel through
 *    Name, Mark, Colour, Ready, while the window's live cover takes the name.
 */
import content from '../../content/en.json';
import media from '../../content/media.json';
import { smooth } from '../engine/timeline';
import { bbox, place, rectPts } from '../lib/quad';
import { clamp, ease, eo, Hint, inline, lerp, spring, st, Throw, vis } from './kit';
import type { RoomCtx } from './rooms';

const B = content.brandRoom;
/* Card centres on desktop, as fractions of the viewport (the reference's three plus a fourth). */
const SPOTS: Array<[number, number]> = [
  [0.785, 0.7],
  [0.555, 0.2],
  [0.835, 0.36],
  [0.565, 0.8],
];

const esc = (s: string) => inline(s.replace(/\*/g, ''));

export class Brand {
  private wins: HTMLElement;
  private cards: HTMLElement[];
  private throws: Throw[];
  private typed: HTMLElement[];
  private screen: HTMLElement;
  private win: HTMLElement;
  private shots: HTMLElement[];
  private pay: HTMLElement;
  private bar: HTMLElement;
  private cols: HTMLElement[];
  private title: HTMLElement;
  private stageText: HTMLElement;
  private card: HTMLElement;
  private coverName: HTMLElement;
  private coverMark: HTMLElement;
  private hint: Hint;
  private pop = 0;
  private swal = 0;
  private big = 0;
  private pt = 0;
  private vt = 0;
  private shot = 0;
  private touched = false;
  private name = B.sample;
  private t0: number | null = null;
  private typedCache: string[] = [];
  private stage = -1;
  private shown = false;

  constructor(parent: HTMLElement) {
    // 1. Identity cards
    this.wins = document.createElement('div');
    this.wins.className = 'idw';
    this.wins.setAttribute('aria-hidden', 'true');
    const [lLogo, lColour, lType, lStat] = B.cards;
    this.wins.innerHTML = `
      <div class="idc logo"><p class="mono lab">${esc(lLogo)}</p><div class="lockup"><b class="mk">${esc(B.sample[0])}</b><p class="word"><span class="typed"></span><i class="caret"></i></p></div></div>
      <div class="idc colour"><p class="mono lab">${esc(lColour)}</p><p class="band"><span class="typed"></span><i class="caret"></i></p><div class="sw"><i></i><i></i><i></i><i></i></div></div>
      <div class="idc type"><p class="mono lab">${esc(lType)}</p><div class="spec"><b>Aa</b><p><span class="typed"></span><i class="caret"></i></p></div></div>
      <div class="idc stat"><p class="mono lab">${esc(lStat)}</p><div class="bcard"><b class="mk">${esc(B.sample[0])}</b><p><span class="typed"></span><i class="caret"></i><small>${esc(B.role)}</small></p></div></div>`;
    parent.appendChild(this.wins);
    this.cards = [...this.wins.querySelectorAll<HTMLElement>('.idc')];
    this.typed = this.cards.map((c) => c.querySelector('.typed') as HTMLElement);
    this.throws = this.cards.map((c) => new Throw(c, () => (this.touched = true)));

    // 2. The page on the studio screen in the render
    const pages = media.brand;
    this.screen = document.createElement('figure');
    this.screen.className = 'bscr';
    this.screen.setAttribute('aria-hidden', 'true');
    this.screen.innerHTML = `<div class="gscr"><img alt="" src="${pages[0] ?? ''}" draggable="false"></div><i class="glare"></i>`;
    parent.appendChild(this.screen);

    // 3. The brand-book window with the Try-it card
    this.win = document.createElement('figure');
    this.win.className = 'bbw';
    this.win.setAttribute('aria-label', B.caption);
    this.win.innerHTML = `<div class="gwin"><div class="gshots">
        ${pages.map((u, i) => `<img alt="" src="${u}" class="${i ? '' : 'on'}" draggable="false">`).join('')}
        <div class="cover"><div class="gscale"><div class="cv-l"><b class="cv-mk">${esc(B.sample[0])}</b></div>
          <div class="cv-r"><p class="cv-name">${esc(B.sample)}</p><p class="cv-sub">Brand book</p><p class="cv-v mono">Version 1.0</p></div></div></div>
      </div></div>
      <div class="try">
        <p class="mono">${esc(B.try)}</p>
        <form class="tryf"><input maxlength="34" placeholder="${esc(B.place)}" aria-label="${esc(B.place)}" autocomplete="off"><button type="submit" class="pill pri sm">${esc(B.send)}</button></form>
        <div class="trc mono">${B.cols.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
        <i class="pbar"><b></b></i>
        <p class="trcard st0"><b class="trt"><i class="trm" aria-hidden="true"></i><span>${esc(B.sample)}</span></b><small class="trs">${esc(B.stage[0])}</small></p>
        <p class="mono trlog">${esc(B.log)}</p>
      </div>
      <figcaption class="mono">${esc(B.caption)}</figcaption>`;
    parent.appendChild(this.win);
    this.shots = [...this.win.querySelectorAll<HTMLElement>('.gshots > *')];
    this.pay = this.win.querySelector('.try') as HTMLElement;
    this.bar = this.win.querySelector('.pbar b') as HTMLElement;
    this.cols = [...this.win.querySelectorAll<HTMLElement>('.trc span')];
    this.card = this.win.querySelector('.trcard') as HTMLElement;
    this.title = this.win.querySelector('.trt span') as HTMLElement;
    this.stageText = this.win.querySelector('.trs') as HTMLElement;
    this.coverName = this.win.querySelector('.cv-name') as HTMLElement;
    this.coverMark = this.win.querySelector('.cv-mk') as HTMLElement;

    const form = this.win.querySelector('.tryf') as HTMLFormElement;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('input') as HTMLInputElement;
      const v = input.value.trim();
      if (!v) return;
      this.name = v;
      this.t0 = performance.now();
      this.coverName.textContent = v;
      this.coverMark.textContent = v[0].toUpperCase();
      this.show(this.shots.length - 1);
      this.vt = performance.now();
      input.blur();
    });
    for (const ev of ['pointerdown', 'keydown', 'wheel']) {
      form.addEventListener(ev, (e) => e.stopPropagation());
    }

    this.hint = new Hint(parent, B.hint, 'hint-brand');
  }

  private show(k: number): void {
    this.shot = (k + this.shots.length) % this.shots.length;
    this.shots.forEach((x, i) => x.classList.toggle('on', i === this.shot));
  }

  /** gl: progress through the room (the whole of it counts once the next transition starts). */
  update(c: RoomCtx, on: boolean, gl: number): void {
    const dt = c.dt;
    const go = (v: number, want: boolean, tin: number, tout: number) =>
      clamp(v + (want ? dt / tin : -dt / tout), 0, 1);
    this.pop = go(this.pop, on && gl > 0.03, 1.5, 0.5);
    this.swal = go(this.swal, on && gl > 0.26, 2, 0.8);
    this.big = go(this.big, on && gl > 0.26 && this.swal > 0.85, 1.1, 0.5);

    const anyOn = on || this.pop > 0 || this.big > 0;
    if (anyOn !== this.shown) this.shown = anyOn;

    const sq = c.quad('screen');
    const mq = sq ?? rectPts(c.vw * 0.42, c.vh * 0.42, c.vw * 0.14, c.vh * 0.14);
    const mb = bbox(mq);

    // 1. Cards
    const wOn = on && this.pop > 0.001 && this.swal < 0.999;
    vis(this.wins, wOn);
    const hx = c.portrait ? c.vw / 2 : c.vw * 0.785;
    const hy = c.portrait
      ? c.sheet - (this.hint.el.offsetHeight || 32) - 10
      : Math.min(c.vh - 70, c.vh * 0.7 + 84);
    this.hint.set(
      wOn && this.pop > 0.95 && this.swal < 0.01 && this.big < 0.01 && !this.touched,
      hx,
      hy,
    );
    if (wOn) {
      // Phones stack the cards in the space above the panel.
      let stack: { sc: number; y: number[] } | null = null;
      if (c.portrait) {
        const hs = this.cards.map((w) => w.offsetHeight || 110);
        const gap = 8;
        const avail = c.sheet - 58 - c.top;
        const sc = Math.min(1, (avail - gap * (hs.length - 1)) / hs.reduce((a, b) => a + b, 0));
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
      const name = this.name;
      this.cards.forEach((w, i) => {
        const e = clamp(this.pop * 1.9 - i * 0.3, 0, 1);
        const n = Math.round(clamp(this.pop * 2.6 - 0.6 - i * 0.3, 0, 1) * name.length);
        const txt = name.slice(0, n);
        if (this.typedCache[i] !== txt) {
          this.typedCache[i] = txt;
          this.typed[i].textContent = txt;
        }
        const D = this.throws[i];
        D.step(c.now);
        const ww = w.offsetWidth || 270;
        const hh = w.offsetHeight || 110;
        const px = c.vw * (c.portrait ? 0.5 : SPOTS[i][0]) - ww / 2;
        const py = (stack ? stack.y[i] : c.vh * SPOTS[i][1]) - hh / 2;
        const m = ease(clamp(this.swal * 1.4 - i * 0.13, 0, 1));
        const sp = spring(e);
        const tgx = c.portrait ? c.vw / 2 : c.vw * 0.7;
        const tgy = c.portrait ? (c.top + c.bottom) / 2 : c.vh * 0.42;
        const x = lerp(px + D.x, tgx - ww / 2, m);
        const y = lerp(py + D.y + (1 - sp) * 30, tgy - hh / 2, m);
        const sc = lerp((0.86 + 0.14 * sp) * (stack ? stack.sc : 1), 0.2, m);
        const lf = D.lift;
        const lean = D.lean;
        const ry = c.reduced ? 0 : c.mouse.x * -8 * (1 - lf) + lean.ry;
        const rx = c.reduced ? 0 : c.mouse.y * 6 * (1 - lf) + lean.rx;
        st(
          w,
          'transform',
          `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) perspective(900px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) rotate(${(D.tilt + (1 - sp) * (i - 1.5) * 0.08).toFixed(3)}rad) scale(${(sc * (1 + 0.05 * lf)).toFixed(3)})`,
        );
        st(w, 'opacity', (Math.min(1, e * 3) * (1 - smooth(m, 0.7, 1))).toFixed(3));
        st(w, 'pointerEvents', m > 0.05 ? 'none' : 'auto');
      });
    }

    // 2. The page on the studio screen; it dims as the window lifts off it.
    const gOn = on && !!sq && this.pop > 0.3;
    vis(this.screen, gOn);
    if (gOn) place(this.screen, 1280, 720, mq);
    st(this.screen, '--goff', (on ? eo(this.big) : 0).toFixed(3));

    // 3. The window
    const bOn = on && this.big > 0.001;
    vis(this.win, bOn);
    if (!bOn) {
      if (this.shot !== 0) this.show(0);
      this.pt = 0;
      this.t0 = null;
      return;
    }
    const k = eo(this.big);
    const W = c.portrait ? c.vw - 24 : Math.min(c.vw * 0.36, 700);
    const H = (W * 1150) / 2046;
    const X = c.portrait ? 12 : c.vw - W - c.vw * 0.035;
    const Y = c.portrait
      ? c.top + Math.max(0, (c.bottom - c.top - H) / 2)
      : Math.max(96, c.vh * 0.12);
    st(this.win, 'width', `${W}px`);
    st(this.win, 'height', `${H}px`);
    st(this.win, '--gs', (W / 1280).toFixed(4));
    const sx = lerp(mb.w / W, 1, k);
    st(this.win, 'transformOrigin', '0 0');
    st(
      this.win,
      'transform',
      `translate3d(${lerp(mb.x, X, k).toFixed(1)}px,${lerp(mb.y, Y, k).toFixed(1)}px,0) scale(${sx.toFixed(4)})`,
    );
    st(this.win, 'opacity', Math.min(1, k * 4).toFixed(3));

    if (this.big >= 1) {
      if (!this.vt) this.vt = c.now;
      if (c.now - this.vt > 4800 && !this.win.matches(':hover')) {
        this.vt = c.now;
        this.show(this.shot + 1);
      }
      this.pt += dt;
    } else this.vt = 0;

    // Try-it: the name travels Name > Mark > Colour > Ready (on its own after 0.6 s, or after typing).
    st(this.pay, 'opacity', smooth(this.big, 0.6, 1).toFixed(3));
    st(this.pay, 'pointerEvents', this.big > 0.9 ? 'auto' : 'none');
    const typedNow = this.t0 !== null;
    const pk = typedNow
      ? Math.min(1, (c.now - (this.t0 as number)) / 3600)
      : clamp((this.pt - 0.6) / 5.2, 0, 1);
    const stg = Math.min(3, Math.floor(pk * 4));
    st(
      this.bar,
      'transform',
      `scaleX(${(typedNow ? (stg + Math.min(1, pk * 4 - stg)) / 4 : ease(pk)).toFixed(3)})`,
    );
    if (this.title.textContent !== this.name) this.title.textContent = this.name;
    if (stg !== this.stage) {
      this.stage = stg;
      this.cols.forEach((e, i) => {
        e.classList.toggle('on', i === stg);
        e.classList.toggle('up', i < stg);
      });
      this.stageText.textContent = B.stage[stg];
      this.card.className = `trcard st${stg}`;
      this.pay.classList.toggle('done', stg === 3);
    }
  }
}
