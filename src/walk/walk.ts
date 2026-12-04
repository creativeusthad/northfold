/**
 * The walk: smooth scroll -> timeline position -> film frame, transition, text blocks, header line.
 * One requestAnimationFrame loop drives everything.
 */
import Lenis from 'lenis';
import { Film, LOOK_PAD, type FilmState } from '../engine/film';
import { SCENES, type FrameStore, type SceneKey } from '../engine/frames';
import { Fx, type FxMode, type Look } from '../engine/fx';
import { clamp, smooth, Timeline, type Seg } from '../engine/timeline';
import { Pointer } from '../ui/pointer';
import { Blocks } from './blocks';

/* Which transition each chapter change uses (matched to the reference). */
const MODES: Record<string, FxMode> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
/* How far the camera looks towards the pointer, in css px. */
const LOOK_X = 20;
const LOOK_Y = 10;

export class Walk {
  readonly timeline: Timeline;
  private film: Film;
  private fx: Fx;
  private store: FrameStore;
  private blocks: Blocks;
  private pointer: Pointer;
  private lenis: Lenis;
  private track: HTMLElement;
  private root = document.documentElement;
  private pc = 0;
  private lastJourney = '';

  constructor(store: FrameStore) {
    this.store = store;
    const phone = store.tier === 'v';
    this.timeline = new Timeline(phone);
    const stage = document.getElementById('stage') as HTMLElement;
    this.film = new Film(document.getElementById('film') as HTMLCanvasElement, store);
    this.fx = new Fx(stage);
    this.blocks = new Blocks(document.getElementById('copy') as HTMLElement);
    this.blocks.setPhone(phone);
    this.pointer = new Pointer(document.documentElement);
    this.track = document.getElementById('track') as HTMLElement;
    this.lenis = new Lenis({ autoRaf: false, smoothWheel: true, lerp: 0.1, anchors: false });
    this.lenis.stop();
    this.sizeTrack();
    window.addEventListener('resize', () => this.onResize());
    this.wireLinks();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /** Called after the enter gate. */
  start(): void {
    this.lenis.start();
    this.blocks.startIntro();
  }

  private get unitPx(): number {
    return window.innerHeight / 100;
  }

  private sizeTrack(): void {
    // The walk's scroll length plus one screen, so its last position is reachable.
    this.track.style.height = `${Math.round(this.timeline.rawTotal * this.unitPx + window.innerHeight)}px`;
  }

  private onResize(): void {
    const pc = this.pc;
    this.film.resize();
    this.fx.resize();
    this.sizeTrack();
    this.lenis.resize();
    if (pc < this.timeline.total) {
      this.lenis.scrollTo(this.timeline.unwarp(pc) * this.unitPx, { immediate: true, force: true });
    }
  }

  /** Brand mark goes to the start; "Start a project" goes to the contact section. */
  private wireLinks(): void {
    document.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (!a) return;
      e.preventDefault();
      if (a.dataset.go === 'top') this.lenis.scrollTo(0, { duration: 1.6 });
      else this.lenis.scrollTo(`#${a.dataset.go}`, { duration: 2 });
    });
  }

  /** Jump to a point of the walk (used by tests and later by the pick board). */
  jump(id: string, f = 0): void {
    this.lenis.scrollTo(this.timeline.scrollFor(id, f, this.unitPx), {
      immediate: true,
      force: true,
    });
  }

  private last(scene: SceneKey): number {
    return this.store.count(scene) - 1;
  }

  /** Decides what the film shows and drives the transition canvas for this point of the walk. */
  private stage(s: Seg, l: number, look: Look): FilmState {
    const t = clamp(l, 0, 1);

    if (s.kind === 'room' && s.scene) {
      this.fx.hide();
      const index = Math.round(t * this.last(s.scene));
      this.store.setFocus(s.scene, index);
      // Get the next room's first frame ready before its transition starts.
      const next = SCENES[SCENES.indexOf(s.scene) + 1];
      if (next && t > 0.7) void this.store.decode(next, 0);
      return { base: { scene: s.scene, index } };
    }

    if (s.kind === 'inter' && s.from && s.from !== 'road') {
      const from = s.from;
      const to = s.to && s.to !== 'road' ? s.to : null;
      const p = clamp(t / 0.97, 0, 1);
      const towardsNext = p >= 0.5 && to !== null;
      this.store.setFocus(towardsNext && to ? to : from, towardsNext ? 0 : this.last(from));
      void this.store.decode(from, this.last(from));
      if (to) void this.store.decode(to, 0);

      // Beneath the transition the film holds the outgoing room, then the incoming one.
      const base: FilmState['base'] =
        p < 0.5
          ? { scene: from, index: this.last(from) }
          : to
            ? { scene: to, index: 0 }
            : { road: true };

      if (this.fx.ok && p > 0 && p < 1) {
        const a = this.store.get(from, this.last(from));
        const b = to ? this.store.get(to, 0) : null;
        if (a && (b || !to)) {
          this.fx.draw(MODES[s.id], a.bitmap, b ? b.bitmap : null, p, look, LOOK_PAD);
          return { base };
        }
      }
      // Fallback: a plain cross-fade.
      this.fx.hide();
      return {
        base: { scene: from, index: this.last(from) },
        over: to ? { scene: to, index: 0 } : { road: true },
        mix: smooth(t, 0.3, 0.7),
      };
    }

    this.fx.hide();
    return { base: { road: true } };
  }

  private loop(time: number): void {
    this.lenis.raf(time);
    this.pointer.tick();
    const raw = window.scrollY / this.unitPx;
    this.pc = this.timeline.warp(clamp(raw, 0, this.timeline.rawTotal));
    const s = this.timeline.at(this.pc);
    const l = this.timeline.local(this.pc, s);

    const { x, y } = this.pointer.pos;
    const look: Look = { x: -x * LOOK_X, y: -y * LOOK_Y };
    this.film.draw(this.stage(s, l, look), look);
    this.blocks.update(this.pc, this.timeline);

    const j = clamp(this.pc / this.timeline.total, 0, 1).toFixed(4);
    if (j !== this.lastJourney) {
      this.lastJourney = j;
      this.root.style.setProperty('--journey', j);
    }
    requestAnimationFrame(this.loop);
  }
}
