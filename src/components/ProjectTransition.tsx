import { useEffect, useRef } from 'react';
import { compositeLayers, ensureLayers } from '../core/layers';
import {
  useApp,
  type ProjectTransition,
  type TransitionRect,
} from '../state/useApp';

/** 节奏写在 app.css 的 --pt-exit / --pt-fly / --pt-reveal 里，这里按同名变量取毫秒 */
function cssMs(name: string, fallback: number): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return raw.endsWith('ms') || !raw.endsWith('s') ? n : n * 1000;
}

function rectOf(el: Element | null | undefined): TransitionRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** 编辑器里贴图所占的区域（CanvasStage 里的隐藏标记） */
function stageRect(): TransitionRect | null {
  return rectOf(document.querySelector('.stage-frame'));
}

/** 图库里那张卡片的缩略图；不在可见范围时先滚进来再量 */
function cardRect(id: string): TransitionRect | null {
  const card = document.querySelector<HTMLElement>(`[data-project="${CSS.escape(id)}"]`);
  if (!card) return null;
  const cv = card.querySelector('.thumb canvas');
  let r = rectOf(cv);
  if (!r) return null;
  const host = card.closest('.lib-scroll');
  if (host) {
    const hr = host.getBoundingClientRect();
    if (r.y < hr.top || r.y + r.h > hr.bottom) {
      card.scrollIntoView({ block: 'center', inline: 'nearest' });
      r = rectOf(cv);
    }
  }
  return r;
}

interface Snapshot {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 把编辑器视口里贴图那一块原样拷出来（连同网格线与棋盘格），区域被裁到视口外时放弃 */
function snapshotStage(rect: TransitionRect): Snapshot | null {
  const cv = document.querySelector<HTMLCanvasElement>('.viewport canvas');
  if (!cv) return null;
  const cr = cv.getBoundingClientRect();
  if (cr.width <= 0 || cr.height <= 0 || cv.width <= 0 || cv.height <= 0) return null;
  const sx = cv.width / cr.width;
  const sy = cv.height / cr.height;
  const px = Math.round((rect.x - cr.left) * sx);
  const py = Math.round((rect.y - cr.top) * sy);
  const pw = Math.round(rect.w * sx);
  const ph = Math.round(rect.h * sy);
  if (pw <= 0 || ph <= 0 || px < 0 || py < 0 || px + pw > cv.width || py + ph > cv.height) return null;
  const out = document.createElement('canvas');
  out.width = pw;
  out.height = ph;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(cv, px, py, pw, ph, 0, 0, pw, ph);
  return {
    pixels: new Uint8ClampedArray(ctx.getImageData(0, 0, pw, ph).data),
    width: pw,
    height: ph,
  };
}

/** 兜底：直接用工程当前帧的合成像素 */
function projectPixels(id: string): Snapshot | null {
  const p = useApp.getState().projects.find((x) => x.id === id);
  if (!p || p.kind !== 'file') return null;
  const pixels =
    p.layers && p.layers.length > 0
      ? compositeLayers(ensureLayers(p), p.width, p.height, p.bgColor)
      : new Uint8ClampedArray(p.width * p.height * 4);
  return { pixels, width: p.width, height: p.height };
}

export function ProjectTransition() {
  const t = useApp((s) => s.transition);
  const setTransition = useApp((s) => s.setTransition);
  const openProject = useApp((s) => s.openProject);
  const closeProject = useApp((s) => s.closeProject);
  const ghostRef = useRef<HTMLCanvasElement>(null);

  // 退场与飞行阶段停在起点，飞行开始后滑向落点，显现阶段淡出
  const rect = t ? (t.phase === 'exit' ? t.from : (t.to ?? t.from)) : null;
  const ghostMounted = rect !== null;

  useEffect(() => {
    const cv = ghostRef.current;
    if (!cv || !t?.pixels) return;
    if (t.pixels.length !== t.width * t.height * 4) return;
    cv.width = t.width;
    cv.height = t.height;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(t.pixels), t.width, t.height), 0, 0);
  }, [t?.pixels, t?.width, t?.height, ghostMounted]);

  useEffect(() => {
    if (!t) return;
    const EXIT_MS = cssMs('--pt-exit', 90);
    const FLY_MS = cssMs('--pt-fly', 160);
    const REVEAL_MS = cssMs('--pt-reveal', 80);
    let alive = true;
    const timers: number[] = [];
    const frames: number[] = [];
    const later = (fn: () => void, ms: number) => {
      timers.push(
        window.setTimeout(() => {
          if (alive) fn();
        }, ms),
      );
    };
    const frame = (fn: () => void) => {
      frames.push(
        window.requestAnimationFrame(() => {
          if (alive) fn();
        }),
      );
    };
    const patch = (next: Partial<ProjectTransition>) => {
      const cur = useApp.getState().transition;
      if (!cur) return;
      setTransition({ ...cur, ...next });
    };
    /** 等目标页挂载并稳定（编辑器首次居中会再改一次位置）后再量落点 */
    const measureStable = (
      kind: 'open' | 'close',
      id: string,
      done: (r: TransitionRect | null) => void,
    ) => {
      let last: TransitionRect | null = null;
      let stable = 0;
      let tries = 0;
      const step = () => {
        const r = kind === 'open' ? stageRect() : cardRect(id);
        const same =
          r !== null &&
          last !== null &&
          Math.abs(r.x - last.x) < 0.5 &&
          Math.abs(r.y - last.y) < 0.5 &&
          Math.abs(r.w - last.w) < 0.5 &&
          Math.abs(r.h - last.h) < 0.5;
        stable = same ? stable + 1 : 0;
        last = r;
        tries += 1;
        if (r && (stable >= 1 || tries >= 8)) {
          done(r);
          return;
        }
        if (tries >= 14) {
          done(r);
          return;
        }
        frame(step);
      };
      frame(step);
    };

    if (t.phase === 'exit') {
      if (t.kind === 'close' && !t.from) {
        // 编辑器还挂着：量出贴图区域并取一份快照
        const from = stageRect();
        const snap = from ? (snapshotStage(from) ?? projectPixels(t.projectId)) : null;
        if (!from || !snap) {
          setTransition(null);
          closeProject();
          return;
        }
        patch({ from, pixels: snap.pixels, width: snap.width, height: snap.height });
        return;
      }
      later(() => {
        if (t.kind === 'open') openProject(t.projectId);
        else closeProject();
        measureStable(t.kind, t.projectId, (to) => {
          if (!to) {
            setTransition(null);
            return;
          }
          patch({ to, phase: 'fly' });
        });
      }, EXIT_MS);
    } else if (t.phase === 'fly') {
      later(() => patch({ phase: 'reveal' }), FLY_MS);
    } else if (t.phase === 'reveal') {
      later(() => setTransition(null), REVEAL_MS);
    }

    return () => {
      alive = false;
      timers.forEach((id) => window.clearTimeout(id));
      frames.forEach((id) => window.cancelAnimationFrame(id));
    };
  }, [t, setTransition, openProject, closeProject]);

  if (!t) return null;

  return (
    <>
      <div className="pt-blocker" />
      {rect && (
        <div
          className={`pt-ghost ${t.phase === 'reveal' ? 'fading' : ''}`}
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
        >
          <canvas ref={ghostRef} />
        </div>
      )}
    </>
  );
}
