import 'lenis/dist/lenis.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components/type.css';
import './styles/components/pill.css';
import './styles/components/header.css';
import './styles/components/panel.css';
import './styles/components/loader.css';
import './styles/walk.css';
import './styles/rooms.css';
import './styles/dialogs.css';
import './styles/after.css';

import content from '../content/en.json';
import { FrameStore, SCENES, type Manifest, type SceneKey, type Tier } from './engine/frames';
import { Quads } from './engine/quads';
import { Loader } from './ui/loader';
import { Walk } from './walk/walk';

history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const tier: Tier = window.matchMedia('(max-width: 820px)').matches ? 'v' : 'd';
let sound = false;

function wireSound(): void {
  const btn = document.getElementById('snd');
  if (!btn) return;
  const label = btn.querySelector('span');
  const set = (on: boolean) => {
    sound = on;
    btn.setAttribute('aria-pressed', String(on));
    if (label) label.textContent = on ? content.header.soundOn : content.header.soundOff;
  };
  btn.addEventListener('click', () => set(!sound));
  document.addEventListener('northfold:sound', (e) => set((e as CustomEvent<boolean>).detail));
}

/** Reload when the device tier changes (for example a tablet rotating past 820 px). */
function watchTier(): void {
  window
    .matchMedia('(max-width: 820px)')
    .addEventListener('change', () => window.location.reload());
}

async function boot(): Promise<void> {
  wireSound();
  const manifest = (await fetch('/rooms/manifest.json').then((r) => r.json())) as Manifest;
  const store = new FrameStore(manifest, tier);
  const loader = new Loader(
    document.getElementById('ldr') as HTMLElement,
    content.loader.ticker,
    store.url('arrival', 0),
  );

  // Required before the gate opens: every 2nd frame of the arrival walk, the first frame of each
  // room, and the display fonts.
  const n = store.count('arrival');
  const required: Array<[SceneKey, number]> = [];
  for (let i = 0; i < n; i += 2) required.push(['arrival', i]);
  for (const s of SCENES.slice(1)) required.push([s, 0]);
  let fontsDone = 0;
  const fonts = document.fonts.ready.then(() => {
    fontsDone = 1;
  });
  await store.preload(required, (done, total) => {
    loader.progress = (done / total) * 0.94 + fontsDone * 0.06;
  });
  await fonts;

  const quads = new Quads();
  await quads.load();
  const walk = new Walk(store, quads);
  await store.decode('arrival', 0);
  store.startBackground();
  loader.progress = 1;
  (window as unknown as { northfold: Walk }).northfold = walk;

  const choice = await loader.gate();
  document.dispatchEvent(new CustomEvent('northfold:sound', { detail: choice === 'sound' }));
  loader.hide();
  walk.start();
}

watchTier();
void boot();
