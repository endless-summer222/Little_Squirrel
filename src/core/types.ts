export type ProjectKind = 'file' | 'folder';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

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

export interface Overlay {
  dataUrl: string;
  opacity: number;
  visible: boolean;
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
  overlay?: Overlay;
  palette?: string[];
  color?: string;
  alpha?: number;
  bgColor?: string | null;
  /** 旧版本（单缓冲）兼容字段 */
  pixels?: Uint8ClampedArray;
}
