import { useEffect, useMemo, useRef, useState } from 'react';
import { perfectPixel, type PerfectPixelResult } from '../core/perfectPixel';

function Preview({
  data,
  width,
  height,
  label,
}: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const size = 160;
    cv.width = size;
    cv.height = size;
    ctx.fillStyle = '#1b1b1e';
    ctx.fillRect(0, 0, size, size);
    const src = document.createElement('canvas');
    src.width = width;
    src.height = height;
    const sctx = src.getContext('2d');
    if (!sctx) return;
    sctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    const scale = Math.min(size / width, size / height);
    const dw = Math.round(width * scale);
    const dh = Math.round(height * scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, (size - dw) / 2, (size - dh) / 2, dw, dh);
  }, [data, width, height]);
  return (
    <div className="pp-preview">
      <canvas ref={ref} />
      <span>{label}</span>
    </div>
  );
}

export function PerfectPixelSheet({
  data,
  width,
  height,
  detected,
  onCancel,
  onImport,
}: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  detected: { w: number; h: number };
  onCancel: () => void;
  onImport: (result: PerfectPixelResult) => void;
}) {
  const [gw, setGw] = useState(String(detected.w));
  const [gh, setGh] = useState(String(detected.h));
  const [sample, setSample] = useState<'center' | 'median'>('median');
  const [lockAspect, setLockAspect] = useState(true);

  const aspect = width / height;

  const onCols = (v: string) => {
    const next = v.replace(/[^0-9]/g, '').slice(0, 4);
    setGw(next);
    if (lockAspect) {
      const n = parseInt(next, 10);
      if (Number.isFinite(n) && n > 0) setGh(String(Math.max(2, Math.min(1024, Math.round(n / aspect)))));
    }
  };

  const onRows = (v: string) => {
    const next = v.replace(/[^0-9]/g, '').slice(0, 4);
    setGh(next);
    if (lockAspect) {
      const n = parseInt(next, 10);
      if (Number.isFinite(n) && n > 0) setGw(String(Math.max(2, Math.min(1024, Math.round(n * aspect)))));
    }
  };

  const result = useMemo(() => {
    const nw = Math.max(2, Math.min(1024, parseInt(gw, 10) || detected.w));
    const nh = Math.max(2, Math.min(1024, parseInt(gh, 10) || detected.h));
    return perfectPixel(data, width, height, {
      sample,
      gridSize: { w: nw, h: nh },
    });
  }, [data, width, height, gw, gh, sample, detected.w, detected.h]);

  return (
    <div className="pp-page">
      <header className="settings-top">
        <button className="icon-btn" aria-label="取消" onClick={onCancel}>
          ✕
        </button>
        <h1>自动网格校正</h1>
        <span style={{ width: 44 }} />
      </header>

      <div className="pp-body">
        <div className="pp-previews">
          <Preview data={data} width={width} height={height} label="原图" />
          <Preview
            data={result?.pixels ?? data}
            width={result?.width ?? width}
            height={result?.height ?? height}
            label="校正后"
          />
        </div>

        <div className="row">
          <span>网格（列 × 行）</span>
          <span className="muted">自动识别 {detected.w} × {detected.h}</span>
        </div>
        <div className="size-inputs">
          <label>
            <span>列</span>
            <input
              type="number"
              inputMode="numeric"
              value={gw}
              onChange={(e) => onCols(e.target.value)}
              aria-label="网格列数"
            />
          </label>
          <span className="times">×</span>
          <label>
            <span>行</span>
            <input
              type="number"
              inputMode="numeric"
              value={gh}
              onChange={(e) => onRows(e.target.value)}
              aria-label="网格行数"
            />
          </label>
        </div>

        <div className="row">
          <span>锁定原图比例</span>
          <button className={`chipbtn ${lockAspect ? 'on' : ''}`} onClick={() => setLockAspect((v) => !v)}>
            {lockAspect ? '开' : '关'}
          </button>
        </div>

        <div className="row">
          <span>采样方式</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className={`chipbtn ${sample === 'center' ? 'on' : ''}`} onClick={() => setSample('center')}>
              中心
            </button>
            <button className={`chipbtn ${sample === 'median' ? 'on' : ''}`} onClick={() => setSample('median')}>
              中位数
            </button>
          </div>
        </div>

        <p className="muted">
          {result
            ? `输出 ${result.width} × ${result.height} 像素，可手动改列/行重新采样`
            : '当前网格无法采样，请调整列/行'}
        </p>

        <div className="row" style={{ borderBottom: 0 }}>
          <button className="chipbtn" onClick={onCancel}>
            取消
          </button>
          <button
            className="primary"
            style={{ flex: 1, marginLeft: 10 }}
            disabled={!result}
            onClick={() => result && onImport(result)}
          >
            导入校正结果
          </button>
        </div>
      </div>
    </div>
  );
}
