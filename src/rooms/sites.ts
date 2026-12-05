/**
 * Web room: the featured site sits on the laptop screen in the render (and its phone version on
 * the phone), then lifts off into a floating card over 1.3 s. Once out, the sites form a
 * coverflow: neighbours turned away on either side, a new site every 4.2 s unless the visitor is
 * looking, drag sideways to switch, click a side card to bring it forward, click the front one to
 * open it.
 */
import content from '../../content/en.json';
import media from '../../content/media.json';
import { smooth } from '../engine/timeline';
import { lerpPts, place, rectPts, type Quad } from '../lib/quad';
import type { WorkDialog } from '../ui/workDialog';
import { clamp, ease, Hint, inline, st, vis } from './kit';
import type { RoomCtx } from './rooms';

interface Drag {
  x0: number;
  y0: number;
  id: number;
  i: number;
}

export class Sites {
  readonly row: HTMLElement;
  private els: HTMLElement[];
  private phone: HTMLElement;
  private hint: Hint;
  private emT = 0;
  private cf = false;
  private feat = 0;
  private at = 0;
  private over = false;
  private drag: Drag | null = null;
  private ddx = 0;
  private touched = false;
  private shown = false;
  private phoneSite = -1;

  constructor(parent: HTMLElement, dialog: WorkDialog) {
    const list = content.work.sites;
    this.row = document.createElement('div');
    this.row.className = 'sites';
    this.row.setAttribute('role', 'group');
    this.row.setAttribute('aria-label', content.rooms.web.more);
    this.els = list.map((s, i) => {
      const m = media.sites.find((x) => x.id === s.id);
      const el = document.createElement('figure');
      el.className = 'site';
      el.dataset.i = String(i);
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `${s.brand} · ${s.kind}`);
      el.innerHTML = `<div class="bar"><i></i><i></i><i></i><span class="url mono">${inline(s.name)}</span><span class="tag mono">${inline(s.kind)}</span></div>
        <div class="scr"><img alt="" src="${m?.poster ?? ''}" draggable="false"></div>`;
      this.row.appendChild(el);
      return el;
    });
    this.phone = document.createElement('figure');
    this.phone.className = 'xphone';
    this.phone.setAttribute('aria-hidden', 'true');
    this.phone.innerHTML = '<div class="scr"><img alt="" src="" draggable="false"></div>';
    this.row.appendChild(this.phone);
    parent.appendChild(this.row);
    this.hint = new Hint(parent, content.rooms.web.act, 'hint-sites');

