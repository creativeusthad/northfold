/**
 * Life on the screens in the renders while the camera moves through a room: a soft light spill
 * pinned on each screen, a small status tag above it (LIVE with a progress line on the laptop,
 * ON PRESS with three dots in the print room) and a notification badge on the phone.
 * Timings are in frames of a 76-frame room (as measured), scaled to each scene's length.
 */
import content from '../../content/en.json';
import { smooth } from '../engine/timeline';
import { bbox, place, type Quad } from '../lib/quad';
import { clamp, st } from './kit';
import type { RoomCtx } from './rooms';

const BW = 200;
const BH = 120;

export class Glows {
  private box: HTMLElement;
  private g1: HTMLElement;
  private g2: HTMLElement;
  private tag: HTMLElement;
  private tagText: HTMLElement;
  private tagBar: HTMLElement;
  private badge: HTMLElement;

  constructor(parent: HTMLElement) {
    this.box = parent;
    const mk = (cls: string, tag = 'i') => {
      const e = document.createElement(tag);
      e.className = cls;
      this.box.appendChild(e);
      return e;
    };
    this.g1 = mk('sg');
    this.g2 = mk('sg');
    this.tag = mk('stag', 'div');
    this.tag.innerHTML = '<span class="t"></span><i class="b"><u></u></i>';
    this.tagText = this.tag.querySelector('.t') as HTMLElement;
    this.tagBar = this.tag.querySelector('.b') as HTMLElement;
    this.badge = mk('sbadge', 'div');
    this.badge.innerHTML = '<b>1</b>';
  }

  private glow(el: HTMLElement, q: Quad | null, a: number, kind: string): void {
    if (!q || a < 0.01) {
      st(el, 'opacity', '0');
      return;
    }
    place(el, BW, BH, q);
    st(el, 'opacity', a.toFixed(3));
    if (el.dataset.k !== kind) el.dataset.k = kind;
  }

  private putTag(c: RoomCtx, q: Quad | null, html: string, prog: number | null, a: number): void {
    if (!q || a < 0.01) {
      st(this.tag, 'opacity', '0');
      return;
    }
    const b = bbox(q);
    const x = clamp(b.x + b.w / 2, 70, c.vw - 70);
    const y = Math.max(96, b.y - 12);
    st(
      this.tag,
      'transform',
      `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%)`,
    );
    st(this.tag, 'opacity', a.toFixed(3));
    if (this.tagText.innerHTML !== html) this.tagText.innerHTML = html;
    st(this.tagBar, 'display', prog === null ? 'none' : 'block');
    if (prog !== null) {
      st(
        this.tagBar.firstElementChild as HTMLElement,
        'transform',
        `scaleX(${clamp(prog, 0, 1).toFixed(3)})`,
      );
    }
  }

  private putBadge(q: Quad | null, a: number): void {
    if (!q || a < 0.01) {
      st(this.badge, 'opacity', '0');
      return;
    }
    const b = bbox(q);
    st(
      this.badge,
      'transform',
      `translate3d(${(b.x + b.w).toFixed(1)}px,${b.y.toFixed(1)}px,0) translate(-50%,-50%) scale(${(0.7 + 0.3 * Math.min(1, a * 1.2)).toFixed(3)})`,
    );
    st(this.badge, 'opacity', Math.min(1, a).toFixed(3));
  }

  hide(): void {
    for (const el of [this.g1, this.g2, this.tag, this.badge]) st(el, 'opacity', '0');
  }

  update(c: RoomCtx, last: number): void {
    const v = c.view;
    if (!v || c.seg.kind !== 'room' || c.reduced || v.index >= last - 0.3) {
      this.hide();
      return;
    }
    const f = v.index;
    const k = last / 75;
    const hand = 1 - smooth(f, last - 9 * k, last - 0.8);
    if (v.scene === 'web' && c.seg.id === 'web') {
      const q = c.quad('laptop');
      const q2 = c.quad('phone');
      const on1 = smooth(f, 14 * k, 26 * k) * hand;
      if (c.portrait) {
        st(this.g1, 'opacity', '0');
        st(this.g2, 'opacity', '0');
      } else {
        this.glow(this.g1, q, on1 * 0.55, 'site');
        this.glow(this.g2, q2, on1 * 0.45, 'site');
      }
      this.putTag(c, q, `<em></em>${content.web.tag}`, smooth(f, 24 * k, 62 * k), on1);
      this.putBadge(q2, smooth(f, 44 * k, 50 * k) * hand);
    } else if (v.scene === 'brand' && c.seg.id === 'brand') {
      this.glow(this.g1, c.quad('screen'), smooth(f, 8 * k, 20 * k) * hand * 0.3, 'brand');
      st(this.g2, 'opacity', '0');
      st(this.tag, 'opacity', '0');
      st(this.badge, 'opacity', '0');
    } else if (v.scene === 'print' && c.seg.id === 'print') {
      const q = c.quad('screen');
      const on4 = smooth(f, 10 * k, 22 * k) * hand;
      this.glow(this.g1, q, on4 * 0.4, 'press');
      st(this.g2, 'opacity', '0');
      const dots = [30, 42, 54]
        .map((n) => (f >= n * k ? '<i class="on"></i>' : '<i></i>'))
        .join('');
      this.putTag(
        c,
        q,
        `<em></em>${content.printRoom.press}<span class="p">${dots}</span>`,
        null,
        on4,
      );
      st(this.badge, 'opacity', '0');
    } else this.hide();
  }
}
