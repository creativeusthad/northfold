/**
 * Pointer tilt: --hx / --hy follow the pointer (-1..1, eased); --lx / --ly offset the orange
 * edge glow of headlines the opposite way, like light catching raised letters.
 */
export class Pointer {
  private tx = 0;
  private ty = 0;
  private x = 0;
  private y = 0;
  private root: HTMLElement;
  private last = '';
  private enabled: boolean;

  constructor(root: HTMLElement) {
    this.root = root;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.enabled = fine && !reduced;
    if (!this.enabled) return;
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

  /** The pointer as it is now, -1..1 on each axis (0 when the device has no fine pointer). */
  get raw(): { x: number; y: number } {
    return { x: this.tx, y: this.ty };
  }

  /** Eased pointer position, -1..1 on each axis (0 when the device has no fine pointer). */
  get pos(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  tick(): void {
    if (!this.enabled) return;
    this.x += (this.tx - this.x) * 0.06;
    this.y += (this.ty - this.y) * 0.06;
    const k = `${this.x.toFixed(3)}|${this.y.toFixed(3)}`;
    if (k === this.last) return;
    this.last = k;
    const s = this.root.style;
    s.setProperty('--hx', this.x.toFixed(3));
    s.setProperty('--hy', this.y.toFixed(3));
  }
}
