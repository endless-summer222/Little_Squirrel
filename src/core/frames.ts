import { CANVAS, clampFps, clampOnionCount, clampOnionOpacity } from './limits';
import { createLayer, ensureLayers, newLayerId } from './layers';
import type { Frame, Layer, LayerGroup, OnionSettings, Project } from './types';

let frameSeq = 0;

export function newFrameId(): string {
  frameSeq += 1;
  return `fr_${Date.now().toString(36)}_${frameSeq}`;
}

export function defaultOnion(): OnionSettings {
  return {
    enabled: true,
    before: 1,
    after: 1,
    opacity: 0.35,
    prevColor: '#FF6B6B',
    nextColor: '#4DA3FF',
  };
}

export function normalizeOnion(value?: Partial<OnionSettings> | null): OnionSettings {
  const d = defaultOnion();
  const color = (input: unknown, fallback: string) =>
    typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input) ? input : fallback;
  return {
    enabled: typeof value?.enabled === 'boolean' ? value.enabled : d.enabled,
    before: clampOnionCount(value?.before ?? d.before),
    after: clampOnionCount(value?.after ?? d.after),
    opacity: clampOnionOpacity(value?.opacity ?? d.opacity),
    prevColor: color(value?.prevColor, d.prevColor),
    nextColor: color(value?.nextColor, d.nextColor),
  };
}

export function createFrame(
  width: number,
  height: number,
  layers?: Layer[],
  name?: string,
): Frame {
  const list = layers && layers.length > 0 ? layers : [createLayer(width, height, '图层 1')];
  return {
    id: newFrameId(),
    name,
    layers: list,
    groups: [],
    activeLayerId: list[0].id,
  };
}

/** 深拷贝一帧，并为图层/分组/帧生成新 id，供创建副本使用 */
export function cloneFrame(frame: Frame, width: number, height: number, name?: string): Frame {
  const groupIds = new Map<string, string>();
  (frame.groups ?? []).forEach((group, index) => {
    groupIds.set(group.id, `grp_${Date.now().toString(36)}_${frameSeq}_${index}`);
  });
  const groups: LayerGroup[] = (frame.groups ?? []).map((group) => ({
    ...group,
    id: groupIds.get(group.id) ?? group.id,
    parentId: group.parentId ? groupIds.get(group.parentId) ?? null : group.parentId ?? null,
  }));
  const oldActiveIndex = frame.layers.findIndex((layer) => layer.id === frame.activeLayerId);
  const layers: Layer[] = frame.layers.map((layer) => ({
    ...layer,
    id: newLayerId(),
    pixels: new Uint8ClampedArray(layer.pixels),
    mask: layer.mask ? new Uint8ClampedArray(layer.mask) : undefined,
    groupId: layer.groupId ? groupIds.get(layer.groupId) ?? layer.groupId : layer.groupId,
  }));
  const source = layers.length > 0 ? layers : [createLayer(width, height, '图层 1')];
  return {
    id: newFrameId(),
    name: name ?? frame.name,
    layers: source,
    groups,
    activeLayerId: oldActiveIndex >= 0 ? layers[oldActiveIndex]?.id ?? source[0].id : source[0].id,
  };
}

/** 读取帧列表；旧工程（只有顶层 layers）自动迁移成单帧 */
export function ensureFrames(project: Project): Frame[] {
  if (Array.isArray(project.frames) && project.frames.length > 0) {
    return project.frames.map((frame, index) => {
      const layers =
        Array.isArray(frame.layers) && frame.layers.length > 0
          ? frame.layers
          : [createLayer(project.width, project.height, '图层 1')];
      const activeLayerId =
        frame.activeLayerId && layers.some((layer) => layer.id === frame.activeLayerId)
          ? frame.activeLayerId
          : layers[0].id;
      return {
        ...frame,
        id: frame.id || `frame-${project.id}-${index + 1}`,
        layers,
        groups: frame.groups ?? [],
        activeLayerId,
      };
    });
  }
  const layers = ensureLayers(project);
  return [
    {
      id: project.activeFrameId || `frame-${project.id}-1`,
      name: '帧 1',
      layers,
      groups: project.groups ?? [],
      activeLayerId: project.activeLayerId ?? layers[0].id,
    },
  ];
}

export function activeFrame(frames: Frame[], activeFrameId?: string | null): Frame {
  return frames.find((frame) => frame.id === activeFrameId) ?? frames[0];
}

/** 把当前帧同步为顶层兼容字段（layers/activeLayerId/groups），同时保存完整帧列表 */
export function syncLegacyProject(
  project: Project,
  frames: Frame[],
  activeFrameId?: string | null,
  fps?: number,
  onion?: OnionSettings,
): Project {
  const current = activeFrame(frames, activeFrameId);
  const layers = current?.layers ?? [];
  return {
    ...project,
    frames,
    activeFrameId: current?.id,
    fps: clampFps(fps ?? project.fps ?? 10),
    onion: normalizeOnion(onion ?? project.onion),
    layers,
    activeLayerId: current?.activeLayerId ?? layers[0]?.id,
    groups: current?.groups ?? [],
  };
}

/** 按文件名自然排序（frame_2 在 frame_10 之前） */
export function sortFrameFiles<T extends { name: string }>(files: T[]): T[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  );
}

/** 序列帧导入时的统一画布：取最大宽高，超过 1024 时所有帧按同一比例缩小 */
export function sequenceCanvasSize(sizes: { width: number; height: number }[]): {
  width: number;
  height: number;
  scale: number;
} {
  if (sizes.length === 0) return { width: CANVAS.fallback, height: CANVAS.fallback, scale: 1 };
  const maxW = Math.max(1, ...sizes.map((s) => s.width));
  const maxH = Math.max(1, ...sizes.map((s) => s.height));
  const scale = Math.min(1, CANVAS.max / Math.max(maxW, maxH));
  return {
    width: Math.max(1, Math.min(CANVAS.max, Math.round(maxW * scale))),
    height: Math.max(1, Math.min(CANVAS.max, Math.round(maxH * scale))),
    scale,
  };
}
