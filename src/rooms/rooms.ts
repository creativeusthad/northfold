/**
 * The room interactions, driven by the walk every frame: decides which room's pieces are live,
 * maps screen corners from the render onto the viewport, and measures the free space above the
 * panel on phones.
 */
import type { View } from '../engine/film';
import type { FrameStore } from '../engine/frames';
import type { Look } from '../engine/fx';
import type { Quads } from '../engine/quads';
import type { Seg } from '../engine/timeline';
import type { Quad } from '../lib/quad';
import type { WorkDialog } from '../ui/workDialog';
import { Brand } from './brand';
import { Glows } from './glows';
import { Print } from './print';
import { Ring } from './ring';
import { Sites } from './sites';

export interface RoomCtx {
  seg: Seg;
  t: number; // local progress through the segment, 0..1
  dt: number; // seconds since the last frame (capped)
  now: number;
  vw: number;
  vh: number;
  portrait: boolean;
  reduced: boolean;
  mouse: { x: number; y: number }; // raw pointer, -1..1
  view: View | null;
  /** A screen in the current render, in css px, or null. */
  quad(key: string): Quad | null;
  /** Phones: the free band between the header and the room panel. */
  top: number;
  bottom: number;
}

export interface RoomFrame {
  seg: Seg;
  t: number;
  dt: number;
  now: number;
  view: View | null;
  look: Look;
  mouse: { x: number; y: number };
}

export class Rooms {
  private work: HTMLElement;
  private ring: Ring;
  private sites: Sites;
  private brand: Brand;
  private print: Print;
  private glows: Glows;
  private store: FrameStore;
  private quads: Quads;
  private portrait: boolean;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private band = { seg: '', at: 0, top: 96, bottom: 400 };
  private lastLook = '';
  private lastRoom = '';

  constructor(store: FrameStore, quads: Quads, dialog: WorkDialog) {
    this.store = store;
    this.quads = quads;
    this.portrait = store.tier === 'v';
    this.work = document.getElementById('work') as HTMLElement;
    this.glows = new Glows(document.getElementById('glows') as HTMLElement);
    this.brand = new Brand(this.work);
    this.ring = new Ring(this.work, dialog);
    this.sites = new Sites(this.work, dialog);
    this.print = new Print(this.work);
  }

  /** Phones: the band above the current room's panel (measured twice a second, it moves in). */
  private freeBand(seg: Seg, now: number): { top: number; bottom: number } {
    const b = this.band;
    if (b.seg !== seg.id || now - b.at > 500) {
      b.seg = seg.id;
      b.at = now;
      b.top = Math.max(
        84,
        (document.getElementById('hdr')?.getBoundingClientRect().bottom ?? 64) + 20,
      );
      const panel = document.querySelector<HTMLElement>(`#copy [data-block="${seg.id}"] .glass`);
      const r = panel?.getBoundingClientRect();
      b.bottom = r && r.height > 0 ? r.top - 10 : window.innerHeight * 0.52;
    }
    return { top: b.top, bottom: b.bottom };
  }

  update(f: RoomFrame): void {
    const { seg, t, view } = f;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const band = this.portrait ? this.freeBand(seg, f.now) : { top: 0, bottom: vh };
    const quad = (key: string): Quad | null => {
      if (!view) return null;
      const q = this.quads.get(view.scene, key, this.store.tier, view.index);
      if (!q) return null;
      return q.map(([x, y]) => [view.ox + x * view.s, view.oy + y * view.s]) as Quad;
    };
    const c: RoomCtx = {
      seg,
      t,
      dt: f.dt,
      now: f.now,
      vw,
      vh,
      portrait: this.portrait,
      reduced: this.reduced,
      mouse: f.mouse,
      view,
      quad,
      top: band.top,
      bottom: band.bottom,
    };

    // The room pieces drift with the camera's look-around, like the reference.
    const lk = `${f.look.x.toFixed(1)},${f.look.y.toFixed(1)}`;
    if (lk !== this.lastLook) {
      this.lastLook = lk;
      this.work.style.setProperty('--l1x', `${f.look.x.toFixed(1)}px`);
      this.work.style.setProperty('--l1y', `${f.look.y.toFixed(1)}px`);
    }
    const room = view?.scene ?? 'road';
    if (room !== this.lastRoom) {
      this.lastRoom = room;
      this.work.dataset.room = room;
    }

    const id = seg.id;
    const scene = view?.scene;
    this.brand.update(
      c,
      scene === 'brand' && (id === 'brand' || (id === 'B' && t < 0.6)),
      id === 'brand' ? t : 1,
    );
    this.ring.update(c, id === 'video' && t < 0.97);
    this.sites.update(
      c,
      scene === 'web' && (id === 'web' || (id === 'D' && t < 0.5)),
      id === 'web',
    );
    this.print.update(c, scene === 'print' && id === 'print', id === 'print' ? t : 0);
    const last = view ? this.store.count(view.scene) - 1 : 0;
    this.glows.update(c, last);
  }
}
