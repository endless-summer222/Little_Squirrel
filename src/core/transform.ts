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

export interface WarpResult {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

export function warpContent(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  corners: [Pt, Pt, Pt, Pt],
  bend = 0,
): WarpResult {
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.floor(Math.min(...xs));
  const maxX = Math.ceil(Math.max(...xs));
  const minY = Math.floor(Math.min(...ys));
  const maxY = Math.ceil(Math.max(...ys));
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const out = new Uint8ClampedArray(w * h * 4);

  const s0 = { x: 0, y: 0 };
  const s1 = { x: sw, y: 0 };
  const s2 = { x: sw, y: sh };
  const s3 = { x: 0, y: sh };
  const [d0, d1, d2, d3] = corners;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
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
      const sx = Math.round(uu + (bend ? Math.sin((vv / sh) * Math.PI) * bend : 0));
      const sy = Math.round(vv + (bend ? Math.sin((uu / sw) * Math.PI) * bend : 0));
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
