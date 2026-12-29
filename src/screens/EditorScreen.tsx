import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { setEditorFlush, useApp } from '../state/useApp';
import { TextureView } from '../components/TextureView';
import {
  CanvasStage,
  type SelectShape,
  type SelectTool,
  type ToolId,
} from '../components/CanvasStage';
import {
  Bulb,
  Bucket,
  Copy,
  Cut,
  Ellipse,
  Expand,
  FlipH,
  Grid,
  FlipV,
  Lasso,
  Move,
  Paste,
  RectIcon,
  Shrink,
  Wand,
  Check,
  ChevronLeft,
  ChevronRight,
  Close,
  Dropper,
  Eraser,
  Gear,
  Help,
  LayersIcon,
  More,
  Onion,
  Marquee,
  Pencil,
  Plus,
  Redo,
  Sparkles,
  Trash,
  Undo,
} from '../components/icons';
import { adjustPixel, cloneBuffer, parseHex, toHex } from '../core/pixels';
import {
  BRUSH,
  CANVAS,
  FPS,
  OVERLAY_MAX_DATA_URL,
  PALETTE_MAX,
  clampFps,
  clampName,
  clampZoom,
} from '../core/limits';
import { fitReference, normalizeOverlay } from '../core/reference';
import {
  BLEND_TO_GCO,
  activeLayer,
  compositeLayers,
  createLayer,
  fullRect,
  pixelEditBlock,
  strokeBlock,
  unionRect,
  type PixelEditBlock,
  type Rect,
} from '../core/layers';
import type {
  BlendMode,
  Frame,
  Layer,
  LayerGroup,
  OnionSettings,
  Overlay as OverlayData,
} from '../core/types';
import { cloneFrame, createFrame, ensureFrames, normalizeOnion } from '../core/frames';
import {
  combineMask,
  featherMask,
  ellipseMask,
  invertMask,
  magicWand,
  makeSelection,
  morphMask,
  polygonMask,
  rectMask,
  selectionPath,
  translateMask,
  type SelMode,
  type Selection,
} from '../core/selection';
import {
  ColorSheet,
  EffectsSheet,
  HelpSheet,
  ExportSheet,
  ExportFramesSheet,
  ExportSpriteSheetSheet,
  GridSheet,
  LayersSheet,
  ResizeSheet,
  CropSheet,
  OverlaySheet,
  OnionSheet,
} from './Sheets';
import { anchorCrop, cropBuffer, fullCrop, type CropAnchor, type CropRect } from '../core/crop';
import { saveProjectFrames, saveProjectPng, saveProjectSpriteSheet } from '../core/export';
import { snapCorners, warpContent, type Pt } from '../core/transform';
import { loadSettings, saveSettings } from '../core/settings';

const DEFAULT_SWATCHES = ['#1F2937', '#111827', '#0B1220', '#0F172A', '#4B5563', '#94A3B8'];

/** 像素写入被拦下时给用户看的原因 */
const EDIT_BLOCK_TOAST: Record<PixelEditBlock, string> = {
  locked: '当前图层已锁定',
  hidden: '不能在不可见图层绘画',
  mask: '蒙版编辑中，请先退出蒙版编辑',
};

interface ToolDef {
  id: ToolId;
  label: string;
  icon: ReactElement;
}

const TOOLS: ToolDef[] = [
  { id: 'pencil', label: '画笔', icon: <Pencil /> },
  { id: 'eraser', label: '橡皮', icon: <Eraser /> },
  { id: 'bucket', label: '油漆桶', icon: <Bucket /> },
  { id: 'dropper', label: '取色', icon: <Dropper /> },
  { id: 'shade', label: '明度', icon: <Bulb /> },
];

function FrameThumb({
  frame,
  width,
  height,
  bgColor,
  tick,
}: {
  frame: Frame;
  width: number;
  height: number;
  bgColor?: string | null;
  tick?: number;
}) {
  const pixels = useMemo(
    () => compositeLayers(frame.layers, width, height, bgColor),
    [frame.layers, width, height, bgColor, tick],
  );
  return <TextureView pixels={pixels} width={width} height={height} />;
}

