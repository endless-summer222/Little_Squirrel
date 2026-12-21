/**
 * Perfect Pixel 的 TypeScript 移植（梯度投影版）。
 * 参考 https://github.com/theamusing/perfectPixel (MIT, Copyright (c) theAmusing)
 * 原实现使用 FFT + OpenCV kmeans；这里改为纯 TypeScript 的梯度投影 + 中心/中位数采样，
 * 以便在 Canvas 像素缓冲上运行，不引入 Python/OpenCV 依赖。
 */

export interface PerfectPixelOptions {
  /** center: 取格中心像素；median: 取格内中位数，抗噪更好 */
  sample?: 'center' | 'median';
  /** 输出宽高差 1 时补齐为正方形 */
  fixSquare?: boolean;
  /** 手动指定网格列/行数；不传则自动检测 */
  gridSize?: { w: number; h: number };
}

export interface PerfectPixelResult {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  gridW: number;
  gridH: number;
}

function toGray(data: Uint8ClampedArray, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const p = i * 4;
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return gray;
}

function gradients(gray: Float32Array, w: number, h: number) {
  const gx = new Float32Array(w);
  const gy = new Float32Array(h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      gx[x] += Math.abs(gray[i + 1] - gray[i - 1]);
    }
  }
  for (let x = 0; x < w; x += 1) {
    for (let y = 1; y < h - 1; y += 1) {
      const i = y * w + x;
      gy[y] += Math.abs(gray[i + w] - gray[i - w]);
    }
  }
  return { gx, gy };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function estimateCells(proj: Float32Array, total: number): number | null {
  let max = 0;
  for (const v of proj) if (v > max) max = v;
  if (max < 1e-6) return null;
  const thr = max * 0.2;
  const peaks: number[] = [];
  for (let i = 2; i < proj.length - 2; i += 1) {
    if (proj[i] < thr) continue;
    if (proj[i] >= proj[i - 1] && proj[i] >= proj[i + 1] && proj[i] >= proj[i - 2] && proj[i] >= proj[i + 2]) {
      if (!peaks.length || i - peaks[peaks.length - 1] >= 4) peaks.push(i);
    }
  }
  if (peaks.length < 4) return null;
  const intervals: number[] = [];
  for (let i = 1; i < peaks.length; i += 1) intervals.push(peaks[i] - peaks[i - 1]);
  const step = median(intervals);
  if (step < 2) return null;
  return Math.max(2, Math.min(1024, Math.round(total / step)));
}

function refineAxis(proj: Float32Array, total: number, cells: number): number[] {
  const cell = total / cells;
  const coords = [0];
  for (let i = 1; i < cells; i += 1) {
    const nominal = i * cell;
    const radius = Math.max(1, Math.round(cell * 0.3));
    // 每条边界至少比前一条大 1px，并给后面每个格子都预留至少 1px，
    // 否则手动把行列数调到接近像素数时会出现零宽格子（中位数采样变透明）。
    const prev = coords[coords.length - 1];
    const minPos = prev + 1;
    const maxPos = total - (cells - i);
    let best = Math.min(maxPos, Math.max(minPos, Math.round(nominal)));
    let bestScore = proj[best] ?? 0;
    const lo = Math.max(minPos, Math.round(nominal) - radius);
    const hi = Math.min(maxPos, Math.round(nominal) + radius);
    for (let p = lo; p <= hi; p += 1) {
      if (proj[p] > bestScore) {
        bestScore = proj[p];
        best = p;
      }
    }
    coords.push(best);
  }
  coords.push(total);
  return coords;
}

function sampleCell(
  data: Uint8ClampedArray,
  w: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  method: 'center' | 'median',
): [number, number, number, number] {
  if (x1 <= x0 || y1 <= y0) return [0, 0, 0, 0];
  if (method === 'center') {
    const x = Math.min(w - 1, Math.max(0, Math.floor((x0 + x1) / 2)));
    const y = Math.max(0, Math.floor((y0 + y1) / 2));
    const p = (y * w + x) * 4;
    return [data[p], data[p + 1], data[p + 2], data[p + 3]];
  }
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const as: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const p = (y * w + x) * 4;
      rs.push(data[p]);
      gs.push(data[p + 1]);
      bs.push(data[p + 2]);
      as.push(data[p + 3]);
    }
  }
  return [median(rs), median(gs), median(bs), median(as)];
}

export function perfectPixel(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  options: PerfectPixelOptions = {},
): PerfectPixelResult | null {
  if (w < 8 || h < 8) return null;
  const { gx, gy } = gradients(toGray(data, w, h), w, h);
  let cellsX = options.gridSize?.w ?? estimateCells(gx, w);
  let cellsY = options.gridSize?.h ?? estimateCells(gy, h);

  // 自动检测时用同一个像素单元尺寸反推列/行，保证输出宽高比与原图一致。
  if (!options.gridSize && cellsX && cellsY && cellsX >= 2 && cellsY >= 2) {
    const cellW = w / cellsX;
    const cellH = h / cellsY;
    const ratio = cellW / cellH;
    const cell = ratio >= 0.67 && ratio <= 1.5 ? (cellW + cellH) / 2 : Math.min(cellW, cellH);
    cellsX = Math.max(2, Math.round(w / cell));
    cellsY = Math.max(2, Math.round(h / cell));
  }

  if (!cellsX || !cellsY || cellsX < 2 || cellsY < 2 || cellsX > w || cellsY > h) return null;

  let xs = refineAxis(gx, w, cellsX);
  let ys = refineAxis(gy, h, cellsY);
  let outW = xs.length - 1;
  let outH = ys.length - 1;

  const method = options.sample ?? 'center';
  let pixels = new Uint8ClampedArray(outW * outH * 4);
  for (let j = 0; j < outH; j += 1) {
    for (let i = 0; i < outW; i += 1) {
      const [r, g, b, a] = sampleCell(data, w, xs[i], xs[i + 1], ys[j], ys[j + 1], method);
      const p = (j * outW + i) * 4;
      pixels[p] = r;
      pixels[p + 1] = g;
      pixels[p + 2] = b;
      pixels[p + 3] = a;
    }
  }

  if (options.fixSquare === true && Math.abs(outW - outH) === 1) {
    if (outW > outH) {
      if (outW % 2 === 1) {
        const next = new Uint8ClampedArray((outW - 1) * outH * 4);
        for (let y = 0; y < outH; y += 1) {
          next.set(pixels.subarray(y * outW * 4, (y * outW + outW - 1) * 4), y * (outW - 1) * 4);
        }
        pixels = next;
        outW -= 1;
      } else {
        const next = new Uint8ClampedArray(outW * (outH + 1) * 4);
        next.set(pixels.subarray(0, outW * 4), 0);
        next.set(pixels, outW * 4);
        pixels = next;
        outH += 1;
      }
    } else if (outH % 2 === 1) {
      const next = new Uint8ClampedArray(outW * (outH - 1) * 4);
      next.set(pixels.subarray(0, outW * (outH - 1) * 4));
      pixels = next;
      outH -= 1;
    } else {
      const next = new Uint8ClampedArray((outW + 1) * outH * 4);
      for (let y = 0; y < outH; y += 1) {
        const src = pixels.subarray(y * outW * 4, (y + 1) * outW * 4);
        next.set(src.subarray(0, 4), y * (outW + 1) * 4);
        next.set(src, y * (outW + 1) * 4 + 4);
      }
      pixels = next;
      outW += 1;
    }
  }

  return { width: outW, height: outH, pixels, gridW: cellsX, gridH: cellsY };
}
