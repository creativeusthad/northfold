/**
 * Milestone 1 specimen: colour swatches and a scrubber per stand-in scene.
 * Removed in milestone 2, when the scroll walk takes over the page.
 */
interface TierInfo {
  count: number;
  w: number;
  h: number;
}
interface Manifest {
  scenes: Record<string, { label: string; tiers: Record<'d' | 'v' | 's', TierInfo> }>;
}

const SWATCHES: Array<[string, string, string]> = [
  ['Orange', '--o', '#FF5A0F'],
  ['Orange voice', '--o2', '#FF6A1F'],
  ['Ink', '--ink', '#16110E'],
  ['Ink 2', '--ink2', '#2A221D'],
  ['Ivory', '--iv', '#F6F2EA'],
  ['Headline white', '--hw', '#FFFAF2'],
  ['Cream', '--cream', '#F5F1EC'],
  ['Teal', '--teal', '#00C4A1'],
];

function mountSwatches(): void {
  const host = document.getElementById('swatches');
  if (!host) return;
  host.innerHTML = SWATCHES.map(
    ([name, token, hex]) =>
      `<div class="swatch"><i style="background:var(${token})"></i><span><b>${name}</b>${token} · ${hex}</span></div>`,
  ).join('');
}

async function mountScrubbers(): Promise<void> {
  const host = document.getElementById('scrubbers');
  if (!host) return;
  const manifest = (await fetch('/rooms/manifest.json').then((r) => r.json())) as Manifest;
  const tier: 'd' | 'v' = window.matchMedia('(max-width: 820px)').matches ? 'v' : 'd';

  for (const [key, scene] of Object.entries(manifest.scenes)) {
    const count = scene.tiers[tier].count;
    const wrap = document.createElement('div');
    wrap.className = 'scrubber';
    wrap.innerHTML = `
      <div class="frame"><img alt="${scene.label} stand-in frame" loading="lazy" src="/rooms/${key}/${tier}/000.webp"></div>
      <label><span>${scene.label}</span><span data-n>000 / ${String(count - 1).padStart(3, '0')}</span></label>
      <input type="range" min="0" max="${count - 1}" value="0" aria-label="Scrub ${scene.label}">`;
    const img = wrap.querySelector('img') as HTMLImageElement;
    const n = wrap.querySelector('[data-n]') as HTMLElement;
    const input = wrap.querySelector('input') as HTMLInputElement;
    input.addEventListener('input', () => {
      const i = String(Number(input.value)).padStart(3, '0');
      img.src = `/rooms/${key}/${tier}/${i}.webp`;
      n.textContent = `${i} / ${String(count - 1).padStart(3, '0')}`;
    });
    host.append(wrap);
  }
}

export function mountFoundation(): void {
  mountSwatches();
  void mountScrubbers();
}
