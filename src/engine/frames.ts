/**
 * Frame store: fetches every frame of every scene as a compressed blob (small), and keeps a small
 * least-recently-used set of decoded ImageBitmaps around the current position (large, so few).
 *
 * Fetch order follows the visitor: the current scene first, coarse-to-fine (every 8th frame, then
 * every 4th, ...), so scrubbing works early and sharpens as the rest arrives. Decoding happens off
 * the main thread through createImageBitmap.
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
  scenes: Record<SceneKey, { label: string; tiers: Record<'d' | 'v' | 's', TierInfo> }>;
}

const key = (scene: SceneKey, i: number): string => `${scene}/${i}`;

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

export class FrameStore {
  readonly manifest: Manifest;
  readonly tier: Tier;
  private blobs = new Map<string, Blob>();
  private fetching = new Set<string>();
  private bitmaps = new Map<string, ImageBitmap>(); // insertion order = LRU order
  private decoding = new Map<string, Promise<ImageBitmap | null>>();
  private readonly capacity: number;
  private focus: { scene: SceneKey; index: number } = { scene: 'arrival', index: 0 };
  private queue: Array<[SceneKey, number]> = [];
  private active = 0;
  private readonly concurrency = 6;
  private listeners = new Set<() => void>();

  constructor(manifest: Manifest, tier: Tier) {
    this.manifest = manifest;
    this.tier = tier;
    // About 8 MB per decoded frame: keep the decoded window modest, smaller on phones.
    this.capacity = tier === 'd' ? 28 : 20;
  }

  count(scene: SceneKey): number {
    return this.manifest.scenes[scene].tiers[this.tier].count;
  }

  size(scene: SceneKey): { w: number; h: number } {
    const t = this.manifest.scenes[scene].tiers[this.tier];
    return { w: t.w, h: t.h };
  }

  url(scene: SceneKey, i: number): string {
    return `/rooms/${scene}/${this.tier}/${String(i).padStart(3, '0')}.webp`;
  }

  /** Called whenever a new blob arrives (used by the loader for progress). */
  onArrive(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  has(scene: SceneKey, i: number): boolean {
    return this.blobs.has(key(scene, i));
  }

  /** Loads a specific set of frames now (the loader's required set) and resolves when all are in. */
  async preload(
    list: Array<[SceneKey, number]>,
    onProgress: (done: number, total: number) => void,
  ): Promise<void> {
    let done = 0;
    const total = list.length;
    const one = async ([scene, i]: [SceneKey, number]) => {
      await this.fetchBlob(scene, i);
      onProgress(++done, total);
    };
    // Run with limited concurrency so the first frames land quickly.
    const pending = [...list];
    const workers = Array.from({ length: this.concurrency }, async () => {
      while (pending.length) await one(pending.shift() as [SceneKey, number]);
    });
    await Promise.all(workers);
  }

  /** Starts background loading of everything, re-prioritised whenever the focus moves. */
  startBackground(): void {
    this.rebuildQueue();
    this.pump();
  }

  setFocus(scene: SceneKey, index: number): void {
    const changedScene = scene !== this.focus.scene;
    this.focus = { scene, index };
    if (changedScene) this.rebuildQueue();
    // Decode a little window ahead of and behind the visitor.
    const n = this.count(scene);
    for (const d of [0, 1, -1, 2, -2, 3, 4]) {
      const i = index + d;
      if (i >= 0 && i < n) void this.decode(scene, i);
    }
  }

  /**
   * Best frame to draw for (scene, index): the exact frame if decoded, otherwise the nearest decoded
   * frame of the same scene. Returns null only if nothing of that scene is decoded yet.
   */
  get(scene: SceneKey, index: number): { bitmap: ImageBitmap; index: number } | null {
    const exact = this.bitmaps.get(key(scene, index));
    if (exact) {
      this.touch(key(scene, index), exact);
      return { bitmap: exact, index };
    }
    void this.decode(scene, index);
    const n = this.count(scene);
    for (let d = 1; d < n; d++) {
      for (const i of [index - d, index + d]) {
        if (i < 0 || i >= n) continue;
        const b = this.bitmaps.get(key(scene, i));
        if (b) return { bitmap: b, index: i };
      }
    }
    return null;
  }

  private touch(k: string, b: ImageBitmap): void {
    this.bitmaps.delete(k);
    this.bitmaps.set(k, b);
  }

  async decode(scene: SceneKey, i: number): Promise<ImageBitmap | null> {
    const k = key(scene, i);
    const ready = this.bitmaps.get(k);
    if (ready) return ready;
    const inflight = this.decoding.get(k);
    if (inflight) return inflight;
    const blob = this.blobs.get(k);
    if (!blob) {
      void this.fetchBlob(scene, i, true);
      return null;
    }
    const p = createImageBitmap(blob)
      .then((bm) => {
        this.bitmaps.set(k, bm);
        this.evict();
        return bm;
      })
      .catch(() => null)
      .finally(() => this.decoding.delete(k));
    this.decoding.set(k, p);
    return p;
  }

  private evict(): void {
    const { scene, index } = this.focus;
    while (this.bitmaps.size > this.capacity) {
      // Drop the least recently used frame that is not right next to the visitor.
      let victim: string | null = null;
      for (const k of this.bitmaps.keys()) {
        const [s, iStr] = k.split('/');
        if (s === scene && Math.abs(Number(iStr) - index) <= 2) continue;
        victim = k;
        break;
      }
      if (!victim) break;
      this.bitmaps.get(victim)?.close();
      this.bitmaps.delete(victim);
    }
  }

  private async fetchBlob(scene: SceneKey, i: number, urgent = false): Promise<void> {
    const k = key(scene, i);
    if (this.blobs.has(k) || this.fetching.has(k)) return;
    this.fetching.add(k);
    try {
      const res = await fetch(this.url(scene, i), {
        priority: urgent ? 'high' : 'auto',
      } as RequestInit);
      if (!res.ok) throw new Error(String(res.status));
      this.blobs.set(k, await res.blob());
      this.listeners.forEach((fn) => fn());
    } catch {
      // Leave it out of the store; it will be retried when it is next asked for.
    } finally {
      this.fetching.delete(k);
    }
  }

  /** Current scene first, then outward along the walk: next, previous, next-but-one... */
  private rebuildQueue(): void {
    const at = SCENES.indexOf(this.focus.scene);
    const order: SceneKey[] = [this.focus.scene];
    for (let d = 1; d < SCENES.length; d++) {
      if (SCENES[at + d]) order.push(SCENES[at + d]);
      if (SCENES[at - d]) order.push(SCENES[at - d]);
    }
    this.queue = order.flatMap((scene) =>
      coarseToFine(this.count(scene))
        .filter((i) => !this.blobs.has(key(scene, i)))
        .map((i): [SceneKey, number] => [scene, i]),
    );
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length) {
      const [scene, i] = this.queue.shift() as [SceneKey, number];
      if (this.blobs.has(key(scene, i))) continue;
      this.active++;
      void this.fetchBlob(scene, i).finally(() => {
        this.active--;
        this.pump();
      });
    }
  }
}
