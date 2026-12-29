import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { moveCrop, resizeCrop, type CropHandle, type CropRect } from '../core/crop';

const HANDLES: { id: CropHandle; left: string; top: string; cursor: string }[] = [
  { id: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
  { id: 'n', left: '50%', top: '0%', cursor: 'ns-resize' },
  { id: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
  { id: 'e', left: '100%', top: '50%', cursor: 'ew-resize' },
  { id: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
  { id: 's', left: '50%', top: '100%', cursor: 'ns-resize' },
  { id: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
  { id: 'w', left: '0%', top: '50%', cursor: 'ew-resize' },
];

interface Props {
  rect: CropRect;
  zoom: number;
  pan: { x: number; y: number };
  canvasWidth: number;
  canvasHeight: number;
  /** 固定宽高比：拖手柄时等比缩放 */
  lock: boolean;
  onChange: (rect: CropRect) => void;
}

interface DragState {
  handle: CropHandle | 'move';
  pointerId: number;
  startX: number;
  startY: number;
  start: CropRect;
}

/**
 * 画布调整时的裁剪框：框外压暗，框内保持原样。
 * 只接管框与手柄上的按下事件；拖动过程挂在 window 的捕获阶段，
 * 指针滑出手柄甚至滑出舞台也能继续跟手，不依赖指针捕获。
 */
export function CropOverlay({ rect, zoom, pan, canvasWidth, canvasHeight, lock, onChange }: Props) {
  const drag = useRef<DragState | null>(null);
  /** 拖动中要读最新 props，用 ref 避免闭包拿到旧值 */
  const live = useRef({ rect, zoom, canvasWidth, canvasHeight, lock, onChange });
  /** 已经生效的框：不等重渲染就能判断是否还要通知上层 */
  const applied = useRef(rect);

  useEffect(() => {
    live.current = { rect, zoom, canvasWidth, canvasHeight, lock, onChange };
    applied.current = rect;
  });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      // 鼠标在窗口外松开时收不到 pointerup：按键状态已经为 0 就直接结束拖动
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        drag.current = null;
        return;
      }
      // 拖框期间不让舞台跟着平移
      e.stopPropagation();
      const cur = live.current;
      const dx = Math.round((e.clientX - d.startX) / cur.zoom);
      const dy = Math.round((e.clientY - d.startY) / cur.zoom);
      const next =
        d.handle === 'move'
          ? moveCrop(d.start, dx, dy, cur.canvasWidth, cur.canvasHeight)
          : resizeCrop(d.start, d.handle, dx, dy, {
              canvasWidth: cur.canvasWidth,
              canvasHeight: cur.canvasHeight,
              lock: cur.lock,
            });
      const now = applied.current;
      if (next.x === now.x && next.y === now.y && next.w === now.w && next.h === now.h) return;
      applied.current = next;
      cur.onChange(next);
    };
    const onEnd = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      e.stopPropagation();
      drag.current = null;
    };
    // 捕获阶段：先于 React 根节点的处理函数
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onEnd, true);
    window.addEventListener('pointercancel', onEnd, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onEnd, true);
      window.removeEventListener('pointercancel', onEnd, true);
    };
  }, []);

  const begin = (handle: CropHandle | 'move') => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    drag.current = { handle, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, start: rect };
    applied.current = rect;
  };

  const left = pan.x + rect.x * zoom;
  const top = pan.y + rect.y * zoom;
  const width = rect.w * zoom;
  const height = rect.h * zoom;

  return (
    <div className="crop-layer">
      <div className="crop-dim" style={{ left, top, width, height }} />
      <div className="crop-box" style={{ left, top, width, height }} onPointerDown={begin('move')}>
        <div className="crop-thirds" />
        {HANDLES.map((h) => (
          <div
            key={h.id}
            className={`crop-handle crop-${h.id}`}
            style={{ left: h.left, top: h.top, cursor: h.cursor }}
            onPointerDown={begin(h.id)}
          />
        ))}
      </div>
    </div>
  );
}
