/** 选区内容的四角自由变换（分片仿射，支持缩放/旋转/扭曲） */

export interface Pt {
  x: number;
  y: number;
}

function barycentric(p: Pt, a: Pt, b: Pt, c: Pt): [number, number, number] | null {
  const v0 = { x: b.x - a.x, y: b.y - a.y };
  const v1 = { x: c.x - a.x, y: c.y - a.y };
  const v2 = { x: p.x - a.x, y: p.y - a.y };
  const den = v0.x * v1.y - v1.x * v0.y;
  if (Math.abs(den) < 1e-8) return null;
  const v = (v2.x * v1.y - v1.x * v2.y) / den;
  const w = (v0.x * v2.y - v2.x * v0.y) / den;
  const u = 1 - v - w;
  if (u < -1e-6 || v < -1e-6 || w < -1e-6) return null;
  return [u, v, w];
}

/** 把连续画布坐标吸附到最近的像素边界 */
function snapToPixel(v: number): number {
  return Math.round(v);
}

/**
 * 把四个角点全部吸附到整像素网格。
 * 位置、尺寸、边缘都落在像素边界上，变换结果才能和图层像素一一对应。
 */
export function snapCorners(corners: [Pt, Pt, Pt, Pt]): [Pt, Pt, Pt, Pt] {
  return [
    { x: snapToPixel(corners[0].x), y: snapToPixel(corners[0].y) },
    { x: snapToPixel(corners[1].x), y: snapToPixel(corners[1].y) },
    { x: snapToPixel(corners[2].x), y: snapToPixel(corners[2].y) },
    { x: snapToPixel(corners[3].x), y: snapToPixel(corners[3].y) },
  ];
}

export interface WarpResult {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

/**
 * 按四个角点把 src 重采样到目标四边形。
 *
 * 角点必须已经过 snapCorners：目标包围盒取整后与像素网格严格对齐，
 * 目标像素中心反查源坐标后用 floor 取「包含该点的源像素」，因此
 *  - 恒等变换逐像素还原，不产生半像素偏移；
 *  - 右/下边缘不会被舍入吃掉（旧实现用 Math.round，会丢掉最后一行/列，拖动时边缘来回跳）；
 *  - 整数倍缩放得到干净的整块复制，不出现半像素混色。
 */
export function warpContent(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  corners: [Pt, Pt, Pt, Pt],
  bend = 0,
): WarpResult {
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = snapToPixel(Math.min(...xs));
  const maxX = snapToPixel(Math.max(...xs));
  const minY = snapToPixel(Math.min(...ys));
  const maxY = snapToPixel(Math.max(...ys));
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const out = new Uint8ClampedArray(w * h * 4);
  if (sw <= 0 || sh <= 0) {
    return { pixels: out, width: w, height: h, originX: minX, originY: minY };
  }

  const s0 = { x: 0, y: 0 };
  const s1 = { x: sw, y: 0 };
  const s2 = { x: sw, y: sh };
  const s3 = { x: 0, y: sh };
  const [d0, d1, d2, d3] = corners;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      // 目标像素中心
      const p = { x: minX + x + 0.5, y: minY + y + 0.5 };
      let tri = barycentric(p, d0, d1, d2);
      let sa = s0;
      let sb = s1;
      let sc = s2;
      if (!tri) {
        tri = barycentric(p, d0, d2, d3);
        sa = s0;
        sb = s2;
        sc = s3;
      }
      if (!tri) continue;
      const [u, v, wgt] = tri;
      const uu = u * sa.x + v * sb.x + wgt * sc.x;
      const vv = u * sa.y + v * sb.y + wgt * sc.y;
      const sx = Math.floor(uu + (bend ? Math.sin((vv / sh) * Math.PI) * bend : 0));
      const sy = Math.floor(vv + (bend ? Math.sin((uu / sw) * Math.PI) * bend : 0));
      if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) continue;
      const si = (sy * sw + sx) * 4;
      if (src[si + 3] === 0) continue;
      const di = (y * w + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }

  return { pixels: out, width: w, height: h, originX: minX, originY: minY };
}
