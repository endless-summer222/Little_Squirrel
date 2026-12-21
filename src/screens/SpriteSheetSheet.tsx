import { useMemo, useState } from 'react';
import { Sheet } from './Sheets';
import { CANVAS } from '../core/limits';
import { createFrame } from '../core/frames';
import { createLayer } from '../core/layers';
import { splitSpriteSheet } from '../core/spritesheet';
import type { Frame } from '../core/types';

export interface SpriteSheetData {
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

export function SpriteSheetSheet({
  sprite,
  onCancel,
  onImport,
  onError,
}: {
  sprite: SpriteSheetData;
  onCancel: () => void;
  onImport: (frames: Frame[], width: number, height: number) => void;
  onError: (message: string) => void;
}) {
  const [columnsInput, setColumnsInput] = useState(() =>
    String(sprite.width >= sprite.height ? Math.min(4, sprite.width) : 1),
  );
  const [rowsInput, setRowsInput] = useState(() =>
    String(
      sprite.width === sprite.height
        ? Math.min(4, sprite.height)
        : sprite.width < sprite.height
          ? Math.min(4, sprite.height)
          : 1,
    ),
  );
  const [skipEmpty, setSkipEmpty] = useState(true);

  const stats = useMemo(() => {
    const columns = /^\d+$/.test(columnsInput) ? Number(columnsInput) : 0;
    const rows = /^\d+$/.test(rowsInput) ? Number(rowsInput) : 0;
    const rangeValid =
      columns >= 1 &&
      columns <= sprite.width &&
      rows >= 1 &&
      rows <= sprite.height;
    if (!rangeValid) {
      return {
        columns,
        rows,
        cellWidth: 0,
        cellHeight: 0,
        cells: 0,
        remainderX: 0,
        remainderY: 0,
        valid: false,
        error: `请输入有效的列数和行数（列 ≤ ${sprite.width}，行 ≤ ${sprite.height}）`,
      };
    }
    const cellWidth = Math.floor(sprite.width / columns);
    const cellHeight = Math.floor(sprite.height / rows);
    let error = '';
    if (cellWidth < 1 || cellHeight < 1) error = '切分后单帧尺寸小于 1 像素';
    else if (cellWidth > CANVAS.max || cellHeight > CANVAS.max) {
      error = `单帧尺寸需在 1~${CANVAS.max} 像素内`;
    }
    return {
      columns,
      rows,
      cellWidth,
      cellHeight,
      cells: columns * rows,
      remainderX: sprite.width - cellWidth * columns,
      remainderY: sprite.height - cellHeight * rows,
      valid: !error,
      error,
    };
  }, [sprite, columnsInput, rowsInput]);

  const handleImport = () => {
    if (!stats.valid) {
      onError(stats.error);
      return;
    }
    try {
      const result = splitSpriteSheet(sprite.pixels, sprite.width, sprite.height, {
        columns: stats.columns,
        rows: stats.rows,
        skipEmpty,
      });
      const frames: Frame[] = result.frames.map((item, index) => {
        const layer = createLayer(result.cellWidth, result.cellHeight, '图层 1', item.pixels);
        return createFrame(result.cellWidth, result.cellHeight, [layer], `帧 ${index + 1}`);
      });
      onImport(frames, result.cellWidth, result.cellHeight);
    } catch (error) {
      onError(error instanceof Error ? error.message : '切分失败');
    }
  };

  return (
    <Sheet title="精灵图切分">
      <p className="muted" style={{ marginTop: 0 }}>
        {sprite.name} · {sprite.width}×{sprite.height}，按从左到右、从上到下切分。
      </p>
      <div className="sprite-sheet-wrap">
        <img src={sprite.dataUrl} alt="精灵图预览" draggable={false} />
        {stats.valid && (
          <svg
            className="sprite-sheet-grid"
            viewBox={`0 0 ${sprite.width} ${sprite.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {Array.from({ length: stats.columns - 1 }, (_, index) => (
              <line
                key={`v-${index}`}
                x1={(index + 1) * stats.cellWidth}
                y1={0}
                x2={(index + 1) * stats.cellWidth}
                y2={stats.rows * stats.cellHeight}
                stroke="rgba(157, 255, 235, 0.85)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {Array.from({ length: stats.rows - 1 }, (_, index) => (
              <line
                key={`h-${index}`}
                x1={0}
                y1={(index + 1) * stats.cellHeight}
                x2={stats.columns * stats.cellWidth}
                y2={(index + 1) * stats.cellHeight}
                stroke="rgba(157, 255, 235, 0.85)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <rect
              x={0}
              y={0}
              width={stats.columns * stats.cellWidth}
              height={stats.rows * stats.cellHeight}
              fill="none"
              stroke="rgba(157, 255, 235, 0.85)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
      <div className="size-inputs">
        <label>
          <span>列数</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={sprite.width}
            value={columnsInput}
            aria-label="列数"
            aria-invalid={!stats.valid}
            onChange={(e) => setColumnsInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          />
        </label>
        <span className="times">×</span>
        <label>
          <span>行数</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={sprite.height}
            value={rowsInput}
            aria-label="行数"
            aria-invalid={!stats.valid}
            onChange={(e) => setRowsInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          />
        </label>
      </div>
      {stats.valid ? (
        <p className="muted">
          每帧 {stats.cellWidth}×{stats.cellHeight}，共 {stats.cells} 格
          {stats.remainderX > 0 || stats.remainderY > 0
            ? `；忽略右侧 ${stats.remainderX}px、底部 ${stats.remainderY}px 余量`
            : ''}
          。
        </p>
      ) : (
        <p className="muted" style={{ color: 'var(--danger)' }}>
          {stats.error}
        </p>
      )}
      <div className="row">
        <span>跳过空白格</span>
        <button
          className={`chipbtn ${skipEmpty ? 'on' : ''}`}
          aria-pressed={skipEmpty}
          onClick={() => setSkipEmpty((v) => !v)}
        >
          {skipEmpty ? '已开启' : '已关闭'}
        </button>
      </div>
      <div className="row" style={{ borderBottom: 0 }}>
        <button className="chipbtn" onClick={onCancel}>
          取消
        </button>
        <button
          className="primary"
          style={{ marginLeft: 'auto' }}
          disabled={!stats.valid}
          onClick={handleImport}
        >
          切分并导入
        </button>
      </div>
    </Sheet>
  );
}
