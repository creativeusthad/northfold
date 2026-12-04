/**
 * Wraps every word of an element in <span class="w9" style="--wi:n"> for the staggered reveal.
 * The element keeps its full text as an aria-label and the word spans are hidden from screen readers,
 * so assistive technology reads the headline as one phrase.
 */
export function splitWords(root: HTMLElement): number {
  if (root.dataset.split === 'done') return Number(root.dataset.words) || 0;
  const label = root.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  let index = 0;
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    for (const part of node.data.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.append(document.createTextNode(' '));
        continue;
      }
      const span = document.createElement('span');
      span.className = 'w9';
      span.style.setProperty('--wi', String(index++));
      span.textContent = part;
      frag.append(span);
    }
    node.replaceWith(frag);
  }

  if (label) root.setAttribute('aria-label', label);
  for (const child of Array.from(root.children)) child.setAttribute('aria-hidden', 'true');
  root.dataset.split = 'done';
  root.dataset.words = String(index);
  return index;
}

/** Splits all [data-words] inside a reveal container and records the word count for later lines. */
export function prepareReveal(container: HTMLElement): void {
  let words = 0;
  container.querySelectorAll<HTMLElement>('[data-words]').forEach((el) => {
    words = Math.max(words, splitWords(el));
  });
  container.style.setProperty('--wn', String(words));
}
