/**
 * Transitions between rooms: one WebGL fragment shader with five looks, drawn on a canvas that
 * sits over the film canvas while a chapter changes.
 *
 *   0 doors   the room splits down the middle and slides apart, warm light at the edges
 *   1 ember   a burning circle grows from the centre with an orange glowing rim
 *   2 wipe    a dark bar sweeps from right to left while both rooms shift
 *   3 ripple  an expanding ring bends the image like water and leaves the next room inside
 *   4 iris    the room shrinks into a closing circle with an orange rim, leaving darkness
 *
 * The shapes, timings and colours were matched to the reference frame by frame.
 */
export type FxMode = 0 | 1 | 2 | 3 | 4;

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); // y runs down, like the page
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uFromScale;
uniform vec2 uToScale;
uniform vec2 uOffset;
uniform vec2 uRes;
uniform float uP;
uniform float uMode;
uniform float uAspect;
uniform float uSeed;

const float PI = 3.14159265;
const vec3 EMBER = vec3(1.0, 0.36, 0.07);

vec3 fromAt(vec2 uv) {
  return texture2D(uFrom, clamp((uv - 0.5) * uFromScale + 0.5 + uOffset, 0.0, 1.0)).rgb;
}
vec3 toAt(vec2 uv, float zoom) {
  return texture2D(uTo, clamp((uv - 0.5) * uToScale / zoom + 0.5 + uOffset / zoom, 0.0, 1.0)).rgb;
}
float easeInOut(float t) {
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
}
float hash(vec2 q) {
  return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
}
float valueNoise(vec2 q) {
  vec2 cell = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(cell);
  float b = hash(cell + vec2(1.0, 0.0));
  float c = hash(cell + vec2(0.0, 1.0));
  float d = hash(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* Distance from a centre, corrected for the screen's aspect ratio. */
vec2 aspectVec(vec2 uv, vec2 centre) {
  return (uv - centre) * vec2(uAspect, 1.0);
}

vec3 doors(vec2 uv, float p, float swell) {
  float k = easeInOut(clamp((p - 0.04) / 0.84, 0.0, 1.0));
  float open = 0.5 * k;
  vec3 warm = vec3(1.0, 0.82, 0.6);
  float leftEdge = 0.5 - open;
  float rightEdge = 0.5 + open;
  if (uv.x < leftEdge || uv.x > rightEdge) {
    bool left = uv.x < leftEdge;
    float gap = left ? leftEdge - uv.x : uv.x - rightEdge;
    vec3 col = fromAt(vec2(uv.x + (left ? open : -open), uv.y));
    col += warm * 0.45 * exp(-gap * 70.0) * swell;
    return col * (1.0 - 0.18 * swell * smoothstep(0.0, 0.5, gap));
  }
  float inner = min(uv.x - leftEdge, rightEdge - uv.x);
  vec3 col = toAt(uv, 1.09 - 0.09 * k);
  return col * mix(0.3, 1.0, smoothstep(0.0, 0.1, inner)) * mix(0.6, 1.0, k);
}

vec3 ember(vec2 uv, float p) {
  float k = easeInOut(clamp(p / 0.92, 0.0, 1.0));
  vec2 centre = vec2(0.5, 0.56);
  vec2 dv = aspectVec(uv, centre);
  float r = length(dv);
  float reach = length(vec2(max(centre.x, 1.0 - centre.x) * uAspect, max(centre.y, 1.0 - centre.y)));
  float wobble = (valueNoise(dv * 6.0 + p * 1.7) - 0.5) * 0.075 + (valueNoise(dv * 19.0 - p * 2.3) - 0.5) * 0.022;
  float radius = k * (reach + 0.14);
  float edge = r - (radius + wobble);
  vec3 col = edge < 0.0
    ? toAt(uv, 1.12 - 0.12 * k)
    : fromAt((uv - centre) / (1.0 + 0.07 * k) + centre) * (1.0 - 0.28 * k);
  float alive = 1.0 - smoothstep(0.86, 1.0, k);
  col += EMBER * smoothstep(0.04, 0.0, abs(edge)) * 1.05 * alive;
  col += vec3(1.0, 0.93, 0.85) * smoothstep(0.007, 0.0, abs(edge)) * 0.5 * alive;
  col += vec3(1.0, 0.5, 0.2) * smoothstep(0.012, 0.0, abs(r - (radius * 0.7 + wobble * 0.5))) * 0.16 * (1.0 - k);
  return col;
}

vec3 wipe(vec2 uv, float p) {
  float u = easeInOut(p);
  float bar = mix(1.4, -0.4, u);
  float width = uAspect < 1.0 ? 0.7 : 0.36;
  vec3 col = uv.x > bar
    ? toAt(vec2(uv.x - 0.06 * (1.0 - u), uv.y), 1.0)
    : fromAt(vec2(uv.x + 0.06 * u, uv.y));
  float d = abs(uv.x - bar) / (width * 0.5);
  col = mix(col, vec3(0.035, 0.027, 0.022), (1.0 - smoothstep(0.45, 1.0, d)) * 0.985);
  col += vec3(1.0, 0.78, 0.55) * 0.06 * smoothstep(0.45, 1.0, d) * (1.0 - smoothstep(1.0, 1.25, d));
  return col;
}

vec3 ripple(vec2 uv, float p) {
  float k = easeInOut(clamp(p / 0.92, 0.0, 1.0));
  vec2 dv = aspectVec(uv, vec2(0.5));
  float r = length(dv);
  vec2 dir = r > 1e-4 ? dv / r : vec2(0.0);
  float radius = k * (length(vec2(0.5 * uAspect, 0.5)) + 0.3);
  float w = 0.14 + 0.06 * (1.0 - k);
  float x = (r - radius) / w;
  float ring = exp(-x * x * 3.0);
  float x2 = (r - radius * 0.62) / (w * 0.7);
  float echo = exp(-x2 * x2 * 3.0) * 0.012 * (1.0 - k);
  float bend = sin(x * PI) * ring * 0.045 * (1.0 - k * 0.6) + sin(x2 * PI) * echo;
  vec2 off = dir * bend / vec2(uAspect, 1.0);
  float zoom = 1.06 - 0.06 * k;
  float inside = smoothstep(0.02, -0.02, x);
  vec3 col = mix(fromAt(uv - off), toAt(uv - off, zoom), inside);
  vec2 split = dir * 0.006 * ring / vec2(uAspect, 1.0);
  float red = inside > 0.5 ? toAt(uv - off + split, zoom).r : fromAt(uv - off + split).r;
  col.r = mix(col.r, red, ring * 0.6);
  col += vec3(1.0, 0.9, 0.8) * ring * 0.16 * (1.0 - k) + vec3(1.0, 0.55, 0.25) * 0.05 * ring;
  return col;
}

vec3 iris(vec2 uv, float p) {
  float k = easeInOut(clamp(p / 0.9, 0.0, 1.0));
  vec2 centre = vec2(0.5, 0.52);
  vec2 dv = aspectVec(uv, centre);
  float r = length(dv);
  float reach = length(vec2(0.5 * uAspect, 0.52));
  float radius = (1.0 - k) * (reach + 0.06) + (valueNoise(dv * 5.0 + p * 1.3) - 0.5) * 0.05;
  float edge = r - radius;
  vec3 col = vec3(0.059, 0.047, 0.039);
  if (edge < 0.0) {
    col = fromAt((uv - centre) / (1.0 + 0.1 * k) + centre);
    col *= 1.0 - 0.45 * k * smoothstep(-0.25, 0.0, edge);
  }
  float alive = 1.0 - smoothstep(0.9, 1.0, k);
  col += EMBER * smoothstep(0.035, 0.0, abs(edge)) * 0.95 * alive * step(0.0001, k);
  return col;
}

void main() {
  float p = uP;
  float swell = sin(PI * p); // strongest in the middle of a transition
  vec3 col;
  if (uMode < 0.5) col = doors(vUv, p, swell);
  else if (uMode < 1.5) col = ember(vUv, p);
  else if (uMode < 2.5) col = wipe(vUv, p);
  else if (uMode < 3.5) col = ripple(vUv, p);
  else col = iris(vUv, p);
  vec2 c = vUv - 0.5;
  col *= 1.0 - 0.35 * swell * dot(c, c);                                  // vignette
  col += (hash(floor(vUv * uRes) + uSeed) - 0.5) * 0.04 * swell;            // film grain
  gl_FragColor = vec4(col, 1.0);
}`;

const UNIFORMS = [
  'uFrom',
  'uTo',
  'uFromScale',
  'uToScale',
  'uOffset',
  'uRes',
  'uP',
  'uMode',
  'uAspect',
  'uSeed',
] as const;
type UniformName = (typeof UNIFORMS)[number];

export interface Look {
  x: number; // css px
  y: number;
}

export class Fx {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private u = {} as Record<UniformName, WebGLUniformLocation | null>;
  private texFrom: WebGLTexture | null = null;
  private texTo: WebGLTexture | null = null;
  private lastFrom: ImageBitmap | null = null;
  private lastTo: ImageBitmap | null = null;
  private lastKey = '';
  private shown = false;
  private dead = false;
  private w = 0;
  private h = 0;
  private dpr = 1;

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'fx';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.dead = true;
      this.hide();
    });
  }

  /** False when WebGL is unavailable; the walk then falls back to a cross-fade. */
  get ok(): boolean {
    return this.init();
  }

  private init(): boolean {
    if (this.gl) return true;
    if (this.dead) return false;
    try {
      const gl = this.canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('no webgl');
      const shader = (type: number, src: string) => {
        const s = gl.createShader(type) as WebGLShader;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
          throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
        return s;
      };
      const prog = gl.createProgram() as WebGLProgram;
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const n of UNIFORMS) this.u[n] = gl.getUniformLocation(prog, n);
      const texture = (unit: number) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      this.texFrom = texture(0);
      this.texTo = texture(1);
      gl.uniform1i(this.u.uFrom, 0);
      gl.uniform1i(this.u.uTo, 1);
      this.gl = gl;
      this.resize();
      return true;
    } catch (err) {
      this.dead = true;
      console.warn('Northfold: transitions fall back to a cross-fade', err);
      return false;
    }
  }

  resize(): void {
    // Per-pixel work, so cap the resolution a little lower than the film's.
    this.dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 1.5);
    this.w = Math.round(window.innerWidth * this.dpr);
    this.h = Math.round(window.innerHeight * this.dpr);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.gl?.viewport(0, 0, this.w, this.h);
    this.lastKey = '';
  }

  private upload(
    unit: number,
    tex: WebGLTexture | null,
    img: ImageBitmap,
    last: ImageBitmap | null,
  ): ImageBitmap {
    const gl = this.gl as WebGLRenderingContext;
    if (img === last) return img;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } catch {
      return last as ImageBitmap; // a frame closed by the store a moment ago: keep the last one
    }
    return img;
  }

  /** Scale and offset that cover-fit an image of size iw x ih (with `pad` headroom for looking around). */
  private cover(
    iw: number,
    ih: number,
    pad: number,
    look: Look,
  ): { sx: number; sy: number; ox: number; oy: number } {
    const s = Math.max(this.w / iw, this.h / ih) * pad;
    return {
      sx: this.w / (s * iw),
      sy: this.h / (s * ih),
      ox: (-look.x * this.dpr) / (s * iw),
      oy: (-look.y * this.dpr) / (s * ih),
    };
  }

  draw(
    mode: FxMode,
    from: ImageBitmap,
    to: ImageBitmap | null,
    p: number,
    look: Look,
    pad: number,
  ): void {
    if (!this.init()) return;
    const gl = this.gl as WebGLRenderingContext;
    this.lastFrom = this.upload(0, this.texFrom, from, this.lastFrom);
    const target = to ?? from;
    this.lastTo = this.upload(1, this.texTo, target, this.lastTo);
    const a = this.cover(from.width, from.height, pad, look);
    const b = this.cover(target.width, target.height, pad, look);
    const key = `${mode}|${p.toFixed(4)}|${a.ox.toFixed(4)}|${a.oy.toFixed(4)}|${this.w}`;
    if (key !== this.lastKey || !this.shown) {
      this.lastKey = key;
      gl.uniform2f(this.u.uFromScale, a.sx, a.sy);
      gl.uniform2f(this.u.uToScale, b.sx, b.sy);
      gl.uniform2f(this.u.uOffset, a.ox, a.oy);
      gl.uniform2f(this.u.uRes, this.w, this.h);
      gl.uniform1f(this.u.uP, p);
      gl.uniform1f(this.u.uMode, mode);
      gl.uniform1f(this.u.uAspect, this.w / this.h);
      gl.uniform1f(this.u.uSeed, Math.floor(performance.now() / 41.7) % 97);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // Fades in over the first 13% and out over the last 10%, onto the film beneath.
    const fade = (x: number, e0: number, e1: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    this.canvas.style.opacity = (fade(p, 0, 0.13) * (1 - fade(p, 0.9, 1))).toFixed(3);
    if (!this.shown) {
      this.shown = true;
      this.canvas.style.visibility = 'visible';
    }
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.canvas.style.visibility = 'hidden';
    this.lastKey = '';
  }
}
