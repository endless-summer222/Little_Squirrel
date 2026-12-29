import { useEffect, useMemo, useRef, useState } from 'react';
import { compositeLayers, createLayer, ensureLayers } from '../core/layers';
import { saveProjectFrames, saveProjectPng, saveProjectSpriteSheet } from '../core/export';
import { perfectPixel, type PerfectPixelResult } from '../core/perfectPixel';
import { PerfectPixelSheet } from './PerfectPixelSheet';
import { SpriteSheetSheet, type SpriteSheetData } from './SpriteSheetSheet';
import { parseProject, saveProjectFile } from '../core/projectFile';
import { CANVAS, TRASH_RETENTION_DAYS } from '../core/limits';
import { formatProjectDate, timestampMs } from '../core/dates';
import { createFrame, sequenceCanvasSize, sortFrameFiles } from '../core/frames';
import { useApp, type Project, type TransitionRect } from '../state/useApp';
import { TextureView } from '../components/TextureView';
import {
  ChevronLeft,
  ChevronRight,
  Folder,
  Gear,
  GridIcon,
  More,
  Plus,
  Search,
  Trash,
} from '../components/icons';
import {
  ExportSpriteSheetSheet,
  NewFolderSheet,
  NewProjectSheet,
  RenameSheet,
  Sheet,
} from './Sheets';
import { SettingsScreen } from './SettingsScreen';
import { TrashSheet } from './TrashSheet';

type SortKey = 'custom' | 'date' | 'name' | 'size';

/** 打开工程时卡片交给转场层的信息：缩略图的位置与像素 */
interface OpenInfo {
  rect: TransitionRect | null;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

const SORT_LABEL: Record<SortKey, string> = {
  custom: '自定义',
  date: '时间',
  name: '名称',
  size: '尺寸',
};

const SORT_STORAGE_KEY = 'pixeluv.librarySort';

function loadSortPref(): { sortKey: SortKey; sortAsc: boolean; saved: boolean } {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) return { sortKey: 'date', sortAsc: false, saved: false };
    const parsed = JSON.parse(raw) as { sortKey?: unknown; sortAsc?: unknown };
    const sortKey =
      parsed.sortKey === 'custom' ||
      parsed.sortKey === 'date' ||
      parsed.sortKey === 'name' ||
      parsed.sortKey === 'size'
        ? parsed.sortKey
        : 'date';
    return { sortKey, sortAsc: parsed.sortAsc === true, saved: true };
  } catch {
    return { sortKey: 'date', sortAsc: false, saved: false };
  }
}

function sortProjects(rows: Project[], sortKey: SortKey, sortAsc: boolean): Project[] {
  const dir = sortAsc ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sortKey === 'custom') {
      return (
        (a.order ?? 1e9) - (b.order ?? 1e9) ||
        timestampMs(b.updatedAt) - timestampMs(a.updatedAt)
      );
    }
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    if (sortKey === 'name') return a.name.localeCompare(b.name, 'zh') * dir;
    if (sortKey === 'size') return (a.width * a.height - b.width * b.height) * dir;
    return (timestampMs(a.updatedAt) - timestampMs(b.updatedAt)) * dir;
  });
}

function FileCard({
  project,
  onOpen,
  onMenu,
  onDrag,
  dragging,
  highlight,
}: {
  project: Project;
  onOpen: (info: OpenInfo) => void;
  onMenu: () => void;
  onDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  dragging: boolean;
  highlight: boolean;
}) {
  const pixels = useMemo(() => {
    if (project.layers && project.layers.length > 0) {
      return compositeLayers(ensureLayers(project), project.width, project.height, project.bgColor);
    }
    return new Uint8ClampedArray(project.width * project.height * 4);
  }, [project]);

  /** 共享元素转场的起点：缩略图在屏幕上的位置 */
  const openFrom = (el: HTMLElement) => {
    const r = el.querySelector('.thumb canvas')?.getBoundingClientRect();
    onOpen({
      rect: r && r.width > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null,
      pixels,
      width: project.width,
      height: project.height,
    });
  };

  return (
    <div
      className={`card ${dragging ? 'lift' : ''} ${highlight ? 'drop-target' : ''}`}
      role="button"
      tabIndex={0}
      data-project={project.id}
      aria-label={`编辑 ${project.name}`}
      onPointerDown={onDrag}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => openFrom(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') openFrom(e.currentTarget);
      }}
    >
      <div className="thumb">
        <TextureView pixels={pixels} width={project.width} height={project.height} />
      </div>
      <div className="meta">
        <div className="name">{project.name}</div>
        <div className="date">
          {formatProjectDate(project.updatedAt)}
          {(project.frames?.length ?? 0) > 1 ? ` · ${project.frames?.length} 帧` : ''}
        </div>
      </div>
      <button
        className="card-menu"
        aria-label="更多"
        onClick={(e) => {
          e.stopPropagation();
          onMenu();
        }}
      >
        ⋮
      </button>
    </div>
  );
}

