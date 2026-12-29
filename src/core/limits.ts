/** 可由代码与测试直接约束的产品硬限制；文档只引用这里，不再各自抄一份。 */

export const CANVAS = {
  min: 1,
  max: 1024,
  fallback: 64,
  presets: [32, 64, 128, 256, 512, 1024],
} as const;

export const BRUSH = { min: 1, max: 50 } as const;

export const ZOOM = { min: 0.1, max: 64 } as const;

export const PALETTE_MAX = 64;

export const NAME_MAX = 65;

export const EXPORT_SCALES = [1, 4] as const;

export const FPS = { min: 1, max: 60, fallback: 10 } as const;

export const ONION = { maxFrames: 3, opacityMin: 0.05, opacityMax: 0.8 } as const;

export const OVERLAY_MAX_DATA_URL = 1_500_000;

/** 回收站保留天数：删除后满这么多天自动清理 */
export const TRASH_RETENTION_DAYS = 7;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampCanvasSize(value: number, fallback: number = CANVAS.fallback): number {
  return Number.isFinite(value) ? clamp(Math.round(value), CANVAS.min, CANVAS.max) : fallback;
}

export function clampBrushSize(value: number): number {
  return Number.isFinite(value) ? clamp(Math.round(value), BRUSH.min, BRUSH.max) : BRUSH.min;
}

export function clampZoom(value: number): number {
  return clamp(value, ZOOM.min, ZOOM.max);
}

export function clampName(value: string): string {
  return value.trim().slice(0, NAME_MAX);
}

export function clampFps(value: number): number {
  return Number.isFinite(value) ? clamp(Math.round(value), FPS.min, FPS.max) : FPS.fallback;
}

export function clampOnionCount(value: number): number {
  return Number.isFinite(value) ? clamp(Math.round(value), 0, ONION.maxFrames) : 1;
}

export function clampOnionOpacity(value: number): number {
  return Number.isFinite(value)
    ? clamp(value, ONION.opacityMin, ONION.opacityMax)
    : 0.35;
}
