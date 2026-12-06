/**
 * The film canvas: draws a scene frame cover-fitted to the viewport, padded slightly so the
 * camera can "look around" (shift a few pixels towards the pointer, or the phone's tilt).
 * Transitions are drawn over it by the Fx canvas; if WebGL is missing it cross-fades instead.
 */
import type { Look } from './fx';
import type { FrameStore, SceneKey } from './frames';

export type Layer = { scene: SceneKey; index: number } | { road: true };

export interface FilmState {
  base: Layer;
  over?: Layer;
  mix?: number; // 0..1 opacity of `over`
  /**
   * `over` is the next frame of the same film: blend the two only when both exact frames are
   * decoded at the same size (as in the reference), otherwise show whichever is nearer.
   */
  blend?: boolean;
}

/** Headroom around the cover fit, so looking around never shows an edge. */
export const LOOK_PAD = 1.04;

/**
 * Where the base frame sits on screen, in css px: a frame pixel (x, y) is drawn at
 * (ox + x * s, oy + y * s). Rooms use it to pin interface pieces onto screens in the render.
 */
export interface View {
  scene: SceneKey;
  index: number; // the frame actually drawn (can lag the wanted one while frames decode)
  fw: number; // nominal frame size of the tier
  fh: number;
  s: number;
  ox: number;
  oy: number;
}

type Painter = (ctx: CanvasRenderingContext2D, lx: number, ly: number) => void;

export class Film {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private store: FrameStore;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private lastKey = '';
  /** The base frame's placement, or null while the road (no scene) is showing. */
  view: View | null = null;

  constructor(canvas: HTMLCanvasElement, store: FrameStore) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('film: 2d context unavailable');
    this.ctx = ctx;
    this.store = store;
    this.resize();
  }

  resize(): void {
    // The reference's pixel-ratio cap: 1.75 on computers, 1.5 on phones.
    const cap = this.store.tier === 'v' ? 1.5 : 1.75;
    this.dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), cap);
    this.w = Math.round(window.innerWidth * this.dpr);
    this.h = Math.round(window.innerHeight * this.dpr);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.lastKey = '';
  }

  /** Draws the state; skips the work when nothing visible changed. */
  draw(input: FilmState, look: Look): void {
    let state = input;
    if (input.blend && input.over && 'scene' in input.base && 'scene' in input.over) {
      const m = input.mix ?? 0;
      const lo = this.store.exact(input.base.scene, input.base.index);
      const hi = this.store.exact(input.over.scene, input.over.index);
      if (!lo || !hi || m < 0.03 || m > 0.97 || lo.width !== hi.width) {
        state = { base: m > 0.5 ? input.over : input.base };
      }
    }
    const a = this.resolve(state.base);
    const b = state.over ? this.resolve(state.over) : null;
    // Nothing of the scene decoded yet (a moment after a jump): keep the last picture on screen
    // rather than flashing to black, but let the room pieces move on to the new scene.
    if (a.key.endsWith(':empty') && this.lastKey && !this.lastKey.includes(':empty')) {
      this.view = this.place(state.base, a.index, look);
      return;
    }
    // Room pieces follow the frame that dominates the blend.
    this.view =
      state.blend && b && (state.mix ?? 0) > 0.5 && state.over
        ? this.place(state.over, b.index, look)
        : this.place(state.base, a.index, look);
    const mix = b ? Math.round((state.mix ?? 0) * 100) / 100 : 0;
    const lx = Math.round(look.x * this.dpr);
    const ly = Math.round(look.y * this.dpr);
    const k = `${a.key}|${b ? b.key : ''}|${mix}|${lx},${ly}|${this.w}x${this.h}`;
    if (k === this.lastKey) return;
    this.lastKey = k;

    const { ctx } = this;
    ctx.globalAlpha = 1;
    a.paint(ctx, lx, ly);
    if (b && mix > 0) {
      ctx.globalAlpha = mix;
      b.paint(ctx, lx, ly);
      ctx.globalAlpha = 1;
    }
  }

  private resolve(layer: Layer): { key: string; index: number; paint: Painter } {
    if ('road' in layer) {
      return { key: 'road', index: 0, paint: (ctx) => this.paintRoad(ctx) };
    }
    const hit = this.store.get(layer.scene, layer.index);
    if (!hit) {
      return {
        key: `${layer.scene}:empty`,
        index: layer.index,
        paint: (ctx) => this.paintEmpty(ctx),
      };
    }
    return {
      key: `${layer.scene}:${hit.index}`,
      index: hit.index,
      paint: (ctx, lx, ly) => this.paintCover(ctx, hit.bitmap, lx, ly),
    };
  }

  /** The same cover fit and look clamp as paintCover, in css px, at the tier's nominal size. */
  private place(layer: Layer, index: number, look: Look): View | null {
    if ('road' in layer) return null;
    const info = this.store.manifest.scenes[layer.scene].tiers[this.store.tier];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const s = Math.max(W / info.w, H / info.h) * LOOK_PAD;
    const mx = (info.w * s - W) / 2;
    const my = (info.h * s - H) / 2;
    return {
      scene: layer.scene,
      index,
      fw: info.w,
      fh: info.h,
      s,
      ox: -mx + Math.max(-mx, Math.min(mx, look.x)),
      oy: -my + Math.max(-my, Math.min(my, look.y)),
    };
  }

  private paintCover(
    ctx: CanvasRenderingContext2D,
    img: ImageBitmap,
    lx: number,
    ly: number,
  ): void {
    const s = Math.max(this.w / img.width, this.h / img.height) * LOOK_PAD;
    const dw = img.width * s;
    const dh = img.height * s;
    const mx = (dw - this.w) / 2;
    const my = (dh - this.h) / 2;
    const x = -mx + Math.max(-mx, Math.min(mx, lx));
    const y = -my + Math.max(-my, Math.min(my, ly));
    ctx.drawImage(img, x, y, dw, dh);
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
