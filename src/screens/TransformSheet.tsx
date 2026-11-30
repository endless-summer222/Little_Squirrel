import { useEffect, useRef, useState } from 'react';
import type { Pt } from '../core/transform';

export function TransformSheet({
  pixels,
  width,
  height,
  onCancel,
  onApply,
}: {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  onCancel: () => void;
  onApply: (corners: [Pt, Pt, Pt, Pt]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [corners, setCorners] = useState<[Pt, Pt, Pt, Pt]>([
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ]);
  const drag = useRef<number | null>(null);
  const view = useRef({ scale: 1, ox: 0, oy: 0, size: 320 });

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const size = 320;
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#1b1b1e';
    ctx.fillRect(0, 0, size, size);

    const src = document.createElement('canvas');
    src.width = width;
    src.height = height;
    const sctx = src.getContext('2d');
    if (!sctx) return;
    sctx.putImageData(
      new ImageData(pixels as unknown as Uint8ClampedArray<ArrayBuffer>, width, height),
      0,
      0,
    );

    const scale = Math.min((size - 40) / width, (size - 40) / height);
    const ox = (size - width * scale) / 2;
    const oy = (size - height * scale) / 2;
    view.current = { scale, ox, oy, size };
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, ox, oy, width * scale, height * scale);

    const toScreen = (p: Pt) => ({ x: ox + p.x * scale, y: oy + p.y * scale });
    ctx.strokeStyle = '#9DFFEB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    corners.forEach((c, i) => {
      const s = toScreen(c);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.stroke();
    corners.forEach((c) => {
      const s = toScreen(c);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#9DFFEB';
      ctx.fill();
      ctx.strokeStyle = '#08211c';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }, [pixels, width, height, corners]);

  const screenToLocal = (x: number, y: number): Pt => {
    const v = view.current;
    return { x: (x - v.ox) / v.scale, y: (y - v.oy) / v.scale };
  };

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 320;
    const y = ((e.clientY - rect.top) / rect.height) * 320;
    return { x, y };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointer(e);
    const v = view.current;
    let best = -1;
    let bestD = 26;
    corners.forEach((c, i) => {
      const sx = v.ox + c.x * v.scale;
      const sy = v.oy + c.y * v.scale;
      const d = Math.hypot(sx - p.x, sy - p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) {
      drag.current = best;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current === null) return;
    const p = pointer(e);
    const local = screenToLocal(p.x, p.y);
    setCorners((prev) => {
      const next = [...prev] as [Pt, Pt, Pt, Pt];
      next[drag.current as number] = local;
      return next;
    });
  };

  const onUp = () => {
    drag.current = null;
  };

  return (
    <div className="pp-page">
      <header className="settings-top">
        <button className="icon-btn" aria-label="取消" onClick={onCancel}>
          ✕
        </button>
        <h1>自由变换 / 扭曲</h1>
        <span style={{ width: 44 }} />
      </header>
      <div className="pp-body">
        <p className="muted" style={{ marginTop: 0 }}>
          拖动四个角改变形状；只作用于选区内容，确认后写回当前层。
        </p>
        <canvas
          ref={canvasRef}
          className="transform-canvas"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        <div className="row" style={{ borderBottom: 0 }}>
          <button
            className="chipbtn"
            onClick={() =>
              setCorners([
                { x: 0, y: 0 },
                { x: width, y: 0 },
                { x: width, y: height },
                { x: 0, y: height },
              ])
            }
          >
            重置
          </button>
          <button className="chipbtn" onClick={onCancel}>
            取消
          </button>
          <button className="primary" style={{ flex: 1, marginLeft: 10 }} onClick={() => onApply(corners)}>
            应用
          </button>
        </div>
      </div>
    </div>
  );
}
