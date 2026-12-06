/**
 * The walk: smooth scroll -> timeline position -> film frame, transition, text blocks, header line.
 * One requestAnimationFrame loop drives everything.
 */
import Lenis from 'lenis';
import { Film, LOOK_PAD, type FilmState } from '../engine/film';
import { SCENES, type FrameStore, type SceneKey } from '../engine/frames';
import { Fx, type FxMode, type Look } from '../engine/fx';
import type { Quads } from '../engine/quads';
import { clamp, smooth, Timeline, type Seg } from '../engine/timeline';
import { After } from '../after/doc';
import { Rooms } from '../rooms/rooms';
import { Pointer } from '../ui/pointer';
import { ServicesSheet } from '../ui/services';
import { sound, type FxName } from '../ui/sound';
import { StartDrawer } from '../ui/start';
import { WorkDialog } from '../ui/workDialog';
import { Blocks } from './blocks';

/* The sound each chapter change makes as it starts (p = .06), and its volume, as in the reference. */
const CUES: Record<string, [FxName, number]> = {
  A: ['glass-doors', 0.35],
  B: ['ui-tick', 0.5],
  D: ['ping', 0.35],
  E: ['chime', 0.35],
};

/* Which transition each chapter change uses (matched to the reference). */
const MODES: Record<string, FxMode> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
/* How far the camera looks towards the pointer, in css px (phones: 3% across, 1.2% down). */
const LOOK_X = 20;
const LOOK_Y = 10;
const lookX = (phone: boolean) => (phone ? window.innerWidth * 0.03 : LOOK_X);
const lookY = (phone: boolean) => (phone ? window.innerHeight * 0.012 : LOOK_Y);

/*
 * Scroll feel, as in the reference: Lenis glides each wheel step over 1.15 s (expo ease-out), and
 * the walk position then follows the scroll with its own easing (68% of the gap left per 60 Hz
 * frame on computers, 55% on phones). On phones the follow speed is also capped, so a hard flick
 * cannot outrun the frames. Units are % of the screen height per second.
 */
