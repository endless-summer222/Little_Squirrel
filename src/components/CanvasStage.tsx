import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  adjustPixel,
  getPixel,
  parseHex,
  setPixel,
  strokeLine,
  toHex,
  type RGBA,
} from '../core/pixels';
import type { Rect } from '../core/layers';
import type { CropRect } from '../core/crop';
import { CropOverlay } from './CropOverlay';
import { boundsOf, magicWand, pointInSelection, weightMask, type Selection } from '../core/selection';
import { clampZoom } from '../core/limits';
import { clampRefScale } from '../core/reference';

export type SelectShape =
  | { kind: 'rect'; rect: Rect }
  | { kind: 'ellipse'; rect: Rect }
  | { kind: 'lasso'; points: { x: number; y: number }[] }
  | { kind: 'wand'; x: number; y: number };

export type SelectTool = 'rect' | 'ellipse' | 'lasso' | 'polygon' | 'wand' | 'move';

export type ToolId = 'pencil' | 'eraser' | 'bucket' | 'dropper' | 'shade' | 'select';

interface Props {
  width: number;
  height: number;
  source: HTMLCanvasElement;
  version: number;
  activePixels: Uint8ClampedArray | null;
  tool: ToolId;
  color: string;
  alpha: number;
  brush: number;
  zoom: number;
  pan: { x: number; y: number };
  shadeL: number;
  shadeS: number;
  onZoom: (z: number) => void;
  onPan: (p: { x: number; y: number }) => void;
  /** 返回 false 表示当前图层不能画（锁定或不可见），此时不落笔 */
  onBeginStroke: () => boolean;
  onDirty: (rect: Rect) => void;
  onPick: (hex: string, alpha: number) => void;
  onViewport?: (w: number, h: number) => void;
  gridColor: string;
  gridOn: boolean;
  gridStep: number;
  pixelPerfect: boolean;
  alphaLock: boolean;
  dropSize: number;
  polyUndoToken: number;
  polyCloseToken: number;
  transformCorners: { x: number; y: number }[] | null;
  onTransformCorner: (index: number, x: number, y: number) => void;
  onTransformMove: (dx: number, dy: number) => void;
  gestureUndo: boolean;
  gestureRedo: boolean;
  gestureDoubleTap: boolean;
  hand: boolean;
  selection: Selection | null;
  selPath: Path2D | null;
  selTool: SelectTool;
  selOffset: { x: number; y: number };
  bucketTolerance: number;
  contiguous: boolean;
  bucketAll: boolean;
  /** 沿 X / Y 轴平铺：绘制跨边界环绕，画布重复显示 */
  tileX: boolean;
  tileY: boolean;
  /** 洋葱皮残影，只用于显示，不参与导出 */
  onionLayers: { canvas: HTMLCanvasElement; alpha: number }[];
  /**
   * 独立参考图：画在绘制板之外，不进入画布像素与导出。
   * 未固定时单指拖动/拖角缩放参考图（期间不落笔）；固定后不接收手势。
   */
  reference?: {
    image: HTMLImageElement;
    x: number;
    y: number;
    scale: number;
    opacity: number;
    visible: boolean;
    locked: boolean;
    z: 'below' | 'above';
    onChange: (t: { x: number; y: number; scale: number }) => void;
    onCommit?: (t: { x: number; y: number; scale: number }) => void;
  } | null;
  /** 播放序列帧时暂停画布编辑 */
  playing: boolean;
  /** 画布调整中的裁剪框；非空时单指不落笔，只保留平移与双指缩放 */
  crop?: { rect: CropRect; lock: boolean; onChange: (rect: CropRect) => void } | null;
  onSelectShape: (shape: SelectShape) => void;
  onMoveStart: (x: number, y: number) => void;
  onMoveDelta: (dx: number, dy: number) => void;
  onMoveEnd: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDoubleTap: () => void;
  onLongPressPick: (x: number, y: number) => void;
  onStrokeEnd: () => void;
}

let checkerPattern: CanvasPattern | null = null;
function getChecker(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (checkerPattern) return checkerPattern;
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#232326';
  tctx.fillRect(0, 0, 16, 16);
  tctx.fillStyle = '#2b2b30';
  tctx.fillRect(0, 0, 8, 8);
  tctx.fillRect(8, 8, 8, 8);
  checkerPattern = ctx.createPattern(tile, 'repeat');
  return checkerPattern;
}