    const n = this.els.length;
    this.row.addEventListener('pointerenter', () => (this.over = true));
    this.row.addEventListener('pointerleave', () => (this.over = false));
    this.els.forEach((el, i) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        this.drag = { x0: e.clientX, y0: e.clientY, id: e.pointerId, i };
        this.touched = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      });
      el.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x0;
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - d.y0)) {
          this.ddx = dx;
          this.row.classList.add('dragging');
        }
      });
      const up = (e: PointerEvent) => {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        this.drag = null;
        this.ddx = 0;
        this.row.classList.remove('dragging');
        const dx = e.clientX - d.x0;
        const dy = e.clientY - d.y0;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
          this.feature((this.feat + (dx < 0 ? 1 : n - 1)) % n);
          return;
        }
        if (Math.hypot(dx, dy) > 10) return;
        if (i === this.feat) dialog.open('sites', i, el);
        else this.feature(i);
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', (e) => {
        if (this.drag && this.drag.id === e.pointerId) {
          this.drag = null;
          this.ddx = 0;
          this.row.classList.remove('dragging');
        }
      });
      el.addEventListener('dragstart', (e) => e.preventDefault());
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.touched = true;
          if (i === this.feat) dialog.open('sites', i, el);
          else this.feature(i);
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          this.touched = true;
          this.feature((this.feat + (e.key === 'ArrowRight' ? 1 : n - 1)) % n);
          this.els[this.feat].focus({ preventScroll: true });
        }
      });
    });
  }

  private feature(i: number): void {
    if (i === this.feat) return;
    this.feat = i;
    this.at = performance.now();
  }

  private setPhone(i: number): void {
    if (i === this.phoneSite) return;
    this.phoneSite = i;
    const m = media.sites.find((x) => x.id === content.work.sites[i].id);
    const img = this.phone.querySelector('img') as HTMLImageElement;
    const src = m?.mobile ?? '';
    this.phone.classList.toggle('nom', !src);
    if (!src) return;
    img.src = src;
    this.phone.classList.remove('swap');
    void this.phone.offsetWidth;
    this.phone.classList.add('swap');
  }

  /** Card size and centre: right of the panel on desktop, above it on phones. */
  private geo(c: RoomCtx): { cw: number; ch: number; cx: number; cy: number; sp: number } {
    if (c.portrait) {
      const room = Math.max(120, c.bottom - c.top - 18);
      const cw = Math.min(c.vw - 56, (room - 34) * 1.6);
      const ch = (cw * 10) / 16 + 34;
      return { cw, ch, cx: c.vw / 2, cy: c.top + 9 + ch / 2, sp: cw * 0.42 };
    }
    const cw = Math.min(c.vw * 0.3, c.vh * 0.52 * 1.6);
    return { cw, ch: (cw * 10) / 16 + 34, cx: c.vw * 0.71, cy: c.vh * 0.5, sp: cw * 0.5 };
  }

  /**
   * on: the web room (or the first half of the next transition) is showing.
   * live: the visitor is in the room itself, so the coverflow may move on its own.
   */
  update(c: RoomCtx, on: boolean, live: boolean): void {
    if (on !== this.shown) {
      this.shown = on;
      vis(this.row, on);
    }
    if (!on) {
      this.emT = 0;
      if (this.cf) {
        this.cf = false;
        this.row.classList.remove('cf');
      }
      this.hint.set(false);
      return;
    }
    const G = this.geo(c);
    const n = this.els.length;
    this.emT = clamp(this.emT + c.dt / 1.3, 0, 1);
    const e = ease(this.emT);
    const out = this.emT >= 1;
    if (out !== this.cf) {
      this.cf = out;
      this.row.classList.toggle('cf', out);
      this.at = c.now;
    }
    if (out && live && !this.over && !this.drag && c.now - this.at > 4200) {
      this.feature((this.feat + 1) % n);
    }
    st(
      this.row,
      'perspectiveOrigin',
      c.portrait ? '50% 52%' : `${((G.cx / c.vw) * 100 - 5.5).toFixed(1)}% 47%`,
    );

    const card = rectPts(G.cx - G.cw / 2, G.cy - G.ch / 2, G.cw, G.ch);
    const qL: Quad =
      c.quad('laptop') ?? rectPts(G.cx - G.cw * 0.2, G.cy - G.ch * 0.2, G.cw * 0.4, G.ch * 0.4);

    this.els.forEach((el, i) => {
      const rel = ((((i - this.feat) % n) + n + 2) % n) - 2;
      const a = Math.abs(rel);
      const sg = Math.sign(rel);
      const isF = rel === 0;
      el.classList.toggle('big', out && isF);
      el.classList.toggle('feat', isF);
      if (!out) {
        if (isF) {
          place(el, G.cw, G.ch, lerpPts(qL, card, e));
          st(el, 'opacity', '1');
          st(el, '--bo', smooth(e, 0.4, 1).toFixed(3));
        } else st(el, 'opacity', '0');
        el.classList.toggle('pinned', isF && e < 0.02);
        st(el, 'zIndex', String(isF ? 60 : 40 - a));
        st(el, 'pointerEvents', 'none');
        return;
      }
      st(el, 'width', `${G.cw}px`);
      st(el, 'height', `${G.ch}px`);
      const x = G.cx - G.cw / 2 + sg * (a === 1 ? G.sp : G.sp * 1.42) + this.ddx * 0.8;
      const y = G.cy - G.ch / 2;
      const sc = a === 0 ? 1 : a === 1 ? 0.8 : 0.64;
      st(el, 'transformOrigin', '50% 50%');
      st(
        el,
        'transform',
        `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${-a * 160}px) rotateY(${-sg * (a ? 48 : 0)}deg) scale(${sc})`,
      );
      st(el, 'opacity', a === 2 ? (c.portrait ? '.62' : '0') : '1');
      st(el, 'zIndex', String(60 - a * 10));
      st(el, '--bo', '1');
      el.classList.remove('pinned');
      st(el, 'pointerEvents', a === 2 && !c.portrait ? 'none' : 'auto');
    });

    // The phone shows the featured site's phone version.
    this.setPhone(this.feat);
    const phh = G.ch * (c.portrait ? 0.52 : 0.82);
    const phw = (phh * 390) / 844;
    const px = G.cx + G.cw / 2 - phw * (c.portrait ? 0.95 : 0.55);
    const py = G.cy + G.ch / 2 - phh * (c.portrait ? 1.03 : 0.78);
    const rect = rectPts(px, py, phw, phh);
    const qP = c.quad('phone') ?? rect;
    place(this.phone, phw, phh, lerpPts(qP, rect, e));
    st(this.phone, 'opacity', '1');
    st(this.phone, 'zIndex', '80');
    this.phone.classList.toggle('pinned', e < 0.02);

    this.hint.set(out && live && !this.touched, G.cx, G.cy - G.ch / 2 - 58);
  }
}
