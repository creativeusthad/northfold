/**
 * Frame store. Every scene is two films of the same length, as in the reference: a big one
 * (1920x1080, or 1080x1920 on phones) and a small one (640x360 / 360x640). Both are fetched as
 * compressed blobs, the current scene first and the small film before the big one.
 *
 * Around the visitor, frames are decoded into ImageBitmaps in a window that leans the way they
 * are scrolling: the big film 22 frames ahead and 6 behind on computers (12 and 5 on phones), the
 * small film 28 ahead (8 on phones). Everything outside the window is closed again, apart from
 * the frames the transitions need (first and last frames of the scenes next to the current one).
 *
 * Big frames are decoded no larger than the screen needs (the reference's decode width), so a
 * phone holds frames of about 620x1100 rather than 1080x1920.
 *
 * Drawing asks for an exact frame: the big one when it is decoded, else the small one, else the
 * nearest decoded frame. Fast scrubbing therefore stays fluid at a lower resolution for a moment
 * instead of holding a frame and jumping.
 */
export type SceneKey = 'arrival' | 'brand' | 'video' | 'web' | 'print';
export type Tier = 'd' | 'v';

export const SCENES: SceneKey[] = ['arrival', 'brand', 'video', 'web', 'print'];

interface TierInfo {
  count: number;
  w: number;
  h: number;
}

export interface Manifest {
  standIn?: boolean;
  scenes: Record<SceneKey, { label: string; tiers: Record<'d' | 'v' | 's' | 'sv', TierInfo> }>;
}

export type Size = 'big' | 'small';

/** Frame-hit counters for performance checks, only with ?perf in the address. */
type PerfCounts = { hit: number; soft: number; miss: number; gap: number; none: number };
const perf: PerfCounts | null = /[?&]perf\b/.test(location.search)
  ? { hit: 0, soft: 0, miss: 0, gap: 0, none: 0 }
  : null;
if (perf) (window as unknown as { __nfPerf: PerfCounts }).__nfPerf = perf;

const pad = (i: number) => String(i).padStart(3, '0');

/** Frame indices in coarse-to-fine order: 0, last, every 8th, every 4th, every 2nd, the rest. */
function coarseToFine(n: number): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  const push = (i: number) => {
    if (i >= 0 && i < n && !seen.has(i)) {
      seen.add(i);
      out.push(i);
    }
  };
  push(0);
  push(n - 1);
  for (const step of [8, 4, 2, 1]) for (let i = 0; i < n; i += step) push(i);
  return out;
}

/** One film of one scene: its blobs, its decoded frames and the decodes in flight. */
class Reel {
  readonly n: number;
  readonly last: number;
  readonly blobs: Array<Blob | undefined>;
  readonly frames: Array<ImageBitmap | null>;
  readonly decoding = new Map<number, Promise<ImageBitmap | null>>();
  readonly fetching = new Set<number>();
  live = 0;

  constructor(
    readonly scene: SceneKey,
    readonly size: Size,
    readonly dir: string,
    n: number,
    /** createImageBitmap options (decode width), or undefined for full size. */
    public opts: ImageBitmapOptions | undefined,
  ) {
    this.n = n;
    this.last = n - 1;
    this.blobs = new Array(n);
    this.frames = new Array(n).fill(null);
  }

  url(i: number): string {
    return `/rooms/${this.scene}/${this.dir}/${pad(i)}.webp`;
  }

  drop(i: number): void {
    const f = this.frames[i];
    if (f) {
      f.close();
      this.frames[i] = null;
    }
  }
}

export class FrameStore {
  readonly manifest: Manifest;
  readonly tier: Tier;
  private readonly phone: boolean;
  private big = {} as Record<SceneKey, Reel>;
  private small = {} as Record<SceneKey, Reel>;
  private focus: { scene: SceneKey; index: number; dir: 1 | -1 } = {
    scene: 'arrival',
    index: 0,
    dir: 1,
  };
  /** How fast the visitor moves through the frames (frames per second, smoothed). */
  private speed = 0;
  private movedAt = 0;
  private queue: Array<[Reel, number]> = [];
  private active = 0;
  private readonly concurrency: number;

  constructor(manifest: Manifest, tier: Tier) {
    this.manifest = manifest;
    this.tier = tier;
    this.phone = tier === 'v';
    this.concurrency = this.phone ? 4 : 8;

    // The reference's decode width: what the screen can show, never more than the film.
    const dpr = window.devicePixelRatio || 1;
    const decW = this.phone
      ? Math.min(1440, Math.round(window.innerWidth * 1.6 * (16 / 9)))
      : Math.min(
          1920,
          Math.round(
            Math.max(window.innerWidth, (window.innerHeight * 16) / 9) * Math.min(dpr, 1.5),
          ),
        );
    const bigOpts: ImageBitmapOptions | undefined =
      decW < 1900
        ? {
            resizeWidth: this.phone ? Math.round((decW * 9) / 16) : decW,
            resizeQuality: 'high',
          }
        : undefined;

    for (const scene of SCENES) {
      const t = manifest.scenes[scene].tiers;
      this.big[scene] = new Reel(scene, 'big', tier, t[tier].count, bigOpts);
      const sDir = this.phone ? 'sv' : 's';
      // Older manifests have no full-length small film: fall back to the big film alone.
      const sInfo = t[sDir];
      this.small[scene] = new Reel(
        scene,
        'small',
        sDir,
        sInfo && sInfo.count === t[tier].count ? sInfo.count : 0,
        undefined,
      );
    }
  }

