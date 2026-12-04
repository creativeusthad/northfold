import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components/type.css';
import './styles/components/pill.css';
import './styles/components/header.css';
import './styles/components/panel.css';
import './styles/components/hero.css';
import './styles/foundation.css';

import content from '../content/en.json';
import { prepareReveal } from './lib/words';
import { mountFoundation } from './foundation';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function revealOnView(): void {
  const containers = document.querySelectorAll<HTMLElement>('[data-reveal]');
  containers.forEach(prepareReveal);
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.25 },
  );
  containers.forEach((el) => io.observe(el));
}

function wireSound(): void {
  const btn = document.getElementById('snd');
  if (!btn) return;
  const label = btn.querySelector('span');
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    if (label) label.textContent = on ? content.header.soundOn : content.header.soundOff;
  });
}

function wireJourney(): void {
  const root = document.documentElement;
  let ticking = false;
  const update = () => {
    const max = root.scrollHeight - window.innerHeight;
    root.style.setProperty('--journey', max > 0 ? (window.scrollY / max).toFixed(4) : '0');
    ticking = false;
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}

async function start(): Promise<void> {
  // Wait for the display fonts so words are measured and revealed in their final shapes.
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  revealOnView();
  if (reduceMotion)
    document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in'));
  wireSound();
  wireJourney();
  mountFoundation();
}

start();