export function CanvasStage({
  width,
  height,
  source,
  version,
  activePixels,
  tool,
  color,
  alpha,
  brush,
  zoom,
  pan,
  shadeL,
  shadeS,
  onZoom,
  onPan,
  onBeginStroke,
  onDirty,
  onPick,
  onViewport,
  gridColor,
  gridOn,
  gridStep,
  pixelPerfect,
  alphaLock,
  dropSize,
  polyUndoToken,
  polyCloseToken,
  transformCorners,
  onTransformCorner,
  onTransformMove,
  gestureUndo,
  gestureRedo,
  gestureDoubleTap,
  hand,
  selection,
  selPath,
  selTool,
  selOffset,
  bucketTolerance,
  contiguous,
  bucketAll,
  tileX,
  tileY,
  onionLayers,
  reference,
  playing,
  crop,
  onSelectShape,
  onMoveStart,
  onMoveDelta,
  onMoveEnd,
  onUndo,
  onRedo,
  onDoubleTap,
  onLongPressPick,
  onStrokeEnd,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [ants, setAnts] = useState(0);
  const [loupe, setLoupe] = useState<{ x: number; y: number } | null>(null);
  const loupeRef = useRef<HTMLCanvasElement | null>(null);
  const [shape, setShape] = useState<{ start: { x: number; y: number }; cur: { x: number; y: number }; points: { x: number; y: number }[] } | null>(null);
  const moving = useRef<{ x: number; y: number } | null>(null);
  const shadeLast = useRef<{ x: number; y: number } | null>(null);
  const tfDrag = useRef<{ kind: 'corner' | 'move'; index: number; lastX: number; lastY: number } | null>(null);
  const gesture = useRef({
    max: 0,
    moved: false,
    longFired: false,
    longTimer: 0,
    downAt: 0,
    startX: 0,
    startY: 0,
    lastTap: 0,
    lastX: 0,
    lastY: 0,
  });
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const visited = useRef<Uint8Array | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{
    dist: number;
    zoom: number;
    cx: number;
    cy: number;
    px: number;
    py: number;
  } | null>(null);
  const refDrag = useRef<
    | {
        kind: 'move';
        startX: number;
        startY: number;
        x0: number;
        y0: number;
        last: { x: number; y: number; scale: number };
      }
    | {
        kind: 'scale';
        corner: number;
        ax: number;
        ay: number;
        dx0: number;
        dy0: number;
        len2: number;
        s0: number;
        last: { x: number; y: number; scale: number };
      }
    | null
  >(null);

  const refEditable =
    !!reference &&
    reference.visible &&
    !reference.locked &&
    !crop &&
    !playing &&
    !(transformCorners && transformCorners.length === 4);

  const refImageSize = (img: HTMLImageElement) => {
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    return { w, h };
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setViewport({ w: r.width, h: r.height });
      onViewport?.(r.width, r.height);
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setViewport({ w: r.width, h: r.height });
    onViewport?.(r.width, r.height);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const vw = viewport.w;
    const vh = viewport.h;
    if (!cv || vw <= 0 || vh <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(vw * dpr);
    const ph = Math.round(vh * dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const iw = width * zoom;
    const ih = height * zoom;

    // 图片区域的透明棋盘格（屏幕空间）；平铺预览时铺满对应方向
    const bgX0 = tileX ? 0 : Math.max(0, pan.x);
    const bgX1 = tileX ? vw : Math.min(vw, pan.x + iw);
    const bgY0 = tileY ? 0 : Math.max(0, pan.y);
    const bgY1 = tileY ? vh : Math.min(vh, pan.y + ih);
    if (bgX1 > bgX0 && bgY1 > bgY0) {
      const checker = getChecker(ctx);
      if (checker) {
        ctx.fillStyle = checker;
        ctx.fillRect(bgX0, bgY0, bgX1 - bgX0, bgY1 - bgY0);
      }
    }

    // 参考图是独立对象：不画进 source（画布像素），只在视口里按自己的位置/缩放叠加
    const ref = reference && reference.visible ? reference : null;
    const refSize = ref ? refImageSize(ref.image) : { w: 0, h: 0 };
    const refReady = !!ref && refSize.w > 0 && refSize.h > 0;
    const refX = ref ? pan.x + ref.x * zoom : 0;
    const refY = ref ? pan.y + ref.y * zoom : 0;
    const refW = refReady && ref ? refSize.w * ref.scale * zoom : 0;
    const refH = refReady && ref ? refSize.h * ref.scale * zoom : 0;
    const paintReference = () => {
      if (!refReady || !ref) return;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = ref.opacity;
      ctx.drawImage(ref.image, refX, refY, refW, refH);
      ctx.restore();
    };
    if (refReady && ref && ref.z === 'below') paintReference();

    // 纹理：平铺时用 pattern 沿开启的轴重复，未平铺时只画主画布可见区域
    ctx.imageSmoothingEnabled = false;
    if (tileX || tileY) {
      const mode = tileX && tileY ? 'repeat' : tileX ? 'repeat-x' : 'repeat-y';
      const pat = ctx.createPattern(source, mode);
      if (pat) {
        ctx.save();
        ctx.translate(pan.x, pan.y);
        ctx.scale(zoom, zoom);
        ctx.fillStyle = pat;
        const vx = Math.floor(-pan.x / zoom) - 1;
        const vy = Math.floor(-pan.y / zoom) - 1;
        ctx.fillRect(vx, vy, Math.ceil(vw / zoom) + 2, Math.ceil(vh / zoom) + 2);
        ctx.restore();
      }
    } else {
      const sx = Math.max(0, -pan.x / zoom);
      const sy = Math.max(0, -pan.y / zoom);
      const sw = Math.min(width - sx, vw / zoom);
      const sh = Math.min(height - sy, vh / zoom);
      if (sw > 0 && sh > 0) {
        ctx.drawImage(
          source,
          sx,
          sy,
          sw,
          sh,
          pan.x + sx * zoom,
          pan.y + sy * zoom,
          sw * zoom,
          sh * zoom,
        );
      }
    }

    // 洋葱皮：半透明彩色残影，只做对位参考
    if (onionLayers.length > 0) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (const ghost of onionLayers) {
        ctx.globalAlpha = ghost.alpha;
        ctx.drawImage(ghost.canvas, pan.x, pan.y, iw, ih);
      }
      ctx.restore();
    }

    if (refReady && ref && ref.z === 'above') paintReference();

    // 边框
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pan.x - 0.5, pan.y - 0.5, iw + 1, ih + 1);

    // 选区预览
    if (shape) {
      ctx.save();
      ctx.beginPath();
      if (selTool === 'rect') {
        const x = Math.min(shape.start.x, shape.cur.x) * zoom + pan.x;
        const y = Math.min(shape.start.y, shape.cur.y) * zoom + pan.y;
        const rw = (Math.abs(shape.cur.x - shape.start.x) + 1) * zoom;
        const rh = (Math.abs(shape.cur.y - shape.start.y) + 1) * zoom;
        ctx.rect(x, y, rw, rh);
      } else if (selTool === 'ellipse') {
        const x = Math.min(shape.start.x, shape.cur.x) * zoom + pan.x;
        const y = Math.min(shape.start.y, shape.cur.y) * zoom + pan.y;
        const rw = (Math.abs(shape.cur.x - shape.start.x) + 1) * zoom;
        const rh = (Math.abs(shape.cur.y - shape.start.y) + 1) * zoom;
        ctx.ellipse(x + rw / 2, y + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      } else {
        shape.points.forEach((pt, i) => {
          const px = pt.x * zoom + pan.x;
          const py = pt.y * zoom + pan.y;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        if (selTool === 'polygon') {
          ctx.lineTo(shape.cur.x * zoom + pan.x, shape.cur.y * zoom + pan.y);
        }
      }
      ctx.fillStyle = 'rgba(157,255,235,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // 蚂蚁线
    if (selPath) {
      ctx.save();
      ctx.translate(pan.x, pan.y);
      ctx.scale(zoom, zoom);
      ctx.translate(selOffset.x, selOffset.y);
      ctx.lineWidth = 1 / zoom;
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineDashOffset = -ants / zoom;
      ctx.stroke(selPath);
      ctx.strokeStyle = '#000000';
      ctx.lineDashOffset = (-ants + 4) / zoom;
      ctx.stroke(selPath);
      ctx.restore();
    }

    if (transformCorners && transformCorners.length === 4) {
      ctx.save();
      ctx.beginPath();
      transformCorners.forEach((p, i) => {
        const sx = pan.x + p.x * zoom;
        const sy = pan.y + p.y * zoom;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.strokeStyle = '#9DFFEB';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      transformCorners.forEach((p) => {
        const sx = pan.x + p.x * zoom;
        const sy = pan.y + p.y * zoom;
        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#9DFFEB';
        ctx.fill();
        ctx.strokeStyle = '#08211c';
        ctx.lineWidth = 2;
        ctx.stroke();
      });
      ctx.restore();
    }

    // 网格（只画可见范围）
    if ((zoom >= 8 || gridOn) && iw <= 200000 && ih <= 200000) {
      const step = gridOn ? Math.max(1, gridStep) : 1;
      const x0 = Math.max(0, Math.floor(-pan.x / zoom / step) * step);
      const x1 = Math.min(width, Math.ceil((vw - pan.x) / zoom));
      const y0 = Math.max(0, Math.floor(-pan.y / zoom / step) * step);
      const y1 = Math.min(height, Math.ceil((vh - pan.y) / zoom));
      ctx.fillStyle = gridColor;
      ctx.globalAlpha = gridOn ? 0.55 : 0.2;
      const lw = gridOn ? 1.5 : 1;
      for (let x = x0; x <= x1; x += step) {
        const px = Math.round(pan.x + x * zoom);
        ctx.fillRect(px, Math.max(0, pan.y), lw, Math.min(vh, ih));
      }
      for (let y = y0; y <= y1; y += step) {
        const py = Math.round(pan.y + y * zoom);
        ctx.fillRect(Math.max(0, pan.x), py, Math.min(vw, iw), lw);
      }
      ctx.globalAlpha = 1;
    }

    // 未固定的参考图：显示选框与四角缩放手柄（不改画布像素）
    if (refReady && ref && !ref.locked && !crop && !transformCorners && !playing) {
      ctx.save();
      ctx.strokeStyle = '#9DFFEB';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(refX, refY, refW, refH);
      ctx.setLineDash([]);
      const handles = [
        [refX, refY],
        [refX + refW, refY],
        [refX + refW, refY + refH],
        [refX, refY + refH],
      ];
      for (const [hx, hy] of handles) {
        ctx.beginPath();
        ctx.arc(hx, hy, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#9DFFEB';
        ctx.fill();
        ctx.strokeStyle = '#08211c';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [source, width, height, zoom, pan, viewport, selection, selPath, selTool, selOffset, shape, ants, gridColor, gridOn, gridStep, transformCorners, tileX, tileY, onionLayers, reference, crop, playing]);

  useEffect(() => {
    draw();
  }, [draw, version]);

  useEffect(() => {
    if (!selPath) return;
    const timer = window.setInterval(() => setAnts((a) => a + 2), 120);
    return () => window.clearInterval(timer);
  }, [selPath]);

  useEffect(() => {
    if (polyUndoToken === 0) return;
    setShape((prev) =>
      prev && prev.points.length > 1
        ? { ...prev, points: prev.points.slice(0, -1), cur: prev.points[prev.points.length - 2] }
        : null,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyUndoToken]);

  useEffect(() => {
    if (polyCloseToken === 0) return;
    if (shape && shape.points.length >= 3) {
      onSelectShape({ kind: 'lasso', points: shape.points });
      setShape(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyCloseToken]);

  const toTexel = (clientX: number, clientY: number) => {
    const el = wrapRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return {
      x: Math.floor((clientX - r.left - pan.x) / zoom),
      y: Math.floor((clientY - r.top - pan.y) / zoom),
    };
  };

  /** 该轴未开启平铺时，指针必须落在主画布内；开启后允许落在重复预览上 */
  const pointerAllowed = (x: number, y: number) =>
    (tileX || (x >= 0 && x < width)) && (tileY || (y >= 0 && y < height));

  /** 把落入重复预览的坐标折回主画布 */
  const wrapTexel = (x: number, y: number) => ({
    x: tileX ? ((x % width) + width) % width : x,
    y: tileY ? ((y % height) + height) % height : y,
  });

  const markDirty = (x: number, y: number, w: number, h: number) => {
    let x0 = Math.max(0, x);
    let x1 = Math.min(width, x + w);
    let y0 = Math.max(0, y);
    let y1 = Math.min(height, y + h);
    // 跨边界的笔画会环绕到对侧，整条轴都要重新合成
    if (tileX && (x < 0 || x + w > width)) {
      x0 = 0;
      x1 = width;
    }
    if (tileY && (y < 0 || y + h > height)) {
      y0 = 0;
      y1 = height;
    }
    onDirty({ x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) });
  };

  /**
   * 笔刷用的权重掩码：选区掩码是 0/1 二值，而 strokeLine 按 0~255 权重缩放 alpha，
   * 直接传二值掩码会把选区内的笔画写成 alpha=1（几乎看不见）。这里统一换算成 0/255。
   */
  const brushMask = useMemo(() => (selection ? weightMask(selection.mask) : null), [selection]);

  const paintAt = (x: number, y: number) => {
    if (!activePixels) return;
    const rgba: RGBA =
      tool === 'eraser' ? { r: 0, g: 0, b: 0, a: 0 } : { ...parseHex(color), a: alpha };
    const from = last.current ?? { x, y };
    strokeLine(
      activePixels,
      width,
      height,
      from.x,
      from.y,
      x,
      y,
      brush,
      rgba,
      brushMask,
      pixelPerfect && brush === 1,
      alphaLock,
      { wrapX: tileX, wrapY: tileY },
    );
    const half = Math.floor(brush / 2);
    markDirty(
      Math.min(from.x, x) - half,
      Math.min(from.y, y) - half,
      Math.abs(x - from.x) + brush,
      Math.abs(y - from.y) + brush,
    );
    last.current = { x, y };
    draw();
  };

  const shadeAt = (x: number, y: number) => {
    if (!activePixels) return;
    if (!visited.current) visited.current = new Uint8Array(width * height);
    const seen = visited.current;
    const half = Math.floor(brush / 2);
    for (let dy = 0; dy < brush; dy += 1) {
      for (let dx = 0; dx < brush; dx += 1) {
        let px = x + dx - half;
        let py = y + dy - half;
        if (tileX) px = ((px % width) + width) % width;
        else if (px < 0 || px >= width) continue;
        if (tileY) py = ((py % height) + height) % height;
        else if (py < 0 || py >= height) continue;
        const idx = py * width + px;
        if (seen[idx]) continue;
        seen[idx] = 1;
        if (selection && !selection.mask[idx]) continue;
        if (alphaLock && activePixels[idx * 4 + 3] === 0) continue;
        const src = getPixel(activePixels, width, height, px, py);
        if (src.a === 0) continue;
        setPixel(activePixels, width, height, px, py, adjustPixel(src, shadeL, shadeS));
      }
    }
    markDirty(x - half, y - half, brush, brush);
    draw();
  };

  const shadeSegment = (x0: number, y0: number, x1: number, y1: number) => {
    let x = x0;
    let y = y0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      shadeAt(x, y);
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
  };

  const floodFill = (sx: number, sy: number) => {
    if (!activePixels) return;
    let samplePixels = activePixels;
    if (bucketAll) {
      const sctx = source.getContext('2d');
      if (sctx) samplePixels = sctx.getImageData(0, 0, width, height).data;
    }
    const region = magicWand(samplePixels, width, height, sx, sy, {
      tolerance: bucketTolerance,
      contiguous,
      sample: bucketAll ? 'composite' : 'layer',
      wrapX: tileX,
      wrapY: tileY,
    });
    const fill = { ...parseHex(color), a: alpha };
    const b = boundsOf(region, width, height);
    if (!b.w || !b.h) return;
    for (let y = b.y; y < b.y + b.h; y += 1) {
      for (let x = b.x; x < b.x + b.w; x += 1) {
        const idx = y * width + x;
        if (!region[idx]) continue;
        if (selection && !selection.mask[idx]) continue;
        if (alphaLock) {
          const existingAlpha = activePixels[idx * 4 + 3];
          if (existingAlpha === 0 || fill.a === 0) continue;
          setPixel(activePixels, width, height, x, y, {
            r: fill.r,
            g: fill.g,
            b: fill.b,
            a: existingAlpha,
          });
        } else {
          setPixel(activePixels, width, height, x, y, fill);
        }
      }
    }
    onDirty(b);
    draw();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (playing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 1) {
      g.max = 1;
      g.moved = false;
      g.longFired = false;
      g.downAt = performance.now();
      g.startX = e.clientX;
      g.startY = e.clientY;
      window.clearTimeout(g.longTimer);
      g.longTimer = window.setTimeout(() => {
        if (g.moved || pointers.current.size !== 1) return;
        g.longFired = true;
        drawing.current = false;
        const r = wrapRef.current?.getBoundingClientRect();
        if (r) setLoupe({ x: e.clientX - r.left, y: e.clientY - r.top });
      }, 380);
    } else {
      g.max = Math.max(g.max, pointers.current.size);
      window.clearTimeout(g.longTimer);
    }

    if (pointers.current.size === 1 && hand && !refEditable) {
      gesture.current.startX = e.clientX;
      gesture.current.startY = e.clientY;
      return;
    }
    if (crop) {
      // 画布调整中：裁剪框自己接管框与手柄，单指在这里只平移视图，双指照常缩放
      window.clearTimeout(g.longTimer);
      g.longFired = false;
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        pinch.current = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          zoom,
          cx: (a.x + b.x) / 2,
          cy: (a.y + b.y) / 2,
          px: pan.x,
          py: pan.y,
        };
      } else if (pointers.current.size === 1) {
        g.startX = e.clientX;
        g.startY = e.clientY;
      }
      return;
    }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        zoom,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        px: pan.x,
        py: pan.y,
      };
      drawing.current = false;
      last.current = null;
      // 双指缩放/平移取消未完成的选区绘制，避免抬起一根手指时误提交
      setShape(null);
      if (refDrag.current) {
        const rd = refDrag.current;
        refDrag.current = null;
        reference?.onCommit?.(rd.last);
      }
      if (moving.current) {
        moving.current = null;
        onMoveEnd();
      }
      return;
    }
    if (pointers.current.size > 2) return;

    if (transformCorners && transformCorners.length === 4) {
      const r = wrapRef.current?.getBoundingClientRect();
      if (r) {
        const sx = e.clientX - r.left;
        const sy = e.clientY - r.top;
        let best = -1;
        let bestD = 20;
        transformCorners.forEach((p, i) => {
          const hx = pan.x + p.x * zoom;
          const hy = pan.y + p.y * zoom;
          const d = Math.hypot(hx - sx, hy - sy);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        if (best >= 0) {
          tfDrag.current = { kind: 'corner', index: best, lastX: e.clientX, lastY: e.clientY };
          return;
        }
        const px = (sx - pan.x) / zoom;
        const py = (sy - pan.y) / zoom;
        const xs = transformCorners.map((p) => p.x);
        const ys = transformCorners.map((p) => p.y);
        if (px >= Math.min(...xs) && px <= Math.max(...xs) && py >= Math.min(...ys) && py <= Math.max(...ys)) {
          // 与 onPointerMove 的 e.clientX/clientY 保持同一坐标系，避免第一帧混用视口相对坐标造成跳动
          tfDrag.current = { kind: 'move', index: 0, lastX: e.clientX, lastY: e.clientY };
          return;
        }
      }
      // 变换进行中：只允许拖角点或拖整体，其余指针输入一律忽略，
      // 避免误触新建选区、落笔或取色把正在预览的变换状态打乱
      return;
    }

    if (refEditable && reference) {
      // 未固定的参考图：单指拖动移动，拖四角等比缩放；期间不落笔
      window.clearTimeout(gesture.current.longTimer);
      gesture.current.longFired = false;
      gesture.current.moved = true;
      const r = wrapRef.current?.getBoundingClientRect();
      if (r) {
        const sx = e.clientX - r.left;
        const sy = e.clientY - r.top;
        const size = refImageSize(reference.image);
        const dw = size.w * reference.scale;
        const dh = size.h * reference.scale;
        const rect = [
          { x: reference.x, y: reference.y },
          { x: reference.x + dw, y: reference.y },
          { x: reference.x + dw, y: reference.y + dh },
          { x: reference.x, y: reference.y + dh },
        ];
        let best = -1;
        let bestD = 24;
        for (let i = 0; i < rect.length; i += 1) {
          const d = Math.hypot(
            pan.x + rect[i].x * zoom - sx,
            pan.y + rect[i].y * zoom - sy,
          );
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        if (best >= 0) {
          const c = rect[best];
          const a = rect[(best + 2) % 4];
          const dx0 = c.x - a.x;
          const dy0 = c.y - a.y;
          refDrag.current = {
            kind: 'scale',
            corner: best,
            ax: a.x,
            ay: a.y,
            dx0,
            dy0,
            len2: Math.max(1e-9, dx0 * dx0 + dy0 * dy0),
            s0: reference.scale,
            last: { x: reference.x, y: reference.y, scale: reference.scale },
          };
        } else if (
          sx >= pan.x + rect[0].x * zoom &&
          sx <= pan.x + rect[1].x * zoom &&
          sy >= pan.y + rect[0].y * zoom &&
          sy <= pan.y + rect[2].y * zoom
        ) {
          refDrag.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            x0: reference.x,
            y0: reference.y,
            last: { x: reference.x, y: reference.y, scale: reference.scale },
          };
        }
      }
      return;
    }

    const { x, y } = toTexel(e.clientX, e.clientY);
    const insidePrimary = x >= 0 && y >= 0 && x < width && y < height;
    if (!insidePrimary) {
      // 平铺后允许从重复预览上下笔；选择框等操作仍限定在主画布
      const canWrapPointer =
        tool === 'pencil' ||
        tool === 'eraser' ||
        tool === 'shade' ||
        tool === 'bucket' ||
        tool === 'dropper' ||
        (tool === 'select' && selTool === 'wand');
      if (!canWrapPointer || !pointerAllowed(x, y)) return;
    }

    if (tool === 'dropper') {
      const sctx = source.getContext('2d');
      if (!sctx) return;
      const pick = wrapTexel(x, y);
      const n = Math.max(1, dropSize);
      const half = Math.floor(n / 2);
      const sx = Math.max(0, Math.min(width - n, pick.x - half));
      const sy = Math.max(0, Math.min(height - n, pick.y - half));
      const d = sctx.getImageData(sx, sy, n, n).data;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        a += d[i + 3];
      }
      const count = d.length / 4;
      onPick(
        toHex({
          r: Math.round(r / count),
          g: Math.round(g / count),
          b: Math.round(b / count),
          a: Math.round(a / count),
        }),
        Math.round(a / count),
      );
      return;
    }
    if (tool === 'bucket') {
      if (!onBeginStroke()) return;
      const fillAt = wrapTexel(x, y);
      floodFill(fillAt.x, fillAt.y);
      return;
    }
    if (tool === 'select' && g.max < 2) {
      if (selTool === 'polygon') {
        const t = toTexel(e.clientX, e.clientY);
        const px = Math.max(0, Math.min(width - 1, t.x));
        const py = Math.max(0, Math.min(height - 1, t.y));
        if (shape && shape.points.length >= 3) {
          const first = shape.points[0];
          if (Math.hypot(px - first.x, py - first.y) <= 2) {
            onSelectShape({ kind: 'lasso', points: shape.points });
            setShape(null);
            return;
          }
        }
        const points = shape ? [...shape.points, { x: px, y: py }] : [{ x: px, y: py }];
        setShape({ start: { x: px, y: py }, cur: { x: px, y: py }, points });
        return;
      }
      if (selTool === 'wand') {
        const hit = wrapTexel(x, y);
        onSelectShape({ kind: 'wand', x: hit.x, y: hit.y });
        return;
      }
      if (selTool === 'move') {
        if (selection && pointInSelection(selection, x, y, width)) {
          moving.current = { x, y };
          onMoveStart(x, y);
        }
        return;
      }
      setShape({ start: { x, y }, cur: { x, y }, points: [{ x, y }] });
      return;
    }
    if (!activePixels) return;
    if (tool === 'eraser' && alphaLock) return;

    if (!onBeginStroke()) return;
    drawing.current = true;
    last.current = null;
    visited.current = new Uint8Array(width * height);
    if (tool === 'shade') {
      shadeLast.current = { x, y };
      shadeAt(x, y);
      return;
    }
    paintAt(x, y);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (playing) return;
    if (!pointers.current.has(e.pointerId)) return;
    if (refDrag.current && reference) {
      const rd = refDrag.current;
      const r = wrapRef.current?.getBoundingClientRect();
      if (r && pointers.current.size === 1) {
        const size = refImageSize(reference.image);
        let last = rd.last;
        if (rd.kind === 'move') {
          last = {
            x: rd.x0 + (e.clientX - rd.startX) / zoom,
            y: rd.y0 + (e.clientY - rd.startY) / zoom,
            scale: rd.last.scale,
          };
        } else {
          const px = (e.clientX - r.left - pan.x) / zoom;
          const py = (e.clientY - r.top - pan.y) / zoom;
          const t = ((px - rd.ax) * rd.dx0 + (py - rd.ay) * rd.dy0) / rd.len2;
          const s = clampRefScale(rd.s0 * t);
          const w = size.w * s;
          const h = size.h * s;
          let x: number;
          let y: number;
          if (rd.corner === 0) {
            x = rd.ax - w;
            y = rd.ay - h;
          } else if (rd.corner === 1) {
            x = rd.ax;
            y = rd.ay - h;
          } else if (rd.corner === 2) {
            x = rd.ax;
            y = rd.ay;
          } else {
            x = rd.ax - w;
            y = rd.ay;
          }
          last = { x, y, scale: s };
        }
        rd.last = last;
        reference.onChange(last);
      }
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    if (tfDrag.current) {
      const d = tfDrag.current;
      if (d.kind === 'corner') {
        // 传连续画布坐标，由编辑器吸附到整像素边界；
        // 旧实现传的是像素中心（x+0.5），角点会落在半像素上
        const r = wrapRef.current?.getBoundingClientRect();
        if (r) {
          onTransformCorner(
            d.index,
            (e.clientX - r.left - pan.x) / zoom,
            (e.clientY - r.top - pan.y) / zoom,
          );
        }
      } else {
        const dx = e.clientX - d.lastX;
        const dy = e.clientY - d.lastY;
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        onTransformMove(dx / zoom, dy / zoom);
      }
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    if ((hand || crop) && pointers.current.size === 1) {
      const g = gesture.current;
      onPan({ x: pan.x + (e.clientX - g.startX), y: pan.y + (e.clientY - g.startY) });
      g.startX = e.clientX;
      g.startY = e.clientY;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.longFired) {
      const r = wrapRef.current?.getBoundingClientRect();
      if (r) setLoupe({ x: e.clientX - r.left, y: e.clientY - r.top });
      return;
    }
    if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 6) {
      g.moved = true;
      window.clearTimeout(g.longTimer);
    }

    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const next = clampZoom((pinch.current.zoom * dist) / pinch.current.dist);
      const zoomed = Math.round(next * 100) / 100;
      // 缩放锚点固定在视口正中心；双指整体移动仍然平移
      const k = zoomed / pinch.current.zoom;
      const vcx = viewport.w / 2;
      const vcy = viewport.h / 2;
      onZoom(zoomed);
      onPan({
        x: vcx - (vcx - pinch.current.px) * k + (cx - pinch.current.cx),
        y: vcy - (vcy - pinch.current.py) * k + (cy - pinch.current.cy),
      });
      return;
    }

    if (tool === 'select') {
      const tx = Math.max(0, Math.min(width - 1, toTexel(e.clientX, e.clientY).x));
      const ty = Math.max(0, Math.min(height - 1, toTexel(e.clientX, e.clientY).y));
      if (moving.current) {
        onMoveDelta(tx - moving.current.x, ty - moving.current.y);
        return;
      }
      if (shape) {
        const points =
          selTool === 'lasso'
            ? [...shape.points, { x: tx, y: ty }].slice(-2000)
            : shape.points;
        setShape({ ...shape, cur: { x: tx, y: ty }, points });
      }
      return;
    }

    if (!drawing.current) return;
    const { x, y } = toTexel(e.clientX, e.clientY);
    if (!pointerAllowed(x, y)) return;
    if (tool === 'shade') {
      const prev = shadeLast.current;
      if (prev) shadeSegment(prev.x, prev.y, x, y);
      else shadeAt(x, y);
      shadeLast.current = { x, y };
    } else paintAt(x, y);
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    tfDrag.current = null;
    if (refDrag.current) {
      const rd = refDrag.current;
      refDrag.current = null;
      reference?.onCommit?.(rd.last);
    }
    if (crop) {
      // 画布调整中不触发双击缩放、长按取色与多指撤销
      pointers.current.delete(e.pointerId);
      window.clearTimeout(gesture.current.longTimer);
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      window.clearTimeout(g.longTimer);
      if (g.longFired) {
        const t = toTexel(e.clientX, e.clientY);
        if (t.x >= 0 && t.y >= 0 && t.x < width && t.y < height) onLongPressPick(t.x, t.y);
        setLoupe(null);
        g.longFired = false;
        onStrokeEnd();
        return;
      }
      const dur = performance.now() - g.downAt;
      if (g.max >= 2 && !g.moved && dur < 320) {
        if (g.max === 2 && gestureUndo) onUndo();
        else if (g.max >= 3 && gestureRedo) onRedo();
      } else if (g.max === 1 && !g.moved && !g.longFired && dur < 260) {
        const now = performance.now();
        const far = Math.hypot(e.clientX - g.lastX, e.clientY - g.lastY);
        if (now - g.lastTap < 340 && far < 28) {
          g.lastTap = 0;
          if (gestureDoubleTap) onDoubleTap();
        } else {
          g.lastTap = now;
          g.lastX = e.clientX;
          g.lastY = e.clientY;
        }
      }
    }
    if (pointers.current.size < 2) pinch.current = null;
    if (tool === 'select') {
      if (moving.current) {
        moving.current = null;
        onMoveEnd();
      }
      if (shape) {
        const end = toTexel(e.clientX, e.clientY);
        const ex = Math.max(0, Math.min(width - 1, end.x));
        const ey = Math.max(0, Math.min(height - 1, end.y));
        const x = Math.min(shape.start.x, ex);
        const y = Math.min(shape.start.y, ey);
        const rw = Math.abs(ex - shape.start.x) + 1;
        const rh = Math.abs(ey - shape.start.y) + 1;
        if (selTool === 'rect' && rw > 1 && rh > 1) {
          onSelectShape({ kind: 'rect', rect: { x, y, w: rw, h: rh } });
        } else if (selTool === 'ellipse' && rw > 1 && rh > 1) {
          onSelectShape({ kind: 'ellipse', rect: { x, y, w: rw, h: rh } });
        } else if (selTool === 'lasso' && shape.points.length > 2) {
          onSelectShape({ kind: 'lasso', points: shape.points });
        } else if (selTool === 'polygon') {
          return;
        }
        setShape(null);
      }
    }
    if (drawing.current) {
      drawing.current = false;
      last.current = null;
      onStrokeEnd();
    } else if (g.longFired) {
      g.longFired = false;
      onStrokeEnd();
    }
  };

  useEffect(() => {
    if (!loupe) return;
    const cv = loupeRef.current;
    if (!cv) return;
    const size = 96;
    cv.width = size * 2;
    cv.height = size * 2;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    const tx = Math.floor((loupe.x - pan.x) / zoom);
    const ty = Math.floor((loupe.y - pan.y) / zoom);
    const half = 6;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#111114';
    ctx.fillRect(0, 0, size * 2, size * 2);
    ctx.drawImage(
      source,
      tx - half,
      ty - half,
      half * 2,
      half * 2,
      0,
      0,
      size * 2,
      size * 2,
    );
    ctx.strokeStyle = 'rgba(157,255,235,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size, size - 14);
    ctx.lineTo(size, size + 14);
    ctx.moveTo(size - 14, size);
    ctx.lineTo(size + 14, size);
    ctx.stroke();
  }, [loupe, source, pan, zoom]);

  return (
    <div
      ref={wrapRef}
      className="viewport"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      {/* 贴图在视口里的位置：共享元素转场用它量落点，不参与布局与命中 */}
      <div
        className="stage-frame"
        style={{ left: pan.x, top: pan.y, width: width * zoom, height: height * zoom }}
      />
      {crop && (
        <CropOverlay
          rect={crop.rect}
          zoom={zoom}
          pan={pan}
          canvasWidth={width}
          canvasHeight={height}
          lock={crop.lock}
          onChange={crop.onChange}
        />
      )}
      {loupe && (
        <canvas
          ref={loupeRef}
          className="loupe"
          style={{
            left: Math.max(4, Math.min(viewport.w - 100, loupe.x - 48)),
            top: Math.max(4, loupe.y - 120),
          }}
        />
      )}
    </div>
  );
}
