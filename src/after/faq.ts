/**
 * Questions: an accordion where the open answer lifts into a white card. The first answer is
 * open; past the first four, "More questions" shows the rest.
 */
const SHOWN = 4;

export class Faq {
  private items: HTMLElement[];
  private more: HTMLButtonElement;

  constructor(private onChange: () => void) {
    const root = document.getElementById('faq') as HTMLElement;
    this.items = [...root.querySelectorAll<HTMLElement>('.qa')];
    this.more = root.querySelector('.qa-more') as HTMLButtonElement;
    this.items.forEach((qa, i) => {
      if (i >= SHOWN) qa.classList.add('extra');
      (qa.querySelector('.qq') as HTMLElement).addEventListener('click', () =>
        this.set(qa.classList.contains('open') ? -1 : i),
      );
    });
    if (this.items.length > SHOWN) {
      this.more.hidden = false;
      this.more.addEventListener('click', () => {
        root.classList.add('all');
        this.more.hidden = true;
        this.items[SHOWN]?.querySelector<HTMLElement>('.qq')?.focus();
        this.onChange();
      });
    }
    this.set(0);
  }

  private set(open: number): void {
    this.items.forEach((qa, i) => {
      const on = i === open;
      qa.classList.toggle('open', on);
      (qa.querySelector('.qq') as HTMLElement).setAttribute('aria-expanded', String(on));
    });
    // Heights change over the .65 s opening; let the page re-measure after it.
    window.setTimeout(this.onChange, 700);
  }
}
