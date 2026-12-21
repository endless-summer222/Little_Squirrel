import { converter } from 'culori';

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface WrapOpts {
  wrapX?: boolean;
  wrapY?: boolean;
}

function wrapCoord(v: number, n: number): number {
  const r = v % n;
  return r < 0 ? r + n : r;
}

export function parseHex(hex: string): RGBA {
  const h = hex.replace('#', '').trim();
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = Number.parseInt(full.slice(0, 6) || '000000', 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 255 };
}

export function toHex(c: RGBA): string {
  const p = (v: number) => v.toString(16).padStart(2, '0');
  return `#${p(c.r)}${p(c.g)}${p(c.b)}`.toUpperCase();
}

export function setPixel(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  c: RGBA,
): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  buf[i] = c.r;
  buf[i + 1] = c.g;
  buf[i + 2] = c.b;
  buf[i + 3] = c.a;
}

export function getPixel(
  buf: Uint8ClampedArray,
  w: number,
  _h: number,
  x: number,
  y: number,
): RGBA {
  const i = (y * w + x) * 4;
  return { r: buf[i], g: buf[i + 1], b: buf[i + 2], a: buf[i + 3] };
}

/** 方形笔刷落点 */
function stamp(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  size: number,
  c: RGBA,
  mask?: Uint8Array | null,
  alphaLock = false,
  wrap?: WrapOpts,
): void {
  const half = Math.floor(size / 2);
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      let px = x + dx - half;
      let py = y + dy - half;
      if (wrap?.wrapX) px = wrapCoord(px, w);
      else if (px < 0 || px >= w) continue;
      if (wrap?.wrapY) py = wrapCoord(py, h);
      else if (py < 0 || py >= h) continue;
      const mi = py * w + px;
      if (mask && !mask[mi]) continue;
      if (alphaLock) {
        // 透明锁：只允许给已有像素改色，保留原 alpha；透明像素与透明画笔（橡皮）都跳过
        const existingAlpha = buf[mi * 4 + 3];
        if (existingAlpha === 0 || c.a === 0) continue;
        setPixel(buf, w, h, px, py, { r: c.r, g: c.g, b: c.b, a: existingAlpha });
        continue;
      }
      if (mask && mask[mi] < 255) {
        setPixel(buf, w, h, px, py, { ...c, a: Math.round((c.a * mask[mi]) / 255) });
      } else {
        setPixel(buf, w, h, px, py, c);
      }
    }
  }
}

/** Bresenham 连线，避免快速滑动断笔 */
export function strokeLine(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  c: RGBA,
  mask?: Uint8Array | null,
  skipStart = false,
  alphaLock = false,
  wrap?: WrapOpts,
): void {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  let first = true;
  for (;;) {
    if (!(first && skipStart && !(x === x1 && y === y1))) {
      stamp(buf, w, h, x, y, size, c, mask, alphaLock, wrap);
    }
    first = false;
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

export function cloneBuffer(buf: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(buf);
}

/**
 * 生成一张 32×32 的“皮肤/UV”示例贴图：
 * 左右两块浅薄荷色色块 + 中间透明竖条 + 底部深色块，接近界面参考图的观感。
 */

const toHslA = converter('hsl');
const toHsvA = converter('hsv');
const toRgbA = converter('rgb');

/** 明度用 HSL l，饱和度用 HSV s（加性），避免灰色被染色、也避免乘性调整太弱 */
export function adjustPixel(c: RGBA, dL: number, dS: number): RGBA {
  const base = toHslA({ mode: 'rgb', r: c.r / 255, g: c.g / 255, b: c.b / 255 });
  if (!base) return c;
  const l = Math.min(1, Math.max(0, (base.l ?? 0) + dL / 100));
  const step1 = toRgbA({ mode: 'hsl', h: base.h ?? 0, s: base.s ?? 0, l });
  if (!step1) return c;
  const hsv = toHsvA({ mode: 'rgb', r: step1.r ?? 0, g: step1.g ?? 0, b: step1.b ?? 0 });
  let sat = hsv?.s ?? 0;
  if (sat > 0.001 && dS !== 0) sat = Math.min(1, Math.max(0, sat + dS / 100));
  const out = toRgbA({ mode: 'hsv', h: hsv?.h ?? 0, s: sat, v: hsv?.v ?? 0 });
  if (!out) return c;
  return {
    r: Math.round((out.r ?? 0) * 255),
    g: Math.round((out.g ?? 0) * 255),
    b: Math.round((out.b ?? 0) * 255),
    a: c.a,
  };
}
