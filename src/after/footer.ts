/**
 * Footer: the NORTHFOLD letters fall into the footer as physical tiles (Matter.js) when it comes
 * into view. Grab and throw them with a mouse, flick them by tapping on touch screens, and they
 * scatter from the pointer as it passes. The Northfold mark hops when tapped, and now and then on
 * its own. Starting a project makes everything jump.
 */
import Matter from 'matter-js';
import content from '../../content/en.json';

const { Engine, Bodies, Body, Composite, Constraint, Vector } = Matter;
type B = Matter.Body & { el: HTMLElement; w: number; h: number };

const COLOURS = ['o', 'i', 'k'];

export class FooterTiles {
  private pit: HTMLElement;
  private engine: Matter.Engine | null = null;
  private keys: B[] = [];
  private walls: Matter.Body[] = [];
  private mark: B | null = null;
  private grab: { b: B; c: Matter.Constraint; id: number } | null = null;
  private pend: { b: B; x: number; y: number; id: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private W = 0;
  private H = 0;
  private S = 0;
  private on = false;
  private dropped = false;
  private built = false;
  private last = 0;
  private idle = 0;
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private word: string;

  constructor() {
    const foot = document.getElementById('foot') as HTMLElement;
    this.pit = foot.querySelector('.pit') as HTMLElement;
    this.word = (this.pit.dataset.word ?? content.footer.word).toUpperCase();
    new IntersectionObserver(
      (es) => {
        this.on = es[0].isIntersecting;
        this.last = 0;
        if (this.on) this.refit(true);
        if (this.on && es[0].intersectionRatio > 0.25) this.drop();
      },
      { threshold: [0, 0.25, 0.5] },
    ).observe(this.pit);
    // The call-to-action's endless pulse only runs while the footer is on screen.
    new IntersectionObserver((es) => foot.classList.toggle('seen', es[0].isIntersecting)).observe(
      foot,
    );
    this.wirePointer();
    let rw = window.innerWidth;
    let rt = 0;
    window.addEventListener('resize', () => {
      if (window.innerWidth === rw) return; // phone address bars resize the height only
      rw = window.innerWidth;
      clearTimeout(rt);
      rt = window.setTimeout(() => this.refit(false), 250);
    });
    // A start-a-project drawer opening makes the letters jump.
    document.addEventListener('northfold:modal', (e) => {
      if (
        (e as CustomEvent<boolean>).detail &&
        document.getElementById('start')?.hasAttribute('open')
      )
        this.jump();
    });
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const r = this.pit.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private build(): void {
    this.pit.innerHTML = '';
    this.keys = [];
    this.grab = null;
    const engine = Engine.create({
      gravity: { x: 0, y: 1.1, scale: 0.001 },
      enableSleeping: false,
    });
    this.engine = engine;
    const r = this.pit.getBoundingClientRect();
    this.W = r.width;
    this.H = r.height;
    const n = this.word.length;
    // Tile size: a fair pile, not a row from wall to wall.
    // Tile size as in the reference (W / 6.6, at most half the pit), held so a long word still
    // lands as a pile rather than off the edges.
    this.S = Math.max(60, Math.min(this.W / 6.6, this.H * 0.5, 300, this.W / (n * 0.8)));
    const S = this.S;
    const th = 400;
    this.walls = [
      Bodies.rectangle(this.W / 2, this.H + th / 2, this.W * 3, th, {
        isStatic: true,
        friction: 0.9,
      }),
      Bodies.rectangle(-th / 2, this.H / 2 - 1000, th, this.H * 2 + 2000, { isStatic: true }),
      Bodies.rectangle(this.W + th / 2, this.H / 2 - 1000, th, this.H * 2 + 2000, {
        isStatic: true,
      }),
    ];
    Composite.add(engine.world, this.walls);
    // Fixed "random" drop points, so the pile looks the same on every visit.
    const rnd = (i: number) => {
      const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
      return x - Math.floor(x);
    };
    const span = this.W * 0.86;
    [...this.word].forEach((ch, i) => {
      const el = document.createElement('div');
      el.className = `key ${COLOURS[i % 3]}`;
      el.innerHTML = `<span>${ch}</span>`;
      el.style.width = `${S * 1.04}px`;
      el.style.height = `${S * 0.9}px`;
      el.style.fontSize = `${S * 0.5}px`;
      el.setAttribute('aria-hidden', 'true');
      this.pit.appendChild(el);
      const x = this.W / 2 - span / 2 + span * ((i + 0.5) / n) + (rnd(i) - 0.5) * S * 0.9;
      const b = Bodies.rectangle(x, -S * (1.2 + i * 1.05), S * 1.04, S * 0.9, {
        chamfer: { radius: S * 0.16 },
        restitution: 0.28,
        friction: 0.55,
        frictionAir: 0.012,
        density: 0.002,
      }) as B;
      Body.setAngle(b, (rnd(i + 20) - 0.5) * 0.9);
      b.el = el;
      b.w = S * 1.04;
      b.h = S * 0.9;
      this.keys.push(b);
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') this.startGrab(e, b);
        else {
          this.pend = { b, x: e.clientX, y: e.clientY, id: e.pointerId };
          this.pop(b);
        }
      });
    });
    // The mark: the Northfold N tile, which hops.
    const m = document.createElement('button');
    m.type = 'button';
    m.className = 'mascot';
    m.setAttribute('aria-label', content.brand.name);
    m.innerHTML =
      '<svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#FF5A0F"/><path d="M8.5 19.5v-11l11 11v-11" fill="none" stroke="#16110E" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const ms = Math.max(40, S * 0.62);
    m.style.width = `${ms}px`;
    m.style.height = `${ms}px`;
    this.pit.appendChild(m);
    const mark = Bodies.rectangle(this.W * 0.5 + S * 0.3, -S * 7, ms * 0.9, ms * 0.9, {
      inertia: Infinity,
      friction: 0.6,
      restitution: 0.1,
      frictionAir: 0.02,
      density: 0.0015,
    }) as B;
    mark.el = m;
    mark.w = ms;
    mark.h = ms;
    this.mark = mark;
    m.addEventListener('click', () => this.hop(1));
    m.addEventListener('pointerdown', (e) => e.stopPropagation());
    const all = [...this.keys, mark];
    if (!this.dropped) all.forEach((b) => (b.el.style.visibility = 'hidden'));
    else {
      Composite.add(engine.world, all);
      this.settle();
      this.paint();
    }
  }

