/**
 * The pick board at the end of the walk: four "what is not working" cards and a You card.
 * Tapping a card strikes the problem through, lights the rail to the You card and adds the fix
 * to the plan; Start a project opens the drawer with the plan written in.
 *
 * Like the reference, it plays a short demo when it first appears (the cards light up one by one)
 * and resets the moment the visitor touches it.
 */
import content from '../../content/en.json';
import type { FrameStore } from '../engine/frames';
import { clamp } from '../engine/timeline';
import type { StartDrawer } from '../ui/start';

const P = content.pick;
const KEYS = ['brand', 'video', 'web', 'print'];

export class PickBoard {
  readonly root: HTMLElement;
  private cells: HTMLElement[];
  private cards: HTMLElement[];
  private planLis: HTMLElement[];
  private allBtn: HTMLElement;
  private allT: HTMLElement;
  private st = [false, false, false, false];
  private loaded = false;
  private on = false;
  private demo: 0 | 1 | 2 | 3 = 0; // 0 idle, 1 scheduled, 2 running, 3 done or touched
  private timers: number[] = [];
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lastKey = '';

  constructor(
    private store: FrameStore,
    private drawer: StartDrawer,
  ) {
    this.root = document.getElementById('pick') as HTMLElement;
    const q = <T extends HTMLElement>(s: string) => [...this.root.querySelectorAll<T>(s)];
    this.cells = q('.pk-cell');
    this.cards = q('.pk-card');
    this.planLis = q('.pk-plan li');
    this.allBtn = this.root.querySelector('.pk-all') as HTMLElement;
    this.allT = this.root.querySelector('.pk-all-t') as HTMLElement;

    this.cards.forEach((c, i) => {
      if (c.tagName === 'BUTTON') {
        c.addEventListener('click', (e) => this.toggle(i, undefined, e));
        c.addEventListener('pointerdown', () => c.classList.add('dn'));
        for (const ev of ['pointerup', 'pointercancel']) {
          c.addEventListener(ev, () => c.classList.remove('dn'));
        }
      }
      this.hover(c);
    });
    this.allBtn.addEventListener('click', () => {
      const all = this.st.every(Boolean);
      this.clearTimers();
      if (all) for (let i = 3; i >= 0; i--) this.later(() => this.toggle(i, false), (3 - i) * 70);
      else {
        let k = 0;
        for (let i = 0; i < 4; i++)
          if (!this.st[i]) this.later(() => this.toggle(i, true), k++ * 160);
      }
    });
    (this.root.querySelector('.pk-go') as HTMLElement).addEventListener('click', (e) => {
      e.preventDefault();
      const picked = this.st.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
      const problem = picked.length ? P.pre + picked.map((i) => P.cards[i].q).join(' ') : '';
      this.drawer.open(picked.length ? KEYS[picked[0]] : '', problem);
    });
    // Any touch ends the demo (and clears what it lit).
    const touch = () => {
      if (this.demo === 2) {
        this.clearTimers();
        this.st = [false, false, false, false];
        this.root.classList.remove('mute');
        this.render();
      }
      if (this.demo !== 3) {
        this.clearTimers();
        this.demo = 3;
      }
    };
    this.root.addEventListener('pointerdown', touch, true);
    this.root.addEventListener('keydown', touch, true);
    this.render();
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  /** Each card shows the last frame of its room; the You card the arrival. */
  private loadImages(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.root.querySelectorAll<HTMLImageElement>('img[data-scene]').forEach((im) => {
      const scene = im.dataset.scene as Parameters<FrameStore['url']>[0];
      im.src = this.store.url(scene, this.store.count(scene) - 1);
    });
  }

  private hover(c: HTMLElement): void {
    if (window.matchMedia('(hover: none)').matches || this.calm) return;
    c.addEventListener('pointerenter', () => c.classList.add('hv'));
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      c.style.setProperty('--tx', x.toFixed(3));
      c.style.setProperty('--ty2', y.toFixed(3));
      c.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`);
      c.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
    });
    c.addEventListener('pointerleave', () => {
      c.classList.remove('hv', 'dn');
      for (const [k, v] of [
        ['--ry', '0deg'],
        ['--rx', '0deg'],
        ['--tx', '0'],
        ['--ty2', '0'],
      ]) {
        c.style.setProperty(k, v);
      }
    });
  }

  private render(): void {
    const first = this.st.indexOf(true);
    const n = this.st.filter(Boolean).length;
    let k = 0;
    this.cells.forEach((c, i) => {
      const lit = i < 4 ? this.st[i] : first >= 0;
      c.classList.toggle('lit', lit);
      if (i < 4) this.cards[i].setAttribute('aria-pressed', String(this.st[i]));
      const seg = c.querySelector<HTMLElement>('.pk-seg');
      if (seg) {
        const on = first >= 0 && i >= first;
        seg.classList.toggle('on', on);
        (seg.firstElementChild as HTMLElement).style.transitionDelay = on
          ? `${Math.max(0, i - first) * 130}ms`
          : '0ms';
      }
      c.classList.toggle('pass', i < 4 && !this.st[i] && first >= 0 && i > first);
    });
    this.st.forEach((on, i) => {
      const li = this.planLis[i];
      li.classList.toggle('on', on);
      if (on) (li.firstElementChild as HTMLElement).textContent = `0${++k}`;
    });
    this.root.classList.toggle('has', n > 0);
    this.allT.textContent = (n === 4 ? this.allT.dataset.none : this.allT.dataset.all) ?? '';
    this.allBtn.classList.toggle('on', n === 4);
  }

  private toggle(i: number, on?: boolean, ev?: MouseEvent): void {
    this.st[i] = on === undefined ? !this.st[i] : on;
    const c = this.cards[i];
    if (ev && ev.detail !== 0) {
      const r = (c.querySelector('.pk-ph') as HTMLElement).getBoundingClientRect();
      c.style.setProperty('--cx', `${(((ev.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      c.style.setProperty('--cy', `${(((ev.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    } else {
      c.style.setProperty('--cx', '50%');
      c.style.setProperty('--cy', '55%');
    }
    if (this.st[i] && !this.calm) {
      c.animate([{ scale: '.94' }, { scale: '1.035', offset: 0.55 }, { scale: '1' }], {
        duration: 520,
        easing: 'cubic-bezier(.3,.7,.3,1)',
      });
      c.querySelector('.pk-rip')?.animate(
        [
          { transform: 'translate(-50%,-50%) scale(.05)', opacity: 0.9 },
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 },
        ],
        { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    }
    this.render();
  }

  private runDemo(): void {
    if (this.demo !== 1) return;
    this.demo = 2;
    this.root.classList.add('mute');
    let at = 350;
    for (let i = 0; i < 4; i++) {
      this.later(() => this.toggle(i, true), at);
      at += 560;
    }
    this.later(() => {
      this.demo = 3;
      this.root.classList.remove('mute');
    }, at + 700);
  }

  /**
   * show: how far the board is in (0 hidden .. 1 full), cards: the cards' entrance (0..1),
   * doc: how far the page below has covered it (0..1).
   */
  update(show: number, cards: number, doc: number): void {
    const key = `${show.toFixed(3)}|${cards.toFixed(3)}|${doc.toFixed(3)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const on = show > 0.001 && doc < 0.995;
    if (on !== this.on) {
      this.on = on;
      this.root.style.visibility = on ? 'visible' : 'hidden';
      this.root.classList.toggle('live', on);
      if (on) this.loadImages();
    }
    if (!on) {
      if (this.demo === 1 || this.demo === 2) {
        this.clearTimers();
        if (this.demo === 2) {
          this.st = [false, false, false, false];
          this.render();
        }
        this.demo = 0;
        this.root.classList.remove('mute');
      }
      return;
    }
    const e = doc * doc * (3 - 2 * doc);
    this.root.style.opacity = (show * (1 - 0.5 * e)).toFixed(3);
    this.root.style.transform = e > 0.002 ? `scale(${(1 - 0.05 * e).toFixed(4)})` : '';
    this.root.style.pointerEvents = show > 0.9 && doc < 0.5 ? 'auto' : 'none';
    this.cards.forEach((c, i) => {
      const t = clamp((cards - i * 0.13) / 0.42, 0, 1);
      const v = t * t * (3 - 2 * t);
      c.style.opacity = v.toFixed(3);
      c.style.translate = `0 ${((1 - v) * 52).toFixed(1)}px`;
      c.style.scale = (0.94 + 0.06 * v).toFixed(3);
    });
    const live = show > 0.95 && cards > 0.99 && doc < 0.5 && !this.calm;
    if (live && this.demo === 0) {
      this.demo = 1;
      this.later(() => this.runDemo(), 900);
    }
  }
}
