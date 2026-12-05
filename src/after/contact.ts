/**
 * The "Send your links" form in the contact section: a website field, any number of social or
 * portfolio links (added as small cards, recognised by platform), a note, and where to reply.
 */
import content from '../../content/en.json';
import { failText, fill, isContact, sendLead } from './lead';

const C = content.contact;
const F = content.form;

const PRE: Record<string, string> = {
  ig: 'instagram.com/',
  be: 'behance.net/',
  li: 'linkedin.com/in/',
  fb: 'facebook.com/',
  gb: 'g.page/',
};

const NAME: Record<string, string> = {
  web: 'Website',
  at: 'Handle',
  yt: 'YouTube',
  x: 'X',
  ...Object.fromEntries(C.plats.map(([k, n]) => [k, n])),
};

function kind(v: string): string {
  const h = v.toLowerCase();
  if (/instagram\.com|instagr\.am/.test(h)) return 'ig';
  if (/behance\.net/.test(h)) return 'be';
  if (/linkedin\.com/.test(h)) return 'li';
  if (/facebook\.com|fb\.com|fb\.me/.test(h)) return 'fb';
  if (/youtube\.com|youtu\.be/.test(h)) return 'yt';
  if (/(^|\.)x\.com|twitter\.com/.test(h)) return 'x';
  if (/g\.page|maps\.app\.goo\.gl|google\.[a-z.]+\/maps|business\.google/.test(h)) return 'gb';
  if (/^@/.test(h)) return 'at';
  return 'web';
}

function label(v: string): string {
  const k = kind(v);
  if (k === 'at') return v;
  const u = v
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
  if (k !== 'web' && k !== 'gb') {
    const parts = u.split(/[/?#]/).filter(Boolean);
    const h = parts[parts.length - 1] || u;
    return h.startsWith('@') ? h : `@${h}`;
  }
  return u.length > 34 ? `${u.slice(0, 33)}…` : u;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class ContactForm {
  private f: HTMLFormElement;
  private links: string[] = [];
  private sending = false;

  constructor() {
    this.f = document.querySelector('#contact .ct-form') as HTMLFormElement;
    const f = this.f;
    const link = this.field('link');
    link.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.add();
      }
    });
    link.addEventListener('paste', () =>
      setTimeout(() => {
        if (/\S{6,}/.test(link.value)) this.add();
      }, 30),
    );
    (f.querySelector('.ct-plus') as HTMLElement).addEventListener('click', () => this.add());
    (f.querySelector('.ct-plats') as HTMLElement).addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.ct-p');
      if (!b) return;
      link.value = PRE[b.dataset.pre ?? ''] ?? '';
      link.focus();
      link.setSelectionRange(link.value.length, link.value.length);
    });
    (f.querySelector('.ct-cards') as HTMLElement).addEventListener('click', (e) => {
      const x = (e.target as HTMLElement).closest<HTMLElement>('.ct-x');
      if (!x) return;
      this.links.splice(Number(x.dataset.i), 1);
      this.draw();
    });
    this.field('website').addEventListener('input', () => this.draw());
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit();
    });
  }

  private field(name: string): HTMLInputElement {
    return this.f.elements.namedItem(name) as HTMLInputElement;
  }

  private err(text: string): void {
    (this.f.querySelector('.ct-err') as HTMLElement).textContent = text;
  }

  private draw(): void {
    const ul = this.f.querySelector('.ct-cards') as HTMLElement;
    ul.innerHTML = this.links
      .map((v, i) => {
        const k = kind(v);
        const n = NAME[k] ?? 'Link';
        return `<li class="ct-card p-${k}" style="--i:${i}"><i aria-hidden="true"></i><span><small class="mono">${esc(n)}</small><b>${esc(label(v))}</b></span><button type="button" class="ct-x" data-i="${i}" aria-label="${esc(C.remove)} ${esc(label(v))}">×</button></li>`;
      })
      .join('');
    const count = this.links.length + (this.field('website').value.trim() ? 1 : 0);
    const cnt = this.f.querySelector('.ct-count') as HTMLElement;
    cnt.hidden = !count;
    cnt.textContent = count === 1 ? C.count1 : fill(C.count, { n: String(count) });
    this.f.classList.toggle('has', !!count);
  }

  private add(): boolean {
    const inp = this.field('link');
    const v = inp.value.trim();
    if (!v || Object.values(PRE).includes(v)) return false;
    const next = [...new Set(v.split(/[\s,]+/).filter(Boolean))].filter(
      (x) => !this.links.includes(x),
    );
    if (next.some((x) => x.length > 300) || this.links.length + next.length > 12) {
      this.err(F.errTooMany);
      return false;
    }
    this.links.push(...next);
    inp.value = '';
    this.err('');
    this.draw();
    return true;
  }

  private async submit(): Promise<void> {
    if (this.sending) return;
    const pending = this.field('link').value.trim();
    if (pending && !Object.values(PRE).includes(pending) && !this.add()) return;
    const website = this.field('website').value.trim();
    const problem = this.field('problem').value.trim();
    if (!website && !this.links.length && !problem) {
      this.err(F.errLinks);
      this.field('website').focus();
      return;
    }
    const contact = this.field('contact').value.trim();
    if (!isContact(contact)) {
      this.err(F.errContact);
      this.field('contact').focus();
      return;
    }
    if (this.field('company_site').value) return;
    this.err('');
    const done = this.f.querySelector('.ct-done') as HTMLElement;
    done.hidden = true;
    this.sending = true;
    const btn = this.f.querySelector<HTMLButtonElement>('button[type=submit]') as HTMLButtonElement;
    const html = btn.innerHTML;
    btn.textContent = `${F.sending}…`;
    const controls = [
      ...this.f.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,textarea,button'),
    ];
    controls.forEach((c) => (c.disabled = true));
    const result = await sendLead('links', {
      website,
      links: this.links.slice(),
      problem,
      name: this.field('name').value.trim(),
      contact,
    });
    controls.forEach((c) => (c.disabled = false));
    btn.innerHTML = html;
    this.sending = false;
    if (result !== 'ok') {
      this.err(failText(result));
      return;
    }
    this.f.reset();
    this.links = [];
    this.draw();
    done.textContent = fill(C.done, { contact });
    done.hidden = false;
    this.f.classList.add('sent');
  }
}
