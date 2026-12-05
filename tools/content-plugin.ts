/**
 * Vite plugin: fills {{ placeholders }} in index.html from content/en.json at build and dev time,
 * so every word ships as real HTML (good for SEO and no-JS visitors).
 *
 *   {{ hero.lede }}             escaped text
 *   {{ hero.title | headline }} list of lines -> <span class="ln">...</span>, *words* -> <em>
 *   {{ hero.cta | inline }}     one line with *words* -> <em>
 *
 * Lists repeat with {{#each path}} ... {{/each}} (nesting allowed). Inside, {{ this }} is the item,
 * {{ this.key }} one of its fields, {{ @n }} its number (01, 02 ...) and {{ @i }} its index (0, 1 ...).
 */
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inlineEm = (s: string): string => escapeHtml(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');

function lookup(data: Json, path: string): Json | undefined {
  return path.split('.').reduce<Json | undefined>((node, key) => {
    if (Array.isArray(node) && /^\d+$/.test(key)) return node[Number(key)];
    if (node && typeof node === 'object' && !Array.isArray(node)) return node[key];
    return undefined;
  }, data);
}

const filters: Record<string, (value: Json) => string> = {
  text: (v) => escapeHtml(String(v)),
  // Inside <script type="application/ld+json">: JSON, with "<" escaped so it cannot close the tag.
  json: (v) => JSON.stringify(v).replace(/</g, '\\u003c'),
  inline: (v) => inlineEm(String(v)),
  headline: (v) => {
    const lines = Array.isArray(v) ? v : [v];
    return lines.map((line) => `<span class="ln">${inlineEm(String(line))}</span>`).join('');
  },
};

function resolve(
  path: string,
  data: Json,
  scope: Json | undefined,
  index: number,
): Json | undefined {
  if (path === '@n') return String(index + 1).padStart(2, '0');
  if (path === '@i') return String(index);
  if (path === 'this') return scope;
  if (path.startsWith('this.'))
    return scope === undefined ? undefined : lookup(scope, path.slice(5));
  return lookup(data, path);
}

const EACH_OPEN = /\{\{#each\s+([\w.@]+)\s*\}\}/g;
const EACH_TOKEN = /\{\{#each\s+[\w.@]+\s*\}\}|\{\{\/each\}\}/g;

function render(html: string, data: Json, scope: Json | undefined, index: number): string {
  let out = '';
  let i = 0;
  for (;;) {
    EACH_OPEN.lastIndex = i;
    const m = EACH_OPEN.exec(html);
    if (!m) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, m.index);
    let depth = 1;
    EACH_TOKEN.lastIndex = m.index + m[0].length;
    let t: RegExpExecArray | null;
    while ((t = EACH_TOKEN.exec(html))) {
      if (t[0].startsWith('{{#')) depth++;
      else if (--depth === 0) break;
    }
    if (!t) throw new Error(`content: {{#each ${m[1]}}} is never closed`);
    const inner = html.slice(m.index + m[0].length, t.index);
    const list = resolve(m[1], data, scope, index);
    if (!Array.isArray(list)) throw new Error(`content: "${m[1]}" is not a list`);
    out += list.map((item, k) => render(inner, data, item, k)).join('');
    i = t.index + t[0].length;
  }
  return out.replace(
    /\{\{\s*([\w.@]+)\s*(?:\|\s*(\w+)\s*)?\}\}/g,
    (_, path: string, filter = 'text') => {
      const value = resolve(path, data, scope, index);
      if (value === undefined) throw new Error(`content: missing "${path}" in content/en.json`);
      const fn = filters[filter];
      if (!fn) throw new Error(`content: unknown filter "${filter}"`);
      return fn(value);
    },
  );
}

export function renderTemplate(html: string, data: Json): string {
  return render(html, data, undefined, 0);
}

/**
 * The site's public address, for canonical links, sharing tags and the sitemap: SITE_URL if set,
 * otherwise the production address Vercel gives the build, otherwise empty (relative links).
 */
function siteUrl(): string {
  const explicit = process.env.SITE_URL;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url = explicit || (vercel ? `https://${vercel}` : '');
  return url.replace(/\/+$/, '');
}

export default function contentPlugin(file: string): Plugin {
  return {
    name: 'northfold-content',
    transformIndexHtml(html) {
      const data = JSON.parse(readFileSync(file, 'utf8')) as { [key: string]: Json };
      data.env = { url: siteUrl() };
      return renderTemplate(html, data);
    },
    generateBundle() {
      const url = siteUrl();
      const robots = ['User-agent: *', 'Allow: /'];
      if (url) {
        robots.push('', `Sitemap: ${url}/sitemap.xml`);
        const day = new Date().toISOString().slice(0, 10);
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url}/</loc><lastmod>${day}</lastmod></url>\n</urlset>\n`,
        });
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
    },
    handleHotUpdate(ctx) {
      if (ctx.file === file) {
        ctx.server.ws.send({ type: 'full-reload' });
        return [];
      }
      return undefined;
    },
  };
}
