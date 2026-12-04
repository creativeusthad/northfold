/**
 * The film canvas: draws a scene frame cover-fitted to the viewport.
 * During a transition it draws the outgoing and incoming scenes; milestone 2 blends them with a
 * cross-fade, milestone 3 replaces that with the reference's five transition shapes.
 */
import type { FrameStore, SceneKey } from './frames';

export type Layer = { scene: SceneKey; index: number } | { road: true };

export interface FilmState {
  base: Layer;
  over?: Layer;
  mix?: number; // 0..1 opacity of `over`
}

export class Film {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private store: FrameStore;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private lastKey = '';

  constructor(canvas: HTMLCanvasElement, store: FrameStore) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('film: 2d context unavailable');
    this.ctx = ctx;
    this.store = store;
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
    this.w = Math.round(window.innerWidth * this.dpr);
    this.h = Math.round(window.innerHeight * this.dpr);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.lastKey = '';
  }

  /** Draws the state; skips the work when nothing visible changed. */
  draw(state: FilmState): void {
    const a = this.resolve(state.base);
    const b = state.over ? this.resolve(state.over) : null;
    const mix = b ? Math.round((state.mix ?? 0) * 100) / 100 : 0;
    const k = `${a.key}|${b ? b.key : ''}|${mix}|${this.w}x${this.h}`;
    if (k === this.lastKey) return;
    this.lastKey = k;

    const { ctx } = this;
    ctx.globalAlpha = 1;
    a.paint(ctx);
    if (b && mix > 0) {
      ctx.globalAlpha = mix;
      b.paint(ctx);
      ctx.globalAlpha = 1;
    }
  }

  private resolve(layer: Layer): { key: string; paint: (ctx: CanvasRenderingContext2D) => void } {
    if ('road' in layer) {
      return { key: 'road', paint: (ctx) => this.paintRoad(ctx) };
    }
    const hit = this.store.get(layer.scene, layer.index);
    if (!hit) {
      return { key: `${layer.scene}:empty`, paint: (ctx) => this.paintEmpty(ctx) };
    }
    return {
      key: `${layer.scene}:${hit.index}`,
      paint: (ctx) => this.paintCover(ctx, hit.bitmap),
    };
  }

  private paintCover(ctx: CanvasRenderingContext2D, img: ImageBitmap): void {
    const s = Math.max(this.w / img.width, this.h / img.height);
    const dw = img.width * s;
    const dh = img.height * s;
    ctx.drawImage(img, (this.w - dw) / 2, (this.h - dh) / 2, dw, dh);
  }

  private paintEmpty(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#0f0c0a';
    ctx.fillRect(0, 0, this.w, this.h);
  }

  /** The dark warm backdrop of the "pick where to start" road. */
  private paintRoad(ctx: CanvasRenderingContext2D): void {
    const g = ctx.createRadialGradient(
      this.w * 0.85,
      this.h * 0.1,
      0,
      this.w * 0.85,
      this.h * 0.1,
      this.w * 0.9,
    );
    g.addColorStop(0, '#5a2a12');
    g.addColorStop(0.45, '#22150e');
    g.addColorStop(1, '#120c08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