  count(scene: SceneKey): number {
    return this.big[scene].n;
  }

  /** The big film's frame URL (also used for the loader's backdrop and the pick board). */
  url(scene: SceneKey, i: number): string {
    return this.big[scene].url(i);
  }

  /** Loads a set of frames now (the loader's required set) and resolves when all are in. */
  async preload(
    list: Array<[SceneKey, number, Size?]>,
    onProgress: (done: number, total: number) => void,
  ): Promise<void> {
    let done = 0;
    const total = list.length;
    const pending = [...list];
    const workers = Array.from({ length: this.concurrency }, async () => {
      while (pending.length) {
        const [scene, i, size] = pending.shift() as [SceneKey, number, Size?];
        const reel = size === 'small' ? this.small[scene] : this.big[scene];
        if (i < reel.n) await this.fetchBlob(reel, i, true);
        onProgress(++done, total);
      }
    });
    await Promise.all(workers);
  }

  /** Starts background loading of everything, re-prioritised whenever the scene changes. */
  startBackground(): void {
    this.rebuildQueue();
    this.pump();
  }

  /** Where the visitor is now; decodes the window around it and closes what fell out of it. */
  setFocus(scene: SceneKey, index: number): void {
    const f = this.focus;
    const changedScene = scene !== f.scene;
    if (!changedScene && index === f.index) {
      this.fill();
      return;
    }
    const now = performance.now();
    if (!changedScene) {
      f.dir = index > f.index ? 1 : -1;
      const dt = Math.max(8, now - this.movedAt) / 1000;
      this.speed = this.speed * 0.7 + (Math.abs(index - f.index) / dt) * 0.3;
    } else {
      f.dir = 1;
      this.speed = 0;
    }
    this.movedAt = now;
    f.scene = scene;
    f.index = index;
    if (changedScene) this.rebuildQueue();
    this.trim();
    this.fill();
  }

  /**
   * The frame to draw for (scene, index): the exact big frame, else the exact small one, else the
   * nearest decoded frame of the scene. Null only while nothing of the scene is decoded.
   */
  get(scene: SceneKey, index: number): { bitmap: ImageBitmap; index: number } | null {
    const big = this.big[scene];
    const exact = big.frames[index];
    if (exact) {
      if (perf) perf.hit++;
      return { bitmap: exact, index };
    }
    const soft = this.small[scene].frames[index];
    if (soft) {
      if (perf) perf.soft++;
      void this.decode(scene, index);
      return { bitmap: soft, index };
    }
    void this.decode(scene, index);
    const small = this.small[scene];
    for (let d = 1; d < big.n; d++) {
      for (const i of [index - d, index + d]) {
        if (i < 0 || i >= big.n) continue;
        const b = big.frames[i] ?? small.frames[i];
        if (b) {
          if (perf) {
            perf.miss++;
            perf.gap += d;
          }
          return { bitmap: b, index: i };
        }
      }
    }
    if (perf) perf.none++;
    return null;
  }

  /** The exact frame only (big, else small), for blending two neighbouring frames. */
  exact(scene: SceneKey, index: number): ImageBitmap | null {
    return this.big[scene].frames[index] ?? this.small[scene].frames[index] ?? null;
  }

  /** Decodes one big frame (and its small twin) now, if the window keeps it. */
  decode(scene: SceneKey, i: number): Promise<ImageBitmap | null> {
    const s = this.small[scene];
    if (i < s.n && !s.frames[i]) void this.decodeOne(s, i);
    return this.decodeOne(this.big[scene], i);
  }

  /* ------------------------------------------------------------------ window */

  private neighbours(scene: SceneKey): { prev?: SceneKey; next?: SceneKey } {
    const at = SCENES.indexOf(scene);
    return { prev: SCENES[at - 1], next: SCENES[at + 1] };
  }

  /** The reference's window: win*2 frames ahead in the scroll direction, a few behind. */
  private span(reel: Reel): [number, number] {
    const win = reel.size === 'small' ? (this.phone ? 4 : 14) : this.phone ? 6 : 11;
    const back = this.phone ? 5 : 6;
    const { index, dir } = this.focus;
    return dir >= 0 ? [index - back, index + win * 2] : [index - win * 2, index + back];
  }

  private keeps(reel: Reel, i: number): boolean {
    const { scene } = this.focus;
    if (reel.scene === scene) {
      if (i === 0 || i === reel.last) return true;
      if (reel.size === 'small' && !this.phone && i <= 10) return true;
      const [a, b] = this.span(reel);
      return i >= a && i <= b;
    }
    const { prev, next } = this.neighbours(scene);
    if (reel.scene === next) return i === 0;
    if (reel.scene === prev) return i === reel.last;
    return false;
  }

