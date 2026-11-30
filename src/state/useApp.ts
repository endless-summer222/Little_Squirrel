import { create } from 'zustand';
import type { Layer, LayerGroup, Overlay, Project } from '../core/types';
import { createLayer } from '../core/layers';
import { createDemoTexture } from '../core/pixels';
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
  | 'resizeCanvas'
  | 'resizeImage'
  | null;

interface AppState {
  ready: boolean;
  screen: 'library' | 'editor';
  projects: Project[];
  activeId: string | null;
  sheet: SheetKind;
  toast: string | null;
  hydrate: () => Promise<void>;
  openProject: (id: string) => void;
  closeProject: () => void;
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
  updateProjectLayers: (
    id: string,
    layers: Layer[],
    activeLayerId: string,
    groups?: LayerGroup[],
  ) => void;
  updateProjectOverlay: (id: string, overlay: Overlay | undefined) => void;
  importFullProject: (project: Project) => void;
  updateProjectPalette: (id: string, palette: string[]) => void;
  updateProjectColor: (id: string, color: string, alpha: number) => void;
  updateProjectBg: (id: string, bgColor: string | null) => void;
  resizeProject: (id: string, width: number, height: number, layers: Layer[]) => void;
  moveProjectToFolder: (id: string, folderId: string | null) => void;
  reorderProjects: (ids: string[]) => void;
  duplicateProject: (id: string) => string | undefined;
  deleteProject: (id: string) => void;
  setSheet: (sheet: SheetKind) => void;
  showToast: (message: string) => void;
}

const today = new Date().toISOString().slice(0, 10);

const initialProjects: Project[] = [
  {
    id: 'sample-1',
    name: '示例 01',
    kind: 'file',
    width: 32,
    height: 32,
    updatedAt: today,
    folderId: null,
  },
  {
    id: 'sample-2',
    name: '示例 02',
    kind: 'file',
    width: 64,
    height: 64,
    updatedAt: today,
    folderId: null,
  },
  {
    id: 'sample-3',
    name: '示例 03',
    kind: 'file',
    width: 128,
    height: 128,
    updatedAt: today,
    folderId: null,
  },
];

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let hydratePromise: Promise<void> | null = null;

const persist = (project: Project) => {
  void saveProject(project).catch(() => {
    useApp.getState().showToast('本地保存失败');
  });
};

/** 兼容 v0.5 之前的旧工程（只有 size，没有 width/height） */
function normalize(p: Project & { size?: number }): Project {
  const width = p.width ?? p.size ?? 64;
  const height = p.height ?? p.size ?? 64;
  const base: Project = { ...p, width, height };
  // 防止超大参考图导致启动解码 OOM：历史数据里超过 4MB 的底图直接丢弃
  if (base.overlay && base.overlay.dataUrl.length > 1_500_000) {
    base.overlay = undefined;
  }
  const layers =
    p.layers && p.layers.length > 0
      ? p.layers
      : [
          createLayer(
            width,
            height,
            '图层 1',
            p.pixels ?? createDemoTexture(Math.max(width, height), p.id),
          ),
        ];
  return {
    ...base,
    layers,
    activeLayerId: p.activeLayerId ?? layers[0].id,
  };
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  screen: 'library',
  projects: [],
  activeId: null,
  sheet: null,
  toast: null,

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
        if (rows.length === 0) {
          await saveProjects(initialProjects);
          set({ projects: initialProjects, ready: true });
        } else {
          const projects = rows
            .map((p) => {
              const n = normalize(p);
              return n.kind === 'folder' && n.folderId ? { ...n, folderId: null } : n;
            })
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          set({ projects, ready: true });
        }
      } catch {
        set({ projects: initialProjects, ready: true });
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

  createProject: (width, height, name, folderId) => {
    const id = `p${Date.now().toString(36)}`;
    const layer = createLayer(width, height, '图层 1');
    const project: Project = {
      id,
      name: name?.trim() || `未命名 ${get().projects.length + 1}`,
      kind: 'file',
      width,
      height,
      updatedAt: new Date().toISOString().slice(0, 10),
      folderId,
      layers: [layer],
      activeLayerId: layer.id,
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
    const project: Project = {
      id,
      name: name.trim() || '导入的贴图',
      kind: 'file',
      width,
      height,
      updatedAt: new Date().toISOString().slice(0, 10),
      folderId,
      layers: [layer],
      activeLayerId: layer.id,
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
      updatedAt: new Date().toISOString().slice(0, 10),
      folderId: null,
    };
    persist(folder);
    set((s) => ({ projects: [folder, ...s.projects], sheet: null }));
    get().showToast('文件夹已创建');
  },

  renameProject: (id, name) => {
    const trimmed = name.trim().slice(0, 65);
    if (!trimmed) return;
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, name: trimmed, updatedAt: new Date().toISOString().slice(0, 10) };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  updateProjectLayers: (id, layers, activeLayerId, groups) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = {
          ...p,
          layers,
          activeLayerId,
          groups: groups ?? p.groups,
          updatedAt: new Date().toISOString().slice(0, 10),
        };
        return updated;
      }),
    }));
    if (updated) persist(updated);
  },

  importFullProject: (project) => {
    set((s) => ({ projects: [project, ...s.projects.filter((p) => p.id !== project.id)] }));
    persist(project);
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
    const copy: Project = {
      ...src,
      id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} 副本`,
      updatedAt: new Date().toISOString().slice(0, 10),
      layers: (src.layers ?? []).map((l) => ({
        ...l,
        id: `l_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        pixels: new Uint8ClampedArray(l.pixels),
        mask: l.mask ? new Uint8ClampedArray(l.mask) : undefined,
      })),
      groups: (src.groups ?? []).map((g) => ({ ...g })),
      activeLayerId: undefined,
    };
    if (copy.layers && copy.layers.length > 0) {
      copy.activeLayerId = copy.layers[0].id;
    }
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

  resizeProject: (id, width, height, layers) => {
    let updated: Project | undefined;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, width, height, layers, updatedAt: new Date().toISOString().slice(0, 10) };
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

  setSheet: (sheet) => set({ sheet }),

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: message });
    toastTimer = setTimeout(() => set({ toast: null }), 2400);
  },
}));
