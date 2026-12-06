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
import {
  FrameStore,
  SCENES,
  type Manifest,
  type SceneKey,
  type Size,
  type Tier,
} from './engine/frames';
import { Quads } from './engine/quads';
import { inject } from '@vercel/analytics';
import { Loader } from './ui/loader';
import { sound } from './ui/sound';
import { Walk } from './walk/walk';

history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const tier: Tier = window.matchMedia('(max-width: 820px)').matches ? 'v' : 'd';
/** The header's sound button. */
function wireSound(): void {
  document.getElementById('snd')?.addEventListener('click', () => sound.toggle());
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

  // Required before the gate opens: the arrival walk's small film, every 2nd frame of its big film,
  // the first frame of each room, and the display fonts.
  const n = store.count('arrival');
  const required: Array<[SceneKey, number, Size?]> = [];
  for (let i = 0; i < n; i++) required.push(['arrival', i, 'small']);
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
  sound.set(choice === 'sound', true);
  if (choice === 'sound') sound.fx('glass-doors', 0.3, true);
  loader.hide();
  walk.start();
}

/** Vercel Web Analytics (no cookies), only on the deployed site. */
if (import.meta.env.PROD && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) inject();

watchTier();
void boot();
