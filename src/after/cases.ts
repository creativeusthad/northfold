/**
 * Case study windows: each card's picture window has tabs (Logo, Packaging, Social ...). The
 * window turns to the next tab every 4.2 s while it is on screen, until the visitor picks one.
 */
import media from '../../content/media.json';

export class CaseWindows {
  private wins: Array<{
    el: HTMLElement;
    tabs: HTMLElement[];
    shots: HTMLElement[];
    at: number;
    held: boolean;
  }> = [];

  constructor() {
    document.querySelectorAll<HTMLElement>('#cases .cs-win').forEach((el) => {
      const id = el.dataset.case ?? '';
      const images = media.cases.find((c) => c.id === id)?.images ?? [];
      const box = el.querySelector('.cs-shots') as HTMLElement;
      box.innerHTML = images
        .map(
          (u, i) =>
            `<img alt="" src="${u}" loading="lazy" decoding="async" class="${i ? '' : 'on'}" draggable="false">`,
        )
        .join('');
      const w = {
        el,
        tabs: [...el.querySelectorAll<HTMLElement>('.cs-tab')],
        shots: [...box.querySelectorAll<HTMLElement>('img')],
        at: 0,
        held: false,
      };
      w.tabs.forEach((t, i) =>
        t.addEventListener('click', () => {
          w.held = true;
          this.show(w, i);
        }),
      );
      this.show(w, 0);
      this.wins.push(w);
    });
    window.setInterval(() => {
      for (const w of this.wins) {
        if (w.held || !w.shots.length) continue;
        const r = w.el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) this.show(w, (w.at + 1) % w.shots.length);
      }
    }, 4200);
  }

  private show(w: CaseWindows['wins'][number], i: number): void {
    w.at = i;
    w.tabs.forEach((t, k) => {
      t.classList.toggle('on', k === i);
      t.setAttribute('aria-selected', String(k === i));
    });
    w.shots.forEach((s, k) => s.classList.toggle('on', k === i));
  }
}
