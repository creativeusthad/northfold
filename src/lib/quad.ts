/**
 * Four-corner helpers for pinning flat interface pieces onto screens in the room renders.
 * A quad is [top-left, top-right, bottom-right, bottom-left] in css px.
 */
export type Pt = [number, number];
export type Quad = [Pt, Pt, Pt, Pt];

export const rectPts = (x: number, y: number, w: number, h: number): Quad => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

export const lerpPts = (a: Quad, b: Quad, t: number): Quad =>
  a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]) as Quad;

export const bbox = (q: Quad): { x: number; y: number; w: number; h: number } => {
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/**
 * CSS matrix3d that maps a w x h box (transform-origin 0 0) onto the quad: the projective map
 * from the unit square to four points (Heckbert), scaled to the box.
 */
export function pinMatrix(w: number, h: number, q: Quad): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  let a: number, b: number, d: number, e: number, g: number, k: number;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0;
    b = x3 - x0;
    d = y1 - y0;
    e = y3 - y0;
    g = 0;
    k = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    k = (dx1 * dy3 - dx3 * dy1) / den;
    a = x1 - x0 + g * x1;
    b = x3 - x0 + k * x3;
    d = y1 - y0 + g * y1;
    e = y3 - y0 + k * y3;
  }
  const f = (n: number) => +n.toFixed(6);
  return `matrix3d(${f(a / w)},${f(d / w)},0,${f(g / w)},${f(b / h)},${f(e / h)},0,${f(k / h)},0,0,1,0,${f(x0)},${f(y0)},0,1)`;
}

/** Places an element of w x h css px onto a quad (projective), or flat when the quad is a rectangle. */
export function place(el: HTMLElement, w: number, h: number, q: Quad): void {
  const s = el.style;
  const ws = `${w}px`;
  const hs = `${h}px`;
  if (s.width !== ws) s.width = ws;
  if (s.height !== hs) s.height = hs;
  s.transformOrigin = '0 0';
  s.transform = pinMatrix(w, h, q);
}
