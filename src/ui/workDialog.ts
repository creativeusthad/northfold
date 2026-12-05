/**
 * The work dialog: a reel (9:16) or a site (16:10) full screen, with what it is, why it works and
 * a button to start one like it. Previous / next, swipe and arrow keys move through the set.
 * It grows from the card that opened it.
 */
import gsap from 'gsap';
import content from '../../content/en.json';
import media from '../../content/media.json';
import { inline } from '../rooms/kit';

export type WorkKind = 'reels' | 'sites';

interface Item {
  id: string;
  kicker: string;
  title: string;
  quote: string;
  body: string;
  poster: string;
  src?: string;
}

const L = content.work.labels;

function items(kind: WorkKind): Item[] {
  if (kind === 'reels') {
    return content.work.reels.map((r) => {
      const m = media.reels.find((x) => x.id === r.id);
      return {
        id: r.id,
        kicker: r.kicker,
        title: `${r.client} · ${r.title}`,
        quote: r.quote,
        body: r.body,
        poster: m?.poster ?? '',
        src: m?.src,
      };
    });
  }
  return content.work.sites.map((s) => {
    const m = media.sites.find((x) => x.id === s.id);
    return {
      id: s.id,
      kicker: s.kind,
      title: s.brand,
      quote: s.quote,
      body: s.body,
      poster: m?.poster ?? '',
    };
  });
}

/** Lets the walk pause smooth scrolling while a dialog is open. */
export function announceModal(): void {
  document.dispatchEvent(
    new CustomEvent('northfold:modal', { detail: !!document.querySelector('dialog[open]') }),
  );
}

export class WorkDialog {
  private dlg: HTMLDialogElement | null = null;
  private kind: WorkKind = 'reels';
  private at = 0;

  open(kind: WorkKind, i: number, from?: HTMLElement): void {
    const dlg = this.dlg ?? this.build();
    this.kind = kind;
    this.at = i;
    this.render();
    if (from) {
      const r = from.getBoundingClientRect();
      dlg.style.setProperty('--ox', `${r.left + r.width / 2}px`);
      dlg.style.setProperty('--oy', `${r.top + r.height / 2}px`);
    }
    if (!dlg.open) dlg.showModal();
    announceModal();
  }

  private build(): HTMLDialogElement {
    const dlg = document.createElement('dialog');
    dlg.id = 'xp';
    dlg.setAttribute('aria-label', L.work);
    dlg.innerHTML = `<div class="xp-in"><div class="xp-m"></div><div class="xp-t"></div></div>
      <button type="button" class="xp-x" aria-label="${L.close}">×</button>
      <button type="button" class="xp-p" aria-label="${L.prev}">‹</button>
      <button type="button" class="xp-nx" aria-label="${L.next}">›</button>`;
    document.body.appendChild(dlg);
    const step = (d: number) => {
      const n = items(this.kind).length;
      this.at = (this.at + d + n) % n;
      this.render();
    };
    (dlg.querySelector('.xp-x') as HTMLElement).addEventListener('click', () => dlg.close());
    (dlg.querySelector('.xp-p') as HTMLElement).addEventListener('click', () => step(-1));
    (dlg.querySelector('.xp-nx') as HTMLElement).addEventListener('click', () => step(1));
    let sx: number | null = null;
    dlg.addEventListener(
      'touchstart',
      (e) => {
        sx = e.touches[0].clientX;
      },
      { passive: true },
    );
    dlg.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    });
    dlg.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === dlg || t.closest('[data-go], [data-start]')) dlg.close();
    });
    dlg.addEventListener('close', () => {
      const v = dlg.querySelector('video');
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
      announceModal();
    });
    this.dlg = dlg;
    return dlg;
  }

  private render(): void {
    const dlg = this.dlg;
    if (!dlg) return;
    const list = items(this.kind);
    const it = list[this.at];
    dlg.className = `xp is-${this.kind}`;
    const m = dlg.querySelector('.xp-m') as HTMLElement;
    m.innerHTML =
      `<img alt="" src="${it.poster}">` +
      (it.src ? `<video playsinline loop preload="auto" src="${it.src}"></video>` : '');
    const t = dlg.querySelector('.xp-t') as HTMLElement;
    t.innerHTML = `<p class="mono xp-k">${inline(it.kicker)}</p>
      <h2 class="xp-h">${inline(it.title)}</h2>
      <p class="xp-q">${inline(it.quote)}</p>
      <p class="xp-b">${inline(it.body)}</p>
      <div class="row"><button type="button" class="pill pri big" data-start="${this.kind === 'reels' ? 'video' : 'web'}">${L.want} <i aria-hidden="true">↗</i></button></div>
      <p class="mono xp-n">${String(this.at + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}</p>`;
    const v = m.querySelector('video');
    if (v) {
      v.muted = false;
      v.play()
        .then(() => v.classList.add('on'))
        .catch(() => {
          v.muted = true;
          v.play()
            .then(() => v.classList.add('on'))
            .catch(() => {
              /* the poster stays */
            });
        });
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.fromTo(
        t.children,
        { autoAlpha: 0, y: 14 },
        { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.05, ease: 'power3.out' },
      );
    }
  }
}
