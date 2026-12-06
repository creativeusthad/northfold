/**
 * Pointer tilt: --hx / --hy follow the pointer (-1..1, eased); headlines tilt with them and their
 * orange edge glow slides the other way, like light catching raised letters.
 *
 * The two values are written only onto the pieces that use them (the visible text blocks and the
 * room layer), never onto the page root: a custom property on the root makes the browser restyle
 * and re-lay-out the whole page on every frame the pointer moves.
 *
 * On phones and tablets the phone's tilt takes the pointer's place, as in the reference: the
 * resting angle slowly follows the way the phone is held, and 12 degrees either way is the full
 * range. iPhones ask for motion access on the first tap (the Enter button).
 */
export class Pointer {
  private tx = 0;
  private ty = 0;
  private x = 0;
  private y = 0;
  private targets: () => Iterable<HTMLElement>;
  private written = new WeakMap<HTMLElement, string>();
  private enabled: boolean;

  /** targets: the elements that use --hx / --hy right now (asked on every frame). */
  constructor(targets: () => Iterable<HTMLElement>) {
    this.targets = targets;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const touch =
      window.matchMedia('(max-width: 820px)').matches ||
      window.matchMedia('(pointer: coarse)').matches;
    this.enabled = (fine || touch) && !reduced;
    if (!this.enabled) return;
    if (touch) this.tilt();
    if (!fine) return;
    window.addEventListener(
      'pointermove',
      (e) => {
        this.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        this.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      },
      { passive: true },
    );
    document.addEventListener('pointerleave', () => {
      this.tx = 0;
      this.ty = 0;
    });
  }

  private tilt(): void {
    let b0: number | null = null;
    let g0 = 0;
    const lim = (v: number) => Math.min(1, Math.max(-1, v));
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null || e.beta == null) return;
      if (b0 == null) {
        b0 = e.beta;
        g0 = e.gamma;
      }
      b0 += (e.beta - b0) * 0.006;
      g0 += (e.gamma - g0) * 0.006;
      this.tx = lim((e.gamma - g0) / 12);
      this.ty = lim((e.beta - b0) / 12);
    });
    let asked = false;
    const ask = () => {
      if (asked) return;
      asked = true;
      const D = window.DeviceOrientationEvent as unknown as
        { requestPermission?: () => Promise<string> } | undefined;
      if (typeof D?.requestPermission !== 'function') return;
      D.requestPermission()
        .then((r) => {
          if (r !== 'granted') asked = false;
        })
        .catch(() => {
          asked = false;
        });
    };
    window.addEventListener('click', ask, { capture: true });
    window.addEventListener('touchend', ask, { passive: true });
  }

  /** True on iPhones and iPads that ask before sharing the phone's tilt. */
  static asksForMotion(): boolean {
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const D = window.DeviceOrientationEvent as unknown as
      { requestPermission?: unknown } | undefined;
    return ios && typeof D?.requestPermission === 'function';
  }

  /** The pointer as it is now, -1..1 on each axis (or the phone's tilt). */
  get raw(): { x: number; y: number } {
    return { x: this.tx, y: this.ty };
  }

  /** Eased pointer position, -1..1 on each axis (or the phone's tilt). */
  get pos(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  tick(): void {
    if (!this.enabled) return;
    this.x += (this.tx - this.x) * 0.06;
    this.y += (this.ty - this.y) * 0.06;
    const hx = this.x.toFixed(3);
    const hy = this.y.toFixed(3);
    const k = `${hx}|${hy}`;
    for (const el of this.targets()) {
      if (this.written.get(el) === k) continue;
      this.written.set(el, k);
      el.style.setProperty('--hx', hx);
      el.style.setProperty('--hy', hy);
    }
  }
}
