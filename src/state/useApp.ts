import { create } from 'zustand';
import type { Frame, Layer, OnionSettings, Overlay, Project } from '../core/types';
import { createLayer } from '../core/layers';
import { clampFps, clampName } from '../core/limits';
import { expiredIds, isTrashed, withChildrenIds } from '../core/trash';
import { nowTimestamp, timestampMs } from '../core/dates';
import {
  cloneFrame,
  createFrame,
  defaultOnion,
  ensureFrames,
  normalizeOnion,
  syncLegacyProject,
} from '../core/frames';
import { normalizeOverlay } from '../core/reference';
import {
  deleteProjects,
  loadProjects,
  saveProject,
  saveProjects,
} from '../core/db';

export type { Project } from '../core/types';

export type SheetKind =
  | 'new'
  | 'newFolder'
  | 'more'
  | 'settings'
  | 'help'
  | 'color'
  | 'layers'
  | 'selection'
  | 'effects'
  | 'overlay'
  | 'grid'
  | 'export'
  | 'exportFrames'
  | 'exportSprite'
  | 'onion'
  | 'trash'
  | 'resizeCanvas'
  | 'resizeImage'
  | null;

export interface TransitionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 打开/关闭工程时的共享元素转场：四周退场 → 贴图飞行 → 目标页显现 */
export interface ProjectTransition {
  kind: 'open' | 'close';
  projectId: string;
  phase: 'exit' | 'fly' | 'reveal';
  from: TransitionRect | null;
  to: TransitionRect | null;
  /** 飞行中那张贴图的像素与尺寸（open 由卡片给出，close 由转场层测量或合成） */
  pixels: Uint8ClampedArray | null;
  width: number;
  height: number;
}

interface AppState {
  ready: boolean;
  screen: 'library' | 'editor';
  projects: Project[];
  activeId: string | null;
  sheet: SheetKind;
  toast: string | null;
  transition: ProjectTransition | null;
  hydrate: () => Promise<void>;
  openProject: (id: string) => void;
  closeProject: () => void;
  /** 从图库卡片发起带转场的打开；转场进行中或工程不存在时忽略 */
  requestOpen: (
    projectId: string,
    from: TransitionRect,
    pixels: Uint8ClampedArray,
    width: number,
    height: number,
  ) => void;
  /** 从编辑器发起带转场的关闭；转场进行中或不在编辑器时忽略 */
  requestClose: () => void;
  setTransition: (next: ProjectTransition | null) => void;
  createProject: (
    width: number,
    height: number,
    name: string | undefined,
    folderId: string | null,
  ) => void;
  importProject: (
    name: string,
    width: number,
    height: number,
    pixels: Uint8ClampedArray,
    folderId: string | null,
  ) => void;
  createFolder: (name: string, folderId: string | null) => void;
  renameProject: (id: string, name: string) => void;
  updateProjectFrames: (
    id: string,
    frames: Frame[],
    activeFrameId: string,
    meta?: { fps?: number; onion?: OnionSettings },
  ) => void;
  importSequenceProject: (
    name: string,
    width: number,
    height: number,
    frames: Frame[],
    folderId: string | null,
  ) => void;
  updateProjectOverlay: (id: string, overlay: Overlay | undefined) => void;
  importFullProject: (project: Project) => void;
  updateProjectPalette: (id: string, palette: string[]) => void;
  updateProjectColor: (id: string, color: string, alpha: number) => void;
  updateProjectBg: (id: string, bgColor: string | null) => void;
  resizeProject: (
    id: string,
    width: number,
    height: number,
    layers: Layer[],
    frames?: Frame[],
    activeFrameId?: string,
  ) => void;
  moveProjectToFolder: (id: string, folderId: string | null) => void;
  reorderProjects: (ids: string[]) => void;
  duplicateProject: (id: string) => string | undefined;
  deleteProject: (id: string) => void;
  /** 回收站：已删除但未到期的工程 */
  trash: Project[];
  moveToTrash: (id: string) => void;
  restoreFromTrash: (id: string) => void;
  deleteForever: (id: string) => void;
  emptyTrash: () => void;
  purgeExpiredTrash: () => void;
  setSheet: (sheet: SheetKind) => void;
  showToast: (message: string) => void;
}

const initialProjects: Project[] = [];

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let hydratePromise: Promise<void> | null = null;

/** 编辑器注册的「离开前立即落盘」回调；返回键关闭工程前先调用，避免丢掉未到期的自动保存 */
let editorFlush: (() => void) | null = null;

export function setEditorFlush(fn: (() => void) | null) {
  editorFlush = fn;
}

export function flushEditor() {
  try {
    editorFlush?.();
  } catch {
    // 落盘失败不应阻止关闭工程
  }
}

