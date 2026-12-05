/**
 * Loader, as in the reference: the arrival frame zooms out from 1.12 as frames load, the wordmark
 * fills orange left to right, a counter climbs, then "Enter with sound" / "Enter quietly" appear.
 * Resolves with the visitor's sound choice and fades out over one second.
 */
import { Pointer } from './pointer';

export type EnterChoice = 'sound' | 'quiet';

export class Loader {
  static readonly MIN_MS = 1800;
  private t0 = 0;
  private el: HTMLElement;
  private n: HTMLElement;
  private target = 0;
  private shown = 0;
  private raf = 0;
  private readyResolve: (() => void) | null = null;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(el: HTMLElement, ticker: string[], bgUrl: string) {
    this.el = el;
    this.n = el.querySelector('.ldr-n') as HTMLElement;
    const w = el.querySelector('.ldr-w') as HTMLElement;
    w.innerHTML = ticker.map((t) => `<span>${t}</span>`).join('');
    w.style.setProperty('--n', String(ticker.length - 1));
    el.style.setProperty('--ldr-img', `url("${bgUrl}")`);
    this.tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Target progress 0..1; the counter eases towards it so it never jumps. */
  set progress(p: number) {
    this.target = Math.max(this.target, Math.min(1, p));
  }

  private tick(now: number): void {
    // Never faster than MIN_MS, so the wordmark fill is seen even on a fast connection.
    if (!this.t0) this.t0 = now;
    const cap = this.reduced ? 1 : Math.min(1, (now - this.t0) / Loader.MIN_MS);
    const goal = Math.min(this.target, cap);
    const step = this.reduced ? 1 : 0.085;
    this.shown += (goal - this.shown) * step;
    if (goal - this.shown < 0.002) this.shown = goal;
    const pct = Math.round(this.shown * 100);
    this.n.textContent = String(pct);
    this.el.style.setProperty('--ldr-pc', `${pct}%`);
    this.el.style.setProperty('--ldr-r', `${100 - pct}%`);
    this.el.style.setProperty('--ldr-p01', this.shown.toFixed(3));
    if (this.shown >= 1) {
      this.readyResolve?.();
      this.readyResolve = null;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Waits for 100%, shows the gate, resolves with the choice. */
  async gate(): Promise<EnterChoice> {
    if (this.shown < 1) await new Promise<void>((r) => (this.readyResolve = r));
    this.el.classList.add('ready');
    const go = this.el.querySelector('.ldr-go') as HTMLElement;
    // iPhones: say that the phone will ask for motion (tilt-to-look) after the tap.
    const note = go.querySelector<HTMLElement>('.ldr-mn');
    if (note && window.matchMedia('(max-width: 820px)').matches && Pointer.asksForMotion()) {
      note.hidden = false;
    }
    go.classList.add('on');
    const first = go.querySelector<HTMLButtonElement>('button');
    first?.focus({ preventScroll: true });
    return new Promise<EnterChoice>((resolve) => {
      go.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-enter]');
        if (b) resolve(b.dataset.enter as EnterChoice);
      });
    });
  }

  hide(): void {
    cancelAnimationFrame(this.raf);
    this.el.classList.add('gone');
    document.documentElement.classList.remove('is-loading');
    window.setTimeout(() => this.el.remove(), 1100);
  }
}
