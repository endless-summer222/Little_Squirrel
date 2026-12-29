import { CANVAS, FPS } from './limits';
import { ensureFrames, normalizeOnion, syncLegacyProject } from './frames';
import { normalizeOverlay } from './reference';
import { nowTimestamp } from './dates';
import {
  BLEND_MODES,
  type Frame,
  type Layer,
  type LayerGroup,
  type Overlay,
  type Project,
} from './types';

const BLEND_SET: ReadonlySet<string> = new Set(BLEND_MODES);

function fail(reason: string): never {
  throw new Error(`不是有效的 .uvproj 文件：${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toBase64(bytes: Uint8ClampedArray): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function fromBase64(s: string): Uint8ClampedArray {
  const bin = atob(s);
  const out = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** 工程序列化为 .uvproj（JSON + base64 像素） */
export function serializeProject(project: Project): string {
  const encodeLayers = (layers?: Layer[]) =>
    (layers ?? []).map((l) => ({
      ...l,
      pixels: toBase64(l.pixels),
      mask: l.mask ? toBase64(l.mask) : undefined,
    }));
  const frames = project.frames && project.frames.length > 0 ? project.frames : undefined;
  const encoded: Record<string, unknown> = { ...project };
  if (frames) {
    // 顶层 layers 只是当前帧的镜像；有 frames 时省略，避免工程文件重复存一份像素
    delete encoded.layers;
    encoded.frames = frames.map((frame) => ({ ...frame, layers: encodeLayers(frame.layers) }));
  } else {
    encoded.layers = encodeLayers(project.layers);
  }
  return JSON.stringify({
    format: 'pixeluv',
    version: 1,
    project: encoded,
  });
}

function decodeBytes(raw: unknown, label: string): Uint8ClampedArray {
  if (typeof raw === 'string') {
    try {
      return fromBase64(raw);
    } catch {
      return fail(`${label} 的 base64 无法解码`);
    }
  }
  if (Array.isArray(raw)) return new Uint8ClampedArray(raw as number[]);
  return fail(`${label} 缺少像素数据`);
}

function parseLayer(
  raw: unknown,
  label: string,
  width: number,
  height: number,
): Layer {
  if (!isRecord(raw)) fail(`${label}不是对象`);
  if (typeof raw.id !== 'string' || !raw.id) fail(`${label} 缺少 id`);
  if (typeof raw.name !== 'string') fail(`${label} 缺少名称`);
  if (typeof raw.blend !== 'string' || !BLEND_SET.has(raw.blend)) {
    fail(`${label} 的混合模式无效`);
  }
  if (typeof raw.opacity !== 'number' || !Number.isFinite(raw.opacity) || raw.opacity < 0 || raw.opacity > 1) {
    fail(`${label} 的不透明度需在 0~1`);
  }
  for (const key of ['visible', 'locked', 'alphaLock', 'clipping'] as const) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') fail(`${label} 的 ${key} 需为布尔值`);
  }
  if (raw.groupId !== undefined && raw.groupId !== null && typeof raw.groupId !== 'string') {
    fail(`${label} 的 groupId 需为字符串`);
  }
  const expected = width * height * 4;
  const pixels = decodeBytes(raw.pixels, `${label} pixels`);
  if (pixels.length !== expected) fail(`${label} 的像素长度与画布尺寸不一致`);
  let mask: Uint8ClampedArray | undefined;
  if (raw.mask !== undefined && raw.mask !== null) {
    mask = decodeBytes(raw.mask, `${label} mask`);
    if (mask.length !== expected) fail(`${label} 的蒙版长度与画布尺寸不一致`);
  }
  const layer: Record<string, unknown> = { ...raw };
  layer.id = raw.id;
  layer.name = raw.name;
  layer.visible = raw.visible ?? true;
  layer.locked = raw.locked ?? false;
  layer.blend = raw.blend;
  layer.opacity = raw.opacity;
  layer.pixels = pixels;
  if (mask) layer.mask = mask;
  else delete layer.mask;
  return layer as unknown as Layer;
}

function parseGroups(rawGroups: unknown, label: string): LayerGroup[] {
  if (rawGroups === undefined) return [];
  if (!Array.isArray(rawGroups)) fail(`${label} groups 需为数组`);
  const ids = new Set<string>();
  return rawGroups.map((raw, index) => {
    if (!isRecord(raw)) fail(`${label} 第 ${index + 1} 个分组不是对象`);
    if (typeof raw.id !== 'string' || !raw.id) fail(`${label} 第 ${index + 1} 个分组缺少 id`);
    if (ids.has(raw.id)) fail(`${label} 分组 id 重复：${raw.id}`);
    ids.add(raw.id);
    if (raw.name !== undefined && typeof raw.name !== 'string') {
      fail(`${label} 分组 ${raw.id} 的 name 需为字符串`);
    }
    if (raw.expanded !== undefined && typeof raw.expanded !== 'boolean') {
      fail(`${label} 分组 ${raw.id} 的 expanded 需为布尔值`);
    }
    if (raw.parentId !== undefined && raw.parentId !== null && typeof raw.parentId !== 'string') {
      fail(`${label} 分组 ${raw.id} 的 parentId 需为字符串或 null`);
    }
    return {
      ...(raw as unknown as LayerGroup),
      id: raw.id,
      name: typeof raw.name === 'string' && raw.name ? raw.name : '文件夹',
      expanded: raw.expanded !== false,
      parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    };
  });
}

function checkLayerIdsUnique(layers: Layer[], seen: Set<string>, label: string): void {
  for (const layer of layers) {
    if (seen.has(layer.id)) fail(`${label}图层 id 重复：${layer.id}`);
    seen.add(layer.id);
  }
}

function checkGroupRefs(layers: Layer[], groups: LayerGroup[], label: string): void {
  const groupIds = new Set(groups.map((group) => group.id));
  for (const layer of layers) {
    if (layer.groupId !== undefined && layer.groupId !== null && !groupIds.has(layer.groupId)) {
      fail(`${label}图层 ${layer.id} 的 groupId 指向不存在的分组`);
    }
  }
}

export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail('JSON 解析失败');
  }
  if (!isRecord(data) || data.format !== 'pixeluv' || !isRecord(data.project)) {
    fail('格式标识不是 pixeluv');
  }
  const p = data.project;
  const width = p.width;
  const height = p.height;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < CANVAS.min ||
    height < CANVAS.min ||
    width > CANVAS.max ||
    height > CANVAS.max
  ) {
    fail(`画布宽高需为 ${CANVAS.min}~${CANVAS.max} 的整数`);
  }
  if (typeof p.id !== 'string' || !p.id) fail('id 需为非空字符串');
  if (p.name !== undefined && typeof p.name !== 'string') fail('name 需为字符串');
  if (p.kind !== undefined && p.kind !== 'file' && p.kind !== 'folder') {
    fail('kind 只能为 file 或 folder');
  }
  if (
    p.updatedAt !== undefined &&
    (typeof p.updatedAt !== 'string' || !Number.isFinite(Date.parse(p.updatedAt)))
  ) {
    fail('updatedAt 需为有效时间字符串');
  }
  if (p.layers !== undefined && !Array.isArray(p.layers)) fail('layers 需为数组');
  if (
    p.palette !== undefined &&
    (!Array.isArray(p.palette) || p.palette.some((color) => typeof color !== 'string'))
  ) {
    fail('palette 需为字符串数组');
  }
  if (p.order !== undefined && (typeof p.order !== 'number' || !Number.isFinite(p.order))) {
    fail('order 需为有限数字');
  }
  if (p.folderId !== undefined && p.folderId !== null && typeof p.folderId !== 'string') {
    fail('folderId 需为字符串或 null');
  }
  if (p.activeLayerId !== undefined && typeof p.activeLayerId !== 'string') {
    fail('activeLayerId 需为字符串');
  }
  const rawLayers = Array.isArray(p.layers) ? p.layers : [];
  const layers = rawLayers.map((layer, index) =>
    parseLayer(layer, `第 ${index + 1} 层`, width, height),
  );

  let frames: Frame[] | undefined;
  let topGroups: LayerGroup[] = [];
  if (p.groups !== undefined) topGroups = parseGroups(p.groups, '顶层 ');
  if (layers.length) {
    // 顶层 layers 可能只是当前帧的镜像，单独校验其内部唯一性与分组引用
    checkLayerIdsUnique(layers, new Set<string>(), '顶层 ');
    checkGroupRefs(layers, topGroups, '顶层 ');
  }
  if (p.frames !== undefined) {
    if (!Array.isArray(p.frames) || p.frames.length === 0) fail('frames 需为非空数组');
    const frameIds = new Set<string>();
    const layerIds = new Set<string>();
    frames = p.frames.map((rawFrame, frameIndex) => {
      const frameLabel = `第 ${frameIndex + 1} 帧`;
      if (!isRecord(rawFrame)) fail(`${frameLabel}不是对象`);
      if (typeof rawFrame.id !== 'string' || !rawFrame.id) fail(`${frameLabel}缺少 id`);
      if (frameIds.has(rawFrame.id)) fail(`帧 id 重复：${rawFrame.id}`);
      frameIds.add(rawFrame.id);
      if (rawFrame.name !== undefined && typeof rawFrame.name !== 'string') {
        fail(`${frameLabel}的 name 需为字符串`);
      }
      if (rawFrame.layers !== undefined && !Array.isArray(rawFrame.layers)) {
        fail(`${frameLabel}的 layers 需为数组`);
      }
      if (rawFrame.activeLayerId !== undefined && typeof rawFrame.activeLayerId !== 'string') {
        fail(`${frameLabel}的 activeLayerId 需为字符串`);
      }
      if (rawFrame.groups !== undefined && !Array.isArray(rawFrame.groups)) {
        fail(`${frameLabel}的 groups 需为数组`);
      }
      const frameLayers = (Array.isArray(rawFrame.layers) ? rawFrame.layers : []).map(
        (layer, layerIndex) =>
          parseLayer(layer, `${frameLabel}第 ${layerIndex + 1} 层`, width, height),
      );
      checkLayerIdsUnique(frameLayers, layerIds, `${frameLabel}：`);
      const groups = parseGroups(rawFrame.groups, `${frameLabel} `);
      checkGroupRefs(frameLayers, groups, `${frameLabel} `);
      return {
        ...(rawFrame as unknown as Frame),
        id: rawFrame.id,
        layers: frameLayers,
        groups,
      };
    });
  }
  if (p.activeFrameId !== undefined && typeof p.activeFrameId !== 'string') {
    fail('activeFrameId 需为字符串');
  }
  if (p.fps !== undefined && (typeof p.fps !== 'number' || !Number.isFinite(p.fps) || p.fps < FPS.min || p.fps > FPS.max)) {
    fail(`fps 需在 ${FPS.min}~${FPS.max}`);
  }
  if (p.onion !== undefined && !isRecord(p.onion)) fail('onion 需为对象');

  const base = {
    ...p,
    overlay: normalizeOverlay(isRecord(p.overlay) ? (p.overlay as unknown as Overlay) : undefined),
    id: p.id,
    name: typeof p.name === 'string' && p.name.trim() ? p.name : '未命名工程',
    kind: p.kind === 'folder' ? 'folder' : 'file',
    updatedAt: typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : nowTimestamp(),
    folderId: typeof p.folderId === 'string' ? p.folderId : null,
    palette: Array.isArray(p.palette) ? (p.palette as string[]) : [],
    ...(typeof p.order === 'number' ? { order: p.order } : {}),
    layers,
    groups: topGroups,
    activeLayerId: p.activeLayerId ?? layers[0]?.id,
    ...(typeof p.fps === 'number' ? { fps: p.fps } : {}),
    ...(isRecord(p.onion) ? { onion: normalizeOnion(p.onion) } : {}),
  } as unknown as Project;
  const finalFrames = frames ?? ensureFrames(base);
  return syncLegacyProject(
    base,
    finalFrames,
    typeof p.activeFrameId === 'string' ? p.activeFrameId : undefined,
    typeof p.fps === 'number' ? p.fps : undefined,
  );
}

function isNative(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

export async function saveProjectFile(project: Project): Promise<string> {
  const text = serializeProject(project);
  const filename = `${(project.name || 'project').replace(/[\\/:*?"<>|]+/g, '_')}.uvproj`;
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const b64 = btoa(unescape(encodeURIComponent(text)));
    await Filesystem.writeFile({
      path: `LittleSquirrel/${filename}`,
      data: b64,
      directory: Directory.Documents,
      recursive: true,
    });
    return `Documents/LittleSquirrel/${filename}`;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  return `浏览器下载目录/${filename}`;
}