  /** Closes every decoded frame the window no longer keeps. */
  private trim(): void {
    for (const scene of SCENES) {
      for (const reel of [this.big[scene], this.small[scene]]) {
        for (let i = 0; i < reel.n; i++) if (reel.frames[i] && !this.keeps(reel, i)) reel.drop(i);
      }
    }
  }

  /**
   * Starts decodes for the window, nearest first in the scroll direction. While the visitor moves
   * fast, the big film starts a little further ahead (about 0.1 s of travel): frames nearer than
   * that are passed before a big decode could finish, and the small film covers them.
   */
  private fill(): void {
    const { scene, index, dir } = this.focus;
    if (performance.now() - this.movedAt > 150) this.speed = 0;
    for (const reel of [this.small[scene], this.big[scene]]) {
      if (!reel.n) continue;
      const [a, b] = this.span(reel);
      const ahead = dir >= 0 ? b - index : index - a;
      const behind = dir >= 0 ? index - a : b - index;
      const lead =
        reel.size === 'big' && this.small[scene].n
          ? Math.min(ahead, Math.round(this.speed * 0.1))
          : 0;
      let urgent = 0;
      for (let d = lead; d <= ahead && reel.live < 5; d++) {
        for (const k of d && d <= behind ? [index + dir * d, index - dir * d] : [index + dir * d]) {
          if (k < 0 || k > reel.last || reel.frames[k] || reel.decoding.has(k)) continue;
          if (!reel.blobs[k]) {
            // Not fetched yet: ask for the nearest few now, ahead of the background queue.
            if (urgent++ < 4) void this.fetchBlob(reel, k, true);
            continue;
          }
          void this.decodeOne(reel, k);
        }
      }
    }
  }

  private decodeOne(reel: Reel, i: number): Promise<ImageBitmap | null> {
    if (i < 0 || i >= reel.n) return Promise.resolve(null);
    const ready = reel.frames[i];
    if (ready) return Promise.resolve(ready);
    const inflight = reel.decoding.get(i);
    if (inflight) return inflight;
    const blob = reel.blobs[i];
    if (!blob) {
      void this.fetchBlob(reel, i, true);
      return Promise.resolve(null);
    }
    reel.live++;
    const make = (): Promise<ImageBitmap> =>
      reel.opts
        ? createImageBitmap(blob, reel.opts).catch(() => {
            // A browser without decode resizing: decode at full size from now on.
            reel.opts = undefined;
            return createImageBitmap(blob);
          })
        : createImageBitmap(blob);
    const p = make()
      .then((bm) => {
        if (!this.keeps(reel, i)) {
          bm.close();
          return null;
        }
        reel.frames[i]?.close();
        reel.frames[i] = bm;
        return bm;
      })
      .catch(() => null)
      .finally(() => {
        reel.live--;
        reel.decoding.delete(i);
        if (reel.scene === this.focus.scene) this.fill();
      });
    reel.decoding.set(i, p);
    return p;
  }

  /* ------------------------------------------------------------------ fetching */

  private async fetchBlob(reel: Reel, i: number, urgent = false): Promise<void> {
    if (reel.blobs[i] || reel.fetching.has(i)) return;
    reel.fetching.add(i);
    try {
      const res = await fetch(reel.url(i), { priority: urgent ? 'high' : 'auto' } as RequestInit);
      if (!res.ok) throw new Error(String(res.status));
      reel.blobs[i] = await res.blob();
      if (reel.scene === this.focus.scene && this.keeps(reel, i)) this.fill();
    } catch {
      // Left out; it is asked for again when the window next needs it.
    } finally {
      reel.fetching.delete(i);
    }
  }

  /**
   * Current scene first (small film, then the big one coarse-to-fine), then the other scenes
   * outward along the walk: all their small films, then their big films.
   */
  private rebuildQueue(): void {
    const at = SCENES.indexOf(this.focus.scene);
    const order: SceneKey[] = [this.focus.scene];
    for (let d = 1; d < SCENES.length; d++) {
      if (SCENES[at + d]) order.push(SCENES[at + d]);
      if (SCENES[at - d]) order.push(SCENES[at - d]);
    }
    const all = (reel: Reel): Array<[Reel, number]> =>
      coarseToFine(reel.n)
        .filter((i) => !reel.blobs[i])
        .map((i): [Reel, number] => [reel, i]);
    const [cur, ...rest] = order;
    this.queue = [
      ...all(this.small[cur]),
      ...all(this.big[cur]),
      ...rest.flatMap((s) => all(this.small[s])),
      ...rest.flatMap((s) => all(this.big[s])),
    ];
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length) {
      const [reel, i] = this.queue.shift() as [Reel, number];
      if (reel.blobs[i] || reel.fetching.has(i)) continue;
      this.active++;
      void this.fetchBlob(reel, i).finally(() => {
        this.active--;
        this.pump();
      });
    }
  }
}
