export type ProjectKind = 'file' | 'folder';

export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const;

export type BlendMode = (typeof BLEND_MODES)[number];

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blend: BlendMode;
  pixels: Uint8ClampedArray;
  /** 可选图层蒙版：RGBA，使用 alpha 通道作为可见度 */
  mask?: Uint8ClampedArray;
  /** 剪贴到下方图层：只显示在下方图层不透明的区域 */
  clipping?: boolean;
  alphaLock?: boolean;
  groupId?: string | null;
}

export interface LayerGroup {
  id: string;
  name: string;
  expanded: boolean;
  parentId?: string | null;
}

export interface Frame {
  id: string;
  name?: string;
  layers: Layer[];
  groups?: LayerGroup[];
  activeLayerId?: string;
}

export interface OnionSettings {
  enabled: boolean;
  before: number;
  after: number;
  opacity: number;
  prevColor: string;
  nextColor: string;
}

export interface Overlay {
  dataUrl: string;
  opacity: number;
  visible: boolean;
  /** 画布坐标系下的左上角位置（可超出画布） */
  x?: number;
  y?: number;
  /** 缩放：1 = 参考图 1 像素对画布 1 像素 */
  scale?: number;
  /** 固定后不再接收拖动/缩放，可直接在画布上绘制 */
  locked?: boolean;
  /** 与绘制板的层级：画布下方或上方 */
  z?: 'below' | 'above';
}

export interface Project {
  id: string;
  name: string;
  kind: ProjectKind;
  width: number;
  height: number;
  updatedAt: string;
  folderId: string | null;
  order?: number;
  layers?: Layer[];
  activeLayerId?: string;
  groups?: LayerGroup[];
  /** 多帧动画：每帧拥有自己的图层、蒙版与分组；顶层 layers 仍是当前帧的兼容镜像 */
  frames?: Frame[];
  activeFrameId?: string;
  fps?: number;
  onion?: OnionSettings;
  overlay?: Overlay;
  palette?: string[];
  color?: string;
  alpha?: number;
  bgColor?: string | null;
  /** 移入回收站的时间（UTC ISO）；有值时不在图库显示，满保留天数自动清理 */
  deletedAt?: string;
  /** 旧版本（单缓冲）兼容字段 */
  pixels?: Uint8ClampedArray;
}
