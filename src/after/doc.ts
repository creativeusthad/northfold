/**
 * After the walk: the pick board, then the page that slides up over it (case studies, contact,
 * questions) and the footer. Runs once per animation frame from the walk's loop.
 *
 * What it moves, as in the reference:
 * - the pick board fades back and shrinks a little as the page covers it;
 * - case study cards stack (each one shrinks and darkens as the next one lands on it);
 * - a "belt": once the last case is in, the cases slide out to the left and the
 *   contact section slides in from the right, while the page holds still;
 * - the questions hold still at the bottom while the footer rises over them;
 * - the header turns dark over the light sections, and the "Talk to us" corner shows once the
 *   walk is over.
 */
import type { FrameStore } from '../engine/frames';
import { clamp } from '../engine/timeline';
import type { StartDrawer } from '../ui/start';
import { CaseWindows } from './cases';
import { ContactForm } from './contact';
import { Faq } from './faq';
import { FooterTiles } from './footer';
import { PickBoard } from './pick';

const ss = (t: number) => t * t * (3 - 2 * t);

/** Page offset of an element, ignoring transforms (and the sticky shifts of its ancestors). */
function absTop(el: HTMLElement): number {
  let y = 0;
  let n: HTMLElement | null = el;
  while (n) {
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return y;
}

export class After {
  readonly pick: PickBoard;
  private foot: FooterTiles;
  private root = document.documentElement;
  private doc: HTMLElement;
  private casesHold: HTMLElement;
  private cases: HTMLElement;
  private cards: HTMLElement[];
  private idx: HTMLElement[];
  private contactHold: HTMLElement;
  private faqHold: HTMLElement;
  private footer: HTMLElement;
  private dock: HTMLElement;
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private belt = false;
  private m = { vh: 0, doc: 0, casesTop: 0, casesH: 0, B: 0, faqBottom: 0, stick: 0 };
  private memo = new WeakMap<HTMLElement, Map<string, string>>();
  private lastY = -1;
  private brandRight = 0;
  private sndRight = 0;

  constructor(store: FrameStore, drawer: StartDrawer) {
    const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
    this.doc = $('#doc');
    this.casesHold = $('.cases-hold');
    this.cases = $('#cases');
    this.cards = [...this.cases.querySelectorAll<HTMLElement>('.cs-card')];
    this.idx = [...this.cases.querySelectorAll<HTMLElement>('.cs-idx li')];
    this.contactHold = $('.contact-hold');
    this.faqHold = $('.faq-hold');
    this.footer = $('#foot');
    this.dock = $('.cdock');

    this.pick = new PickBoard(store, drawer);
    new CaseWindows();
    new ContactForm();
    new Faq(() => this.measure());
    this.foot = new FooterTiles();
    this.wireFooterLinks();
    this.wireDock();

    this.measure = this.measure.bind(this);
    window.addEventListener('resize', this.measure);
    this.calm.addEventListener('change', this.measure);
    void document.fonts.ready.then(this.measure);
    const ro = new ResizeObserver(() => this.measure());
    ro.observe(this.doc);
    ro.observe(this.cases);
    this.measure();
  }

  /** Footer links: svc:brand opens a service sheet, go:faq scrolls, start opens the drawer. */
  private wireFooterLinks(): void {
    this.footer.querySelectorAll<HTMLAnchorElement>('a[data-link]').forEach((a) => {
      const [kind, arg = ''] = (a.dataset.link ?? '').split(':');
      if (kind === 'svc') a.dataset.svc = arg;
      else if (kind === 'go') {
        a.dataset.go = arg;
        a.href = `#${arg}`;
      } else if (kind === 'start') a.dataset.start = '';
      else if (kind === 'mail') {
        a.href = (this.footer.querySelector('.roll') as HTMLAnchorElement).href;
        return;
      }
      a.addEventListener('click', (e) => e.preventDefault());
    });
  }

  private wireDock(): void {
    const btn = this.dock.querySelector('.cd-b') as HTMLElement;
    const set = (open: boolean) => {
      this.dock.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => set(!this.dock.classList.contains('open')));
    this.dock
      .querySelectorAll('.cd-i')
      .forEach((i) => i.addEventListener('click', () => set(false)));
    document.addEventListener('pointerdown', (e) => {
      if (!this.dock.contains(e.target as Node)) set(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.dock.classList.contains('open')) {
        set(false);
        btn.focus();
      }
    });
  }

  private measure(): void {
    const vh = window.innerHeight;
    // The reference runs the belt on phones too.
    const belt = !this.calm.matches;
    if (belt !== this.belt) {
      this.belt = belt;
      this.root.classList.toggle('belt', belt);
      if (!belt) {
        for (const el of [this.cases, this.contactHold]) {
          el.style.transform = '';
          el.style.visibility = '';
        }
      }
    }
    const casesH = this.cases.offsetHeight;
    const B = belt ? Math.round(1.7 * vh) : 0;
    this.casesHold.style.height = belt ? `${casesH + B}px` : '';
    this.contactHold.style.marginTop = belt ? `${-vh}px` : '';
    const faqH = this.faqHold.offsetHeight;
    this.m = {
      vh,
      doc: absTop(this.doc),
      casesTop: absTop(this.casesHold),
      casesH,
      B,
      faqBottom: absTop(this.faqHold) + faqH,
      stick: parseFloat(getComputedStyle(this.cards[0] ?? this.cases).top) || 0,
    };
    this.brandRight = document.querySelector('#hdr .brand')?.getBoundingClientRect().right ?? 0;
    this.sndRight = document.getElementById('snd')?.getBoundingClientRect().right ?? 0;
    this.lastY = -1;
  }

  /** Scroll position where the page below the walk begins. */
  get docTop(): number {
    return this.m.doc;
  }

  /** Where the page's links land: the contact section sits at the end of the belt. */
  targetFor(id: string): number | null {
    if (id === 'top') return 0;
    if (id === 'cases') return this.m.casesTop;
    if (id === 'contact') {
      return this.belt
        ? this.m.casesTop + this.m.casesH - this.m.vh + this.m.B
        : absTop(this.contactHold);
    }
    if (id === 'faq') return absTop(this.faqHold);
    return null;
  }

  private set(el: HTMLElement, prop: string, value: string): void {
    let m = this.memo.get(el);
    if (!m) this.memo.set(el, (m = new Map()));
    if (m.get(prop) === value) return;
    m.set(prop, value);
    el.style.setProperty(prop, value);
  }

  /**
   * show / cards: the pick board's entrance from the walk (0..1 each); y: the scroll position.
   * Returns how far the page has covered the walk (0..1).
   */
  update(show: number, cards: number, now: number, y: number): number {
    const { vh } = this.m;
    const cover = clamp(1 - (this.m.doc - y) / vh, 0, 1);
    this.pick.update(show, cards, cover);
    this.foot.tick(now);
    if (y === this.lastY) return cover;
    this.lastY = y;

    this.root.classList.toggle('after-on', cover > 0.6);
    if (cover <= 0) {
      this.root.classList.remove('on-ivory');
      return cover;
    }

    // Belt: cases out to the left, contact in from the right.
    let e = 0;
    if (this.belt) {
      const st = this.m.casesTop + this.m.casesH - vh;
      const B = this.m.B;
      e = ss(clamp(((y - st) / B - 0.16) / 0.5, 0, 1));
      const hold = clamp(y - st, 0, B);
      this.set(
        this.cases,
        'transform',
        y > st ? `translate3d(${(-e * 100).toFixed(3)}vw,${hold.toFixed(1)}px,0)` : 'none',
      );
      this.set(this.cases, 'visibility', e >= 1 && y > st + B ? 'hidden' : 'visible');
      const into = y - (st + B);
      this.set(
        this.contactHold,
        'transform',
        into < 0 ? `translate3d(${((1 - e) * 100).toFixed(3)}vw,${into.toFixed(1)}px,0)` : 'none',
      );
      this.set(this.contactHold, 'visibility', e <= 0 && into < 0 ? 'hidden' : 'visible');
    }

    // Stacked case cards.
    if (e < 1) {
      const T = this.m.stick;
      let active = 0;
      // Read every card's box first, then write: reading between writes forces a layout each time.
      const rs = this.cards.map((c) => c.getBoundingClientRect());
      this.cards.forEach((c, i) => {
        const r = rs[i];
        if (r.top <= T + 2) active = i;
        const next = rs[i + 1];
        const ov = next ? clamp(1 - (next.top - T) / r.height, 0, 1) : 0;
        this.set(c, '--ov', ov.toFixed(3));
      });
      this.idx.forEach((li, i) => li.classList.toggle('on', i === active));
    }

    // The questions hold at the bottom while the footer rises over them.
    const pin = y - (this.m.faqBottom - vh);
    const fo = clamp(pin / vh, 0, 1);
    this.set(this.faqHold, 'transform', pin > 0 ? `translate3d(0,${pin.toFixed(1)}px,0)` : 'none');
    this.set(this.faqHold, '--fo', fo.toFixed(3));

    // Header over the light sections; the corner dock moves up above the footer columns.
    const hy = 36;
    const over = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top <= hy && r.bottom >= hy;
    };
    const footTop = this.footer.getBoundingClientRect().top;
    // During the belt the cream cases still cover the left of the header while the dark contact
    // already covers the right, so the brand and the sound button switch separately.
    const edge = (1 - e) * window.innerWidth;
    const onCases = over(this.cases);
    const onFaq = over(this.faqHold) && footTop > hy;
    const left = onFaq || (onCases && edge > this.brandRight);
    const right = onFaq || (onCases && edge > this.sndRight);
    this.root.classList.toggle('on-ivory', left || right);
    this.root.classList.toggle('iv-l', left);
    this.root.classList.toggle('iv-r', right);
    this.root.classList.toggle('dock-foot', footTop < vh - 120);
    return cover;
  }
}
