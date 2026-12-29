import { CANVAS, clampCanvasSize } from './limits';

/**
 * 裁剪框：画布坐标系下的整数矩形。
 * x / y 可以为负或超出画布——框比画布大时就是扩边，新区域留透明。
 */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 八个拖动手柄：四角 + 四边 */
export type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** 3×3 锚点：内容落在新画布的哪个角/边 */
export type CropAnchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';

export const CROP_ANCHORS: CropAnchor[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];

const MAX = CANVAS.max;

const clampInt = (value: number, min: number, max: number) =>
  // 末尾的 + 0 把 -0 规整成 0，避免比较与显示时出现负零
  Math.min(max, Math.max(min, Math.round(value))) + 0;

/** 整幅画布：打开面板时的默认框 */
export function fullCrop(width: number, height: number): CropRect {
  return { x: 0, y: 0, w: width, h: height };
}

/** 宽高钳制到 1~1024；非数字回退到 fallback */
export function clampCropSize(value: number, fallback: number = CANVAS.min): number {
  return clampCanvasSize(value, fallback);
}

/** 锚点在某一轴上的比例：左/上 0，中 0.5，右/下 1 */
function anchorFraction(anchor: CropAnchor, axis: 'x' | 'y'): number {
  const code = axis === 'x' ? anchor[1] : anchor[0];
  return code === 'c' || code === 'm' ? 0.5 : code === 'r' || code === 'b' ? 1 : 0;
}

/** 保持宽高不变，按锚点把框摆到内容对应的位置 */
export function anchorCrop(rect: CropRect, anchor: CropAnchor, canvasWidth: number, canvasHeight: number): CropRect {
  return {
    x: 0 - Math.round((rect.w - canvasWidth) * anchorFraction(anchor, 'x')),
    y: 0 - Math.round((rect.h - canvasHeight) * anchorFraction(anchor, 'y')),
    w: rect.w,
    h: rect.h,
  };
}

/**
 * 整体拖动。框不比画布大时不能拖出画布；框比画布大时必须一直盖住整幅画布。
 */
export function moveCrop(rect: CropRect, dx: number, dy: number, canvasWidth: number, canvasHeight: number): CropRect {
  const slackX = canvasWidth - rect.w;
  const slackY = canvasHeight - rect.h;
  return {
    x: clampInt(rect.x + dx, Math.min(0, slackX), Math.max(0, slackX)),
    y: clampInt(rect.y + dy, Math.min(0, slackY), Math.max(0, slackY)),
    w: rect.w,
    h: rect.h,
  };
}

/**
 * 拖动手柄缩放。dx / dy 是画布像素位移；被拖的边跟着指针走，对边不动。
 * lock 打开时保持当前宽高比；框至少与画布重叠 1 像素，宽高限制在 1~1024。
 */
export function resizeCrop(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  opts: { canvasWidth: number; canvasHeight: number; lock: boolean },
): CropRect {
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');

  let left = Math.round(rect.x + (west ? dx : 0));
  let right = Math.round(rect.x + rect.w + (east ? dx : 0));
  let top = Math.round(rect.y + (north ? dy : 0));
  let bottom = Math.round(rect.y + rect.h + (south ? dy : 0));

  if (opts.lock && rect.w > 0 && rect.h > 0) {
    const ratio = rect.w / rect.h;
    if (west || east) {
      const w = Math.max(1, right - left);
      const h = Math.max(1, Math.round(w / ratio));
      if (north && !south) top = bottom - h;
      else if (south && !north) bottom = top + h;
      else {
        const mid = Math.round((top + bottom) / 2);
        top = mid - Math.floor(h / 2);
        bottom = top + h;
      }
    } else {
      const h = Math.max(1, bottom - top);
      const w = Math.max(1, Math.round(h * ratio));
      const mid = Math.round((left + right) / 2);
      left = mid - Math.floor(w / 2);
      right = left + w;
    }
  }

  // 宽高限制在被拖的边上：超限时对边不动
  if (right - left > MAX) {
    if (west) left = right - MAX;
    else right = left + MAX;
  }
  if (right - left < 1) {
    if (west) left = right - 1;
    else right = left + 1;
  }
  if (bottom - top > MAX) {
    if (north) top = bottom - MAX;
    else bottom = top + MAX;
  }
  if (bottom - top < 1) {
    if (north) top = bottom - 1;
    else bottom = top + 1;
  }

  // 框不能完全离开画布：至少重叠 1 像素，否则会把内容整幅裁掉
  if (right < 1) {
    left += 1 - right;
    right = 1;
  }
  if (left > opts.canvasWidth - 1) {
    right -= left - (opts.canvasWidth - 1);
    left = opts.canvasWidth - 1;
  }
  if (bottom < 1) {
    top += 1 - bottom;
    bottom = 1;
  }
  if (top > opts.canvasHeight - 1) {
    bottom -= top - (opts.canvasHeight - 1);
    top = opts.canvasHeight - 1;
  }

  return { x: left + 0, y: top + 0, w: right - left, h: bottom - top };
}

/**
 * 面板里输入宽高。给了锚点就按锚点摆位；没给（框被拖过）时保持左上角不动。
 */
export function cropWithSize(
  rect: CropRect,
  width: number,
  height: number,
  anchor: CropAnchor | null,
  canvasWidth: number,
  canvasHeight: number,
): CropRect {
  const next: CropRect = {
    x: rect.x,
    y: rect.y,
    w: clampCropSize(width, rect.w),
    h: clampCropSize(height, rect.h),
  };
  return anchor ? anchorCrop(next, anchor, canvasWidth, canvasHeight) : next;
}

/**
 * 按裁剪框拷出一块新缓冲：框内像素按偏移保留，框外（扩边区域）填 fill。
 * 像素层填透明、蒙版填全显，与新建蒙版时一致。
 */
export function cropBuffer(
  src: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  rect: CropRect,
  fill: [number, number, number, number],
): Uint8ClampedArray {
  const { x: offsetX, y: offsetY, w, h } = rect;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const sy = y + offsetY;
    for (let x = 0; x < w; x += 1) {
      const sx = x + offsetX;
      const di = (y * w + x) * 4;
      if (sx < 0 || sy < 0 || sx >= srcWidth || sy >= srcHeight) {
        buf[di] = fill[0];
        buf[di + 1] = fill[1];
        buf[di + 2] = fill[2];
        buf[di + 3] = fill[3];
        continue;
      }
      const si = (sy * srcWidth + sx) * 4;
      buf[di] = src[si];
      buf[di + 1] = src[si + 1];
      buf[di + 2] = src[si + 2];
      buf[di + 3] = src[si + 3];
    }
  }
  return buf;
}
