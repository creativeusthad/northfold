/**
 * Vite plugin: fills {{ placeholders }} in index.html from content/en.json at build and dev time,
 * so every word ships as real HTML (good for SEO and no-JS visitors).
 *
 *   {{ hero.lede }}             escaped text
 *   {{ hero.title | headline }} list of lines -> <span class="ln">...</span>, *words* -> <em>
 *   {{ hero.cta | inline }}     one line with *words* -> <em>
 */
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inlineEm = (s: string): string => escapeHtml(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');

function lookup(data: Json, path: string): Json | undefined {
  return path.split('.').reduce<Json | undefined>((node, key) => {
    if (node && typeof node === 'object' && !Array.isArray(node)) return node[key];
    return undefined;
  }, data);
}

const filters: Record<string, (value: Json) => string> = {
  text: (v) => escapeHtml(String(v)),
  inline: (v) => inlineEm(String(v)),
  headline: (v) => {
    const lines = Array.isArray(v) ? v : [v];
    return lines.map((line) => `<span class="ln">${inlineEm(String(line))}</span>`).join('');
  },
};

export function renderTemplate(html: string, data: Json): string {
  return html.replace(
    /\{\{\s*([\w.]+)\s*(?:\|\s*(\w+)\s*)?\}\}/g,
    (_, path: string, filter = 'text') => {
      const value = lookup(data, path);
      if (value === undefined) throw new Error(`content: missing "${path}" in content/en.json`);
      const fn = filters[filter];
      if (!fn) throw new Error(`content: unknown filter "${filter}"`);
      return fn(value);
    },
  );
}

export default function contentPlugin(file: string): Plugin {
  return {
    name: 'northfold-content',
    transformIndexHtml(html) {
      const data = JSON.parse(readFileSync(file, 'utf8')) as Json;
      return renderTemplate(html, data);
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
