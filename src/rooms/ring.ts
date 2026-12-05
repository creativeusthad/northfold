/**
 * Video room: a drum of six vertical videos (the reference's ad ring). It spins on its own, leans
 * faster when the pointer moves sideways, can be dragged and flicked, and a click on a card opens
 * the work dialog. It arrives from the left, small, over 1.2 s.
 */
import content from '../../content/en.json';
import media from '../../content/media.json';
import type { WorkDialog } from '../ui/workDialog';
import { clamp, eo, inline, playVideo, st } from './kit';
import type { RoomCtx } from './rooms';

interface Drag {
  x: number;
  t: number;
  moved: number;
  id: number;
}

export class Ring {
  readonly el: HTMLElement;
  private tilt: HTMLElement;
  private drum: HTMLElement;
  private cards: HTMLElement[];
  private e = 0;
  private on = false;
  private rot = 0;
  private vel = 0;
  private speed = 1;
  private tx = 0;
  private tz = 0;
  private R = 0;
  private rest = 0;
  private drag: Drag | null = null;
  private portrait = false;

  constructor(parent: HTMLElement, dialog: WorkDialog) {
    const list = content.work.reels.slice(0, 6);
    this.el = document.createElement('div');
    this.el.className = 'ring';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', content.rooms.video.title.join(' ').replace(/\*/g, ''));
    this.el.innerHTML = `<div class="ring-tilt"><div class="ring-drum">${list
      .map((r, i) => {
        const m = media.reels.find((x) => x.id === r.id);
        return `<figure class="ring-card" data-i="${i}" role="button" tabindex="0" aria-label="${inline(`${r.client} · ${r.title}`)}">
          <img alt="" src="${m?.poster ?? ''}" draggable="false">
          <video muted playsinline loop preload="none" data-src="${m?.src ?? ''}"></video>
          <i class="ring-sheen"></i>
          <figcaption class="mono"><b>${inline(r.client)}</b><span>${inline(r.title)}</span></figcaption></figure>`;
      })
      .join('')}</div></div>`;
    parent.appendChild(this.el);
    this.tilt = this.el.querySelector('.ring-tilt') as HTMLElement;
    this.drum = this.el.querySelector('.ring-drum') as HTMLElement;
    this.cards = [...this.el.querySelectorAll<HTMLElement>('.ring-card')];

    const open = (i: number) => {
      const c = this.cards[i];
      c.classList.add('tap');
      setTimeout(() => {
        c.classList.remove('tap');
        dialog.open('reels', i, c);
      }, 260);
    };
    this.el.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, t: performance.now(), moved: 0, id: e.pointerId };
      this.vel = 0;
    });
    window.addEventListener('pointermove', (e) => {
      const D = this.drag;
      if (!D || e.pointerId !== D.id) return;
      const dx = e.clientX - D.x;
      const now = performance.now();
      const dtm = Math.max(1, now - D.t);
      this.rot += dx * 0.32;
      this.vel = (dx * 0.32) / (dtm / 1000);
      D.moved += Math.abs(dx);
      D.x = e.clientX;
      D.t = now;
    });
    window.addEventListener('pointercancel', (e) => {
      if (this.drag && e.pointerId === this.drag.id) this.drag = null;
    });
    window.addEventListener('pointerup', (e) => {
      const D = this.drag;
      if (!D) return;
      this.drag = null;
      if (D.moved < 6) {
        const c = (e.target as HTMLElement).closest?.<HTMLElement>('.ring-card');
        if (c && this.el.contains(c)) open(Number(c.dataset.i));
      }
    });
    this.el.addEventListener('keydown', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.ring-card');
      if (c && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        open(Number(c.dataset.i));
      }
    });
    window.addEventListener('resize', () => {
      if (this.on) this.layout();
    });
  }

  /** Card size and drum radius from the space available. */
  private layout(): void {
    const n = this.cards.length;
    const vw = window.innerWidth;
    let cw: number;
    if (this.portrait) {
      const h = this.el.getBoundingClientRect().height || window.innerHeight * 0.4;
      cw = Math.round(Math.min(205, vw * 0.5, Math.max(90, h * 0.76 * (9 / 16))));
      this.R = Math.round(cw * 0.98);
      this.el.style.width = '';
    } else {
      const W = Math.min(vw * 0.58, 980);
      cw = Math.round(Math.min(230, Math.max(150, W * 0.22)));
      this.R = Math.round(((cw + 26) / (2 * Math.tan(Math.PI / Math.max(n, 7)))) * 1.22);
      this.el.style.width = `${W}px`;
    }
    const ch = Math.round((cw * 16) / 9);
    this.el.style.setProperty('--cw', `${cw}px`);
    this.el.style.setProperty('--ch', `${ch}px`);
    this.cards.forEach((c, i) => {
      c.style.transform = `rotateY(${(360 / n) * i}deg) translateZ(${this.R}px)`;
    });
  }

  update(c: RoomCtx, want: boolean): void {
    this.portrait = c.portrait;
    if (c.portrait) {
      st(this.el, 'top', `${c.top}px`);
      st(this.el, 'height', `${Math.max(120, c.bottom - c.top - 10)}px`);
    }
    this.e = clamp(this.e + (want ? c.dt / 1.2 : -c.dt / 0.5), 0, 1);
    const visible = this.e > 0.001;
    if (visible !== this.on) {
      this.on = visible;
      this.el.classList.toggle('on', visible);
      if (visible) this.layout();
      else this.cards.forEach((card) => playVideo(card.querySelector('video'), false));
    }
    if (!visible) return;

    const dt = c.dt;
    const n = this.cards.length;
    const e = eo(this.e);
    // Moving the pointer sideways leans the spin: faster one way, slower or reversed the other.
    this.rest += (c.mouse.x - this.rest) * Math.min(1, dt / 1.9);
    const lean = c.portrait || c.reduced ? 0 : clamp(c.mouse.x - this.rest, -1, 1);
    this.speed += (1 + lean * 2.2 - this.speed) * Math.min(1, dt * 2.5);
    if (!this.drag) {
      this.rot -= 20 * this.speed * dt * (c.reduced ? 0.3 : 1);
      this.rot += this.vel * dt;
      this.vel *= Math.pow(0.08, dt);
    }
    this.tx += (-6 - this.tx) * Math.min(1, dt * 4);
    this.tz += (0 - this.tz) * Math.min(1, dt * 4);
    st(
      this.tilt,
      'transform',
      `translateZ(${(-this.R * 0.32).toFixed(0)}px) rotateX(${this.tx.toFixed(2)}deg) rotateZ(${this.tz.toFixed(2)}deg)`,
    );
    st(this.drum, 'transform', `rotateY(${this.rot.toFixed(2)}deg)`);
    const ox = (1 - e) * -(c.portrait ? 0 : c.vw * 0.2);
    const oy = (1 - e) * c.vh * 0.06;
    const sc = 0.35 + 0.65 * e;
    st(this.el, 'opacity', Math.min(1, this.e * 1.6).toFixed(3));
    st(
      this.el,
      '--arr',
      `translate3d(${ox.toFixed(1)}px,${oy.toFixed(1)}px,0) scale(${sc.toFixed(3)})`,
    );

    this.cards.forEach((card, i) => {
      const a = ((((360 / n) * i + this.rot) % 360) + 360) % 360;
      const f = Math.cos((a * Math.PI) / 180);
      st(card, '--lit', (0.42 + 0.58 * Math.max(0, f)).toFixed(3));
      const front = f > 0.82 && this.e > 0.9;
      if (card.classList.contains('front') !== front) card.classList.toggle('front', front);
      if (c.portrait) {
        // On phones only the cards facing forward stay drawn (and play).
        const near = f > 0.3;
        st(card, 'visibility', near ? '' : 'hidden');
        playVideo(card.querySelector('video'), near && this.e > 0.02 && !c.reduced);
      } else {
        playVideo(card.querySelector('video'), this.e > 0.02 && !c.reduced);
      }
    });
  }
}
