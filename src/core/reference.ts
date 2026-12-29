import type { Overlay } from './types';

/** 参考图缩放范围（1 = 参考图 1 像素对画布 1 像素） */
export const REF_SCALE_MIN = 0.001;
export const REF_SCALE_MAX = 16;

export interface RefTransform {
  x: number;
  y: number;
  scale: number;
}

export function clampRefScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(REF_SCALE_MAX, Math.max(REF_SCALE_MIN, scale));
}

/** 让参考图等比完整显示在画布内并居中 */
export function fitReference(
  imgW: number,
  imgH: number,
  canvasW: number,
  canvasH: number,
): RefTransform {
  const iw = Math.max(1, imgW || 1);
  const ih = Math.max(1, imgH || 1);
  const scale = clampRefScale(Math.min(canvasW / iw, canvasH / ih));
  return {
    x: (canvasW - iw * scale) / 2,
    y: (canvasH - ih * scale) / 2,
    scale,
  };
}

/**
 * 统一参考图字段。旧工程没有这些字段时保持旧行为：
 * 左上角 1:1 且已固定（不可拖动/缩放）。
 */
export function normalizeOverlay(overlay: Overlay | undefined): Overlay | undefined {
  if (!overlay || typeof overlay.dataUrl !== 'string' || !overlay.dataUrl) return undefined;
  const opacity = typeof overlay.opacity === 'number' && Number.isFinite(overlay.opacity)
    ? Math.min(1, Math.max(0, overlay.opacity))
    : 0.4;
  const scale = typeof overlay.scale === 'number' && Number.isFinite(overlay.scale) && overlay.scale > 0
    ? clampRefScale(overlay.scale)
    : 1;
  return {
    ...overlay,
    opacity,
    visible: overlay.visible !== false,
    x: typeof overlay.x === 'number' && Number.isFinite(overlay.x) ? overlay.x : 0,
    y: typeof overlay.y === 'number' && Number.isFinite(overlay.y) ? overlay.y : 0,
    scale,
    locked: overlay.locked === undefined ? true : !!overlay.locked,
    z: overlay.z === 'above' ? 'above' : 'below',
  };
}

/** 缩放滑杆（0~1000，对数刻度）与 scale 的换算 */
export function scaleToSlider(scale: number): number {
  const s = clampRefScale(scale);
  const t = Math.log(s / REF_SCALE_MIN) / Math.log(REF_SCALE_MAX / REF_SCALE_MIN);
  return Math.round(Math.min(1, Math.max(0, t)) * 1000);
}

export function sliderToScale(value: number): number {
  const t = Math.min(1000, Math.max(0, value)) / 1000;
  return clampRefScale(REF_SCALE_MIN * (REF_SCALE_MAX / REF_SCALE_MIN) ** t);
}
