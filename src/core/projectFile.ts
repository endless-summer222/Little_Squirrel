import { CANVAS, FPS } from './limits';
import { ensureFrames, normalizeOnion, syncLegacyProject } from './frames';
import { BLEND_MODES, type Frame, type Layer, type Project } from './types';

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
  return JSON.stringify({
    format: 'pixeluv',
    version: 1,
    project: {
      ...project,
      layers: encodeLayers(project.layers),
      frames: project.frames?.map((frame) => ({ ...frame, layers: encodeLayers(frame.layers) })),
    },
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
  if (p.layers !== undefined && !Array.isArray(p.layers)) fail('layers 需为数组');
  if (p.palette !== undefined && !Array.isArray(p.palette)) fail('palette 需为数组');
  if (p.activeLayerId !== undefined && typeof p.activeLayerId !== 'string') {
    fail('activeLayerId 需为字符串');
  }
  const rawLayers = Array.isArray(p.layers) ? p.layers : [];
  const layers = rawLayers.map((layer, index) =>
    parseLayer(layer, `第 ${index + 1} 层`, width, height),
  );

  let frames: Frame[] | undefined;
  if (p.frames !== undefined) {
    if (!Array.isArray(p.frames) || p.frames.length === 0) fail('frames 需为非空数组');
    frames = p.frames.map((rawFrame, frameIndex) => {
      if (!isRecord(rawFrame)) fail(`第 ${frameIndex + 1} 帧不是对象`);
      if (typeof rawFrame.id !== 'string' || !rawFrame.id) fail(`第 ${frameIndex + 1} 帧缺少 id`);
      if (rawFrame.layers !== undefined && !Array.isArray(rawFrame.layers)) {
        fail(`第 ${frameIndex + 1} 帧的 layers 需为数组`);
      }
      if (rawFrame.activeLayerId !== undefined && typeof rawFrame.activeLayerId !== 'string') {
        fail(`第 ${frameIndex + 1} 帧的 activeLayerId 需为字符串`);
      }
      if (rawFrame.groups !== undefined && !Array.isArray(rawFrame.groups)) {
        fail(`第 ${frameIndex + 1} 帧的 groups 需为数组`);
      }
      const frameLayers = (Array.isArray(rawFrame.layers) ? rawFrame.layers : []).map(
        (layer, layerIndex) =>
          parseLayer(layer, `第 ${frameIndex + 1} 帧第 ${layerIndex + 1} 层`, width, height),
      );
      return {
        ...(rawFrame as unknown as Frame),
        id: rawFrame.id,
        layers: frameLayers,
        groups: Array.isArray(rawFrame.groups) ? rawFrame.groups : [],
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
    layers,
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