  private settle(): void {
    if (!this.engine) return;
    for (let i = 0; i < 240; i++) Engine.update(this.engine, 1000 / 60);
  }

  private drop(): void {
    if (this.dropped || !this.engine || !this.mark) return;
    this.dropped = true;
    const engine = this.engine;
    const mark = this.mark;
    if (this.calm) {
      Composite.add(engine.world, [...this.keys, mark]);
      this.settle();
      [...this.keys, mark].forEach((b) => (b.el.style.visibility = 'visible'));
      this.paint();
      return;
    }
    this.keys.forEach((b, i) =>
      setTimeout(() => {
        Composite.add(engine.world, b);
        b.el.style.visibility = 'visible';
      }, 90 * i),
    );
    setTimeout(
      () => {
        Composite.add(engine.world, mark);
        mark.el.style.visibility = 'visible';
      },
      90 * this.keys.length + 380,
    );
  }

  private hop(k: number): void {
    const m = this.mark;
    if (!m || !this.dropped) return;
    const head = Math.max(0, m.position.y - m.h / 2 - 4);
    const v = Math.min(9 + 5 * k, Math.sqrt(2 * 0.3 * head));
    Body.setVelocity(m, { x: (Math.random() - 0.5) * 4 * k * (v / (9 + 5 * k)), y: -v });
    m.el.classList.remove('hop');
    void m.el.offsetWidth;
    m.el.classList.add('hop');
  }