function NumberInput({
  value,
  min,
  max,
  onCommit,
  className,
  ariaLabel,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  className?: string;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);

  const commit = () => {
    focused.current = false;
    const raw = text.trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    const next = Math.min(max, Math.max(min, Math.round(parsed)));
    setText(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      className={className}
      min={min}
      max={max}
      value={text}
      disabled={disabled}
      aria-label={ariaLabel}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

interface LayerSnap {
  kind: 'layer';
  id: string;
  pixels: Uint8ClampedArray;
  mask?: Uint8ClampedArray | null;
}
interface DocSnap {
  kind: 'doc';
  layers: Layer[];
  activeId: string;
}
type Snap = LayerSnap | DocSnap;

function DropMenu({
  anchorRef,
  open,
  onClose,
  children,
  direction = 'up',
}: {
  anchorRef: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  direction?: 'up' | 'down';
}) {
  if (!open) return null;
  const r = anchorRef.current?.getBoundingClientRect();
  const left = Math.max(8, Math.min(r?.left ?? 8, window.innerWidth - 172));
  const up = direction === 'up';
  const top = up ? (r?.top ?? 240) - 8 : (r?.bottom ?? 80) + 8;
  return createPortal(
    <>
      <div className="mode-backdrop" onClick={onClose} />
      <div
        className="mode-menu"
        style={{
          position: 'fixed',
          left,
          top,
          bottom: 'auto',
          transform: up ? 'translateY(-100%)' : 'none',
        }}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}

interface Floating {
  /** 内容是从哪一层摘出来的：确认/取消都写回它，而不是当前选中的图层 */
  layerId: string;
  pixels: Uint8ClampedArray;
  origPixels: Uint8ClampedArray;
  mask: Uint8Array;
  origMask: Uint8Array;
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  /** 取消浮动时要撤回的临时快照，以及它清空前的重做栈 */
  undoEntry: LayerSnap;
  redoBefore: Snap[];
}

interface TransformData {
  pixels: Uint8ClampedArray;
  w: number;
  h: number;
  bx: number;
  by: number;
  mode: 'free' | 'distort' | 'warp';
  bend: number;
  /** 相对 (bx, by) 的角点，始终吸附在整像素边界上 */
  corners: [Pt, Pt, Pt, Pt];
  /** 取消变换时要撤回的临时快照，以及它清空前的重做栈 */
  undoEntry: LayerSnap;
  redoBefore: Snap[];
}

function cloneLayers(layers: Layer[]): Layer[] {
  return layers.map((l) => ({
    ...l,
    pixels: cloneBuffer(l.pixels),
    mask: l.mask ? new Uint8ClampedArray(l.mask) : undefined,
  }));
}

export function EditorScreen() {
  const project = useApp((s) => s.projects.find((p) => p.id === s.activeId));
  const sheet = useApp((s) => s.sheet);
  const setSheet = useApp((s) => s.setSheet);
  const requestClose = useApp((s) => s.requestClose);
  const transition = useApp((s) => s.transition);
  const screen = useApp((s) => s.screen);
  const updateProjectFrames = useApp((s) => s.updateProjectFrames);
  const updateProjectOverlay = useApp((s) => s.updateProjectOverlay);
  const resizeProject = useApp((s) => s.resizeProject);
  const updateProjectPalette = useApp((s) => s.updateProjectPalette);
  const updateProjectColor = useApp((s) => s.updateProjectColor);
  const updateProjectBg = useApp((s) => s.updateProjectBg);
  const showToast = useApp((s) => s.showToast);

  const width = project?.width ?? CANVAS.fallback;
  const height = project?.height ?? CANVAS.fallback;

  const initialFrames = useMemo<Frame[]>(() => {
    if (project) return ensureFrames(project);
    const layer = createLayer(width, height, '图层 1');
    return [{ id: 'frame-1', name: '帧 1', layers: [layer], groups: [], activeLayerId: layer.id }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const initialFrame = initialFrames.find((frame) => frame.id === project?.activeFrameId) ?? initialFrames[0];
  const initialLayers = initialFrame.layers;

  const [layers, setLayers] = useState<Layer[]>(initialLayers);
  const [activeId, setActiveId] = useState<string>(
    () => initialFrame.activeLayerId ?? initialLayers[0].id,
  );
  const [frames, setFrames] = useState<Frame[]>(initialFrames);
  const framesRef = useRef<Frame[]>(frames);
  const [activeFrameId, setActiveFrameId] = useState(initialFrame.id);
  const activeFrameIdRef = useRef(activeFrameId);
  const [frameFps, setFrameFps] = useState(() => clampFps(project?.fps ?? FPS.fallback));
  const [onion, setOnion] = useState<OnionSettings>(() => normalizeOnion(project?.onion));
  const [playing, setPlaying] = useState(false);
  const [framePanelOpen, setFramePanelOpen] = useState(false);
  const active = activeLayer(layers, activeId);
  const activeIndex = Math.max(0, layers.findIndex((l) => l.id === active?.id));

  const [color, setColor] = useState(() => project?.color ?? '#1F2937');
  const [alpha, setAlpha] = useState(() => project?.alpha ?? 255);
  const [palette, setPalette] = useState<string[]>(() => project?.palette ?? []);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const [groups, setGroups] = useState<LayerGroup[]>(() => initialFrame.groups ?? []);
  const [overlay, setOverlay] = useState<OverlayData | undefined>(() => normalizeOverlay(project?.overlay));
  const overlayRef = useRef<OverlayData | undefined>(overlay);
  overlayRef.current = overlay;
  const overlayImg = useRef<HTMLImageElement | null>(null);
  const setOverlayState = (next: OverlayData | undefined) => {
    overlayRef.current = next;
    setOverlay(next);
  };
  const persistOverlay = (next: OverlayData | undefined) => {
    setOverlayState(next);
    if (project) updateProjectOverlay(project.id, next);
  };
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  /** 把当前编辑中的图层写回当前帧（只更新 ref，不触发每笔重绘时重建帧列表） */
  const commitCurrentRef = (
    nextLayers: Layer[] = layers,
    nextActiveId: string = activeId,
    nextGroups: LayerGroup[] = groups,
  ): Frame[] => {
    const nextFrames = framesRef.current.map((frame) =>
      frame.id === activeFrameIdRef.current
        ? { ...frame, layers: nextLayers, activeLayerId: nextActiveId, groups: nextGroups }
        : frame,
    );
    framesRef.current = nextFrames;
    return nextFrames;
  };

  const persistFrames = (
    nextFrames: Frame[],
    currentFrameId: string = activeFrameIdRef.current,
    meta: { fps?: number; onion?: OnionSettings } = {},
  ) => {
    if (project) {
      updateProjectFrames(project.id, nextFrames, currentFrameId, {
        fps: meta.fps ?? frameFps,
        onion: meta.onion ?? onion,
      });
    }
  };

  const onionLayers = useMemo(() => {
    if (!onion.enabled || playing) return [];
    const index = frames.findIndex((frame) => frame.id === activeFrameId);
    if (index < 0) return [];
    const out: { canvas: HTMLCanvasElement; alpha: number }[] = [];
    const addGhost = (frameIndex: number, color: string, distance: number) => {
      const frame = frames[frameIndex];
      if (!frame || frame.layers.length === 0) return;
      const pixels = compositeLayers(frame.layers, width, height);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      out.push({ canvas, alpha: Math.min(0.85, onion.opacity / distance) });
    };
    for (let d = 1; d <= onion.before; d += 1) {
      if (index - d >= 0) addGhost(index - d, onion.prevColor, d);
    }
    for (let d = 1; d <= onion.after; d += 1) {
      if (index + d < frames.length) addGhost(index + d, onion.nextColor, d);
    }
    return out;
  }, [frames, activeFrameId, onion, playing, width, height]);

  const displayFrames = useMemo(
    () =>
      frames.map((frame) =>
        frame.id === activeFrameId
          ? { ...frame, layers, activeLayerId: activeId, groups }
          : frame,
      ),
    [frames, activeFrameId, layers, activeId, groups],
  );
  const activeFrameIndex = Math.max(
    0,
    frames.findIndex((frame) => frame.id === activeFrameId),
  );

  const [tool, setTool] = useState<ToolId>('pencil');
  const [hand, setHand] = useState(false);
  const [dropSize, setDropSize] = useState(1);
  const [polyUndoToken, setPolyUndoToken] = useState(0);
  const [polyCloseToken, setPolyCloseToken] = useState(0);
  const [transformData, setTransformData] = useState<TransformData | null>(null);
  // 变换期间的状态：实时预览画布、上次预览范围、打开时的原始像素/掩码、平移小数余量。
  // transformRef 只由事件处理函数写入，连续拖动时不会读到上一帧的 state。
  const transformRef = useRef<TransformData | null>(null);
  const transformCanvas = useRef<HTMLCanvasElement | null>(null);
  const transformRect = useRef<Rect | null>(null);
  const transformOriginal = useRef<{
    layerId: string;
    pixels: Uint8ClampedArray;
    mask: Uint8Array;
    undoEntry: LayerSnap;
    redoBefore: Snap[];
  } | null>(null);
  const transformMoveAcc = useRef({ x: 0, y: 0 });
  const [bucketAll, setBucketAll] = useState(false);
  const handTimer = useRef(0);
  const [brush, setBrush] = useState(1);
  const [zoom, setZoom] = useState(() => {
    const availW = Math.min(window.innerWidth, 430) - 32;
    const availH = window.innerHeight * 0.56;
    const fit = Math.min(availW / width, availH / height);
    return clampZoom(Math.round(fit * 100) / 100);
  });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const centered = useRef(false);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  /** 打开画布调整前的视图，面板关掉后还原 */
  const viewBeforeCrop = useRef<{ zoom: number; pan: { x: number; y: number } } | null>(null);
  /** 这次关面板是不是因为应用了裁剪（应用后要按新尺寸重新适配） */
  const cropApplied = useRef(false);
  /** 画布调整中的裁剪框；面板关闭时清空 */
  const [crop, setCrop] = useState<{
    rect: CropRect;
    anchor: CropAnchor | null;
    lock: boolean;
  } | null>(null);
  const strokeActive = useRef(false);
  const [version, setVersion] = useState(0);
  // 播放只驱动画布重绘，不参与自动保存防抖，避免播放帧把保存一直往后推
  const [renderTick, setRenderTick] = useState(0);

  useEffect(() => {
    setMaskEditing(false);
  }, [activeId]);

  // 面板被遮罩或取消关掉时，裁剪框也要跟着消失
  useEffect(() => {
    if (sheet !== 'resizeCanvas') setCrop(null);
  }, [sheet]);

  // 打开画布调整时把画布缩放并居中到面板上方的空白区，否则底部手柄会被面板盖住
  useEffect(() => {
    if (sheet !== 'resizeCanvas') return;
    const id = window.requestAnimationFrame(() => {
      const el = document.querySelector('section.sheet');
      const sheetHeight = el ? el.getBoundingClientRect().height : 0;
      const availW = Math.max(80, vp.w - 24);
      const availH = Math.max(80, vp.h - sheetHeight - 24);
      const fit = clampZoom(Math.round(Math.min(availW / width, availH / height) * 100) / 100);
      setZoom(fit);
      setPan({ x: (vp.w - width * fit) / 2, y: Math.max(12, (availH - height * fit) / 2) });
    });
    return () => window.cancelAnimationFrame(id);
  }, [sheet, vp.w, vp.h, width, height]);

  // 面板关掉后把视图还原：取消就回到打开前，裁剪已应用就按新尺寸重新适配并居中
  useEffect(() => {
    if (sheet === 'resizeCanvas') return;
    const saved = viewBeforeCrop.current;
    if (!saved) return;
    viewBeforeCrop.current = null;
    if (!cropApplied.current) {
      setZoom(saved.zoom);
      setPan(saved.pan);
      return;
    }
    cropApplied.current = false;
    const availW = Math.max(80, vp.w - 24);
    const availH = Math.max(80, vp.h - 24);
    const fit = clampZoom(Math.round(Math.min(availW / width, availH / height) * 100) / 100);
    setZoom(fit);
    setPan({ x: (vp.w - width * fit) / 2, y: (vp.h - height * fit) / 2 });
  }, [sheet, vp.w, vp.h, width, height]);

  useEffect(() => {
    if (!loadSettings().perfFps) {
      setFps(0);
      return;
    }
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const loop = () => {
      frames += 1;
      const now = performance.now();
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const [pixelPerfect, setPixelPerfect] = useState(true);
  const [threshold, setThreshold] = useState(0);
  const [wandThreshold, setWandThreshold] = useState(0);
  const [contiguous, setContiguous] = useState(true);
  const [tileX, setTileX] = useState(false);
  const [tileY, setTileY] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [selPath, setSelPath] = useState<Path2D | null>(null);
  const [selTool, setSelTool] = useState<SelectTool>('rect');
  const [selMode, setSelMode] = useState<SelMode>('new');
  const [modeMenu, setModeMenu] = useState(false);
  const [toolMenu, setToolMenu] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const imageImportRef = useRef<HTMLInputElement>(null);
  const wandWorker = useRef<Worker | null>(null);
  const wandSeq = useRef(0);
  const wandPending = useRef(new Map<number, (mask: Uint8Array | null) => void>());
  const [fps, setFps] = useState(0);
  const toolBtnRef = useRef<HTMLButtonElement>(null);
  const modeBtnRef = useRef<HTMLButtonElement>(null);
  const [bgColor, setBgColor] = useState<string | null>(() => project?.bgColor ?? null);
  const bgColorRef = useRef<string | null>(project?.bgColor ?? null);
  const [gridColor, setGridColor] = useState(() =>
    typeof localStorage === 'undefined' ? '#FFFFFF' : localStorage.getItem('pixeluv.gridColor') ?? '#FFFFFF',
  );
  const [gridOn, setGridOn] = useState(() => loadSettings().gridDefault);
  const [gridStep, setGridStep] = useState(() => {
    const v = typeof localStorage === 'undefined' ? 1 : Number(localStorage.getItem('pixeluv.gridStep'));
    return [1, 2, 4, 8, 16, 32].includes(v) ? v : 1;
  });
  const [lastExport, setLastExport] = useState<string | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem('pixeluv.gridColor', gridColor);
      localStorage.setItem('pixeluv.gridOn', gridOn ? '1' : '0');
      localStorage.setItem('pixeluv.gridStep', String(gridStep));
    } catch {
      // ignore
    }
  }, [gridColor, gridOn, gridStep]);

  const [floating, setFloating] = useState<Floating | null>(null);
  const floatingRef = useRef<Floating | null>(null);
  floatingRef.current = floating;
  const floatCanvas = useRef<HTMLCanvasElement | null>(null);
  const [clipboard, setClipboard] = useState<
    { x: number; y: number; w: number; h: number; pixels: Uint8ClampedArray } | null
  >(null);
  const [selOffset, setSelOffset] = useState({ x: 0, y: 0 });
  const moveBase = useRef<Uint8ClampedArray | null>(null);
  const moveOrigMask = useRef<Uint8Array | null>(null);
  const moveDelta = useRef({ x: 0, y: 0 });
  const moveContent = useRef<
    { x: number; y: number; w: number; h: number; pixels: Uint8ClampedArray } | null
  >(null);
  const [deltaL, setDeltaL] = useState(0);
  const [deltaS, setDeltaS] = useState(0);

  const composite = useMemo(() => document.createElement('canvas'), []);
  const layerCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const maskCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const [maskEditing, setMaskEditing] = useState(false);

  const undoRef = useRef<Snap[]>([]);
  const redoRef = useRef<Snap[]>([]);
  const [hist, setHist] = useState({ u: 0, r: 0 });
  const syncHist = () => setHist({ u: undoRef.current.length, r: redoRef.current.length });

  const snapBytes = (snap: Snap): number => {
    if (snap.kind === 'layer') return snap.pixels.byteLength + (snap.mask?.byteLength ?? 0) + 64;
    return snap.layers.reduce(
      (n, l) => n + l.pixels.byteLength + (l.mask?.byteLength ?? 0) + 128,
      0,
    );
  };

  const trimUndo = () => {
    const cfg = loadSettings();
    const MAX = cfg.undoSteps;
    const LIMIT = cfg.undoMB * 1024 * 1024;
    let bytes = undoRef.current.reduce((n, s) => n + snapBytes(s), 0);
    while (undoRef.current.length > MAX || (bytes > LIMIT && undoRef.current.length > 1)) {
      const dropped = undoRef.current.shift();
      if (!dropped) break;
      bytes -= snapBytes(dropped);
    }
  };

  const layerCanvas = (layer: Layer) => {
    let c = layerCanvases.current.get(layer.id);
    if (!c) {
      c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      layerCanvases.current.set(layer.id, c);
    }
    return c;
  };

  const paintLayerCanvas = (layer: Layer, rect?: Rect) => {
    const c = layerCanvas(layer);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = new ImageData(
      layer.pixels as unknown as Uint8ClampedArray<ArrayBuffer>,
      width,
      height,
    );
    if (!rect) {
      ctx.clearRect(0, 0, width, height);
      ctx.putImageData(img, 0, 0);
    } else {
      ctx.putImageData(img, 0, 0, rect.x, rect.y, rect.w, rect.h);
    }
  };

  const maskCanvas = (layer: Layer) => {
    let c = maskCanvases.current.get(layer.id);
    if (!c) {
      c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      maskCanvases.current.set(layer.id, c);
    }
    return c;
  };

  const paintMaskCanvas = (layer: Layer, rect?: Rect) => {
    if (!layer.mask) return;
    const c = maskCanvas(layer);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = new ImageData(layer.mask as unknown as Uint8ClampedArray<ArrayBuffer>, width, height);
    if (!rect) {
      ctx.clearRect(0, 0, width, height);
      ctx.putImageData(img, 0, 0);
    } else {
      ctx.putImageData(img, 0, 0, rect.x, rect.y, rect.w, rect.h);
    }
  };

  const recomposite = (rect: Rect, list: Layer[]) => {
    const ctx = composite.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(rect.x, rect.y, rect.w, rect.h);
    if (bgColorRef.current) {
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
    let clipBase: Layer | null = null;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const layer = list[i];
      if (!layer.clipping) clipBase = layer;
      if (!layer.visible || layer.opacity <= 0) continue;
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = BLEND_TO_GCO[layer.blend] ?? 'source-over';
      const needClip = !!layer.clipping && !!clipBase && clipBase.id !== layer.id;
      if (layer.mask || needClip) {
        const tmp = document.createElement('canvas');
        tmp.width = rect.w;
        tmp.height = rect.h;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.drawImage(layerCanvas(layer), rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
          if (layer.mask) {
            tctx.globalCompositeOperation = 'destination-in';
            tctx.drawImage(maskCanvas(layer), rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
            tctx.globalCompositeOperation = 'source-over';
          }
          if (needClip && clipBase) {
            const base = document.createElement('canvas');
            base.width = rect.w;
            base.height = rect.h;
            const bctx = base.getContext('2d');
            if (bctx) {
              bctx.drawImage(layerCanvas(clipBase), rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
              if (clipBase.mask) {
                bctx.globalCompositeOperation = 'destination-in';
                bctx.drawImage(maskCanvas(clipBase), rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
                bctx.globalCompositeOperation = 'source-over';
              }
              tctx.globalCompositeOperation = 'destination-in';
              tctx.drawImage(base, 0, 0);
              tctx.globalCompositeOperation = 'source-over';
            }
          }
          ctx.drawImage(tmp, rect.x, rect.y);
        }
      } else {
        ctx.drawImage(layerCanvas(layer), rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
      }
    }
    const f = floatingRef.current;
    if (f) {
      const fc = floatCanvas.current;
      if (fc) {
        const ix = Math.max(rect.x, f.x);
        const iy = Math.max(rect.y, f.y);
        const ix2 = Math.min(rect.x + rect.w, f.x + f.w);
        const iy2 = Math.min(rect.y + rect.h, f.y + f.h);
        if (ix2 > ix && iy2 > iy) {
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(fc, ix - f.x, iy - f.y, ix2 - ix, iy2 - iy, ix, iy, ix2 - ix, iy2 - iy);
        }
      }
    }
    // 选区变换的实时预览：拖动过程中就按当前角点重采样并画到合成结果上
    const tp = transformRect.current;
    const tc = transformCanvas.current;
    if (tp && tc) {
      const ix = Math.max(rect.x, tp.x);
      const iy = Math.max(rect.y, tp.y);
      const ix2 = Math.min(rect.x + rect.w, tp.x + tp.w);
      const iy2 = Math.min(rect.y + rect.h, tp.y + tp.h);
      if (ix2 > ix && iy2 > iy) {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(tc, ix - tp.x, iy - tp.y, ix2 - ix, iy2 - iy, ix, iy, ix2 - ix, iy2 - iy);
      }
    }
    ctx.restore();
  };

  const rebuild = (list: Layer[]) => {
    // 整层重绘意味着文档结构变了，先把进行中的变换收掉
    if (transformRef.current) cancelTransform();
    for (const key of [...layerCanvases.current.keys()]) {
      if (!list.some((l) => l.id === key)) layerCanvases.current.delete(key);
    }
    list.forEach((l) => {
      paintLayerCanvas(l);
      if (l.mask) paintMaskCanvas(l);
    });
    recomposite(fullRect(width, height), list);
    setVersion((v) => v + 1);
  };

  useEffect(() => {
    composite.width = width;
    composite.height = height;
    layerCanvases.current.clear();
    // 蒙版画布同样要重建：旧尺寸的缓存会让 putImageData 截断新蒙版，或留下过期像素
    maskCanvases.current.clear();
    rebuild(layersRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  useEffect(() => {
    if (!overlay?.dataUrl) {
      overlayImg.current = null;
      return;
    }
    overlayImg.current = null;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      overlayImg.current = img;
      // 参考图不在 composite 里，触发一次视口重绘
      setVersion((v) => v + 1);
    };
    img.src = overlay.dataUrl;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay?.dataUrl]);

  const applyDoc = (next: Layer[], nextActive: string) => {
    setLayers(next);
    setActiveId(nextActive);
    rebuild(next);
  };

  const pushDoc = () => {
    undoRef.current.push({ kind: 'doc', layers: cloneLayers(layers), activeId });
    trimUndo();
    redoRef.current = [];
    syncHist();
  };

  const restore = (snap: Snap) => {
    if (snap.kind === 'layer') {
      const current = layersRef.current.map((l) =>
        l.id === snap.id
          ? {
              ...l,
              pixels: new Uint8ClampedArray(snap.pixels),
              mask: snap.mask ? new Uint8ClampedArray(snap.mask) : undefined,
            }
          : l,
      );
      layersRef.current = current;
      setLayers(current);
      if (snap.id === activeIdRef.current && !snap.mask) setMaskEditing(false);
      rebuild(current);
      return;
    }
    const next = cloneLayers(snap.layers);
    layersRef.current = next;
    activeIdRef.current = snap.activeId;
    setLayers(next);
    setActiveId(snap.activeId);
    rebuild(next);
  };

  const currentSnap = (snap: Snap): Snap => {
    if (snap.kind === 'layer') {
      const l = layersRef.current.find((x) => x.id === snap.id);
      return {
        kind: 'layer',
        id: snap.id,
        pixels: l ? cloneBuffer(l.pixels) : new Uint8ClampedArray(0),
        mask: l?.mask ? cloneBuffer(l.mask) : null,
      };
    }
    return { kind: 'doc', layers: cloneLayers(layersRef.current), activeId: activeIdRef.current };
  };

  const undo = () => {
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) cancelFloating();
    const snap = undoRef.current.pop();
    if (!snap) return;
    redoRef.current.push(currentSnap(snap));
    restore(snap);
    syncHist();
  };

  const redo = () => {
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) cancelFloating();
    const snap = redoRef.current.pop();
    if (!snap) return;
    undoRef.current.push(currentSnap(snap));
    restore(snap);
    syncHist();
  };

  /** 画布笔画开始前调用；返回 false 表示不能画，调用方不落笔 */
  const beginStroke = (): boolean => {
    if (!active) return false;
    const reason = strokeBlock(active);
    if (reason) {
      // 锁定图层保持静默（与原来一致），不可见图层给出提示
      if (reason === 'hidden') showToast(EDIT_BLOCK_TOAST.hidden);
      return false;
    }
    strokeActive.current = true;
    lastStrokeAt.current = performance.now();
    undoRef.current.push({
      kind: 'layer',
      id: active.id,
      pixels: cloneBuffer(active.pixels),
      mask: active.mask ? new Uint8ClampedArray(active.mask) : null,
    });
    trimUndo();
    redoRef.current = [];
    syncHist();
    if (tool === 'pencil' || tool === 'bucket') rememberColor(color);
    return true;
  };

  const removePalette = (hex: string) => {
    const next = paletteRef.current.filter((c) => c !== hex);
    setPalette(next);
    if (project) updateProjectPalette(project.id, next);
  };

  const clearPalette = () => {
    setPalette([]);
    if (project) updateProjectPalette(project.id, []);
  };

  const rememberColor = (hex: string) => {
    const exists = paletteRef.current.includes(hex);
    const next = [hex, ...paletteRef.current.filter((c) => c !== hex)].slice(0, PALETTE_MAX);
    setPalette(next);
    if (project) updateProjectPalette(project.id, next);
    if (!exists) return;
  };

  const handleDirty = (rect: Rect) => {
    if (!active) return;
    if (maskEditing && active.mask) {
      paintMaskCanvas(active, rect);
      recomposite(rect, layers);
      setVersion((v) => v + 1);
      return;
    }
    paintLayerCanvas(active, rect);
    recomposite(rect, layers);
    setVersion((v) => v + 1);
  };

  const applyNoise = (amount: number, mode: 'color' | 'mono') => {
    if (!active || active.locked) return;
    undoRef.current.push({ kind: 'layer', id: active.id, pixels: cloneBuffer(active.pixels), mask: active.mask ? new Uint8ClampedArray(active.mask) : null });
    redoRef.current = [];
    syncHist();
    const buf = active.pixels;
    const strength = (amount / 100) * 90;
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 3] === 0) continue;
      if (selection && !selection.mask[i / 4]) continue;
      if (mode === 'mono') {
        const d = (Math.random() * 2 - 1) * strength;
        buf[i] = Math.max(0, Math.min(255, buf[i] + d));
        buf[i + 1] = Math.max(0, Math.min(255, buf[i + 1] + d));
        buf[i + 2] = Math.max(0, Math.min(255, buf[i + 2] + d));
      } else {
        buf[i] = Math.max(0, Math.min(255, buf[i] + (Math.random() * 2 - 1) * strength));
        buf[i + 1] = Math.max(0, Math.min(255, buf[i + 1] + (Math.random() * 2 - 1) * strength));
        buf[i + 2] = Math.max(0, Math.min(255, buf[i + 2] + (Math.random() * 2 - 1) * strength));
      }
    }
    rebuild(layers);
    setSheet(null);
    showToast('已应用噪点');
  };

  useEffect(() => {
    if (tool !== 'select') {
      if (transformRef.current) cancelTransform();
      if (floatingRef.current) confirmFloating();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);

  useEffect(() => {
    if (!project) return;
    const t = window.setTimeout(() => {
      // 变换/浮动选区未落定时图层处于「内容已被摘走」的中间态，此时落盘会永久丢内容
      if (transformRef.current || floatingRef.current) return;
      const nextFrames = commitCurrentRef(layers, activeId, groups);
      updateProjectFrames(project.id, nextFrames, activeFrameIdRef.current, { fps: frameFps, onion });
    }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, activeId, groups, activeFrameId, frameFps, onion, version]);

  useEffect(() => {
    bgColorRef.current = bgColor;
    rebuild(layersRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgColor]);

  useEffect(() => {
    if (!project) return;
    const t = window.setTimeout(() => updateProjectBg(project.id, bgColor), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgColor]);

  useEffect(() => {
    if (!project) return;
    const t = window.setTimeout(() => updateProjectColor(project.id, color, alpha), 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, alpha]);

  const saveAndClose = () => {
    // 变换/浮动选区未落定时不能把「已摘掉选区内容」的中间态写盘
    settleForPersist();
    const nextFrames = commitCurrentRef(layers, active.id, groups);
    persistFrames(nextFrames, activeFrameIdRef.current);
    requestClose();
    showToast('已保存');
  };

  const exportProjectFrames = async (scale: number) => {
    if (!project) return;
    try {
      settleForPersist();
      const nextFrames = commitCurrentRef(layers, active.id, groups);
      persistFrames(nextFrames, activeFrameIdRef.current);
      const snapshot = {
        ...project,
        layers,
        activeLayerId: active.id,
        frames: nextFrames,
        activeFrameId: activeFrameIdRef.current,
        fps: frameFps,
        onion,
      };
      // 先收起前端面板，导出结果交给系统原生分享/下载
      setSheet(null);
      await saveProjectFrames(snapshot, scale);
    } catch {
      showToast('导出失败');
    }
  };

  const exportProjectSpriteSheet = async (scale: number, columns: number) => {
    if (!project) return;
    try {
      settleForPersist();
      const nextFrames = commitCurrentRef(layers, active.id, groups);
      persistFrames(nextFrames, activeFrameIdRef.current);
      const snapshot = {
        ...project,
        layers,
        activeLayerId: active.id,
        frames: nextFrames,
        activeFrameId: activeFrameIdRef.current,
        fps: frameFps,
        onion,
      };
      setSheet(null);
      await saveProjectSpriteSheet(snapshot, scale, columns);
    } catch {
      showToast('导出失败');
    }
  };

  const importImageFile = async (file: File | undefined) => {
    if (!file) return;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas unavailable');
      ctx.imageSmoothingEnabled = false;
      const scale = Math.min(width / bitmap.width, height / bitmap.height);
      const dw = Math.max(1, Math.round(bitmap.width * scale));
      const dh = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(
        bitmap,
        Math.floor((width - dw) / 2),
        Math.floor((height - dh) / 2),
        dw,
        dh,
      );
      const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
      if (transformRef.current) cancelTransform();
      if (floatingRef.current) confirmFloating();
      pushDoc();
      const layer = createLayer(width, height, '导入图层', pixels);
      const index = Math.max(0, layers.findIndex((l) => l.id === active?.id));
      const next = [...layers];
      next.splice(index, 0, layer);
      applyDoc(next, layer.id);
      showToast('已导入图片为图层');
    } catch {
      showToast('图片导入失败');
    } finally {
      bitmap?.close();
    }
  };

  const selectLayer = (id: string) => setActiveId(id);

  const toggleAlphaLock = (id: string) => {
    const next = layers.map((l) => (l.id === id ? { ...l, alphaLock: !l.alphaLock } : l));
    setLayers(next);
    rebuild(next);
  };

  const renameLayer = (id: string, name: string) => {
    const clean = clampName(name);
    const next = layers.map((l) => (l.id === id ? { ...l, name: clean || l.name } : l));
    setLayers(next);
    rebuild(next);
  };

  /**
   * 按「改画布尺寸 / 改图像尺寸」两种模式重采样一块 RGBA 缓冲。
   * fill 是画布模式下新增区域的填充值：像素层留透明，蒙版留全显（与新建蒙版时一致）。
   */
  const resampleBuffer = (
    src: Uint8ClampedArray,
    nw: number,
    nh: number,
    mode: 'canvas' | 'image',
    anchor: string,
    fill: [number, number, number, number],
  ): Uint8ClampedArray => {
    const buf = new Uint8ClampedArray(nw * nh * 4);
    if (mode === 'canvas') {
      const ax = anchor.includes('c') ? Math.round((width - nw) / 2) : anchor.includes('r') ? width - nw : 0;
      const ay = anchor.includes('m') ? Math.round((height - nh) / 2) : anchor.includes('b') ? height - nh : 0;
      for (let y = 0; y < nh; y += 1) {
        for (let x = 0; x < nw; x += 1) {
          const sx = x + ax;
          const sy = y + ay;
          const di = (y * nw + x) * 4;
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
            buf[di] = fill[0];
            buf[di + 1] = fill[1];
            buf[di + 2] = fill[2];
            buf[di + 3] = fill[3];
            continue;
          }
          const si = (sy * width + sx) * 4;
          buf[di] = src[si];
          buf[di + 1] = src[si + 1];
          buf[di + 2] = src[si + 2];
          buf[di + 3] = src[si + 3];
        }
      }
      return buf;
    }
    for (let y = 0; y < nh; y += 1) {
      const sy = Math.min(height - 1, Math.floor((y * height) / nh));
      for (let x = 0; x < nw; x += 1) {
        const sx = Math.min(width - 1, Math.floor((x * width) / nw));
        const si = (sy * width + sx) * 4;
        const di = (y * nw + x) * 4;
        buf[di] = src[si];
        buf[di + 1] = src[si + 1];
        buf[di + 2] = src[si + 2];
        buf[di + 3] = src[si + 3];
      }
    }
    return buf;
  };

  const applyResize = (nw: number, nh: number, mode: 'canvas' | 'image', anchor: string) => {
    // 先把变换/浮动选区收掉，否则 resize 会基于「已摘掉选区内容」的图层重算
    settleForPersist();
    commitCurrentRef();
    const resampleLayers = (list: Layer[]) =>
      list.map((l) => ({
        ...l,
        pixels: resampleBuffer(l.pixels, nw, nh, mode, anchor, [0, 0, 0, 0]),
        // 蒙版必须跟着一起重采样：尺寸对不上时 new ImageData 会抛 IndexSizeError 直接崩掉
        mask: l.mask
          ? resampleBuffer(l.mask, nw, nh, mode, anchor, [255, 255, 255, 255])
          : undefined,
      }));
    const nextFrames = framesRef.current.map((frame) => ({
      ...frame,
      layers: resampleLayers(frame.layers),
    }));
    const currentFrame = nextFrames.find((frame) => frame.id === activeFrameIdRef.current) ?? nextFrames[0];
    const next = currentFrame.layers;
    framesRef.current = nextFrames;
    setFrames(nextFrames);
    // 历史快照按画布尺寸存，尺寸变了就回放不了；留着只会在下次撤销时崩
    undoRef.current = [];
    redoRef.current = [];
    syncHist();
    setLayers(next);
    layersRef.current = next;
    setSelection(null);
    setSelPath(null);
    setFloating(null);
    floatingRef.current = null;
    syncFloatCanvas(null);
    if (project) resizeProject(project.id, nw, nh, next, nextFrames, currentFrame.id);
    setSheet(null);
    setVersion((v) => v + 1);
    showToast(mode === 'canvas' ? `画布已改为 ${nw}×${nh}` : `图像已缩放为 ${nw}×${nh}`);
  };

  const openCrop = () => {
    viewBeforeCrop.current = { zoom, pan };
    cropApplied.current = false;
    setCrop({ rect: fullCrop(width, height), anchor: 'tl', lock: false });
    setSheet('resizeCanvas');
  };

  /** 按裁剪框裁剪画布：框内保留、框外丢弃；框超出原画布的部分成为透明新区域 */
  const applyCrop = (rect: CropRect) => {
    // 先把变换/浮动选区收掉，否则会基于「已摘掉选区内容」的图层重算
    settleForPersist();
    commitCurrentRef();
    const cropLayers = (list: Layer[]) =>
      list.map((l) => ({
        ...l,
        pixels: cropBuffer(l.pixels, width, height, rect, [0, 0, 0, 0]),
        // 蒙版必须跟着一起裁：尺寸对不上时 new ImageData 会抛 IndexSizeError 直接崩掉
        mask: l.mask ? cropBuffer(l.mask, width, height, rect, [255, 255, 255, 255]) : undefined,
      }));
    const nextFrames = framesRef.current.map((frame) => ({
      ...frame,
      layers: cropLayers(frame.layers),
    }));
    const currentFrame = nextFrames.find((frame) => frame.id === activeFrameIdRef.current) ?? nextFrames[0];
    const next = currentFrame.layers;
    framesRef.current = nextFrames;
    setFrames(nextFrames);
    // 历史快照按画布尺寸存，尺寸变了就回放不了
    undoRef.current = [];
    redoRef.current = [];
    syncHist();
    setLayers(next);
    layersRef.current = next;
    setMaskEditing(false);
    setSelection(null);
    setSelPath(null);
    setFloating(null);
    floatingRef.current = null;
    syncFloatCanvas(null);
    if (project) resizeProject(project.id, rect.w, rect.h, next, nextFrames, currentFrame.id);
    cropApplied.current = true;
    setSheet(null);
    setCrop(null);
    // 视图由关闭面板的 effect 按新尺寸重新适配并居中
    setVersion((v) => v + 1);
    showToast(`画布已裁剪为 ${rect.w}×${rect.h}`);
  };

  const toggleClipping = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (!target || layers[layers.length - 1]?.id === target.id) return;
    pushDoc();
    const next = layers.map((l) => (l.id === target.id ? { ...l, clipping: !l.clipping } : l));
    applyDoc(next, target.id);
  };

  const toggleMask = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (!target) return;
    setActiveId(target.id);
    pushLayerSnap();
    if (target.mask) {
      const next = layers.map((l) => (l.id === target.id ? { ...l, mask: undefined } : l));
      setLayers(next);
      setMaskEditing(false);
      rebuild(next);
      return;
    }
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      buf[i * 4] = 255;
      buf[i * 4 + 1] = 255;
      buf[i * 4 + 2] = 255;
      buf[i * 4 + 3] = 255;
    }
    const next = layers.map((l) => (l.id === target.id ? { ...l, mask: buf } : l));
    setLayers(next);
    setMaskEditing(true);
    rebuild(next);
  };

  const clearLayer = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (!target) return;
    setActiveId(target.id);
    pushLayerSnap();
    const next = layers.map((l) =>
      l.id === target.id ? { ...l, pixels: new Uint8ClampedArray(width * height * 4) } : l,
    );
    setLayers(next);
    rebuild(next);
  };

  const reorderLayers = (from: number, to: number) => {
    if (from === to) return;
    pushDoc();
    const next = [...layers];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    applyDoc(next, activeId);
  };

  const toggleVisible = (id: string) => {
    const next = layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l));
    setLayers(next);
    rebuild(next);
  };

  const setOpacity = (id: string, value: number) => {
    const next = layers.map((l) => (l.id === id ? { ...l, opacity: value } : l));
    setLayers(next);
    rebuild(next);
  };

  const setBlend = (id: string, blend: BlendMode) => {
    const next = layers.map((l) => (l.id === id ? { ...l, blend } : l));
    setLayers(next);
    rebuild(next);
  };

  const addLayer = () => {
    pushDoc();
    const layer = createLayer(width, height, `图层 ${layers.length + 1}`);
    const idx = Math.max(0, layers.findIndex((l) => l.id === active?.id));
    const next = [...layers];
    next.splice(idx, 0, layer);
    applyDoc(next, layer.id);
  };

  const duplicateLayer = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (!target) return;
    pushDoc();
    const copy = createLayer(width, height, `${target.name} 副本`, cloneBuffer(target.pixels));
    copy.opacity = target.opacity;
    copy.blend = target.blend;
    copy.groupId = target.groupId ?? null;
    const idx = Math.max(0, layers.findIndex((l) => l.id === target.id));
    const next = [...layers];
    next.splice(idx, 0, copy);
    applyDoc(next, copy.id);
  };

  const deleteLayer = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (layers.length <= 1 || !target) return;
    pushDoc();
    const idx = layers.findIndex((l) => l.id === target.id);
    const next = layers.filter((l) => l.id !== target.id);
    applyDoc(next, next[Math.min(idx, next.length - 1)].id);
  };

  const toggleLock = (id: string) => {
    pushDoc();
    const next = layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l));
    applyDoc(next, activeId);
  };

  const layerAction = (action: string, id: string) => {
    const target = layers.find((l) => l.id === id);
    if (!target) return;
    if (action !== 'delete') setActiveId(id);
    switch (action) {
      case 'duplicate':
        duplicateLayer(id);
        break;
      case 'merge':
        mergeDown(id);
        break;
      case 'clear':
        clearLayer(id);
        break;
      case 'alpha-lock':
        toggleAlphaLock(id);
        break;
      case 'lock':
        toggleLock(id);
        break;
      case 'mask':
        toggleMask(id);
        break;
      case 'edit-mask':
        if (target.mask) {
          setActiveId(id);
          setMaskEditing(true);
        }
        break;
      case 'clipping':
        toggleClipping(id);
        break;
      case 'delete':
        deleteLayer(id);
        break;
    }
  };

  const deleteGroup = (id: string) => {
    const group = groups.find((g) => g.id === id);
    const parentId = group?.parentId ?? null;
    const nextGroups = groups
      .filter((g) => g.id !== id)
      .map((g) => (g.parentId === id ? { ...g, parentId } : g));
    const nextLayers = layers.map((l) => (l.groupId === id ? { ...l, groupId: parentId } : l));
    setGroups(nextGroups);
    setLayers(nextLayers);
    persistFrames(commitCurrentRef(nextLayers, activeId, nextGroups));
  };

  const addGroup = (parentId?: string) => {
    const g: LayerGroup = {
      id: `grp_${Date.now().toString(36)}`,
      name: `文件夹 ${groups.length + 1}`,
      expanded: true,
      parentId: parentId ?? null,
    };
    const nextGroups = [...groups, g];
    setGroups(nextGroups);
    persistFrames(commitCurrentRef(layers, activeId, nextGroups));
  };

  const toggleGroup = (id: string) => {
    setGroups(groups.map((g) => (g.id === id ? { ...g, expanded: !g.expanded } : g)));
  };

  const assignGroup = (layerId: string, groupId: string | null, groupList = groups) => {
    const layer = layers.find((l) => l.id === layerId);
    if (!layer) return;
    const updated = layers.map((l) => (l.id === layerId ? { ...l, groupId } : l));
    // 让同组图层保持连续：移到该组第一个成员旁边
    const arr = updated.filter((l) => l.id !== layerId);
    const moved = updated.find((l) => l.id === layerId)!;
    if (groupId) {
      const firstIdx = arr.findIndex((l) => l.groupId === groupId);
      arr.splice(firstIdx >= 0 ? firstIdx : arr.length, 0, moved);
    } else {
      arr.push(moved);
    }
    applyDoc(arr, layerId);
    persistFrames(commitCurrentRef(arr, layerId, groupList));
  };

  const setSelMask = (mask: Uint8Array) => {
    const sel = makeSelection(mask, width, height);
    if (sel.bounds.w === 0) {
      setSelection(null);
      setSelPath(null);
      return;
    }
    setSelection(sel);
    setSelPath(selectionPath(mask, width, height));
  };





  const handleSelectShape = (shape: SelectShape) => {
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
    if (!active) return;
    let next: Uint8Array;
    if (shape.kind === 'rect') next = rectMask(width, height, shape.rect);
    else if (shape.kind === 'ellipse') next = ellipseMask(width, height, shape.rect);
    else if (shape.kind === 'lasso') next = polygonMask(width, height, shape.points);
    else {
      const cctx = composite.getContext('2d');
      const data = cctx ? cctx.getImageData(0, 0, width, height).data : active.pixels;
      const tol = Math.round(wandThreshold * 2.55);
      const baseMask = selection?.mask ?? null;
      const mode = selMode;
      const apply = (mask: Uint8Array | null) => {
        if (!mask) return;
        setSelMask(combineMask(baseMask, mask, mode));
      };
      try {
        if (!wandWorker.current) {
          wandWorker.current = new Worker(new URL('../workers/image.worker.ts', import.meta.url), {
            type: 'module',
          });
          wandWorker.current.onmessage = (ev: MessageEvent<{ id: number; mask?: ArrayBuffer }>) => {
            const cb = wandPending.current.get(ev.data.id);
            if (!cb) return;
            wandPending.current.delete(ev.data.id);
            cb(ev.data.mask ? new Uint8Array(ev.data.mask) : null);
          };
        }
        const id = ++wandSeq.current;
        wandPending.current.set(id, apply);
        const copy = new Uint8ClampedArray(data);
        wandWorker.current.postMessage(
          { id, type: 'wand', pixels: copy.buffer, w: width, h: height, x: shape.x, y: shape.y, tolerance: tol, contiguous, wrapX: tileX, wrapY: tileY },
          [copy.buffer],
        );
        return;
      } catch {
        next = magicWand(new Uint8ClampedArray(data), width, height, shape.x, shape.y, {
          tolerance: tol,
          contiguous,
          sample: 'composite',
          wrapX: tileX,
          wrapY: tileY,
        });
      }
    }
    setSelMask(combineMask(selection?.mask ?? null, next, selMode));
  };

  const extractRect = (x: number, y: number, w: number, h: number) => {
    const out = new Uint8ClampedArray(w * h * 4);
    if (!active) return out;
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        const sx = x + dx;
        const sy = y + dy;
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
        const si = (sy * width + sx) * 4;
        const di = (dy * w + dx) * 4;
        out[di] = active.pixels[si];
        out[di + 1] = active.pixels[si + 1];
        out[di + 2] = active.pixels[si + 2];
        out[di + 3] = active.pixels[si + 3];
      }
    }
    return out;
  };

  const extractMasked = (
    x: number,
    y: number,
    w: number,
    h: number,
    mask: Uint8Array,
  ) => {
    const out = extractRect(x, y, w, h);
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        const gx = x + dx;
        const gy = y + dy;
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
        if (mask[gy * width + gx]) continue;
        const i = (dy * w + dx) * 4;
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
      }
    }
    return out;
  };

  const clearMaskPixels = (buf: Uint8ClampedArray, mask: Uint8Array) => {
    for (let i = 0; i < mask.length; i += 1) {
      if (!mask[i]) continue;
      const p = i * 4;
      buf[p] = 0;
      buf[p + 1] = 0;
      buf[p + 2] = 0;
      buf[p + 3] = 0;
    }
  };

  const blitContent = (
    buf: Uint8ClampedArray,
    content: { x: number; y: number; w: number; h: number; pixels: Uint8ClampedArray },
  ) => {
    for (let dy = 0; dy < content.h; dy += 1) {
      for (let dx = 0; dx < content.w; dx += 1) {
        const x = content.x + dx;
        const y = content.y + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const si = (dy * content.w + dx) * 4;
        if (content.pixels[si + 3] === 0) continue;
        const di = (y * width + x) * 4;
        buf[di] = content.pixels[si];
        buf[di + 1] = content.pixels[si + 1];
        buf[di + 2] = content.pixels[si + 2];
        buf[di + 3] = content.pixels[si + 3];
      }
    }
  };

  const pushLayerSnap = (): { entry: LayerSnap; redoBefore: Snap[] } | null => {
    if (!active) return null;
    const redoBefore = redoRef.current;
    const entry: LayerSnap = {
      kind: 'layer',
      id: active.id,
      pixels: cloneBuffer(active.pixels),
      mask: active.mask ? cloneBuffer(active.mask) : null,
    };
    undoRef.current.push(entry);
    trimUndo();
    redoRef.current = [];
    syncHist();
    return { entry, redoBefore };
  };

  /** 会写入当前图层像素的操作统一检查：锁定、不可见与蒙版编辑状态下拒绝修改 */
  const blockPixelEdit = (): boolean => {
    if (!active) return true;
    const reason = pixelEditBlock(active, maskEditing);
    if (!reason) return false;
    showToast(EDIT_BLOCK_TOAST[reason]);
    return true;
  };

  const blockAlphaEdit = (): boolean => {
    if (!active?.alphaLock) return false;
    showToast('透明锁已开启，无法修改透明区域');
    return true;
  };

  const onMoveStart = () => {
    if (!active || !selection) return;
    if (blockPixelEdit()) return;
    if (floatingRef.current) {
      moveOrigMask.current = selection.mask.slice();
      moveDelta.current = { x: 0, y: 0 };
      setSelOffset({ x: 0, y: 0 });
      return;
    }
    if (blockAlphaEdit()) return;
    pushLayerSnap();
    moveOrigMask.current = selection.mask.slice();
    moveDelta.current = { x: 0, y: 0 };
    setSelOffset({ x: 0, y: 0 });
    const b = selection.bounds;
    const content = {
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      pixels: extractMasked(b.x, b.y, b.w, b.h, selection.mask),
    };
    const base = cloneBuffer(active.pixels);
    clearMaskPixels(base, selection.mask);
    moveBase.current = base;
    moveContent.current = content;
    active.pixels.set(base);
    blitContent(active.pixels, content);
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const onMoveDelta = (dx: number, dy: number) => {
    if (!active) return;
    if (floatingRef.current) {
      const f = { ...floatingRef.current, x: floatingRef.current.ox + dx, y: floatingRef.current.oy + dy };
      setFloating(f);
      floatingRef.current = f;
      moveDelta.current = { x: dx, y: dy };
      setSelOffset({ x: dx, y: dy });
      recomposite(fullRect(width, height), layers);
      setVersion((v) => v + 1);
      return;
    }
    if (!moveBase.current || !moveContent.current) return;
    moveDelta.current = { x: dx, y: dy };
    setSelOffset({ x: dx, y: dy });
    active.pixels.set(moveBase.current);
    blitContent(active.pixels, {
      ...moveContent.current,
      x: moveContent.current.x + dx,
      y: moveContent.current.y + dy,
    });
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const onMoveEnd = () => {
    const mask = moveOrigMask.current;
    const d = moveDelta.current;
    if (mask && (d.x !== 0 || d.y !== 0)) {
      const shifted = translateMask(mask, width, height, d.x, d.y);
      const sel = makeSelection(shifted, width, height);
      setSelection(sel.bounds.w ? sel : null);
      setSelPath(sel.bounds.w ? selectionPath(shifted, width, height) : null);
    }
    setSelOffset({ x: 0, y: 0 });
    moveBase.current = null;
    moveContent.current = null;
    moveOrigMask.current = null;
    moveDelta.current = { x: 0, y: 0 };
  };

  const copySelection = (cut: boolean) => {
    if (!active || !selection) return;
    if (cut && (blockPixelEdit() || blockAlphaEdit())) return;
    const b = selection.bounds;
    const content = { x: b.x, y: b.y, w: b.w, h: b.h, pixels: extractMasked(b.x, b.y, b.w, b.h, selection.mask) };
    setClipboard(content);
    try {
      const cv = document.createElement('canvas');
      cv.width = b.w;
      cv.height = b.h;
      const cctx = cv.getContext('2d');
      if (cctx && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        cctx.putImageData(new ImageData(new Uint8ClampedArray(content.pixels), b.w, b.h), 0, 0);
        cv.toBlob((blob) => {
          if (blob) {
            void navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
          }
        }, 'image/png');
      }
    } catch {
      // 系统剪贴板不可用时只保留内部剪贴板
    }
    if (cut) {
      pushLayerSnap();
      const mask = selection.mask;
      for (let i = 0; i < mask.length; i += 1) {
        if (!mask[i]) continue;
        const p = i * 4;
        active.pixels[p] = 0;
        active.pixels[p + 1] = 0;
        active.pixels[p + 2] = 0;
        active.pixels[p + 3] = 0;
      }
      paintLayerCanvas(active);
      recomposite(fullRect(width, height), layers);
      setVersion((v) => v + 1);
    }
    showToast(cut ? '已剪切选区' : '已复制选区');
  };

  const pasteSelection = () => {
    if (!clipboard) return;
    pushDoc();
    // 必须是整幅画布缓冲：只有选区大小的缓冲会让 new ImageData 直接抛 IndexSizeError
    const layer = createLayer(width, height, '粘贴图层');
    // 放到画布内的居中位置
    const nx = Math.max(0, Math.min(width - clipboard.w, Math.round((width - clipboard.w) / 2)));
    const ny = Math.max(0, Math.min(height - clipboard.h, Math.round((height - clipboard.h) / 2)));
    blitContent(layer.pixels, { ...clipboard, x: nx, y: ny });
    const next = [layer, ...layers];
    applyDoc(next, layer.id);
    showToast('已粘贴为新图层');
  };

  const pasteFromSystem = async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('unsupported');
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const bmp = await createImageBitmap(blob);
        pushDoc();
        const layer = createLayer(width, height, '系统粘贴', new Uint8ClampedArray(width * height * 4));
        const cv = document.createElement('canvas');
        cv.width = width;
        cv.height = height;
        const ctx = cv.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(bmp, 0, 0);
          layer.pixels.set(ctx.getImageData(0, 0, width, height).data);
        }
        bmp.close();
        applyDoc([layer, ...layers], layer.id);
        showToast('已从系统剪贴板粘贴');
        return;
      }
      showToast('系统剪贴板里没有图片');
    } catch {
      showToast('系统剪贴板不可用');
    }
  };

  const transformSelection = (kind: 'flipH' | 'flipV') => {
    if (!active || !selection) return;
    if (blockPixelEdit() || blockAlphaEdit()) return;
    pushLayerSnap();
    const b = selection.bounds;
    const src = extractMasked(b.x, b.y, b.w, b.h, selection.mask);
    const out = new Uint8ClampedArray(src.length);
    for (let y = 0; y < b.h; y += 1) {
      for (let x = 0; x < b.w; x += 1) {
        const sx = kind === 'flipH' ? b.w - 1 - x : x;
        const sy = kind === 'flipV' ? b.h - 1 - y : y;
        const si = (sy * b.w + sx) * 4;
        const di = (y * b.w + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    clearMaskPixels(active.pixels, selection.mask);
    blitContent(active.pixels, { x: b.x, y: b.y, w: b.w, h: b.h, pixels: out });
    const nm = new Uint8Array(selection.mask.length);
    for (let y = 0; y < b.h; y += 1) {
      for (let x = 0; x < b.w; x += 1) {
        const sx = kind === 'flipH' ? b.w - 1 - x : x;
        const sy = kind === 'flipV' ? b.h - 1 - y : y;
        if (!selection.mask[(b.y + sy) * width + (b.x + sx)]) continue;
        nm[(b.y + y) * width + (b.x + x)] = 1;
      }
    }
    setSelMask(nm);
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const rotateSelection = (clockwise: boolean) => {
    if (!active || !selection) return;
    if (blockPixelEdit() || blockAlphaEdit()) return;
    pushLayerSnap();
    const b = selection.bounds;
    const src = extractMasked(b.x, b.y, b.w, b.h, selection.mask);
    const nw = b.h;
    const nh = b.w;
    const out = new Uint8ClampedArray(nw * nh * 4);
    const nm = new Uint8Array(width * height);
    for (let y = 0; y < nh; y += 1) {
      for (let x = 0; x < nw; x += 1) {
        const sx = clockwise ? y : b.w - 1 - y;
        const sy = clockwise ? b.h - 1 - x : x;
        const si = (sy * b.w + sx) * 4;
        const di = (y * nw + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    clearMaskPixels(active.pixels, selection.mask);
    blitContent(active.pixels, { x: b.x, y: b.y, w: nw, h: nh, pixels: out });
    for (let y = 0; y < nh; y += 1) {
      for (let x = 0; x < nw; x += 1) {
        const sx = clockwise ? y : b.w - 1 - y;
        const sy = clockwise ? b.h - 1 - x : x;
        if (!selection.mask[(b.y + sy) * width + (b.x + sx)]) continue;
        const gx = b.x + x;
        const gy = b.y + y;
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
        nm[gy * width + gx] = 1;
      }
    }
    setSelMask(nm);
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const selInvert = () => selection && setSelMask(invertMask(selection.mask));
  const selClear = () => {
    if (floatingRef.current) confirmFloating();
    setSelection(null);
    setSelPath(null);
  };
  const selGrow = (n: number) => selection && setSelMask(morphMask(selection.mask, width, height, n));
  const featherSelection = (r: number) =>
    selection && setSelMask(featherMask(selection.mask, width, height, r));

  /**
   * 按当前角点重采样，并把结果写进预览画布。
   * 返回「上一帧预览范围 ∪ 本帧预览范围」，调用方只需重绘这一块。
   */
  const paintTransformPreview = (data: TransformData): Rect => {
    const result = warpContent(
      data.pixels,
      data.w,
      data.h,
      data.corners,
      data.mode === 'warp' ? data.bend : 0,
    );
    let c = transformCanvas.current;
    if (!c) {
      c = document.createElement('canvas');
      transformCanvas.current = c;
    }
    if (c.width !== result.width || c.height !== result.height) {
      c.width = result.width;
      c.height = result.height;
    }
    const cctx = c.getContext('2d');
    if (cctx) {
      cctx.putImageData(
        new ImageData(new Uint8ClampedArray(result.pixels), result.width, result.height),
        0,
        0,
      );
    }
    const prev = transformRect.current;
    const next: Rect = {
      x: data.bx + result.originX,
      y: data.by + result.originY,
      w: result.width,
      h: result.height,
    };
    transformRect.current = next;
    return prev ? unionRect(prev, next) : next;
  };

  /** 清掉变换状态；不动图层像素，由调用方决定重绘范围 */
  const clearTransform = () => {
    transformRef.current = null;
    transformCanvas.current = null;
    transformRect.current = null;
    transformOriginal.current = null;
    transformMoveAcc.current = { x: 0, y: 0 };
    setTransformData(null);
  };

  /** 改模式/弯曲强度后同步刷新预览 */
  const updateTransform = (patch: Partial<TransformData>) => {
    const prev = transformRef.current;
    if (!prev) return;
    const next = { ...prev, ...patch };
    transformRef.current = next;
    setTransformData(next);
    recomposite(paintTransformPreview(next), layers);
    setVersion((v) => v + 1);
  };

  const openTransform = () => {
    if (!active || !selection) return;
    if (blockPixelEdit() || blockAlphaEdit()) return;
    if (transformRef.current) return;
    if (floatingRef.current) confirmFloating();
    const b = selection.bounds;
    const pixels = extractMasked(b.x, b.y, b.w, b.h, selection.mask);
    const undoInfo = pushLayerSnap();
    if (!undoInfo) return;
    transformOriginal.current = {
      layerId: active.id,
      pixels: cloneBuffer(active.pixels),
      mask: selection.mask.slice(),
      undoEntry: undoInfo.entry,
      redoBefore: undoInfo.redoBefore,
    };
    // 选区内容先从图层里摘出来，画布上只画实时预览，避免原图和预览叠成两层
    clearMaskPixels(active.pixels, selection.mask);
    transformMoveAcc.current = { x: 0, y: 0 };
    const next: TransformData = {
      pixels,
      w: b.w,
      h: b.h,
      bx: b.x,
      by: b.y,
      mode: 'free',
      bend: 0,
      // 初始四角就是选区包围盒，本身已是整像素
      corners: snapCorners([
        { x: 0, y: 0 },
        { x: b.w, y: 0 },
        { x: b.w, y: b.h },
        { x: 0, y: b.h },
      ]),
      undoEntry: undoInfo.entry,
      redoBefore: undoInfo.redoBefore,
    };
    transformRef.current = next;
    setTransformData(next);
    paintLayerCanvas(active);
    paintTransformPreview(next);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const cancelTransform = () => {
    if (!transformRef.current) return;
    const orig = transformOriginal.current;
    clearTransform();
    // 变换期间可能已经切到别的图层，原始像素要还回摘出内容的那一层
    const target = orig ? layersRef.current.find((l) => l.id === orig.layerId) ?? active : active;
    if (target && orig) {
      target.pixels.set(orig.pixels);
      const sel = makeSelection(orig.mask.slice(), width, height);
      setSelection(sel.bounds.w ? sel : null);
      setSelPath(sel.bounds.w ? selectionPath(orig.mask, width, height) : null);
      paintLayerCanvas(target);
    }
    if (orig && undoRef.current[undoRef.current.length - 1] === orig.undoEntry) {
      undoRef.current.pop();
      redoRef.current = orig.redoBefore;
      syncHist();
    }
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const applyTransform = () => {
    const data = transformRef.current;
    if (!data) return;
    // clearTransform 会把 transformOriginal 清空，先取出来源图层
    const orig = transformOriginal.current;
    const target = (orig ? layersRef.current.find((l) => l.id === orig.layerId) : undefined) ?? active;
    if (!target) return;
    const result = warpContent(
      data.pixels,
      data.w,
      data.h,
      data.corners,
      data.mode === 'warp' ? data.bend : 0,
    );
    const ox = data.bx + result.originX;
    const oy = data.by + result.originY;
    blitContent(target.pixels, {
      x: ox,
      y: oy,
      w: result.width,
      h: result.height,
      pixels: result.pixels,
    });
    // 落点选区按整像素矩形裁进画布，和图层像素严格对齐
    const nx = Math.max(0, ox);
    const ny = Math.max(0, oy);
    const nw = Math.min(width, ox + result.width) - nx;
    const nh = Math.min(height, oy + result.height) - ny;
    clearTransform();
    if (nw > 0 && nh > 0) {
      setSelMask(rectMask(width, height, { x: nx, y: ny, w: nw, h: nh }));
    } else {
      setSelection(null);
      setSelPath(null);
    }
    paintLayerCanvas(target);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };
  const selFill = () => {
    if (!active || !selection) return;
    if (blockPixelEdit()) return;
    pushLayerSnap();
    const mask = selection.mask;
    const c = { ...parseHex(color), a: alpha };
    const alphaLocked = !!active.alphaLock;
    for (let i = 0; i < mask.length; i += 1) {
      if (!mask[i]) continue;
      const p = i * 4;
      if (alphaLocked) {
        if (active.pixels[p + 3] === 0 || c.a === 0) continue;
        active.pixels[p] = c.r;
        active.pixels[p + 1] = c.g;
        active.pixels[p + 2] = c.b;
      } else {
        active.pixels[p] = c.r;
        active.pixels[p + 1] = c.g;
        active.pixels[p + 2] = c.b;
        active.pixels[p + 3] = c.a;
      }
    }
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };
  const selClearPixels = () => {
    if (!active || !selection) return;
    if (blockPixelEdit() || blockAlphaEdit()) return;
    pushLayerSnap();
    clearMaskPixels(active.pixels, selection.mask);
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const adjustSelectionHSL = (dL: number, dS: number) => {
    if (!active || !selection) return;
    if (blockPixelEdit()) return;
    pushLayerSnap();
    const mask = selection.mask;
    for (let i = 0; i < mask.length; i += 1) {
      if (!mask[i]) continue;
      const p = i * 4;
      if (active.pixels[p + 3] === 0) continue;
      const out = adjustPixel(
        { r: active.pixels[p], g: active.pixels[p + 1], b: active.pixels[p + 2], a: active.pixels[p + 3] },
        dL,
        dS,
      );
      active.pixels[p] = out.r;
      active.pixels[p + 1] = out.g;
      active.pixels[p + 2] = out.b;
    }
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
    showToast('已调整选区明度/饱和度');
  };

  const syncFloatCanvas = (f: Floating | null) => {
    if (!f) {
      floatCanvas.current = null;
      return;
    }
    const c = document.createElement('canvas');
    c.width = f.w;
    c.height = f.h;
    const ctx = c.getContext('2d');
    if (ctx) ctx.putImageData(new ImageData(new Uint8ClampedArray(f.pixels), f.w, f.h), 0, 0);
    floatCanvas.current = c;
  };

  const cutToFloating = () => {
    if (!active || !selection) return;
    if (blockPixelEdit() || blockAlphaEdit()) return;
    const undoInfo = pushLayerSnap();
    if (!undoInfo) return;
    const b = selection.bounds;
    const pixels = new Uint8ClampedArray(b.w * b.h * 4);
    const local = new Uint8Array(b.w * b.h);
    for (let y = 0; y < b.h; y += 1) {
      for (let x = 0; x < b.w; x += 1) {
        const li = y * b.w + x;
        if (!selection.mask[(b.y + y) * width + (b.x + x)]) continue;
        local[li] = 1;
        const gi = ((b.y + y) * width + (b.x + x)) * 4;
        const si = li * 4;
        pixels[si] = active.pixels[gi];
        pixels[si + 1] = active.pixels[gi + 1];
        pixels[si + 2] = active.pixels[gi + 2];
        pixels[si + 3] = active.pixels[gi + 3];
      }
    }
    clearMaskPixels(active.pixels, selection.mask);
    const f: Floating = {
      layerId: active.id,
      pixels,
      origPixels: new Uint8ClampedArray(pixels),
      mask: local,
      origMask: selection.mask.slice(),
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      ox: b.x,
      oy: b.y,
      undoEntry: undoInfo.entry,
      redoBefore: undoInfo.redoBefore,
    };
    setFloating(f);
    floatingRef.current = f;
    syncFloatCanvas(f);
    setClipboard({ x: b.x, y: b.y, w: b.w, h: b.h, pixels: new Uint8ClampedArray(pixels) });
    setSelTool('move');
    paintLayerCanvas(active);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
    showToast('已剪切：拖动 / 翻转后点确认');
  };

  const confirmFloating = () => {
    const f = floatingRef.current;
    if (!f) return;
    // 浮动期间可能已经切到别的图层，内容必须写回摘出它的那一层
    const target = layersRef.current.find((l) => l.id === f.layerId) ?? active;
    if (target) {
      blitContent(target.pixels, {
        x: f.x,
        y: f.y,
        w: f.w,
        h: f.h,
        pixels: f.pixels,
      });
      paintLayerCanvas(target);
    }
    setFloating(null);
    floatingRef.current = null;
    syncFloatCanvas(null);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
    showToast('已放置');
  };

  const cancelFloating = () => {
    const f = floatingRef.current;
    if (!f) return;
    const target = layersRef.current.find((l) => l.id === f.layerId) ?? active;
    if (target) {
      blitContent(target.pixels, {
        x: f.ox,
        y: f.oy,
        w: f.w,
        h: f.h,
        pixels: f.origPixels,
      });
      paintLayerCanvas(target);
    }
    setFloating(null);
    floatingRef.current = null;
    syncFloatCanvas(null);
    const sel = makeSelection(f.origMask.slice(), width, height);
    setSelection(sel.bounds.w ? sel : null);
    setSelPath(sel.bounds.w ? selectionPath(f.origMask, width, height) : null);
    if (undoRef.current[undoRef.current.length - 1] === f.undoEntry) {
      undoRef.current.pop();
      redoRef.current = f.redoBefore;
      syncHist();
    }
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  /** 落盘/导出/关画布前把未落定的状态收掉：变换回退（内容回到图层），浮动内容写回来源图层 */
  const settleForPersist = () => {
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
  };

  /** 离开编辑器（返回键）前立即落盘，避免未到期的自动保存定时器被卸载清掉 */
  const flushBeforeLeave = () => {
    if (!project) return;
    settleForPersist();
    persistFrames(
      commitCurrentRef(layersRef.current, activeIdRef.current, groupsRef.current),
      activeFrameIdRef.current,
    );
  };

  /** 切到后台时落盘；变换/浮动选区未落定时不动，等用户回来继续 */
  const flushIfSettled = () => {
    if (!project || transformRef.current || floatingRef.current) return;
    persistFrames(
      commitCurrentRef(layersRef.current, activeIdRef.current, groupsRef.current),
      activeFrameIdRef.current,
    );
  };

  const flushRef = useRef(flushBeforeLeave);
  flushRef.current = flushBeforeLeave;
  const flushSettledRef = useRef(flushIfSettled);
  flushSettledRef.current = flushIfSettled;

  useEffect(() => {
    setEditorFlush(() => flushRef.current());
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSettledRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      setEditorFlush(null);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const flipFloating = (horizontal: boolean) => {
    if (!floating) return;
    const { w, h, pixels, mask } = floating;
    const out = new Uint8ClampedArray(pixels.length);
    const mout = new Uint8Array(mask.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const sx = horizontal ? w - 1 - x : x;
        const sy = horizontal ? y : h - 1 - y;
        const si = (sy * w + sx) * 4;
        const di = (y * w + x) * 4;
        out[di] = pixels[si];
        out[di + 1] = pixels[si + 1];
        out[di + 2] = pixels[si + 2];
        out[di + 3] = pixels[si + 3];
        mout[y * w + x] = mask[sy * w + sx];
      }
    }
    const f = { ...floating, pixels: out, mask: mout };
    setFloating(f);
    floatingRef.current = f;
    syncFloatCanvas(f);
    const gm = new Uint8Array(width * height);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!mout[y * w + x]) continue;
        const gx = f.x + x;
        const gy = f.y + y;
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
        gm[gy * width + gx] = 1;
      }
    }
    const sel = makeSelection(gm, width, height);
    setSelection(sel.bounds.w ? sel : null);
    setSelPath(sel.bounds.w ? selectionPath(gm, width, height) : null);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const rotateFloating = (clockwise: boolean) => {
    if (!floating) return;
    const { w, h, pixels, mask } = floating;
    const nw = h;
    const nh = w;
    const out = new Uint8ClampedArray(pixels.length);
    const mout = new Uint8Array(mask.length);
    for (let y = 0; y < nh; y += 1) {
      for (let x = 0; x < nw; x += 1) {
        const sx = clockwise ? y : w - 1 - y;
        const sy = clockwise ? h - 1 - x : x;
        const si = (sy * w + sx) * 4;
        const di = (y * nw + x) * 4;
        out[di] = pixels[si];
        out[di + 1] = pixels[si + 1];
        out[di + 2] = pixels[si + 2];
        out[di + 3] = pixels[si + 3];
        mout[y * nw + x] = mask[sy * w + sx];
      }
    }
    const f = { ...floating, w: nw, h: nh, pixels: out, mask: mout };
    setFloating(f);
    floatingRef.current = f;
    syncFloatCanvas(f);
    const gm = new Uint8Array(width * height);
    for (let y = 0; y < nh; y += 1) {
      for (let x = 0; x < nw; x += 1) {
        if (!mout[y * nw + x]) continue;
        const gx = f.x + x;
        const gy = f.y + y;
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
        gm[gy * width + gx] = 1;
      }
    }
    const sel = makeSelection(gm, width, height);
    setSelection(sel.bounds.w ? sel : null);
    setSelPath(sel.bounds.w ? selectionPath(gm, width, height) : null);
    recomposite(fullRect(width, height), layers);
    setVersion((v) => v + 1);
  };

  const cancelRecentStroke = () => {
    if (!strokeActive.current) return;
    const snap = undoRef.current.pop();
    if (snap && snap.kind === 'layer') {
      restore(snap);
      syncHist();
    }
    strokeActive.current = false;
  };

  const onStrokeEnd = () => {
    strokeActive.current = false;
  };

  const clearFrameHistory = () => {
    undoRef.current = [];
    redoRef.current = [];
    strokeActive.current = false;
    syncHist();
  };

  const loadFrame = (nextFrames: Frame[], frame: Frame, persist = true) => {
    let target = frame;
    let list = nextFrames;
    if (target.layers.length === 0) {
      const layer = createLayer(width, height, '图层 1');
      target = { ...target, layers: [layer], activeLayerId: layer.id };
      list = nextFrames.map((item) => (item.id === target.id ? target : item));
    }
    framesRef.current = list;
    setFrames(list);
    activeFrameIdRef.current = target.id;
    setActiveFrameId(target.id);
    layersRef.current = target.layers;
    setLayers(target.layers);
    setActiveId(
      target.activeLayerId && target.layers.some((layer) => layer.id === target.activeLayerId)
        ? target.activeLayerId
        : target.layers[0].id,
    );
    setGroups(target.groups ?? []);
    clearFrameHistory();
    setMaskEditing(false);
    setSelection(null);
    setSelPath(null);
    setFloating(null);
    floatingRef.current = null;
    syncFloatCanvas(null);
    rebuild(target.layers);
    if (persist) persistFrames(list, target.id);
  };

  const switchFrame = (id: string) => {
    if (playing || id === activeFrameIdRef.current) return;
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
    const committed = commitCurrentRef();
    const target = committed.find((frame) => frame.id === id);
    if (target) loadFrame(committed, target);
  };

  const addFrame = () => {
    if (playing) return;
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
    const committed = commitCurrentRef();
    const index = Math.max(0, committed.findIndex((frame) => frame.id === activeFrameIdRef.current));
    const frame = createFrame(width, height, undefined, `帧 ${committed.length + 1}`);
    const nextFrames = [...committed];
    nextFrames.splice(index + 1, 0, frame);
    loadFrame(nextFrames, frame);
    setFramePanelOpen(true);
  };

  const duplicateFrame = () => {
    if (playing) return;
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
    const committed = commitCurrentRef();
    const index = Math.max(0, committed.findIndex((frame) => frame.id === activeFrameIdRef.current));
    const source = committed[index];
    if (!source) return;
    const copy = cloneFrame(source, width, height, `${source.name || `帧 ${index + 1}`} 副本`);
    const nextFrames = [...committed];
    nextFrames.splice(index + 1, 0, copy);
    loadFrame(nextFrames, copy);
  };

  const deleteFrame = () => {
    if (playing) return;
    if (framesRef.current.length <= 1) {
      showToast('至少保留一帧');
      return;
    }
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) {
      setFloating(null);
      floatingRef.current = null;
      syncFloatCanvas(null);
    }
    const index = Math.max(0, framesRef.current.findIndex((frame) => frame.id === activeFrameIdRef.current));
    const nextFrames = framesRef.current.filter((frame) => frame.id !== activeFrameIdRef.current);
    const target = nextFrames[Math.min(index, nextFrames.length - 1)];
    if (target) loadFrame(nextFrames, target);
    if (nextFrames.length <= 1) setFramePanelOpen(false);
  };

  const openFramePanel = () => {
    if (playing) return;
    // 变换/浮动选区未落定时不能把「内容已被摘走」的中间态写进帧列表
    settleForPersist();
    const committed = commitCurrentRef(layers, activeId, groups);
    setFrames([...committed]);
    setFramePanelOpen(true);
  };

  const toggleFramePanel = () => {
    if (framePanelOpen) {
      setFramePanelOpen(false);
      return;
    }
    openFramePanel();
  };

  const moveFrame = (direction: -1 | 1) => {
    if (playing) return;
    settleForPersist();
    const committed = commitCurrentRef();
    const index = committed.findIndex((frame) => frame.id === activeFrameIdRef.current);
    const to = index + direction;
    if (index < 0 || to < 0 || to >= committed.length) return;
    const nextFrames = [...committed];
    const [item] = nextFrames.splice(index, 1);
    nextFrames.splice(to, 0, item);
    framesRef.current = nextFrames;
    setFrames(nextFrames);
    persistFrames(nextFrames, activeFrameIdRef.current);
  };

  const togglePlayback = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (transformRef.current) cancelTransform();
    if (floatingRef.current) confirmFloating();
    commitCurrentRef();
    setPlaying(true);
  };

  const wasPlayingRef = useRef(false);
  useEffect(() => {
    if (!playing) return;
    const ctx = composite.getContext('2d');
    if (!ctx) return;
    let index = Math.max(
      0,
      framesRef.current.findIndex((frame) => frame.id === activeFrameIdRef.current),
    );
    const showFrame = (i: number) => {
      const list = framesRef.current;
      if (list.length === 0) return;
      const frame = list[i % list.length];
      if (!frame || frame.layers.length === 0) return;
      const pixels = compositeLayers(frame.layers, width, height, bgColor);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
      ctx.restore();
      setRenderTick((v) => v + 1);
    };
    showFrame(index);
    const timer = window.setInterval(() => {
      const count = framesRef.current.length;
      if (count === 0) return;
      index = (index + 1) % count;
      showFrame(index);
    }, Math.max(16, Math.round(1000 / clampFps(frameFps))));
    return () => window.clearInterval(timer);
  }, [playing, frameFps, width, height, bgColor]);

  useEffect(() => {
    if (wasPlayingRef.current && !playing) rebuild(layersRef.current);
    wasPlayingRef.current = playing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const pickAt = (x: number, y: number) => {
    cancelRecentStroke();
    const ctx = composite.getContext('2d');
    if (!ctx) return;
    const d = ctx.getImageData(x, y, 1, 1).data;
    if (d[3] === 0) return;
    const hex = toHex({ r: d[0], g: d[1], b: d[2], a: d[3] });
    setColor(hex);
    setAlpha(d[3]);
    rememberColor(hex);
    showToast(`已取色 ${hex}`);
  };

  const toggleFitZoom = () => {
    const fit = clampZoom(Math.min((vp.w - 24) / width, (vp.h - 24) / height));
    const next = Math.abs(zoom - fit) < Math.max(0.02, fit * 0.02) ? 1 : fit;
    setZoom(Math.round(next * 100) / 100);
    setPan({ x: (vp.w - width * next) / 2, y: (vp.h - height * next) / 2 });
  };

  const lastStrokeAt = useRef(0);

  const onDoubleTap = () => {
    if (tool === 'select' && selTool === 'polygon') {
      setPolyCloseToken((v) => v + 1);
      return;
    }
    if (performance.now() - lastStrokeAt.current > 1500) {
      toggleFitZoom();
      return;
    }
    for (let i = 0; i < 2; i += 1) {
      const snap = undoRef.current[undoRef.current.length - 1];
      if (!snap || snap.kind !== 'layer') break;
      undoRef.current.pop();
      restore(snap);
    }
    syncHist();
    strokeActive.current = false;
    toggleFitZoom();
  };

  const mergeDown = (id?: string) => {
    const target = id ? layers.find((l) => l.id === id) : active;
    if (!target) return;
    const idx = layers.findIndex((l) => l.id === target.id);
    if (idx < 0 || idx >= layers.length - 1) {
      showToast('最底层无法向下合并');
      return;
    }
    pushDoc();
    const below = layers[idx + 1];
    // compositeLayers 的输入第 0 个最后绘制（最上层），所以顺序必须是 [target, below]
    const merged = compositeLayers([target, below], width, height);
    const layer = createLayer(width, height, below.name, merged);
    // 两层的不透明度与混合模式都已经烘进合并结果，新图层不能再乘一次
    layer.opacity = 1;
    layer.blend = 'normal';
    layer.visible = below.visible || target.visible;
    const next = [...layers];
    next.splice(idx, 2, layer);
    applyDoc(next, layer.id);
  };

  // 打开转场：飞行阶段整体隐藏，落位后淡入；关闭转场：退场时界面先淡出
  const edClass = !transition
    ? ''
    : transition.kind === 'open'
      ? transition.phase === 'reveal'
        ? ' ed-enter'
        : ' ed-hidden'
      : transition.phase === 'exit'
        ? ' ed-exit'
        : '';
  // 打开转场的退场阶段它先挂在图库下层
  const edUnder = screen === 'library' ? ' ed-under' : '';

  return (
    <div className={`ed${edClass}${edUnder}`}>
      <header className="ed-top">
        <button className="icon-btn" aria-label="关闭并保存" onClick={saveAndClose}>
          <Close size={22} />
        </button>

        <div className="seg">
          <button
            className="icon-btn chev"
            aria-label="上一个图层"
            disabled={playing || layers.length < 2}
            onClick={() => {
              if (playing || layers.length < 2) return;
              setActiveId(layers[(activeIndex + 1) % layers.length].id);
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button className="chip" disabled={playing} onClick={() => setSheet('layers')}>
            <LayersIcon size={16} />
            <span>{active?.name ?? '图层'}</span>
          </button>
          <button
            className="icon-btn chev"
            aria-label="下一个图层"
            disabled={playing || layers.length < 2}
            onClick={() => {
              if (playing || layers.length < 2) return;
              setActiveId(layers[(activeIndex - 1 + layers.length) % layers.length].id);
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="spacer" />

        <button
          className={`icon-btn ${gridOn ? 'accent' : ''}`}
          aria-label="网格"
          onClick={() => setSheet('grid')}
        >
          <Grid size={21} />
        </button>
        <div className="mode-wrap">
          <button ref={moreBtnRef} className="icon-btn" aria-label="更多" onClick={() => setMoreMenu((v) => !v)}>
            <More size={21} />
          </button>
          <DropMenu anchorRef={moreBtnRef} open={moreMenu} onClose={() => setMoreMenu(false)} direction="down">
            {frames.length <= 1 ? (
              <button onClick={() => { setMoreMenu(false); addFrame(); }}>转为动画（添加帧）</button>
            ) : (
              <button disabled={playing} onClick={() => { setMoreMenu(false); openFramePanel(); }}>帧管理</button>
            )}
            <button onClick={() => { setMoreMenu(false); imageImportRef.current?.click(); }}>导入图片</button>
            <button onClick={() => { setMoreMenu(false); setSheet('overlay'); }}>参考底图</button>
            <button onClick={() => { setMoreMenu(false); setSheet('effects'); }}>噪点 / 效果</button>
            <button onClick={() => { setMoreMenu(false); setSheet('export'); }}>导出 PNG</button>
            <button onClick={() => { setMoreMenu(false); setSheet('exportFrames'); }}>导出序列帧</button>
            <button onClick={() => { setMoreMenu(false); setSheet('exportSprite'); }}>导出精灵表</button>
            <div className="mode-divider" />
            <button onClick={() => { setMoreMenu(false); openCrop(); }}>裁剪 / 调整画布</button>
            <button onClick={() => { setMoreMenu(false); setSheet('resizeImage'); }}>修改图像大小</button>
          </DropMenu>
        </div>
        <button className="icon-btn accent" aria-label="保存" onClick={saveAndClose}>
          <Check size={23} />
        </button>
      </header>

      <div className="ed-body">
        <div className={crop ? 'stage-wrap above-scrim' : 'stage-wrap'}>
          <CanvasStage
            width={width}
            height={height}
            source={composite}
            version={version + renderTick}
            activePixels={active && !active.locked ? (maskEditing && active.mask ? active.mask : active.pixels) : null}
            tool={tool}
            color={maskEditing ? '#FFFFFF' : color}
            alpha={alpha}
            brush={brush}
            zoom={zoom}
            pan={pan}
            shadeL={deltaL}
            shadeS={deltaS}
            gridColor={gridColor}
            gridOn={gridOn}
            gridStep={gridStep}
            pixelPerfect={pixelPerfect}
            alphaLock={active?.alphaLock ?? false}
            dropSize={dropSize}
            polyUndoToken={polyUndoToken}
            polyCloseToken={polyCloseToken}
            transformCorners={
              transformData
                ? transformData.corners.map((c) => ({ x: transformData.bx + c.x, y: transformData.by + c.y }))
                : null
            }
            onTransformCorner={(index, x, y) => {
              const prev = transformRef.current;
              if (!prev) return;
              // 指针位置先吸附到整像素边界，再参与尺寸计算
              const nx = Math.round(x - prev.bx);
              const ny = Math.round(y - prev.by);
              const corners = [...prev.corners] as [Pt, Pt, Pt, Pt];
              if (prev.mode === 'free') {
                const anchor = corners[(index + 2) % 4];
                const aspect = prev.h > 0 ? prev.w / prev.h : 1;
                const rawW = Math.abs(nx - anchor.x);
                const rawH = Math.abs(ny - anchor.y);
                // 宽高都取整：锁定比例后底/右边缘才不会落在半像素上
                const w = Math.max(1, Math.round(Math.max(rawW, rawH * aspect)));
                const h = Math.max(1, Math.round(w / aspect));
                const minX = Math.min(anchor.x, anchor.x + (nx < anchor.x ? -w : w));
                const minY = Math.min(anchor.y, anchor.y + (ny < anchor.y ? -h : h));
                corners[0] = { x: minX, y: minY };
                corners[1] = { x: minX + w, y: minY };
                corners[2] = { x: minX + w, y: minY + h };
                corners[3] = { x: minX, y: minY + h };
              } else {
                corners[index] = { x: nx, y: ny };
              }
              const next = { ...prev, corners: snapCorners(corners) };
              transformRef.current = next;
              setTransformData(next);
              recomposite(paintTransformPreview(next), layers);
              setVersion((v) => v + 1);
            }}
            onTransformMove={(dx, dy) => {
              const prev = transformRef.current;
              if (!prev) return;
              // 累积小数位移，只在跨过整像素时才移动：既不漂移也不抖
              const acc = transformMoveAcc.current;
              acc.x += dx;
              acc.y += dy;
              const ix = Math.round(acc.x);
              const iy = Math.round(acc.y);
              if (ix === 0 && iy === 0) return;
              acc.x -= ix;
              acc.y -= iy;
              const next = {
                ...prev,
                corners: prev.corners.map((c) => ({ x: c.x + ix, y: c.y + iy })) as [
                  Pt,
                  Pt,
                  Pt,
                  Pt,
                ],
              };
              transformRef.current = next;
              setTransformData(next);
              recomposite(paintTransformPreview(next), layers);
              setVersion((v) => v + 1);
            }}
            gestureUndo={loadSettings().gestureUndo}
            gestureRedo={loadSettings().gestureRedo}
            gestureDoubleTap={loadSettings().gestureDoubleTap}
            hand={hand}
            selection={transformData || playing ? null : selection}
            selPath={transformData || playing ? null : selPath}
            selTool={selTool}
            selOffset={selOffset}
            bucketTolerance={Math.round(threshold * 2.55)}
            contiguous={contiguous}
            bucketAll={bucketAll}
            tileX={tileX}
            tileY={tileY}
            onionLayers={onionLayers}
            reference={
              overlay && overlay.visible && overlayImg.current
                ? {
                    image: overlayImg.current,
                    x: overlay.x ?? 0,
                    y: overlay.y ?? 0,
                    scale: overlay.scale ?? 1,
                    opacity: overlay.opacity,
                    visible: overlay.visible,
                    locked: overlay.locked !== false,
                    z: overlay.z === 'above' ? 'above' : 'below',
                    onChange: (t) => {
                      const cur = overlayRef.current;
                      if (!cur) return;
                      const next = { ...cur, ...t };
                      overlayRef.current = next;
                      setOverlay(next);
                    },
                    onCommit: (t) => {
                      const cur = overlayRef.current;
                      if (!cur) return;
                      persistOverlay({ ...cur, ...t });
                    },
                  }
                : null
            }
            playing={playing}
            crop={
              crop
                ? {
                    rect: crop.rect,
                    lock: crop.lock,
                    onChange: (rect) => setCrop((c) => (c ? { ...c, rect, anchor: null } : c)),
                  }
                : null
            }
            onSelectShape={handleSelectShape}
            onMoveStart={onMoveStart}
            onMoveDelta={onMoveDelta}
            onMoveEnd={onMoveEnd}
            onUndo={() => {
              cancelRecentStroke();
              undo();
            }}
            onRedo={redo}
            onDoubleTap={onDoubleTap}
            onLongPressPick={pickAt}
            onStrokeEnd={onStrokeEnd}
            onZoom={setZoom}
            onPan={setPan}
            onBeginStroke={beginStroke}
            onDirty={handleDirty}
            onViewport={(vw, vh) => {
              if (centered.current) return;
              centered.current = true;
              setVp({ w: vw, h: vh });
              setPan({ x: (vw - width * zoom) / 2, y: (vh - height * zoom) / 2 });
            }}
            onPick={(hex, pickedAlpha) => {
              setColor(hex);
              setAlpha(pickedAlpha);
              rememberColor(hex);
              showToast(`已取色 ${hex}`);
            }}
          />
          {overlay && overlay.visible && overlay.locked === false && !crop && (
            <button
              className="ref-pin-btn"
              onClick={() => {
                const cur = overlayRef.current;
                if (!cur) return;
                persistOverlay({ ...cur, locked: true });
              }}
            >
              固定参考图
            </button>
          )}
          <div className="tile-toggles" role="group" aria-label="平铺">
            <button
              className={`tile-chip ${tileX ? 'on' : ''}`}
              aria-pressed={tileX}
              aria-label="X 轴平铺"
              title="X 轴平铺：绘制左右环绕，并横向重复预览"
              onClick={() => setTileX((v) => !v)}
            >
              X 平铺
            </button>
            <button
              className={`tile-chip ${tileY ? 'on' : ''}`}
              aria-pressed={tileY}
              aria-label="Y 轴平铺"
              title="Y 轴平铺：绘制上下环绕，并纵向重复预览"
              onClick={() => setTileY((v) => !v)}
            >
              Y 平铺
            </button>
          </div>
          {fps > 0 && <div className="fps-meter">{fps} FPS</div>}
          {tool === 'select' && selection && (
            <button className="canvas-clear" onClick={selClear}>
              清除选区
            </button>
          )}
          <button
            className="canvas-help icon-btn"
            aria-label="帮助"
            onClick={() => setSheet('help')}
          >
            <Help size={20} />
          </button>
        </div>
      </div>

      {frames.length > 1 && (
        <div className={`frame-dock ${framePanelOpen ? 'open' : ''}`}>
          {framePanelOpen && (
            <div className="frame-panel">
              <div className="frame-thumbs" role="tablist" aria-label="帧列表">
                {displayFrames.map((frame, index) => (
                  <button
                    key={frame.id}
                    className={`frame-thumb-tab ${frame.id === activeFrameId ? 'on' : ''}`}
                    disabled={playing}
                    aria-label={`第 ${index + 1} 帧`}
                    aria-pressed={frame.id === activeFrameId}
                    title={frame.name ?? `帧 ${index + 1}`}
                    onClick={() => switchFrame(frame.id)}
                  >
                    <span className="frame-thumb-box">
                      <FrameThumb
                        frame={frame}
                        width={width}
                        height={height}
                        bgColor={bgColor}
                        tick={version}
                      />
                    </span>
                    <span className="frame-thumb-index">{index + 1}</span>
                  </button>
                ))}
              </div>
              <div className="frame-actions">
                <button className="frame-btn" disabled={playing} onClick={addFrame} aria-label="新增帧" title="新增帧">
                  <Plus size={16} />
                </button>
                <button className="frame-btn" disabled={playing} onClick={duplicateFrame} aria-label="复制帧" title="复制帧">
                  <Copy size={16} />
                </button>
                <button
                  className="frame-btn danger"
                  disabled={playing || frames.length <= 1}
                  onClick={deleteFrame}
                  aria-label="删除帧"
                  title="删除帧"
                >
                  <Trash size={16} />
                </button>
                <button
                  className="frame-btn"
                  disabled={playing || activeFrameIndex <= 0}
                  onClick={() => moveFrame(-1)}
                  aria-label="当前帧前移"
                  title="当前帧前移"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  className="frame-btn"
                  disabled={playing || activeFrameIndex >= frames.length - 1}
                  onClick={() => moveFrame(1)}
                  aria-label="当前帧后移"
                  title="当前帧后移"
                >
                  <ChevronRight size={16} />
                </button>
                <label className="frame-fps">
                  帧率
                  <NumberInput
                    value={frameFps}
                    min={FPS.min}
                    max={FPS.max}
                    onCommit={setFrameFps}
                    disabled={playing}
                    ariaLabel="帧率"
                  />
                  fps
                </label>
                <button
                  className={`frame-btn ${onion.enabled ? 'on' : ''}`}
                  aria-pressed={onion.enabled}
                  aria-label="洋葱皮"
                  title="洋葱皮"
                  onClick={() => setOnion((prev) => ({ ...prev, enabled: !prev.enabled }))}
                >
                  <Onion size={16} />
                </button>
                <button
                  className="frame-btn"
                  aria-label="洋葱皮设置"
                  title="洋葱皮设置"
                  onClick={() => setSheet('onion')}
                >
                  <Gear size={16} />
                </button>
              </div>
            </div>
          )}
          <div className="frame-collapsed">
            <button
              className={`frame-play-btn ${playing ? 'on' : ''}`}
              aria-label={playing ? '暂停' : '播放'}
              title={playing ? '暂停' : '播放'}
              onClick={togglePlayback}
            >
              {playing ? '⏸' : '▶'}
            </button>
            <button
              className="frame-summary"
              aria-expanded={framePanelOpen}
              aria-label="帧管理"
              onClick={toggleFramePanel}
            >
              <span>帧 {activeFrameIndex + 1}/{frames.length}</span>
              <span className={`frame-chevron ${framePanelOpen ? 'open' : ''}`}>▾</span>
            </button>
          </div>
        </div>
      )}

      {tool === 'select' && !transformData ? (
        <div className="sel-bar">
          <div className="mode-wrap">
            <button ref={toolBtnRef} className="sel-mode" onClick={() => setToolMenu((v) => !v)} aria-label="选区工具">
              {selTool === 'rect' && <RectIcon size={17} />}
              {selTool === 'ellipse' && <Ellipse size={17} />}
              {selTool === 'lasso' && <Lasso size={17} />}
              {selTool === 'wand' && <Wand size={17} />}
              {selTool === 'move' && <Move size={17} />}
              <span>{{ rect: '矩形', ellipse: '椭圆', lasso: '套索', polygon: '多边形', wand: '魔棒', move: '移动' }[selTool]}</span>
              <span className={`mode-chev ${toolMenu ? 'open' : ''}`}>›</span>
            </button>
            <DropMenu anchorRef={toolBtnRef} open={toolMenu} onClose={() => setToolMenu(false)}>
                  {([
                    ['rect', '矩形', <RectIcon size={16} key="r" />],
                    ['ellipse', '椭圆', <Ellipse size={16} key="e" />],
                    ['lasso', '套索', <Lasso size={16} key="l" />],
                    ['polygon', '多边形', <Lasso size={16} key="p" />],
                    ['wand', '魔棒', <Wand size={16} key="w" />],
                    ['move', '移动', <Move size={16} key="m" />],
                  ] as [SelectTool, string, ReactNode][]).map(([id, label, icon]) => (
                    <button
                      key={id}
                      className={selTool === id ? 'on' : ''}
                      onClick={() => {
                        setSelTool(id);
                        setTool('select');
                        setToolMenu(false);
                      }}
                    >
                      <span className="mm-left">{icon}{label}</span>
                      {selTool === id && <Check size={15} />}
                    </button>
                  ))}
                  <div className="mode-divider" />
                  <button
                    onClick={() => {
                      setSelMask(new Uint8Array(width * height).fill(1));
                      setToolMenu(false);
                    }}
                  >
                    全选
                  </button>
                  <button
                    onClick={() => {
                      selInvert();
                      setToolMenu(false);
                    }}
                  >
                    反选
                  </button>
            </DropMenu>
          </div>
          <div className="sel-sep" />
          <div className="mode-wrap">
            <button
              ref={modeBtnRef}
              className="sel-mode"
              onClick={() => setModeMenu((v) => !v)}
              aria-label="选区模式"
            >
              {{ new: '新建', add: '增加', sub: '减去', intersect: '交集' }[selMode]}
              <span className={`mode-chev ${modeMenu ? 'open' : ''}`}>›</span>
            </button>
            <DropMenu anchorRef={modeBtnRef} open={modeMenu} onClose={() => setModeMenu(false)}>
                  {(['new', 'add', 'sub', 'intersect'] as SelMode[]).map((m) => (
                    <button
                      key={m}
                      className={selMode === m ? 'on' : ''}
                      onClick={() => {
                        setSelMode(m);
                        setModeMenu(false);
                      }}
                    >
                      {{ new: '新建', add: '增加', sub: '减去', intersect: '交集' }[m]}
                      {selMode === m && <Check size={15} />}
                    </button>
                  ))}
            </DropMenu>
          </div>
          {selTool === 'wand' && (
            <div className="wand-threshold">
              <span>阈值</span>
              <input
                type="range"
                min={0}
                max={100}
                value={wandThreshold}
                aria-label="魔棒阈值"
                onChange={(e) => setWandThreshold(Number(e.target.value))}
              />
              <span className="val">{wandThreshold}%</span>
            </div>
          )}
          <button className="sel-btn" disabled={!selection || !!floating} onClick={openTransform}>
            <Move size={22} />
            <span>变换</span>
          </button>
          {selTool === 'polygon' && !floating && (
            <button className="sel-btn" onClick={() => setPolyUndoToken((v) => v + 1)}>
              <Undo size={22} />
              <span>撤销点</span>
            </button>
          )}
          <button className="sel-btn" disabled={!selection} onClick={() => featherSelection(2)}>
            <Sparkles size={22} />
            <span>羽化</span>
          </button>
          {floating ? (
            <>
              <div className="sel-sep" />
              <button className="sel-btn" onClick={() => setSelTool('move')}>
                <Move size={22} />
                <span>移动</span>
              </button>
              <button className="sel-btn" onClick={() => flipFloating(true)}>
                <FlipH size={22} />
                <span>水平翻转</span>
              </button>
              <button className="sel-btn" onClick={() => flipFloating(false)}>
                <FlipV size={22} />
                <span>垂直翻转</span>
              </button>
              <button className="sel-btn" onClick={() => rotateFloating(false)}>
                <span className="rot">↺</span>
                <span>左转</span>
              </button>
              <button className="sel-btn" onClick={() => rotateFloating(true)}>
                <span className="rot">↻</span>
                <span>右转</span>
              </button>
              <div className="sel-sep" />
              <button className="sel-btn" onClick={confirmFloating}>
                <Check size={22} />
                <span>确认</span>
              </button>
              <button className="sel-btn" onClick={cancelFloating}>
                <Close size={22} />
                <span>取消</span>
              </button>
            </>
          ) : selection ? (
            <>
              <div className="sel-sep" />
              <button className="sel-btn" onClick={() => copySelection(false)}>
                <Copy size={22} />
                <span>复制</span>
              </button>
              <button className="sel-btn" onClick={cutToFloating}>
                <Cut size={22} />
                <span>剪切</span>
              </button>
              {clipboard && (
                <button className="sel-btn" onClick={pasteSelection}>
                  <Paste size={22} />
                  <span>粘贴</span>
                </button>
              )}
              <button className="sel-btn" onClick={selFill}>
                <Bucket size={22} />
                <span>填充</span>
              </button>
              <button className="sel-btn" onClick={selClearPixels}>
                <Eraser size={22} />
                <span>清除</span>
              </button>
              <button className="sel-btn" onClick={() => selGrow(1)}>
                <Expand size={22} />
                <span>扩展</span>
              </button>
              <button className="sel-btn" onClick={() => selGrow(-1)}>
                <Shrink size={22} />
                <span>收缩</span>
              </button>
              <button className="sel-btn" onClick={() => transformSelection('flipH')}>
                <FlipH size={22} />
                <span>水平翻转</span>
              </button>
              <button className="sel-btn" onClick={() => transformSelection('flipV')}>
                <FlipV size={22} />
                <span>垂直翻转</span>
              </button>
              <button className="sel-btn" onClick={() => rotateSelection(true)}>
                <span className="rot">↻</span>
                <span>旋转90°</span>
              </button>
              <button className="sel-btn" onClick={() => void pasteFromSystem()}>
                <Paste size={22} />
                <span>系统粘贴</span>
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <div className={`param-row ${tool === 'shade' ? 'shade' : ''}`} style={transformData ? { display: 'none' } : undefined}>


        {(tool === 'pencil' || tool === 'eraser') && (
          <>
            <span>尺寸</span>
            <input
              type="range"
              min={BRUSH.min}
              max={BRUSH.max}
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
            />
            <NumberInput
              className="num-input"
              value={brush}
              min={BRUSH.min}
              max={BRUSH.max}
              onCommit={setBrush}
              ariaLabel="笔刷尺寸"
            />
            <span className="muted">px</span>
            {tool === 'pencil' && (
              <button
                className={`toggle ${pixelPerfect ? 'on' : ''}`}
                onClick={() => setPixelPerfect((v) => !v)}
              >
                <span className="dot">{pixelPerfect ? <Check size={11} /> : null}</span>
                像素完美
              </button>
            )}
          </>
        )}
        {tool === 'bucket' && (
          <>
            <span>阈值</span>
            <input
              type="range"
              min={0}
              max={100}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
            <span className="val">{threshold}%</span>
            <button
              className={`chipbtn ${contiguous ? 'on' : ''}`}
              onClick={() => setContiguous((v) => !v)}
            >
              {contiguous ? '连续' : '全局'}
            </button>
            <button
              className={`chipbtn ${bucketAll ? 'on' : ''}`}
              onClick={() => setBucketAll((v) => !v)}
            >
              {bucketAll ? '全部图层' : '当前层'}
            </button>
          </>
        )}
        {tool === 'dropper' && (
          <>
            <span>取样</span>
            <button className={`chipbtn ${dropSize === 1 ? 'on' : ''}`} onClick={() => setDropSize(1)}>
              1×1
            </button>
            <button className={`chipbtn ${dropSize === 3 ? 'on' : ''}`} onClick={() => setDropSize(3)}>
              3×3
            </button>
            <span className="muted">合成结果</span>
          </>
        )}
        {tool === 'shade' && (
          <div className="shade-params">
            <div className="shade-line">
              <span className="plabel">尺寸</span>
              <input
                type="range"
                min={BRUSH.min}
                max={BRUSH.max}
                value={brush}
                onChange={(e) => setBrush(Number(e.target.value))}
                aria-label="明度笔刷尺寸"
              />
              <NumberInput
                className="num-input"
                value={brush}
                min={BRUSH.min}
                max={BRUSH.max}
                onCommit={setBrush}
                ariaLabel="笔刷尺寸"
              />
              <span className="pval">px</span>
            </div>
            <div className="shade-line">
              <span className="plabel">明度</span>
              <input
                type="range"
                min={-100}
                max={100}
                value={deltaL}
                onChange={(e) => setDeltaL(Number(e.target.value))}
                aria-label="明度增量"
              />
              <span className="pval">{deltaL}</span>
            </div>
            <div className="shade-line">
              <span className="plabel">饱和</span>
              <input
                type="range"
                min={-100}
                max={100}
                value={deltaS}
                onChange={(e) => setDeltaS(Number(e.target.value))}
                aria-label="饱和度增量"
              />
              <span className="pval">{deltaS}</span>
            </div>
          </div>
        )}
        </div>
      )}

      {transformData && (
        <div className="transform-bar">
          <div className="row" style={{ borderBottom: 0, gap: 6 }}>
            {(['free', 'distort', 'warp'] as const).map((m) => (
              <button
                key={m}
                className={`chipbtn ${transformData.mode === m ? 'on' : ''}`}
                onClick={() => updateTransform({ mode: m })}
              >
                {{ free: '自由', distort: '扭曲', warp: '变形' }[m]}
              </button>
            ))}
            {transformData.mode === 'warp' && (
              <>
                <span className="muted">弯曲</span>
                <input
                  type="range"
                  min={-20}
                  max={20}
                  value={transformData.bend}
                  onChange={(e) => updateTransform({ bend: Number(e.target.value) })}
                />
                <span className="val">{transformData.bend}</span>
              </>
            )}
            <button className="chipbtn" onClick={cancelTransform}>取消</button>
            <button className="primary" style={{ marginLeft: 'auto' }} onClick={applyTransform}>应用</button>
          </div>
        </div>
      )}

      <div className="palette">
        <button className="wheel-btn" aria-label="颜色" onClick={() => setSheet('color')}>
          <span style={{ color, opacity: alpha / 255 }} />
        </button>
        {(palette.length ? palette : DEFAULT_SWATCHES).map((c) => (
          <button
            key={c}
            className={`swatch ${color.toUpperCase() === c ? 'sel' : ''}`}
            style={{ background: c }}
            aria-label={c}
            onClick={() => {
              setColor(c);
              setAlpha(255);
            }}
          />
        ))}
        <button
          className="ok"
          aria-label="应用颜色"
          onClick={() => {
            if (sheet === 'color') setSheet(null);
            else showToast(`当前色 ${color} · 色板 ${palette.length}/${PALETTE_MAX}`);
          }}
        >
          <Check size={20} />
        </button>
      </div>

      <div className="toolbar">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`tool ${tool === t.id ? 'active' : ''}`}
            onClick={() => {
              setHand(false);
              setTool(t.id);
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
        <button className="tool" disabled={hist.u === 0} onClick={undo}>
          <Undo />
          撤销
        </button>
        <button className="tool" disabled={hist.r === 0} onClick={redo}>
          <Redo />
          重做
        </button>
        <button
          className={`tool ${hand ? 'active' : ''}`}
          onPointerDown={() => {
            window.clearTimeout(handTimer.current);
            handTimer.current = window.setTimeout(() => setHand(true), 520);
          }}
          onPointerUp={() => window.clearTimeout(handTimer.current)}
          onPointerCancel={() => window.clearTimeout(handTimer.current)}
          onClick={() => {
            if (hand) {
              setHand(false);
              return;
            }
            setSelTool('rect');
            setTool('select');
          }}
        >
          <Marquee />
          选区
        </button>
      </div>

      {sheet === 'color' && (
        <ColorSheet
          color={color}
          alpha={alpha}
          palette={palette}
          onChange={setColor}
          onAlpha={setAlpha}
          onRemove={removePalette}
          onClear={clearPalette}
        />
      )}
      {sheet === 'layers' && active && (
        <LayersSheet
          layers={layers}
          groups={groups}
          activeId={active.id}
          onSelect={selectLayer}
          onReorder={reorderLayers}
          onToggle={toggleVisible}
          onOpacity={setOpacity}
          onBlend={setBlend}
          onAdd={addLayer}
          onAddGroup={addGroup}
          onDeleteGroup={deleteGroup}
          onToggleGroup={toggleGroup}
          onAssignGroup={assignGroup}
          onRename={renameLayer}
          onLock={toggleLock}
          onLayerAction={layerAction}
          width={width}
          height={height}
          bgColor={bgColor}
          onBgColor={(c) => {
            bgColorRef.current = c;
            setBgColor(c);
            if (project) updateProjectBg(project.id, c);
            rebuild(layersRef.current);
          }}
        />
      )}
      {sheet === 'resizeCanvas' && crop && (
        <CropSheet
          width={width}
          height={height}
          rect={crop.rect}
          anchor={crop.anchor}
          lock={crop.lock}
          onRect={(rect) => setCrop((c) => (c ? { ...c, rect, anchor: null } : c))}
          onAnchor={(anchor) =>
            setCrop((c) => (c ? { ...c, anchor, rect: anchorCrop(c.rect, anchor, width, height) } : c))
          }
          onLock={(lock) => setCrop((c) => (c ? { ...c, lock } : c))}
          onReset={() => setCrop({ rect: fullCrop(width, height), anchor: 'tl', lock: false })}
          onCancel={() => {
            setCrop(null);
            setSheet(null);
          }}
          onApply={() => applyCrop(crop.rect)}
        />
      )}
      {sheet === 'resizeImage' && (
        <ResizeSheet
          title="修改图像大小"
          width={width}
          height={height}
          hint="按最近邻缩放所有图层，像素画不会变糊。"
          onApply={(w, h, anchor) => applyResize(w, h, 'image', anchor)}
        />
      )}
      {sheet === 'grid' && (
        <GridSheet
          color={gridColor}
          on={gridOn}
          step={gridStep}
          onColor={setGridColor}
          onStep={setGridStep}
          onToggle={() => {
            const next = !gridOn;
            setGridOn(next);
            const cfg = loadSettings();
            saveSettings({ ...cfg, gridDefault: next });
          }}
        />
      )}
      {sheet === 'export' && project && (
        <ExportSheet
          lastPath={lastExport}
          frameCount={frames.length}
          onExport={async (scale) => {
            try {
              settleForPersist();
              const nextFrames = commitCurrentRef();
              persistFrames(nextFrames, activeFrameIdRef.current);
              const snapshot = {
                ...project,
                layers,
                activeLayerId: active.id,
                frames: nextFrames,
                activeFrameId: activeFrameIdRef.current,
                fps: frameFps,
                onion,
              };
              const path = await saveProjectPng(snapshot, scale);
              setLastExport(path);
              showToast(`已导出：${path}`);
            } catch {
              showToast('导出失败');
            }
          }}
          onExportFrames={async (scale) => {
            await exportProjectFrames(scale);
          }}
        />
      )}
      {sheet === 'exportFrames' && project && (
        <ExportFramesSheet frameCount={frames.length} onExport={(scale) => void exportProjectFrames(scale)} />
      )}
      {sheet === 'exportSprite' && project && (
        <ExportSpriteSheetSheet
          frameCount={frames.length}
          frameWidth={width}
          frameHeight={height}
          onExport={(scale, columns) => void exportProjectSpriteSheet(scale, columns)}
        />
      )}
      {sheet === 'overlay' && (
        <OverlaySheet
          onError={showToast}
          overlay={overlay}
          onImport={(dataUrl, imgW, imgH) => {
            if (dataUrl.length > OVERLAY_MAX_DATA_URL) {
              showToast('参考底图过大（超过 1.5MB），请压缩或缩小图片后再试');
              return;
            }
            const fit = fitReference(imgW, imgH, width, height);
            persistOverlay({
              dataUrl,
              opacity: 0.4,
              visible: true,
              locked: false,
              z: 'below',
              ...fit,
            });
          }}
          onPatch={(patch) => {
            const cur = overlayRef.current;
            if (!cur) return;
            persistOverlay({ ...cur, ...patch });
          }}
          onFit={() => {
            const cur = overlayRef.current;
            const img = overlayImg.current;
            if (!cur || !img) return;
            const iw = img.naturalWidth || img.width;
            const ih = img.naturalHeight || img.height;
            if (!iw || !ih) return;
            persistOverlay({ ...cur, ...fitReference(iw, ih, width, height) });
          }}
          onRemove={() => persistOverlay(undefined)}
        />
      )}
      {sheet === 'effects' && (
        <EffectsSheet
          onNoise={applyNoise}
          hasSelection={!!selection}
          onAdjustHSL={adjustSelectionHSL}
        />
      )}
      {sheet === 'onion' && (
        <OnionSheet
          onion={onion}
          onChange={(patch) => setOnion((prev) => normalizeOnion({ ...prev, ...patch }))}
        />
      )}
      {sheet === 'help' && <HelpSheet />}
      <input
        ref={imageImportRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void importImageFile(file);
        }}
      />

    </div>
  );
}
