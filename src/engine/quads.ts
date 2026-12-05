/**
 * Screen corners in the room renders: for every frame of a scene, the four corners of each screen
 * (laptop, phone, studio screen ...) in frame pixels of each tier. Stand-ins get theirs from
 * tools/placeholders.py; real renders from the corner tool (tools/corners.html).
 */
import type { Quad } from '../lib/quad';
import type { SceneKey, Tier } from './frames';

interface QuadFile {
  scenes: Partial<Record<SceneKey, Record<string, Partial<Record<Tier, Quad[]>>>>>;
}

export class Quads {
  private data: QuadFile = { scenes: {} };

  async load(url = '/rooms/quads.json'): Promise<void> {
    try {
      const r = await fetch(url);
      if (r.ok) this.data = (await r.json()) as QuadFile;
    } catch {
      // No screens: the rooms fall back to fixed positions.
    }
  }

  /** The named screen's corners in frame pixels, or null when the scene has none. */
  get(scene: SceneKey, key: string, tier: Tier, index: number): Quad | null {
    const list = this.data.scenes[scene]?.[key]?.[tier];
    if (!list || !list.length) return null;
    return list[Math.max(0, Math.min(list.length - 1, Math.round(index)))];
  }
}