  private jump(): void {
    if (!this.engine) return;
    if (!this.dropped) return this.drop();
    this.keys.forEach((b, i) =>
      setTimeout(() => {
        Body.setVelocity(b, { x: (Math.random() - 0.5) * 6, y: -12 - Math.random() * 6 });
        Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.3);
      }, i * 45),
    );
    this.hop(1.2);
  }

  private pop(b: B): void {
    if (!this.dropped) return;
    Body.setVelocity(b, { x: (Math.random() - 0.5) * 9, y: -13 - Math.random() * 5 });
    Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.45);
    for (const o of this.keys) {
      if (o === b) continue;
      const dx = o.position.x - b.position.x;
      const dy = o.position.y - b.position.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < this.S * 2.4) {
        Body.setVelocity(o, {
          x: o.velocity.x + (dx / d) * 3,
          y: o.velocity.y - 6 - Math.random() * 3,
        });
        Body.setAngularVelocity(o, (Math.random() - 0.5) * 0.25);
      }
    }
    try {
      navigator.vibrate?.(10);
    } catch {
      /* not supported */
    }
  }

  private startGrab(e: PointerEvent, b: B): void {
    if (!this.dropped || !this.engine) return;
    e.preventDefault();
    const p = this.local(e);
    const off = Vector.rotate(Vector.sub(p, b.position), -b.angle);
    const c = Constraint.create({
      pointA: p,
      bodyB: b,
      pointB: off,
      stiffness: 0.2,
      damping: 0.1,
      length: 0,
    });
    this.grab = { b, c, id: e.pointerId };
    Composite.add(this.engine.world, c);
    b.el.classList.add('held');
    try {
      this.pit.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  private wirePointer(): void {
    const pit = this.pit;
    pit.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || e.target !== pit || !this.dropped) return;
      const p = this.local(e);
      let best: B | null = null;
      let bd = this.S * 3;
      for (const b of this.keys) {
        const d = Math.hypot(b.position.x - p.x, b.position.y - p.y);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      if (best) this.pop(best);
    });
    pit.addEventListener('pointermove', (e) => {
      const p = this.local(e);
      this.hover = p;
      if (
        this.pend &&
        e.pointerId === this.pend.id &&
        Math.hypot(e.clientX - this.pend.x, e.clientY - this.pend.y) > 10
      ) {
        const pb = this.pend.b;
        this.pend = null;
        this.startGrab(e, pb);
      }
      if (this.grab && e.pointerId === this.grab.id) this.grab.c.pointA = p;
    });
    const end = (e?: PointerEvent) => {
      this.pend = null;
      if (!this.grab || !this.engine || (e && e.pointerId !== this.grab.id)) return;
      Composite.remove(this.engine.world, this.grab.c);
      this.grab.b.el.classList.remove('held');
      this.grab = null;
    };
    pit.addEventListener('pointerup', end);
    pit.addEventListener('pointercancel', end);
    pit.addEventListener('pointerleave', (e) => {
      this.hover = null;
      end(e);
    });
  }

  private refit(first: boolean): void {
    const r = this.pit.getBoundingClientRect();
    if (
      (first && !this.built) ||
      Math.abs(r.width - this.W) > 40 ||
      Math.abs(r.height - this.H) > 40
    ) {
      this.built = true;
      this.build();
    } else if (Math.abs(r.height - this.H) > 1 && this.walls[0]) {
      this.H = r.height;
      Body.setPosition(this.walls[0], { x: this.W / 2, y: this.H + 200 });
    }
  }

  private paint(): void {
    for (const b of this.mark ? [...this.keys, this.mark] : this.keys) {
      if (b.el.style.visibility === 'hidden') continue;
      const rot = b === this.mark ? 0 : b.angle;
      b.el.style.transform = `translate3d(${(b.position.x - b.w / 2).toFixed(1)}px,${(b.position.y - b.h / 2).toFixed(1)}px,0) rotate(${rot.toFixed(4)}rad)`;
    }
  }

  /** Called every animation frame by the page. */
  tick(now: number): void {
    if (!this.on || !this.engine) return;
    const dt = Math.min(1000 / 30, now - (this.last || now)) || 1000 / 60;
    this.last = now;
    const S = this.S;
    if (this.hover && !this.grab && this.dropped) {
      for (const b of this.keys) {
        const dx = b.position.x - this.hover.x;
        const dy = b.position.y - this.hover.y;
        const d = Math.hypot(dx, dy);
        if (d < S * 0.9 && d > 1) {
          Body.applyForce(b, b.position, {
            x: (dx / d) * 9e-4 * b.mass * 60,
            y: -0.0012 * b.mass * 60,
          });
        }
      }
    }
    const steps = Math.ceil(dt / 16.6);
    for (let k = 0; k < steps; k++) Engine.update(this.engine, dt / steps);
    const m = this.mark;
    if (m && this.dropped) {
      if (m.position.y > this.H + 200 || m.position.x < -100 || m.position.x > this.W + 100) {
        Body.setPosition(m, { x: this.W / 2, y: -S });
        Body.setVelocity(m, { x: 0, y: 0 });
      }
      this.idle += dt;
      if (this.idle > 5200 && Math.abs(m.velocity.y) < 0.2) {
        this.idle = 0;
        if (!this.calm) this.hop(0.35);
      }
    }
    for (const b of this.keys) {
      if (b.position.y > this.H + 120 || b.position.x < -150 || b.position.x > this.W + 150) {
        Body.setPosition(b, { x: this.W * (0.2 + Math.random() * 0.6), y: -S });
        Body.setVelocity(b, { x: 0, y: 0 });
      }
    }
    this.paint();
  }
}