const persist = (project: Project) => {
  void saveProject(project).catch(() => {
    useApp.getState().showToast('本地保存失败');
  });
};

/** 兼容 v0.5 之前的旧工程（只有 size，没有 width/height） */
function normalize(p: Project & { size?: number }): Project {
  const width = p.width ?? p.size ?? 64;
  const height = p.height ?? p.size ?? 64;
  const base: Project = {
    ...p,
    width,
    height,
    name: typeof p.name === 'string' && p.name.trim() ? p.name : '未命名工程',
    kind: p.kind === 'folder' ? 'folder' : 'file',
    updatedAt: typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : nowTimestamp(),
    folderId: typeof p.folderId === 'string' ? p.folderId : null,
    palette: Array.isArray(p.palette) ? p.palette : [],
  };
  const legacyLayers =
    p.layers && p.layers.length > 0
      ? p.layers
      : [
          createLayer(
            width,
            height,
            '图层 1',
            p.pixels ?? new Uint8ClampedArray(width * height * 4),
          ),
        ];
  const overlay = normalizeOverlay(p.overlay);
  const withLayers: Project = {
    ...base,
    overlay,
    layers: legacyLayers,
    groups: p.groups ?? [],
    activeLayerId: p.activeLayerId ?? legacyLayers[0].id,
  };
  const frames = ensureFrames(withLayers);
  return syncLegacyProject(
    withLayers,
    frames,
    p.activeFrameId,
    clampFps(p.fps ?? 10),
    normalizeOnion(p.onion),
  );
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  screen: 'library',
  projects: [],
  trash: [],
  activeId: null,
  sheet: null,
  toast: null,
  transition: null,

  hydrate: async () => {
    if (get().ready) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      try {
        const rows = await Promise.race([
          loadProjects(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('storage timeout')), 4000),
          ),
        ]);
        const SAMPLE_IDS = ['sample-1', 'sample-2', 'sample-3'];
        const stale = rows.filter((p) => SAMPLE_IDS.includes(p.id)).map((p) => p.id);
        if (stale.length) void deleteProjects(stale);
        const kept = rows.filter((p) => !SAMPLE_IDS.includes(p.id));
        const normalized = kept.map((p) => {
          const n = normalize(p);
          return n.kind === 'folder' && n.folderId ? { ...n, folderId: null } : n;
        });
        const folderIds = new Set(
          normalized.filter((p) => p.kind === 'folder').map((p) => p.id),
        );
        const all = normalized.map((p) =>
          p.folderId && !folderIds.has(p.folderId) ? { ...p, folderId: null } : p,
        );
        // 回收站：到期条目启动时直接清掉，其余按删除时间倒序
        const expired = expiredIds(all);
        if (expired.length) void deleteProjects(expired);
        const alive = all.filter((p) => !expired.includes(p.id));
        const projects = alive
          .filter((p) => !isTrashed(p))
          .sort((a, b) => timestampMs(b.updatedAt) - timestampMs(a.updatedAt));
        const trash = alive
          .filter((p) => isTrashed(p))
          .sort((a, b) => timestampMs(b.deletedAt ?? '') - timestampMs(a.deletedAt ?? ''));
        if (kept.length === 0) await saveProjects(initialProjects);
        set({ projects, trash, ready: true });
      } catch {
        set({ projects: initialProjects, trash: [], ready: true });
        get().showToast('本地存储不可用，改动仅在本次会话');
      }
    })();

    return hydratePromise;
  },

  openProject: (id) => {
    const project = get().projects.find((p) => p.id === id);
    if (!project || project.kind === 'folder') return;
    set({ screen: 'editor', activeId: id, sheet: null });
  },

  closeProject: () => set({ screen: 'library', activeId: null, sheet: null }),

  requestOpen: (projectId, from, pixels, width, height) => {
    const s = get();
    if (s.transition || s.screen !== 'library') return;
    if (!s.projects.some((p) => p.id === projectId && p.kind === 'file')) return;
    set({
      sheet: null,
      // 先定下 activeId：编辑器在退场期间就能挂到下层
      activeId: projectId,
      transition: {
        kind: 'open',
        projectId,
        phase: 'exit',
        from,
        to: null,
        pixels,
        width,
        height,
      },
    });
  },

  requestClose: () => {
    const s = get();
    if (s.transition || s.screen !== 'editor' || !s.activeId) return;
    set({
      sheet: null,
      transition: {
        kind: 'close',
        projectId: s.activeId,
        phase: 'exit',
        from: null,
        to: null,
        pixels: null,
        width: 0,
        height: 0,
      },
    });
  },

  setTransition: (next) => set({ transition: next }),

  createProject: (width, height, name, folderId) => {
    const id = `p${Date.now().toString(36)}`;
    const layer = createLayer(width, height, '图层 1');
    const frame = createFrame(width, height, [layer], '帧 1');
    const project: Project = {
      id,
      name: name?.trim() || `未命名 ${get().projects.length + 1}`,
      kind: 'file',
      width,
      height,
      updatedAt: nowTimestamp(),
      folderId,
      frames: [frame],
      activeFrameId: frame.id,
      fps: clampFps(10),
      onion: defaultOnion(),
      layers: [layer],
      activeLayerId: layer.id,
      groups: [],
      palette: [],
    };
    persist(project);
    set((s) => ({
      projects: [project, ...s.projects],
      screen: 'editor',
      activeId: id,
      sheet: null,
    }));
  },

  importProject: (name, width, height, pixels, folderId) => {
    const id = `p${Date.now().toString(36)}`;
    const layer = createLayer(width, height, '导入图层', pixels);
    const frame = createFrame(width, height, [layer], '帧 1');
    const project: Project = {
      id,
      name: name.trim() || '导入的贴图',
      kind: 'file',
      width,
      height,
      updatedAt: nowTimestamp(),
      folderId,
      frames: [frame],
      activeFrameId: frame.id,
      fps: clampFps(10),
      onion: defaultOnion(),
      layers: [layer],
      activeLayerId: layer.id,
      groups: [],
      palette: [],
    };
    persist(project);
    set((s) => ({
      projects: [project, ...s.projects],
      screen: 'editor',
      activeId: id,
      sheet: null,
    }));
  },

  importSequenceProject: (name, width, height, frames, folderId) => {
    if (frames.length === 0) return;
    const id = `p${Date.now().toString(36)}`;
    const current = frames[0];
    const project: Project = {
      id,
      name: name.trim() || '序列帧',
      kind: 'file',
      width,
      height,
      updatedAt: nowTimestamp(),
      folderId,
      frames,
      activeFrameId: current.id,
      fps: clampFps(10),
      onion: defaultOnion(),
      layers: current.layers,
      activeLayerId: current.activeLayerId ?? current.layers[0]?.id,
      groups: current.groups ?? [],
      palette: [],
    };
    persist(project);
    set((s) => ({
      projects: [project, ...s.projects],
      screen: 'editor',
      activeId: id,
      sheet: null,
    }));
  },

  createFolder: (name, _folderId) => {
    const id = `f${Date.now().toString(36)}`;
    const folder: Project = {
      id,
      name: name.trim() || '新建文件夹',
      kind: 'folder',
      width: 0,
      height: 0,
      updatedAt: nowTimestamp(),
      folderId: null,
    };
    persist(folder);
    set((s) => ({ projects: [folder, ...s.projects], sheet: null }));
    get().showToast('文件夹已创建');
  },

  renameProject: (id, name) => {
    const trimmed = clampName(name);
    if (!trimmed) return;
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, name: trimmed, updatedAt: nowTimestamp() };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  updateProjectFrames: (id, frames, activeFrameId, meta) => {
    if (frames.length === 0) return;
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        const synced = syncLegacyProject(
          {
            ...p,
            ...(meta?.fps !== undefined ? { fps: meta.fps } : {}),
            ...(meta?.onion !== undefined ? { onion: meta.onion } : {}),
          },
          frames,
          activeFrameId,
          meta?.fps ?? p.fps,
          meta?.onion ?? p.onion,
        );
        updated = {
          ...synced,
          updatedAt: nowTimestamp(),
        };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  importFullProject: (project) => {
    const folderOk =
      project.kind !== 'folder' &&
      typeof project.folderId === 'string' &&
      get().projects.some(
        (p) => p.id === project.folderId && p.kind === 'folder' && p.id !== project.id,
      );
    const next: Project = { ...project, folderId: folderOk ? project.folderId : null };
    delete next.deletedAt;
    set((s) => ({
      projects: [next, ...s.projects.filter((p) => p.id !== next.id)],
      // 同 id 的回收站条目被这次导入取代
      trash: s.trash.filter((p) => p.id !== next.id),
    }));
    persist(next);
  },

  updateProjectOverlay: (id, overlay) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, overlay };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  moveProjectToFolder: (id, folderId) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, folderId };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  duplicateProject: (id) => {
    const src = get().projects.find((p) => p.id === id);
    if (!src || src.kind !== 'file') return undefined;
    const srcFrames = ensureFrames(src);
    const frames = srcFrames.map((frame) => cloneFrame(frame, src.width, src.height));
    const activeIndex = Math.max(
      0,
      srcFrames.findIndex((frame) => frame.id === (src.activeFrameId ?? srcFrames[0].id)),
    );
    const current = frames[activeIndex] ?? frames[0];
    const copy: Project = {
      ...src,
      id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} 副本`,
      updatedAt: nowTimestamp(),
      frames,
      activeFrameId: current.id,
      fps: clampFps(src.fps ?? 10),
      onion: normalizeOnion(src.onion),
      layers: current.layers,
      activeLayerId: current.activeLayerId ?? current.layers[0]?.id,
      groups: current.groups ?? [],
    };
    delete copy.deletedAt;
    set((s) => ({ projects: [copy, ...s.projects] }));
    persist(copy);
    return copy.id;
  },

  reorderProjects: (ids) => {
    const orderMap = new Map(ids.map((id, i) => [id, i]));
    const changed: Project[] = [];
    set((s) => ({
      projects: s.projects.map((p) => {
        if (!orderMap.has(p.id)) return p;
        const next = { ...p, order: orderMap.get(p.id) };
        changed.push(next);
        return next;
      }),
    }));
    changed.forEach((p) => persist(p));
  },

  resizeProject: (id, width, height, layers, frames, activeFrameId) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        if (frames && frames.length > 0) {
          const synced = syncLegacyProject(
            { ...p, width, height },
            frames,
            activeFrameId ?? p.activeFrameId,
            p.fps,
            p.onion,
          );
          updated = { ...synced, width, height, updatedAt: nowTimestamp() };
        } else {
          updated = { ...p, width, height, layers, updatedAt: nowTimestamp() };
        }
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  updateProjectBg: (id, bgColor) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, bgColor };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  updateProjectColor: (id, color, alpha) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, color, alpha };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  updateProjectPalette: (id, palette) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, palette };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  deleteProject: (id) => {
    const target = get().projects.find((p) => p.id === id);
    const ids = [id];
    if (target?.kind === 'folder') {
      get()
        .projects.filter((p) => p.folderId === id)
        .forEach((p) => ids.push(p.id));
    }
    set((s) => ({ projects: s.projects.filter((p) => !ids.includes(p.id)) }));
    void deleteProjects(ids).catch(() => get().showToast('删除失败'));
    get().showToast('已删除');
  },

  /** 移入回收站：文件夹连同里面的工程一起，删除时间相同 */
  moveToTrash: (id) => {
    const source = get().projects;
    if (!source.some((p) => p.id === id)) return;
    const ids = withChildrenIds(source, id);
    const at = nowTimestamp();
    const moved = source.filter((p) => ids.includes(p.id)).map((p) => ({ ...p, deletedAt: at }));
    set((s) => ({
      projects: s.projects.filter((p) => !ids.includes(p.id)),
      trash: [...moved, ...s.trash],
    }));
    moved.forEach((p) => persist(p));
  },

  /** 从回收站恢复：文件夹连同里面的工程；原文件夹不在图库里就回到根目录 */
  restoreFromTrash: (id) => {
    const source = get().trash;
    if (!source.some((p) => p.id === id)) return;
    const ids = withChildrenIds(source, id);
    const restored = source
      .filter((p) => ids.includes(p.id))
      .map((p) => {
        const next: Project = { ...p };
        delete next.deletedAt;
        const folderOk =
          next.kind !== 'folder' &&
          typeof next.folderId === 'string' &&
          get().projects.some((q) => q.id === next.folderId && q.kind === 'folder');
        next.folderId = folderOk ? next.folderId : null;
        return next;
      });
    set((s) => ({
      projects: [...restored, ...s.projects],
      trash: s.trash.filter((p) => !ids.includes(p.id)),
    }));
    restored.forEach((p) => persist(p));
  },

  deleteForever: (id) => {
    const source = get().trash;
    if (!source.some((p) => p.id === id)) return;
    const ids = withChildrenIds(source, id);
    set((s) => ({ trash: s.trash.filter((p) => !ids.includes(p.id)) }));
    void deleteProjects(ids).catch(() => get().showToast('删除失败'));
  },

  emptyTrash: () => {
    const ids = get().trash.map((p) => p.id);
    if (ids.length === 0) return;
    set({ trash: [] });
    void deleteProjects(ids).catch(() => get().showToast('删除失败'));
  },

  /** 清掉已满保留天数的条目；打开回收站时也会调用 */
  purgeExpiredTrash: () => {
    const ids = expiredIds(get().trash);
    if (ids.length === 0) return;
    set((s) => ({ trash: s.trash.filter((p) => !ids.includes(p.id)) }));
    void deleteProjects(ids).catch(() => get().showToast('删除失败'));
  },

  setSheet: (sheet) => set({ sheet }),

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: message });
    toastTimer = setTimeout(() => set({ toast: null }), 2400);
  },
}));
