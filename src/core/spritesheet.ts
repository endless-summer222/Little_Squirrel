import { CANVAS } from './limits';

export interface SpriteSheetSplitOptions {
  columns: number;
  rows: number;
  skipEmpty?: boolean;
}

export interface SpriteSheetFrameData {
  row: number;
  column: number;
  pixels: Uint8ClampedArray;
}

export interface SpriteSheetSplitResult {
  cellWidth: number;
  cellHeight: number;
  columns: number;
  rows: number;
  remainderX: number;
  remainderY: number;
  frames: SpriteSheetFrameData[];
}

/**
 * 把一张等格精灵图切成独立的帧像素缓冲。
 * 顺序为从左到右、从上到下；不足一格的右/下余量会被忽略并记录在 remainderX/Y。
 */
export function splitSpriteSheet(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: SpriteSheetSplitOptions,
): SpriteSheetSplitResult {
  const { columns, rows, skipEmpty = false } = options;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('图片尺寸无效');
  }
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1) {
    throw new Error('行列数需为正整数');
  }
  const cellWidth = Math.floor(width / columns);
  const cellHeight = Math.floor(height / rows);
  if (cellWidth < 1 || cellHeight < 1) throw new Error('切分后单帧尺寸小于 1 像素');
  if (cellWidth > CANVAS.max || cellHeight > CANVAS.max) {
    throw new Error(`单帧尺寸需在 1~${CANVAS.max} 像素内`);
  }
  if (pixels.length !== width * height * 4) throw new Error('像素数据长度与图片尺寸不一致');

  const frames: SpriteSheetFrameData[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const sx = column * cellWidth;
      const sy = row * cellHeight;
      const cell = new Uint8ClampedArray(cellWidth * cellHeight * 4);
      let hasVisiblePixel = false;
      for (let y = 0; y < cellHeight; y += 1) {
        const srcStart = ((sy + y) * width + sx) * 4;
        const dstStart = y * cellWidth * 4;
        cell.set(pixels.subarray(srcStart, srcStart + cellWidth * 4), dstStart);
        if (!hasVisiblePixel) {
          for (let x = 0; x < cellWidth; x += 1) {
            if (pixels[srcStart + x * 4 + 3] !== 0) {
              hasVisiblePixel = true;
              break;
            }
          }
        }
      }
      if (skipEmpty && !hasVisiblePixel) continue;
      frames.push({ row, column, pixels: cell });
    }
  }
  if (frames.length === 0) throw new Error('没有可导入的非空帧');
  return {
    cellWidth,
    cellHeight,
    columns,
    rows,
    remainderX: width - cellWidth * columns,
    remainderY: height - cellHeight * rows,
    frames,
  };
}

export interface PackedSpriteSheet {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  columns: number;
  rows: number;
}

/**
 * 把等尺寸帧打包成一张精灵表：从左到右排满 columns 格后换行，末尾空格保持透明。
 * 与 splitSpriteSheet 使用同一套行优先顺序。
 */
export function packSpriteSheet(
  frames: Uint8ClampedArray[],
  frameWidth: number,
  frameHeight: number,
  columns: number,
): PackedSpriteSheet {
  if (frames.length === 0) throw new Error('没有可导出的帧');
  if (
    !Number.isInteger(frameWidth) ||
    !Number.isInteger(frameHeight) ||
    frameWidth < 1 ||
    frameHeight < 1
  ) {
    throw new Error('帧尺寸无效');
  }
  if (frameWidth > CANVAS.max || frameHeight > CANVAS.max) {
    throw new Error(`帧尺寸需在 1~${CANVAS.max} 像素内`);
  }
  if (!Number.isInteger(columns) || columns < 1 || columns > frames.length) {
    throw new Error(`列数需为 1~${frames.length} 的整数`);
  }
  const expected = frameWidth * frameHeight * 4;
  frames.forEach((pixels, index) => {
    if (pixels.length !== expected) throw new Error(`第 ${index + 1} 帧像素长度与帧尺寸不一致`);
  });
  const rows = Math.ceil(frames.length / columns);
  const width = frameWidth * columns;
  const height = frameHeight * rows;
  const out = new Uint8ClampedArray(width * height * 4);
  frames.forEach((pixels, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const dx = column * frameWidth;
    const dy = row * frameHeight;
    for (let y = 0; y < frameHeight; y += 1) {
      const srcStart = y * frameWidth * 4;
      const dstStart = ((dy + y) * width + dx) * 4;
      out.set(pixels.subarray(srcStart, srcStart + frameWidth * 4), dstStart);
    }
  });
  return { pixels: out, width, height, columns, rows };
}