const FOLLOW_DESK = 0.68;
const FOLLOW_PHONE = 0.55;
const FOLLOW_MAX = /Android/i.test(navigator.userAgent) ? 700 : 380;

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
  private rooms: Rooms;
  private pc = 0;
  private lastJourney = '';
  private lastT = 0;
  private cut = false;
  private cutFade = '';
  private after: After;
  private pickTop = false;
  private cueAt: Record<string, number> = {};
  private covered = false;
  private snap = true;
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private work = document.getElementById('work') as HTMLElement;
  private journey = document.querySelector('#journey span') as HTMLElement;

  constructor(store: FrameStore, quads: Quads) {
    this.store = store;
    const phone = store.tier === 'v';
    this.timeline = new Timeline(phone);
    this.film = new Film(document.getElementById('film') as HTMLCanvasElement, store);
    // The transition canvas sits over the room pieces and under the words.
    this.fx = new Fx(document.body);
    this.blocks = new Blocks(document.getElementById('copy') as HTMLElement);
    this.blocks.setPhone(phone);
    const copy = document.getElementById('copy') as HTMLElement;
    const work = document.getElementById('work') as HTMLElement;
    const tilted = copy.getElementsByClassName('on');
    this.pointer = new Pointer(function* () {
      yield work;
      for (const el of tilted) yield el as HTMLElement;
    });
    this.rooms = new Rooms(store, quads, new WorkDialog());
    new ServicesSheet();
    this.after = new After(store, new StartDrawer());
    this.track = document.getElementById('track') as HTMLElement;
    this.lenis = new Lenis({
      autoRaf: false,
      smoothWheel: !this.calm.matches,
      duration: 1.15,
      wheelMultiplier: 0.85,
      touchMultiplier: 1,
      syncTouch: false,
      anchors: false,
    });
    this.lenis.stop();
    this.sizeTrack();
    window.addEventListener('resize', () => this.onResize());
    this.wireLinks();
    // Dialogs pause the smooth scroll underneath them.
    document.addEventListener('northfold:modal', (e) => {
      if ((e as CustomEvent<boolean>).detail) this.lenis.stop();
      else this.lenis.start();
    });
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
    this.snap = true;
  }

  /** data-go links: the brand mark goes to the start, footer links to the sections below. */
  private wireLinks(): void {
    document.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (!a) return;
      e.preventDefault();
      this.lenis.start(); // a dialog that held the scroll is closing
      const id = a.dataset.go ?? 'top';
      const to = this.after.targetFor(id);
      const far = Math.abs((to ?? 0) - window.scrollY) > window.innerHeight * 8;
      this.lenis.scrollTo(to ?? `#${id}`, { duration: far ? 2.4 : 1.6 });
    });
  }

  /** Jump to a point of the walk (used by tests and later by the pick board). */
  jump(id: string, f = 0): void {
    this.lenis.scrollTo(this.timeline.scrollFor(id, f, this.unitPx), {
      immediate: true,
      force: true,
    });
    this.snap = true;
  }

  private last(scene: SceneKey): number {
    return this.store.count(scene) - 1;
  }

  /** Decides what the film shows and drives the transition canvas for this point of the walk. */
  private stage(s: Seg, l: number, look: Look): FilmState {
    const t = clamp(l, 0, 1);

    if (s.kind === 'room' && s.scene) {
      this.fx.hide();
      const scene = s.scene;
      const last = this.last(scene);
      // Between two frames the film blends them over the middle fifth (as in the reference), so a
      // slow scroll glides instead of stepping.
      const fr = t * last;
      const lo = Math.floor(fr);
      const hi = Math.min(last, lo + 1);
      const mix = clamp((fr - lo - 0.4) / 0.2, 0, 1);
      this.store.setFocus(scene, Math.round(fr));
      // Get the next room's first frame ready before its transition starts.
      const next = SCENES[SCENES.indexOf(scene) + 1];
      if (next && t > 0.7) void this.store.decode(next, 0);
      if (hi === lo || mix <= 0) return { base: { scene, index: lo } };
      if (mix >= 1) return { base: { scene, index: hi } };
      return { base: { scene, index: lo }, over: { scene, index: hi }, mix, blend: true };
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

  /**
   * Room pieces leave fast when a transition starts: html.cut is on from 2% of a transition and
   * --rcf (their opacity) falls to 0 by 14%, as in the reference.
   */
  private fadeRoomUi(s: Seg, l: number): void {
    const inter = s.kind === 'inter';
    const p = clamp(l / 0.97, 0, 1);
    const on = inter && p > 0.02;
    if (on !== this.cut) {
      this.cut = on;
      this.root.classList.toggle('cut', on);
    }
    const cf = inter ? (1 - smooth(p, 0, 0.14)).toFixed(3) : '1';
    if (cf !== this.cutFade) {
      this.cutFade = cf;
      this.work.style.setProperty('--rcf', cf);
    }
  }

  /** Plays a chapter change's sound when its transition passes 6%, scrolling forwards. */
  private cue(s: Seg, l: number): void {
    if (s.kind !== 'inter') return;
    const p = clamp(l / 0.97, 0, 1);
    const prev = this.cueAt[s.id];
    this.cueAt[s.id] = p;
    const c = CUES[s.id];
    if (c && prev !== undefined && prev < 0.06 && p >= 0.06 && p - prev < 0.25)
      sound.fx(c[0], c[1], true);
  }

  /**
   * The pick board fades in over the last transition (E) and holds through the pull, until the
   * page covers it.
   */
  private updatePick(s: Seg, l: number, time: number): void {
    const p = clamp(l, 0, 1);
    const inE = s.id === 'E';
    const end = s.id === 'pull' || this.pc >= this.timeline.total;
    const show = end ? 1 : inE && p > 0.42 ? smooth(p, 0.52, 0.78) : 0;
    const cards = end ? 1 : inE ? clamp((p - 0.62) / 0.38, 0, 1) : 0;
    if (inE !== this.pickTop) {
      this.pickTop = inE;
      this.root.classList.toggle('pk-over', inE);
    }
    this.covered = this.after.update(show, cards, time, this.lenis.scroll) >= 1;
  }

  private loop(time: number): void {
    const elapsed = Math.max(0, (time - (this.lastT || time)) / 1000);
    const dt = Math.min(0.05, elapsed);
    this.lastT = time;
    this.lenis.raf(time);
    this.pointer.tick();
    const phone = this.store.tier === 'v';
    // Lenis's own value, not window.scrollY: reading that after style writes forces a layout.
    const scrollY = this.lenis.scroll;
    const raw = scrollY / this.unitPx;
    const target = this.timeline.warp(clamp(raw, 0, this.timeline.rawTotal));
    if (this.snap || this.calm.matches || scrollY > this.after.docTop - window.innerHeight * 1.05) {
      this.pc = target;
      this.snap = false;
    } else {
      const fdt = phone ? Math.min(0.25, elapsed) : dt;
      const step =
        (target - this.pc) * (1 - Math.pow(phone ? FOLLOW_PHONE : FOLLOW_DESK, fdt * 60));
      const cap = FOLLOW_MAX * fdt;
      this.pc += phone ? clamp(step, -cap, cap) : step;
      if (Math.abs(target - this.pc) < 0.001) this.pc = target;
    }
    const s = this.timeline.at(this.pc);
    const l = this.timeline.local(this.pc, s);

    const { x, y } = this.pointer.pos;
    const look: Look = { x: -x * lookX(phone), y: -y * lookY(phone) };
    // Once the page below covers the walk, the film and the room pieces rest.
    if (!this.covered) {
      this.film.draw(this.stage(s, l, look), look);
      this.blocks.update(this.pc, this.timeline);
    }
    this.fadeRoomUi(s, l);
    this.cue(s, l);
    sound.tick(time);
    this.updatePick(s, l, time);
    if (!this.covered)
      this.rooms.update({
        seg: s,
        t: clamp(l, 0, 1),
        dt,
        now: time,
        view: this.film.view,
        look,
        mouse: this.pointer.raw,
      });

    const j = clamp(this.pc / this.timeline.total, 0, 1).toFixed(4);
    if (j !== this.lastJourney) {
      this.lastJourney = j;
      this.journey.style.transform = `scaleX(${j})`;
    }
    requestAnimationFrame(this.loop);
  }
}
