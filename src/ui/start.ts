/**
 * Start a project: a drawer from the right in three steps (what to start with, what is in the
 * way, where to reply), then a thank-you. Every [data-start] button opens it; data-start="web"
 * (for example) skips the first step with that choice made. An unfinished draft is kept and
 * reopened where it was left.
 */
import content from '../../content/en.json';
import { failText, fill, isContact, sendLead } from '../after/lead';
import { announceModal } from './workDialog';

const S = content.start;
const F = content.form;

export class StartDrawer {
  private dlg: HTMLDialogElement;
  private form: HTMLFormElement;
  private step = 0;
  private pick = '';
  private sending = false;
  private keepDraft = false;
  private lastFocus: HTMLElement | null = null;

  constructor() {
    this.dlg = document.getElementById('start') as HTMLDialogElement;
    this.form = this.dlg.querySelector('form') as HTMLFormElement;
    const f = this.form;

    f.querySelectorAll<HTMLElement>('.opt').forEach((b) =>
      b.addEventListener('click', () => {
        this.pick = b.dataset.v ?? '';
        f.querySelectorAll('.opt').forEach((x) => x.classList.toggle('on', x === b));
        this.show(1);
      }),
    );
    f.querySelectorAll<HTMLElement>('[data-back]').forEach((b) =>
      b.addEventListener('click', () => this.show(Math.max(0, this.step - 1))),
    );
    (f.querySelector('[data-next]') as HTMLElement).addEventListener('click', () => {
      if (this.field('problem').value.trim().length < 3) {
        this.err(F.errProblem);
        this.field('problem').focus();
        return;
      }
      this.err('');
      this.show(2);
    });
    (f.querySelector('[data-close]') as HTMLElement).addEventListener('click', () => {
      if (!this.sending) this.dlg.close();
    });
    this.dlg.addEventListener('click', (e) => {
      if (e.target === this.dlg && !this.sending) this.dlg.close();
    });
    this.dlg.addEventListener('cancel', (e) => {
      if (this.sending) e.preventDefault();
    });
    this.dlg.addEventListener('close', () => {
      announceModal();
      this.lastFocus?.focus({ preventScroll: true });
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit();
    });

    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-start]');
      if (!b) return;
      e.preventDefault();
      this.open(b.dataset.start ?? '');
    });
  }

  private field(name: string): HTMLInputElement {
    return this.form.elements.namedItem(name) as HTMLInputElement;
  }

  private err(text: string): void {
    this.form.querySelectorAll<HTMLElement>(`[data-s="${this.step}"] .err`).forEach((e) => {
      e.textContent = text;
    });
  }

  private show(n: number): void {
    this.step = n;
    this.form.querySelectorAll<HTMLElement>('section[data-s]').forEach((s) => {
      s.hidden = Number(s.dataset.s) !== n;
    });
    const prog = this.form.querySelector('.prog') as HTMLElement;
    prog.textContent = n < 3 ? fill(prog.dataset.step ?? '', { n: String(n + 1) }) : '';
    const target =
      n === 0
        ? this.form.querySelector<HTMLElement>('.opt.on, .opt')
        : n === 1
          ? this.field('problem')
          : n === 2
            ? this.field('name')
            : this.form.querySelector<HTMLElement>('[data-s="3"] .st-h');
    requestAnimationFrame(() => {
      target?.focus({ preventScroll: true });
      if (target instanceof HTMLTextAreaElement)
        target.setSelectionRange(target.value.length, target.value.length);
    });
  }

  /** Opens the drawer. pick: a service to preselect; problem: text to start the description with. */
  open(pick = '', problem = ''): void {
    if (this.sending) return;
    this.lastFocus = document.activeElement as HTMLElement | null;
    const draft =
      this.keepDraft || (this.step > 0 && this.step < 3 && !!this.field('problem').value.trim());
    if (draft && !problem) {
      if (!this.dlg.open) this.dlg.showModal();
      announceModal();
      this.show(this.step);
      return;
    }
    this.form.reset();
    this.form.querySelectorAll<HTMLElement>('.err').forEach((e) => (e.textContent = ''));
    this.pick = pick;
    this.form
      .querySelectorAll<HTMLElement>('.opt')
      .forEach((x) => x.classList.toggle('on', x.dataset.v === pick));
    if (problem) this.field('problem').value = problem;
    if (!this.dlg.open) this.dlg.showModal();
    announceModal();
    this.show(pick ? 1 : 0);
  }

  private async submit(): Promise<void> {
    if (this.sending) return;
    const problem = this.field('problem').value.trim();
    if (problem.length < 3) {
      this.show(1);
      this.err(F.errProblem);
      return;
    }
    const contact = this.field('contact').value.trim();
    if (!isContact(contact)) {
      this.err(F.errContact);
      this.field('contact').focus();
      return;
    }
    if (this.field('company_site').value) return; // a bot filled the hidden field
    this.err('');
    this.sending = true;
    const send = this.form.querySelector<HTMLButtonElement>('[data-send]');
    const controls = [
      ...this.form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,textarea,button'),
    ];
    controls.forEach((c) => (c.disabled = true));
    if (send) send.dataset.label = send.innerHTML;
    if (send) send.textContent = `${F.sending}…`;
    const choice = S.opts.find((o) => o[0] === this.pick);
    const result = await sendLead('start', {
      service: choice ? choice[1] : '',
      problem,
      link: this.field('link').value.trim(),
      name: this.field('name').value.trim(),
      contact,
    });
    controls.forEach((c) => (c.disabled = false));
    if (send && send.dataset.label) send.innerHTML = send.dataset.label;
    this.sending = false;
    if (result !== 'ok') {
      this.keepDraft = true;
      this.err(failText(result));
      return;
    }
    this.keepDraft = false;
    (this.form.querySelector('.done') as HTMLElement).textContent = fill(S.done, { contact });
    this.show(3);
  }
}
