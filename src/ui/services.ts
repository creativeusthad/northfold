/**
 * The services sheet behind each room's "How we ..." button: a cream sheet that rises from the
 * bottom with what the service is, a numbered list of what is included and a start button.
 */
import content from '../../content/en.json';
import { inline } from '../rooms/kit';
import { announceModal } from './workDialog';

type Key = 'brand' | 'video' | 'web' | 'print';

const S = content.services;

export class ServicesSheet {
  private dlg: HTMLDialogElement | null = null;
  private from: HTMLElement | null = null;

  constructor() {
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-svc]');
      if (!b) return;
      e.preventDefault();
      this.open(b.dataset.svc as Key, b);
    });
  }

  open(key: Key, from?: HTMLElement): void {
    const s = S[key];
    if (!s) return;
    const dlg = this.dlg ?? this.build();
    this.from = from ?? null;
    dlg.setAttribute('aria-label', s.k);
    const two = (n: number) => String(n).padStart(2, '0');
    dlg.innerHTML = `<div class="sv-in"><button type="button" class="sv-x" aria-label="${S.close}">×</button>
      <div class="sv-sc" tabindex="-1" data-lenis-prevent><div class="sv-c">
        <header class="sv-hd"><p class="mono sv-k">${inline(s.k)}</p><h2 class="sv-h">${inline(s.h)}</h2>
          ${s.p.map((p) => `<p class="sv-p">${inline(p)}</p>`).join('')}</header>
        <p class="mono sv-ours"><i aria-hidden="true"></i>${inline(S.ours)}</p>
        <ol class="sv-list">${s.items
          .map(
            ([a, b], i) =>
              `<li style="--i:${i}"><b class="mono">${two(i + 1)}</b><div><h3>${inline(a)}</h3><p>${inline(b)}</p></div></li>`,
          )
          .join('')}</ol>
        <footer class="sv-ft"><p class="sv-end">${inline(s.end)}</p>
          <div class="sv-row"><button type="button" class="pill pri big" data-start="${key}">${S.start} <i aria-hidden="true">↗</i></button></div>
          <p class="sv-ev">${inline(S.ev)}</p></footer>
      </div></div></div>`;
    if (!dlg.open) dlg.showModal();
    announceModal();
    const sc = dlg.querySelector<HTMLElement>('.sv-sc');
    if (sc) {
      sc.scrollTop = 0;
      sc.focus({ preventScroll: true });
    }
  }

  private build(): HTMLDialogElement {
    const dlg = document.createElement('dialog');
    dlg.id = 'svc';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === dlg || t.closest('.sv-x') || t.closest('[data-go], [data-start]')) dlg.close();
    });
    dlg.addEventListener('close', () => {
      announceModal();
      this.from?.focus({ preventScroll: true });
    });
    this.dlg = dlg;
    return dlg;
  }
}
