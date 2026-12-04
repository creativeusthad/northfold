/**
 * The walk: smooth scroll -> timeline position -> film frame + text blocks + header progress.
 * One requestAnimationFrame loop drives everything.
 */
import Lenis from 'lenis';
import { Film, type FilmState } from '../engine/film';
import type { FrameStore, SceneKey } from '../engine/frames';
import { clamp, smooth, Timeline, type Seg } from '../engine/timeline';
import { Pointer } from '../ui/pointer';
import { Blocks } from './blocks';

export class Walk {
  readonly timeline: Timeline;
  private film: Film;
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
    this.film = new Film(document.getElementById('film') as HTMLCanvasElement, store);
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

  private filmState(s: Seg, l: number): FilmState {
    const t = clamp(l, 0, 1);
    const last = (scene: SceneKey) => this.store.count(scene) - 1;
    if (s.kind === 'room' && s.scene) {
      const index = Math.round(t * last(s.scene));
      this.store.setFocus(s.scene, index);
      return { base: { scene: s.scene, index } };
    }
    if (s.kind === 'inter' && s.from && s.from !== 'road') {
      const from = s.from;
      const base = { scene: from, index: last(from) };
      const mix = smooth(t, 0.3, 0.7); // milestone 3 replaces this cross-fade with the real transitions
      if (s.to && s.to !== 'road') {
        this.store.setFocus(mix < 0.5 ? from : s.to, mix < 0.5 ? last(from) : 0);
        void this.store.decode(s.to, 0);
        return { base, over: { scene: s.to, index: 0 }, mix };
      }
      this.store.setFocus(from, last(from));
      return { base, over: { road: true }, mix };
    }
    return { base: { road: true } };
  }

  private loop(time: number): void {
    this.lenis.raf(time);
    const raw = window.scrollY / this.unitPx;
    this.pc = this.timeline.warp(clamp(raw, 0, this.timeline.rawTotal));
    const s = this.timeline.at(this.pc);
    const l = this.timeline.local(this.pc, s);

    this.film.draw(this.filmState(s, l));
    this.blocks.update(this.pc, this.timeline);
    this.pointer.tick();

    const j = clamp(this.pc / this.timeline.total, 0, 1).toFixed(4);
    if (j !== this.lastJourney) {
      this.lastJourney = j;
      this.root.style.setProperty('--journey', j);
    }
    requestAnimationFrame(this.loop);
  }
}
