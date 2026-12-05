/**
 * Sending a lead (the start drawer and the links form) by email through Formspree.
 * The form endpoint comes from VITE_FORM_ENDPOINT (set in Vercel and in a local .env).
 */
import content from '../../content/en.json';

const ENDPOINT = (import.meta.env.VITE_FORM_ENDPOINT as string | undefined) ?? '';

export type LeadResult = 'ok' | 'fail' | 'off';

/** An email address, or a phone / WhatsApp number of at least 7 digits. */
export const isContact = (v: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ||
  (/^\+?[\d\s().-]{7,20}$/.test(v) && v.replace(/\D/g, '').length >= 7);

const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

/** Fills {name} style slots. */
export const fill = (s: string, values: Record<string, string>): string =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');

/** The message shown when sending fails, or when no endpoint is set yet. */
export function failText(result: LeadResult): string {
  const email = content.site.email;
  return fill(result === 'off' ? content.form.notConnected : content.form.errSend, { email });
}

export async function sendLead(
  kind: 'start' | 'links',
  data: Record<string, string | string[]>,
): Promise<LeadResult> {
  if (!ENDPOINT) return 'off';
  const contact = String(data.contact ?? '');
  const body: Record<string, string> = {
    _subject:
      kind === 'start' ? 'New project request (Northfold)' : 'New links to look at (Northfold)',
    form: kind,
    page: location.pathname + location.search,
  };
  for (const [k, v] of Object.entries(data)) body[k] = Array.isArray(v) ? v.join('\n') : v;
  if (isEmail(contact)) body.email = contact; // lets Formspree set the reply-to address
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    return r.ok ? 'ok' : 'fail';
  } catch {
    return 'fail';
  } finally {
    clearTimeout(timer);
  }
}
