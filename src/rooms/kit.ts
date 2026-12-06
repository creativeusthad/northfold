/**
 * Small shared pieces for the room interactions: easing curves, a throwable card, the floating
 * "grab" hint, and cached style writes (rooms update every frame, so unchanged values are skipped).
 */
import { clamp } from '../engine/timeline';

export { clamp };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Cubic ease in-out. */
export const ease = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/** Cubic ease out. */
export const eo = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
/** A damped spring from 0 to 1 that overshoots once, for pieces popping into place. */
export const spring = (t: number): number =>
  t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6.2 * t) * Math.cos(10.5 * t) * (1 - t * 0.15);

const cache = new WeakMap<HTMLElement, Record<string, string>>();

/** Sets a style property (or custom property) only when its value changed. */
export function st(el: HTMLElement, prop: string, value: string): void {
  let c = cache.get(el);
  if (!c) cache.set(el, (c = {}));
  if (c[prop] === value) return;
  c[prop] = value;
  if (prop.startsWith('--')) el.style.setProperty(prop, value);
  else (el.style as unknown as Record<string, string>)[prop] = value;
}

/*
 * Layout sizes of room pieces, kept up to date by a ResizeObserver. Rooms place their pieces on
 * every frame; reading offsetWidth there, right after writing a transform, would force the browser
 * to lay out the page again each time (several times a frame with a handful of cards).
 */
const sizes = new WeakMap<Element, { w: number; h: number }>();
const watcher =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver((entries) => {
        for (const e of entries) {
          const b = e.borderBoxSize?.[0];
          const el = e.target as HTMLElement;
          sizes.set(
            el,
            b ? { w: b.inlineSize, h: b.blockSize } : { w: el.offsetWidth, h: el.offsetHeight },
          );
        }
      });

/** An element's layout size (as offsetWidth / offsetHeight), measured once and then watched. */
export function box(el: HTMLElement): { w: number; h: number } {
  let s = sizes.get(el);
  if (!s || !watcher) {
    s = { w: el.offsetWidth, h: el.offsetHeight };
    sizes.set(el, s);
    watcher?.observe(el, { box: 'border-box' });
  }
  return s;
}

/** Shows or hides with visibility, once per change. */
export function vis(el: HTMLElement, on: boolean): void {
  st(el, 'visibility', on ? 'visible' : 'hidden');
}

/**
 * A card that can be grabbed and thrown: it follows the pointer while held, keeps its speed when
 * let go and slows down, leans into the throw and lifts slightly while held.
 */
export class Throw {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  tilt = 0;
  lift = 0;
  held = false;
  private tw = 0;
  private t = performance.now();
  private id = -1;
  private last = 0;

  constructor(
    readonly el: HTMLElement,
    onGrab: () => void,
  ) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || Number(el.style.opacity || 1) < 0.5) return;
      this.held = true;
      onGrab();
      this.id = e.pointerId;
      this.last = performance.now();
      try {
        el.setPointerCapture(this.id);
      } catch {
        /* ignore */
      }
      el.classList.add('held');
      this.vx = this.vy = 0;
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.held || e.pointerId !== this.id) return;
      const n = performance.now();
      const dt = Math.max(0.008, (n - this.last) / 1000);
      this.last = n;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      this.x = clamp(this.x + e.movementX, -vw * 0.5, vw * 0.5);
      this.y = clamp(this.y + e.movementY, -vh * 0.45, vh * 0.45);
      this.vx = lerp(this.vx, e.movementX / dt, 0.5);
      this.vy = lerp(this.vy, e.movementY / dt, 0.5);
    });
    const up = (e: PointerEvent) => {
      if (!this.held || e.pointerId !== this.id) return;
      this.held = false;
      el.classList.remove('held');
      try {
        el.releasePointerCapture(this.id);
      } catch {
        /* ignore */
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  /** Advances the glide, lean and lift; call once per frame. */
  step(now: number): void {
    const dt = Math.min(0.04, Math.max(0.001, (now - this.t) / 1000));
    this.t = now;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!this.held) {
      const fr = Math.pow(0.14, dt);
      this.x = clamp(this.x + this.vx * dt, -vw * 0.5, vw * 0.5);
      this.y = clamp(this.y + this.vy * dt, -vh * 0.45, vh * 0.45);
      this.vx *= fr;
      this.vy *= fr;
    }
    this.tw += ((clamp(this.vx * 45e-5, -0.16, 0.16) - this.tilt) * 140 - this.tw * 11) * dt;
    this.tilt += this.tw * dt;
    this.lift += ((this.held ? 1 : 0) - this.lift) * Math.min(1, dt * 14);
  }

  /** The lean while held, as rotateY / rotateX degrees. */
  get lean(): { ry: number; rx: number } {
    return {
      ry: clamp(this.vx * 0.012, -14, 14) * this.lift,
      rx: -clamp(this.vy * 0.012, -14, 14) * this.lift,
    };
  }
}

/** The dark "grab" pill with the animated hand, placed by the room that owns it. */
export class Hint {
  readonly el: HTMLElement;
  private on = false;

  constructor(parent: HTMLElement, text: string, extra = '') {
    this.el = document.createElement('p');
    this.el.className = `hint10 mono ${extra}`.trim();
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = '<i class="cue"></i><span></span>';
    (this.el.querySelector('span') as HTMLElement).textContent = text;
    parent.appendChild(this.el);
  }

  /** Shows the hint with its left edge at x (or centred on x) and its top at y. */
  set(on: boolean, x = 0, y = 0, centre = true): void {
    if (on !== this.on) {
      this.on = on;
      this.el.classList.toggle('on', on);
    }
    if (!on) return;
    const left = centre ? x - box(this.el).w / 2 : x;
    st(this.el, 'transform', `translate3d(${left.toFixed(0)}px,${y.toFixed(0)}px,0)`);
  }
}

/** Escapes text for HTML and turns *words* into <em>words</em>, like the content plugin. */
export function inline(s: string): string {
  const esc = s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return esc.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** Plays (lazily attaching its src) or pauses a muted inline video. */
export function playVideo(v: HTMLVideoElement | null, on: boolean): void {
  if (!v) return;
  if (on) {
    if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src;
    if (!v.getAttribute('src')) return;
    if (v.paused) {
      v.muted = true;
      v.play()
        .then(() => v.classList.add('on'))
        .catch(() => {
          /* autoplay refused: the poster stays */
        });
    }
  } else if (!v.paused) v.pause();
}