function FolderCard({
  project,
  onOpen,
  onMenu,
  onDrag,
  dragging,
  highlight,
}: {
  project: Project;
  onOpen: () => void;
  onMenu: () => void;
  onDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  dragging: boolean;
  highlight: boolean;
}) {
  return (
    <div
      className={`card folder-card ${dragging ? 'lift' : ''} ${highlight ? 'drop-target' : ''}`}
      role="button"
      tabIndex={0}
      data-folder={project.id}
      aria-label={`打开文件夹 ${project.name}`}
      onPointerDown={onDrag}
      onContextMenu={(e) => e.preventDefault()}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen();
      }}
    >
      <div className="thumb folder-thumb">
        <Folder size={44} />
      </div>
      <div className="meta">
        <div className="name">{project.name}</div>
        <div className="date">文件夹</div>
      </div>
      <button
        className="card-menu"
        aria-label="更多"
        onClick={(e) => {
          e.stopPropagation();
          onMenu();
        }}
      >
        ⋮
      </button>
    </div>
  );
}

export function LibraryScreen() {
  const projects = useApp((s) => s.projects);
  const sheet = useApp((s) => s.sheet);
  const setSheet = useApp((s) => s.setSheet);
  const showToast = useApp((s) => s.showToast);
  const importProject = useApp((s) => s.importProject);
  const moveToTrash = useApp((s) => s.moveToTrash);
  const trashCount = useApp((s) => s.trash.length);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const initialSort = useMemo(() => {
    const pref = loadSortPref();
    // 没有保存过排序方式时，如果历史工程已带自定义 order，则恢复为自定义排序
    if (!pref.saved && projects.some((p) => typeof p.order === 'number')) {
      return { ...pref, sortKey: 'custom' as SortKey };
    }
    return pref;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sortKey, setSortKey] = useState<SortKey>(initialSort.sortKey);
  const [sortAsc, setSortAsc] = useState(initialSort.sortAsc);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [spriteSheet, setSpriteSheet] = useState<SpriteSheetData | null>(null);
  const [spriteExportProject, setSpriteExportProject] = useState<Project | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    project: Project;
    existing: Project;
  } | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  // 底部「创作 / 其他」两页：只点按钮切换，指示点滑块跟着滑动
  const [tab, setTab] = useState<'create' | 'other'>('create');

  const importRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef<HTMLInputElement>(null);
  const spriteRef = useRef<HTMLInputElement>(null);
  const perfectRef = useRef(false);
  const [pp, setPp] = useState<{
    data: Uint8ClampedArray;
    width: number;
    height: number;
    detected: { w: number; h: number };
    name: string;
  } | null>(null);
  const projectRef = useRef<HTMLInputElement>(null);
  const importFullProject = useApp((s) => s.importFullProject);
  const importSequenceProject = useApp((s) => s.importSequenceProject);
  const moveProjectToFolder = useApp((s) => s.moveProjectToFolder);
  const reorderProjects = useApp((s) => s.reorderProjects);
  const duplicateProject = useApp((s) => s.duplicateProject);
  const folder = projects.find((p) => p.id === folderId) ?? null;
  const menuProject = projects.find((p) => p.id === menuId) ?? null;
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragPoint, setDragPoint] = useState({ x: 0, y: 0 });
  const [dropTarget, setDropTarget] = useState<{ type: 'folder' | 'project'; id: string } | null>(null);
  const suppressClick = useRef(false);
  const suppressClickTimer = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({ sortKey, sortAsc }));
    } catch {
      // 本地存储不可用时只影响排序记忆
    }
  }, [sortKey, sortAsc]);
  const openProject = useApp((s) => s.openProject);
  const requestOpen = useApp((s) => s.requestOpen);
  const transition = useApp((s) => s.transition);
  const screen = useApp((s) => s.screen);
  const dragTimer = useRef(0);
  const dragPos = useRef({ x: 0, y: 0 });
  const dragPointerId = useRef<number | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);

  const startDrag = (id: string) => (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.card-menu')) return;
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (dragPointerId.current !== null) return;

    const pointerId = e.pointerId;
    const card = e.currentTarget;
    const origin = { x: e.clientX, y: e.clientY };
    let active = false;
    let finished = false;
    window.clearTimeout(suppressClickTimer.current);
    suppressClick.current = false;
    dragPointerId.current = pointerId;
    dragPos.current = origin;
    try {
      card.setPointerCapture(pointerId);
    } catch {
      // Without capture, releasing outside the viewport could leave the gesture locked.
      dragPointerId.current = null;
      return;
    }

    const targetAt = (x: number, y: number) =>
      document
        .elementFromPoint(x, y)
        ?.closest('[data-folder],[data-project]') as HTMLElement | null;

    const updateDropTarget = (x: number, y: number) => {
      const el = targetAt(x, y);
      if (el?.dataset.folder) setDropTarget({ type: 'folder', id: el.dataset.folder });
      else if (el?.dataset.project && el.dataset.project !== id) {
        setDropTarget({ type: 'project', id: el.dataset.project });
      } else setDropTarget(null);
    };

    const cleanup = () => {
      window.clearTimeout(dragTimer.current);
      dragTimer.current = 0;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', preventTouchMove);
      card.removeEventListener('lostpointercapture', lostCapture);
      if (dragPointerId.current === pointerId) dragPointerId.current = null;
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
      try {
        if (card.hasPointerCapture(pointerId)) card.releasePointerCapture(pointerId);
      } catch {
        // the pointer may already have been released by the browser
      }
    };

    const finish = (event: PointerEvent, commitDrop: boolean) => {
      if (finished || event.pointerId !== pointerId) return;
      finished = true;
      const wasActive = active;
      dragPos.current = { x: event.clientX, y: event.clientY };
      if (wasActive && commitDrop) {
        const el = targetAt(event.clientX, event.clientY);
        const folderId2 = el?.dataset.folder ?? null;
        const projectId2 = el?.dataset.project ?? null;
        const dragged = projects.find((p) => p.id === id);
        if (folderId2 && id !== folderId2 && dragged?.kind === 'file') {
          moveProjectToFolder(id, folderId2);
          setSortKey('custom');
        } else if (projectId2 && projectId2 !== id) {
          const targetFolderId = dragged?.kind === 'folder' ? null : folderId;
          const ids = sortProjects(
            projects.filter((p) => p.folderId === targetFolderId),
            sortKey,
            sortAsc,
          )
            .map((p) => p.id)
            .filter((projectId) => projectId !== id);
          const idx = ids.indexOf(projectId2);
          ids.splice(idx < 0 ? ids.length : idx, 0, id);
          reorderProjects(ids);
          setSortKey('custom');
        } else if (dragged) {
          // 拖到卡片之间的空隙（例如文件夹上方）也按指针位置插入，而不是必须压在某张卡片上
          const grid = document.querySelector<HTMLElement>('.lib .grid');
          const gridRect = grid?.getBoundingClientRect();
          if (
            grid &&
            gridRect &&
            event.clientX >= gridRect.left &&
            event.clientX <= gridRect.right &&
            event.clientY >= gridRect.top &&
            event.clientY <= gridRect.bottom
          ) {
            const targetFolderId = dragged.kind === 'folder' ? null : folderId;
            const ids = sortProjects(
              projects.filter((p) => p.folderId === targetFolderId),
              sortKey,
              sortAsc,
            )
              .map((p) => p.id)
              .filter((projectId) => projectId !== id);
            let insertAt = ids.length;
            for (const card of Array.from(
              grid.querySelectorAll<HTMLElement>('[data-folder],[data-project]'),
            )) {
              const targetId = card.dataset.folder ?? card.dataset.project;
              if (!targetId || targetId === id) continue;
              const rect = card.getBoundingClientRect();
              if (event.clientY < rect.top + rect.height / 2) {
                const idx = ids.indexOf(targetId);
                if (idx >= 0) insertAt = idx;
                break;
              }
            }
            ids.splice(insertAt, 0, id);
            reorderProjects(ids);
            setSortKey('custom');
          }
        }
      }
      cleanup();
      if (wasActive) {
        setDragId(null);
        setDropTarget(null);
        suppressClick.current = true;
        window.clearTimeout(suppressClickTimer.current);
        suppressClickTimer.current = window.setTimeout(() => {
          suppressClick.current = false;
        }, 260);
      }
    };

    const move = (event: PointerEvent) => {
      if (finished || event.pointerId !== pointerId) return;
      dragPos.current = { x: event.clientX, y: event.clientY };
      if (!active) {
        const dx = event.clientX - origin.x;
        const dy = event.clientY - origin.y;
        const mouseMoved = event.pointerType === 'mouse' && Math.hypot(dx, dy) >= 8;
        const verticalScroll =
          event.pointerType !== 'mouse' && Math.abs(dy) >= 8 && Math.abs(dy) > Math.abs(dx);
        if (mouseMoved || verticalScroll) finish(event, false);
        return;
      }
      if (event.cancelable) event.preventDefault();
      setDragPoint({ x: event.clientX, y: event.clientY });
      updateDropTarget(event.clientX, event.clientY);
    };
    const up = (event: PointerEvent) => finish(event, true);
    const cancel = (event: PointerEvent) => finish(event, false);
    const lostCapture = (event: PointerEvent) => finish(event, false);
    const preventTouchMove = (event: TouchEvent) => {
      // touch-action is fixed when a touch gesture starts, so explicitly block
      // native scrolling only after long-press has turned it into a drag.
      if (active && event.cancelable) event.preventDefault();
    };

    dragCleanup.current = cleanup;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', preventTouchMove, { passive: false });
    card.addEventListener('lostpointercapture', lostCapture);
    dragTimer.current = window.setTimeout(() => {
      if (finished || dragPointerId.current !== pointerId) return;
      active = true;
      dragTimer.current = 0;
      setDragId(id);
      suppressClick.current = true;
      setDragPoint(dragPos.current);
      updateDropTarget(dragPos.current.x, dragPos.current.y);
      if (navigator.vibrate) navigator.vibrate(8);
    }, 220);
  };

  useEffect(
    () => () => {
      window.clearTimeout(suppressClickTimer.current);
      dragCleanup.current?.();
    },
    [],
  );

  const list = useMemo(() => {
    // 文件夹页面没有搜索框，不继承主页搜索关键词，避免进入后文件被隐藏
    const kw = folderId ? '' : query.trim().toLowerCase();
    const rows = projects
      .filter((p) => p.folderId === folderId)
      .filter((p) => !kw || (p.name ?? '').toLowerCase().includes(kw));
    return sortProjects(rows, sortKey, sortAsc);
  }, [projects, folderId, query, sortKey, sortAsc]);

  const dragProject = projects.find((p) => p.id === dragId) ?? null;

  // 打开转场：退场时四周淡出；关闭转场：飞行时整页隐藏，落位后淡入
  const libClass = !transition
    ? ''
    : transition.kind === 'open'
      ? transition.phase === 'exit'
        ? ' lib-exit'
        : ''
      : transition.phase === 'reveal'
        ? ' lib-enter'
        : ' lib-hidden';
  // 关闭转场的退场阶段它先挂在编辑器下层
  const libUnder = screen === 'editor' ? ' lib-under' : '';
  const dragPixels = useMemo(() => {
    if (!dragProject || dragProject.kind !== 'file') return null;
    if (dragProject.layers && dragProject.layers.length > 0) {
      return compositeLayers(ensureLayers(dragProject), dragProject.width, dragProject.height);
    }
    return new Uint8ClampedArray(dragProject.width * dragProject.height * 4);
  }, [dragProject]);





  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const maxSide = Math.max(bitmap.width, bitmap.height);
      const scale = maxSide > CANVAS.max ? CANVAS.max / maxSide : 1;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      const data = ctx.getImageData(0, 0, w, h).data;
      if (perfectRef.current) {
        perfectRef.current = false;
        const probe = perfectPixel(data, w, h, { sample: 'median' });
        if (probe) {
          setPp({
            data: new Uint8ClampedArray(data),
            width: w,
            height: h,
            detected: { w: probe.gridW, h: probe.gridH },
            name: file.name.replace(/\.[^.]+$/, '') || '导入的图片',
          });
          return;
        }
        showToast('未识别出网格，按原图导入');
      }
      importProject(
        file.name.replace(/\.[^.]+$/, '') || '导入的贴图',
        w,
        h,
        new Uint8ClampedArray(data),
        folderId,
      );
    } catch {
      showToast('导入失败：请选择 PNG / JPG 图片');
    }
  };

  const onPickSequence = async (files: File[]) => {
    const sorted = sortFrameFiles(
      files.filter((file) => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)),
    );
    if (sorted.length === 0) {
      showToast('请选择至少一张序列图片');
      return;
    }
    let bitmaps: ImageBitmap[] = [];
    try {
      bitmaps = await Promise.all(sorted.map((file) => createImageBitmap(file)));
      const { width, height, scale } = sequenceCanvasSize(
        bitmaps.map((bitmap) => ({ width: bitmap.width, height: bitmap.height })),
      );
      const sizesDiffer = new Set(bitmaps.map((bitmap) => `${bitmap.width}x${bitmap.height}`)).size > 1;
      const frames = bitmaps.map((bitmap, index) => {
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas unavailable');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          bitmap,
          Math.floor((width - w) / 2),
          Math.floor((height - h) / 2),
          w,
          h,
        );
        const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
        const layer = createLayer(width, height, '图层 1', pixels);
        return createFrame(width, height, [layer], sorted[index].name.replace(/\.[^.]+$/, ''));
      });
      const name = sorted[0].name.replace(/\.[^.]+$/, '') || '序列帧';
      importSequenceProject(name, width, height, frames, folderId);
      showToast(
        `已导入 ${frames.length} 帧（${width}×${height}${scale < 1 || sizesDiffer ? '，已对齐画布' : ''}）`,
      );
    } catch {
      showToast('序列帧导入失败：请选择多张图片');
    } finally {
      bitmaps.forEach((bitmap) => bitmap.close());
    }
  };

  const onPickSpriteSheet = async (file: File | undefined) => {
    if (!file) return;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas unavailable');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bitmap, 0, 0);
      const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      setSpriteSheet({
        name: file.name.replace(/\.[^.]+$/, '') || '精灵图',
        dataUrl: canvas.toDataURL('image/png'),
        width: bitmap.width,
        height: bitmap.height,
        pixels: new Uint8ClampedArray(image.data),
      });
    } catch {
      showToast('精灵图读取失败');
    } finally {
      bitmap?.close();
    }
  };

  const doExport = async (project: Project, scale: number) => {
    setMenuId(null);
    try {
      const path = await saveProjectPng(project, scale);
      showToast(`已导出：${path}`);
    } catch {
      showToast('导出失败');
    }
  };

  return (
    <div className={`lib ${dragId ? 'dragging' : ''}${libClass}${libUnder}`}>
      <header className="lib-top" inert={tab !== 'create'}>
        {folder ? (
          <>
            <button
              className="icon-btn"
              aria-label="返回全部"
              onClick={() => {
                setFolderId(null);
                setQuery('');
                setSearching(false);
              }}
            >
              <ChevronLeft />
            </button>
            <div className="lib-title">{folder.name}</div>
          </>
        ) : searching ? (
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => {
              if (!query) setSearching(false);
            }}
            placeholder="搜索贴图"
            className="lib-search"
          />
        ) : (
          <button className="icon-btn" aria-label="搜索" onClick={() => setSearching(true)}>
            <Search />
          </button>
        )}
        <div className="right">
          <button className="icon-btn" aria-label="更多" onClick={() => setSheet('more')}>
            <More />
          </button>
        </div>
      </header>

      <main className="lib-scroll" inert={tab !== 'create'}>
        {projects.length === 0 ? (
          <div className="empty">
            <GridIcon size={44} />
            <h2>还没有贴图</h2>
            <p>新建一张，或在电脑上画好后导入</p>
            <button className="primary" onClick={() => setSheet('new')}>
              新建贴图
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="empty">
            <Folder size={40} />
            <h2>这里是空的</h2>
            <p>右上角「⋮ → 新建文件 / 导入图片」开始</p>
          </div>
        ) : (
          <div className="grid">
            {list.map((p) =>
              p.kind === 'folder' ? (
                <FolderCard
                  key={p.id}
                  project={p}
                  onOpen={() => {
                    if (suppressClick.current) return;
                    setQuery('');
                    setSearching(false);
                    setFolderId(p.id);
                  }}
                  onMenu={() => setMenuId(p.id)}
                  onDrag={startDrag(p.id)}
                  dragging={dragId === p.id}
                  highlight={dropTarget?.type === 'folder' && dropTarget.id === p.id}
                />
              ) : (
                <FileCard
                  key={p.id}
                  project={p}
                  onOpen={(info) => {
                    if (suppressClick.current) return;
                    if (info.rect) {
                      requestOpen(p.id, info.rect, info.pixels, info.width, info.height);
                    } else {
                      openProject(p.id);
                    }
                  }}
                  onMenu={() => setMenuId(p.id)}
                  onDrag={startDrag(p.id)}
                  dragging={dragId === p.id}
                  highlight={dropTarget?.type === 'project' && dropTarget.id === p.id}
                />
              ),
            )}
          </div>
        )}
      {dragId && dragProject && (
        <div
          className="drag-ghost-card"
          style={{ left: dragPoint.x - 70, top: dragPoint.y - 90 }}
        >
          <div className="drag-ghost-thumb">
            {dragProject.kind === 'folder' ? (
              <Folder size={40} />
            ) : (
              <TextureView
                pixels={dragPixels ?? new Uint8ClampedArray(4)}
                width={dragProject.width}
                height={dragProject.height}
              />
            )}
          </div>
          <div className="drag-ghost-meta">
            <div className="drag-ghost-name">{dragProject.name}</div>
            <div className="drag-ghost-hint">
              {dropTarget?.type === 'folder' ? '移入文件夹' : dropTarget?.type === 'project' ? '调整顺序' : '拖动中'}
            </div>
          </div>
        </div>
      )}
      </main>

      <section
        className={`other-page ${tab === 'other' ? 'show' : ''}`}
        aria-label="其他"
        inert={tab !== 'other'}
      >
        <header className="lib-top">
          <div className="lib-title">其他</div>
        </header>
        <div className="lib-scroll">
          <div className="other-list">
            <button className="other-row" onClick={() => setSheet('settings')}>
              <Gear size={20} />
              <span>设置</span>
              <ChevronRight size={18} />
            </button>
            <button className="other-row" onClick={() => setSheet('trash')}>
              <Trash size={20} />
              <span>{`回收站（${trashCount}）`}</span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </section>

      <div className="page-dots" aria-hidden="true">
        <span className="page-dot" />
        <span className="page-dot" />
        <span className={`page-pill ${tab === 'other' ? 'other' : ''}`} />
      </div>

      <nav className="bottom-nav">
        <button
          className={`nav-item ${tab === 'create' ? 'active' : ''}`}
          aria-current={tab === 'create' ? 'page' : undefined}
          onClick={() => setTab('create')}
        >
          <GridIcon size={22} />
          <span>创作</span>
        </button>
        <button className="fab" aria-label="新建贴图" onClick={() => setSheet('new')}>
          <Plus size={26} />
        </button>
        <button
          className={`nav-item ${tab === 'other' ? 'active' : ''}`}
          aria-current={tab === 'other' ? 'page' : undefined}
          onClick={() => setTab('other')}
        >
          <More size={22} />
          <span>其他</span>
        </button>
      </nav>

      <input
        ref={projectRef}
        type="file"
        accept=".uvproj,application/json"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const text = await f.text();
            const imported = parseProject(text);
            const existing = useApp.getState().projects.find((p) => p.id === imported.id);
            if (existing) {
              setPendingImport({ project: imported, existing });
            } else {
              importFullProject(imported);
              showToast('已导入工程');
            }
          } catch {
            showToast('工程文件解析失败');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={importRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          void onPickFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={seqRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          void onPickSequence(picked);
        }}
      />
      <input
        ref={spriteRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          void onPickSpriteSheet(picked);
        }}
      />

      {sheet === 'new' && <NewProjectSheet folderId={folderId} />}
      {sheet === 'newFolder' && <NewFolderSheet folderId={null} />}
      {confirmDeleteId && (() => {
        const target = projects.find((p) => p.id === confirmDeleteId);
        if (!target) return null;
        return (
          <Sheet title="删除项目" onClose={() => setConfirmDeleteId(null)}>
            <p className="muted" style={{ marginTop: 0 }}>
              确定删除「{target.name}」吗？
              {target.kind === 'folder' ? ' 文件夹内的所有工程也会一起删除。' : ''}
              {`将移入回收站，${TRASH_RETENTION_DAYS} 天后自动清理。`}
            </p>
            <div className="row" style={{ borderBottom: 0 }}>
              <button className="chipbtn" onClick={() => setConfirmDeleteId(null)}>
                取消
              </button>
              <button
                className="chipbtn danger"
                style={{ marginLeft: 'auto' }}
                onClick={() => {
                  moveToTrash(confirmDeleteId);
                  setConfirmDeleteId(null);
                  showToast('已移入回收站');
                }}
              >
                删除
              </button>
            </div>
          </Sheet>
        );
      })()}
      {sheet === 'settings' && <SettingsScreen onBack={() => setSheet(null)} />}
      {sheet === 'trash' && <TrashSheet />}
      {pp && (
        <PerfectPixelSheet
          data={pp.data}
          width={pp.width}
          height={pp.height}
          detected={pp.detected}
          onCancel={() => setPp(null)}
          onImport={(r: PerfectPixelResult) => {
            importProject(`${pp.name} 像素化`, r.width, r.height, r.pixels, folderId);
            setPp(null);
            showToast(`已导入 ${r.width}×${r.height}`);
          }}
        />
      )}
      {spriteSheet && (
        <SpriteSheetSheet
          sprite={spriteSheet}
          onCancel={() => setSpriteSheet(null)}
          onError={showToast}
          onImport={(frames, width, height) => {
            importSequenceProject(spriteSheet.name, width, height, frames, folderId);
            setSpriteSheet(null);
            showToast(`已切分并导入 ${frames.length} 帧（${width}×${height}）`);
          }}
        />
      )}
      {spriteExportProject && (
        <ExportSpriteSheetSheet
          frameCount={Math.max(1, spriteExportProject.frames?.length ?? 1)}
          frameWidth={spriteExportProject.width}
          frameHeight={spriteExportProject.height}
          onExport={async (scale, columns) => {
            const target = spriteExportProject;
            setSpriteExportProject(null);
            try {
              await saveProjectSpriteSheet(target, scale, columns);
            } catch {
              showToast('导出失败');
            }
          }}
        />
      )}
      {sheet === 'more' && (
        <Sheet title="更多">
          <div className="muted" style={{ marginBottom: 6 }}>
            排序
          </div>
          <div className="opt-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <button
                key={k}
                className={`opt ${sortKey === k ? 'sel' : ''}`}
                onClick={() => setSortKey(k)}
              >
                {SORT_LABEL[k]}
              </button>
            ))}
          </div>
          <div className="row">
            <span>顺序</span>
            <button className="chipbtn" onClick={() => setSortAsc((v) => !v)}>
              {sortAsc ? '升序 ↑' : '降序 ↓'}
            </button>
          </div>
          <div className="menu-list">
            <button
              className="menu-row"
              onClick={() => {
                perfectRef.current = false;
                setSheet(null);
                importRef.current?.click();
              }}
            >
              导入图片
            </button>
            <button
              className="menu-row"
              onClick={() => {
                perfectRef.current = true;
                setSheet(null);
                importRef.current?.click();
              }}
            >
              导入图片（自动网格校正）
            </button>
            <button
              className="menu-row"
              onClick={() => {
                setSheet(null);
                seqRef.current?.click();
              }}
            >
              导入序列帧（多选图片）
            </button>
            <button
              className="menu-row"
              onClick={() => {
                setSheet(null);
                spriteRef.current?.click();
              }}
            >
              导入精灵图（切分序列帧）
            </button>
            <button
              className="menu-row"
              onClick={() => {
                setSheet(null);
                projectRef.current?.click();
              }}
            >
              导入工程（.uvproj）
            </button>
            <button className="menu-row" onClick={() => setSheet('new')}>
              新建文件
            </button>
            {!folderId && (
              <button className="menu-row" onClick={() => setSheet('newFolder')}>
                新建文件夹
              </button>
            )}
          </div>
        </Sheet>
      )}

      {menuProject && (
        <Sheet title={menuProject.name} onClose={() => setMenuId(null)}>
          <div className="menu-list" style={{ marginTop: 0, borderTop: 0 }}>
            <button
              className="menu-row"
              onClick={() => {
                setRenameId(menuProject.id);
                setRenameText(menuProject.name);
                setMenuId(null);
              }}
            >
              重命名
            </button>
            {menuProject.kind === 'file' && menuProject.folderId && (
              <button
                className="menu-row"
                onClick={() => {
                  moveProjectToFolder(menuProject.id, null);
                  setMenuId(null);
                  showToast('已移出文件夹');
                }}
              >
                移出文件夹
              </button>
            )}
            {menuProject.kind === 'file' && (
              <>
                <button
                  className="menu-row"
                  onClick={() => {
                    duplicateProject(menuProject.id);
                    setMenuId(null);
                    showToast('已创建副本');
                  }}
                >
                  创建副本
                </button>
                <button className="menu-row" onClick={() => void doExport(menuProject, 1)}>
                  导出 PNG（1×）
                </button>
                <button className="menu-row" onClick={() => void doExport(menuProject, 4)}>
                  导出 PNG（4× 最近邻）
                </button>
                {(menuProject.frames?.length ?? 0) > 1 && (
                  <button
                    className="menu-row"
                    onClick={() => {
                      const target = menuProject;
                      setMenuId(null);
                      void saveProjectFrames(target, 1).catch(() => showToast('导出失败'));
                    }}
                  >
                    导出序列帧（1×）
                  </button>
                )}
                <button
                  className="menu-row"
                  onClick={() => {
                    setSpriteExportProject(menuProject);
                    setMenuId(null);
                  }}
                >
                  导出精灵表
                </button>
                <button
                  className="menu-row"
                  onClick={async () => {
                    const path = await saveProjectFile(menuProject);
                    setExportPath(path);
                    showToast(`已导出工程：${path}`);
                  }}
                >
                  导出工程（.uvproj）
                </button>
              </>
            )}
            <button
              className="menu-row danger"
              onClick={() => {
                setConfirmDeleteId(menuProject.id);
                setMenuId(null);
              }}
            >
              删除
            </button>
          </div>
        </Sheet>
      )}

      {exportPath && (
        <Sheet title="工程已导出" onClose={() => setExportPath(null)}>
          <p className="muted" style={{ marginTop: 0 }}>文件位置</p>
          <p style={{ wordBreak: 'break-all', fontSize: 13 }}>{exportPath}</p>
          <div className="row" style={{ borderBottom: 0 }}>
            <button
              className="chipbtn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(exportPath);
                  showToast('路径已复制');
                } catch {
                  showToast('复制失败');
                }
              }}
            >
              复制路径
            </button>
            <button className="primary" style={{ marginLeft: 'auto' }} onClick={() => setExportPath(null)}>
              知道了
            </button>
          </div>
        </Sheet>
      )}
      {pendingImport && (
        <Sheet title="工程已存在" onClose={() => setPendingImport(null)}>
          <p className="muted" style={{ marginTop: 0 }}>
            本机已有同 ID 工程「{pendingImport.existing.name}」（更新于 {formatProjectDate(pendingImport.existing.updatedAt)}）。
          </p>
          <p className="muted">
            导入文件「{pendingImport.project.name}」（更新于 {formatProjectDate(pendingImport.project.updatedAt)}）会覆盖本地版本，覆盖后无法撤销。
          </p>
          <div className="row" style={{ borderBottom: 0 }}>
            <button className="chipbtn" onClick={() => setPendingImport(null)}>
              取消
            </button>
            <button
              className="chipbtn danger"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                const target = pendingImport.project;
                importFullProject(target);
                setPendingImport(null);
                showToast('已覆盖本地工程');
              }}
            >
              覆盖并导入
            </button>
          </div>
        </Sheet>
      )}
      {renameId && (
        <RenameSheet
          id={renameId}
          initial={renameText}
          onClose={() => setRenameId(null)}
        />
      )}
    </div>
  );
}
