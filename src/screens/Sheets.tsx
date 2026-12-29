import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { converter, formatHex } from 'culori';
import { parseHex } from '../core/pixels';
import {
  CANVAS,
  NAME_MAX,
  OVERLAY_MAX_DATA_URL,
  PALETTE_MAX,
  clampCanvasSize,
} from '../core/limits';
import type { BlendMode, Layer, LayerGroup, OnionSettings, Overlay } from '../core/types';
import { scaleToSlider, sliderToScale } from '../core/reference';
import { useApp } from '../state/useApp';
import { ColorWheel } from '../components/ColorWheel';
import {
  ChevronDown,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Folder,
  Plus,
  Pencil,
  Close,
  Check,
} from '../components/icons';
import { CROP_ANCHORS, cropWithSize, type CropAnchor, type CropRect } from '../core/crop';

export function Sheet({
  title,
  children,
  onClose,
  actions,
  scrimClassName,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  actions?: ReactNode;
  /** 追加到遮罩上的类名：画布调整时用它把遮罩压到舞台下面 */
  scrimClassName?: string;
}) {
  const setSheet = useApp((s) => s.setSheet);
  const close = () => {
    onClose?.();
    setSheet(null);
  };
  return (
    <>
      <div className={scrimClassName ? 'scrim ' + scrimClassName : 'scrim'} onClick={close} />
      <section className="sheet" role="dialog" aria-label={title}>
        <div className="grip" />
        <div className="sheet-head">
          <h3>{title}</h3>
          {actions && <div className="sheet-actions">{actions}</div>}
        </div>
        <div className="body">{children}</div>
      </section>
    </>
  );
}

export function NewProjectSheet({ folderId }: { folderId: string | null }) {
  const createProject = useApp((s) => s.createProject);
  const [width, setWidth] = useState(String(CANVAS.fallback));
  const [height, setHeight] = useState(String(CANVAS.fallback));
  const [name, setName] = useState('');

  const clamp = (v: string) => {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n)) return '';
    return String(clampCanvasSize(n));
  };
  const preset = (n: number) => {
    setWidth(String(n));
    setHeight(String(n));
  };
  const numW = parseInt(width, 10) || CANVAS.fallback;
  const numH = parseInt(height, 10) || CANVAS.fallback;

  return (
    <Sheet title="新建贴图">
      <div className="muted" style={{ marginBottom: 8 }}>
        预设（正方形）
      </div>
      <div className="opt-grid">
        {CANVAS.presets.map((s) => (
          <button
            key={s}
            className={`opt ${numW === s && numH === s ? 'sel' : ''}`}
            onClick={() => preset(s)}
          >
            {s} × {s}
          </button>
        ))}
      </div>

      <div className="muted" style={{ margin: '6px 0 8px' }}>
        自定义宽高（1 ~ 1024，可非正方形）
      </div>
      <div className="size-inputs">
        <label>
          <span>宽</span>
          <input
            type="number"
            inputMode="numeric"
            min={CANVAS.min}
            max={CANVAS.max}
            placeholder="宽"
            value={width}
            onChange={(e) => setWidth(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
            onBlur={() => setWidth(clamp(width))}
            aria-label="画布宽度"
          />
        </label>
        <span className="times">×</span>
        <label>
          <span>高</span>
          <input
            type="number"
            inputMode="numeric"
            min={CANVAS.min}
            max={CANVAS.max}
            placeholder="高"
            value={height}
            onChange={(e) => setHeight(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
            onBlur={() => setHeight(clamp(height))}
            aria-label="画布高度"
          />
        </label>
      </div>

      <div className="row" style={{ borderBottom: 0 }}>
        <input
          className="text-input"
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="名称（可选）"
        />
        <button
          className="primary"
          style={{ height: 40 }}
          onClick={() => createProject(
            parseInt(clamp(width), 10) || CANVAS.fallback,
            parseInt(clamp(height), 10) || CANVAS.fallback,
            name,
            folderId,
          )}
        >
          创建
        </button>
      </div>
      <p className="muted" style={{ margin: '8px 0 0' }}>
        新建画布为透明空白；1024² 更吃内存，手机建议 512² 以内。
      </p>
    </Sheet>
  );
}

export function NewFolderSheet({ folderId }: { folderId: string | null }) {
  const createFolder = useApp((s) => s.createFolder);
  const [name, setName] = useState('');
  return (
    <Sheet title="新建文件夹">
      <div className="row" style={{ borderBottom: 0 }}>
        <input
          className="text-input"
          maxLength={NAME_MAX}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="文件夹名称"
        />
        <button className="primary" style={{ height: 40 }} onClick={() => createFolder(name, folderId)}>
          创建
        </button>
      </div>
    </Sheet>
  );
}

export function RenameSheet({
  id,
  initial,
  onClose,
}: {
  id: string;
  initial: string;
  onClose: () => void;
}) {
  const renameProject = useApp((s) => s.renameProject);
  const setSheet = useApp((s) => s.setSheet);
  const [name, setName] = useState(initial);

  const save = () => {
    renameProject(id, name);
    setSheet(null);
    onClose();
  };

  return (
    <Sheet title="重命名" onClose={onClose}>
      <div className="row" style={{ borderBottom: 0 }}>
        <input
          className="text-input"
          maxLength={NAME_MAX}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
          }}
          aria-label="名称"
        />
        <button className="primary" style={{ height: 40 }} onClick={save}>
          保存
        </button>
      </div>
    </Sheet>
  );
}

export function HelpSheet() {
  const items: [string, string][] = [
    ['单指拖动', '绘制'],
    ['双指捏合', '缩放 0.1× ~ 64×'],
    ['双指拖动', '平移画布'],
    ['双指轻点', '撤销'],
    ['三指轻点', '重做'],
    ['长按画布', '取色 + 放大镜'],
    ['双击画布', '100% / 适应屏幕'],
  ];
  return (
    <Sheet title="手势与提示">
      <ul className="help-list">
        {items.map(([a, b]) => (
          <li key={a}>
            <span>{a}</span>
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

const hsv = converter('hsv');

function RgbRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="slider-line">
      <span className="slabel">{label}</span>
      <input
        type="range"
        min={0}
        max={255}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="sval">{value}</span>
    </div>
  );
}

export function ColorSheet({
  color,
  alpha,
  palette,
  onChange,
  onAlpha,
  onRemove,
  onClear,
}: {
  color: string;
  alpha: number;
  palette: string[];
  onChange: (hex: string) => void;
  onAlpha: (a: number) => void;
  onRemove: (hex: string) => void;
  onClear: () => void;
}) {
  const [manage, setManage] = useState(false);
  const current = hsv(color) ?? { h: 0, s: 0, v: 1 };
  const rgb = parseHex(color);
  const [hexText, setHexText] = useState(color);
  const hexFocused = useRef(false);

  useEffect(() => {
    if (!hexFocused.current) setHexText(color);
  }, [color]);

  const setHsv = (patch: Partial<{ h: number; s: number; v: number }>) => {
    const next = {
      mode: 'hsv' as const,
      h: patch.h ?? current.h ?? 0,
      s: patch.s ?? current.s ?? 0,
      v: patch.v ?? current.v ?? 1,
    };
    const out = formatHex(next) ?? '#000000';
    onChange(out.toUpperCase());
    setHexText(out.toUpperCase());
  };

  const setChannel = (key: 'r' | 'g' | 'b', value: number) => {
    const next = { ...rgb, [key]: value };
    const out =
      formatHex({
        mode: 'rgb',
        r: next.r / 255,
        g: next.g / 255,
        b: next.b / 255,
        a: 1,
      }) ?? '#000000';
    onChange(out.toUpperCase());
    setHexText(out.toUpperCase());
  };

  const h = Math.round(current.h ?? 0);
  const s = Math.round((current.s ?? 0) * 100);
  const v = Math.round((current.v ?? 0) * 100);

  return (
    <Sheet title="颜色">
      <ColorWheel
        color={color}
        onChange={(next) => {
          onChange(next);
          setHexText(next);
        }}
      />

      <div className="row">
        <span
          className="color-preview"
          style={{
            background: color,
            opacity: alpha / 255,
            flex: 'none',
            width: 36,
            height: 36,
          }}
        />
        <input
          className="hex"
          value={hexText}
          onFocus={() => {
            hexFocused.current = true;
          }}
          onChange={(e) => setHexText(e.target.value)}
          onBlur={() => {
            hexFocused.current = false;
            if (/^#?[0-9a-fA-F]{6}$/.test(hexText)) {
              const val = hexText.startsWith('#') ? hexText : `#${hexText}`;
              onChange(val.toUpperCase());
              setHexText(val.toUpperCase());
            } else {
              setHexText(color);
            }
          }}
          aria-label="HEX"
        />
        <span className="muted">A {Math.round((alpha / 255) * 100)}%</span>
      </div>

      <div className="slider-line">
        <span className="slabel">H</span>
        <input
          className="hue-track"
          type="range"
          min={0}
          max={359}
          value={h}
          onChange={(e) => setHsv({ h: Number(e.target.value) })}
        />
        <span className="sval">{h}°</span>
      </div>
      <div className="slider-line">
        <span className="slabel">S</span>
        <input
          type="range"
          min={0}
          max={100}
          value={s}
          onChange={(e) => setHsv({ s: Number(e.target.value) / 100 })}
        />
        <span className="sval">{s}%</span>
      </div>
      <div className="slider-line">
        <span className="slabel">V</span>
        <input
          type="range"
          min={0}
          max={100}
          value={v}
          onChange={(e) => setHsv({ v: Number(e.target.value) / 100 })}
        />
        <span className="sval">{v}%</span>
      </div>

      <div className="subhead">RGBA</div>
      <RgbRow label="R" value={rgb.r} onChange={(x) => setChannel('r', x)} />
      <RgbRow label="G" value={rgb.g} onChange={(x) => setChannel('g', x)} />
      <RgbRow label="B" value={rgb.b} onChange={(x) => setChannel('b', x)} />
      <div className="slider-line">
        <span className="slabel">A</span>
        <input
          type="range"
          min={0}
          max={255}
          value={alpha}
          onChange={(e) => onAlpha(Number(e.target.value))}
        />
        <span className="sval">{Math.round((alpha / 255) * 100)}%</span>
      </div>

      <div className="row" style={{ borderBottom: 0, alignItems: 'flex-start' }}>
        <span>
          色板 <span className="muted">{palette.length}/{PALETTE_MAX}</span>
        </span>
        {palette.length > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="chipbtn" onClick={() => setManage((v) => !v)}>
              {manage ? '完成' : '管理'}
            </button>
            {manage && (
              <button className="chipbtn danger" onClick={onClear}>
                清空
              </button>
            )}
          </div>
        )}
      </div>
      {palette.length === 0 ? (
        <p className="muted" style={{ margin: '0 0 8px' }}>
          用画笔蘸一下颜色就会记录
        </p>
      ) : (
        <div className="palette-grid">
          {palette.map((c) => (
            <button
              key={c}
              onClick={() => {
                if (manage) {
                  onRemove(c);
                  return;
                }
                onChange(c);
                setHexText(c);
              }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                background: c,
                border: '1px solid rgba(255,255,255,.14)',
              }}
              aria-label={manage ? `删除 ${c}` : c}
            />
          ))}
        </div>
      )}
    </Sheet>
  );
}

const BLEND_LABEL: Record<string, string> = {
  normal: '正常',
  multiply: '正片叠底',
  screen: '滤色',
  overlay: '叠加',
  darken: '变暗',
  lighten: '变亮',
  'color-dodge': '颜色减淡',
  'color-burn': '颜色加深',
  'hard-light': '强光',
  'soft-light': '柔光',
  difference: '差值',
  exclusion: '排除',
  hue: '色相',
  saturation: '饱和度',
  color: '颜色',
  luminosity: '明度',
};

type Row =
  | { kind: 'group'; group: LayerGroup; count: number; depth: number }
  | { kind: 'layer'; layer: Layer; depth: number };

function LayerThumb({ layer, width, height }: { layer: Layer; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const size = 34;
    cv.width = size;
    cv.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#1b1b1e';
    ctx.fillRect(0, 0, size, size);
    const src = document.createElement('canvas');
    src.width = width;
    src.height = height;
    const sctx = src.getContext('2d');
    if (!sctx) return;
    sctx.putImageData(
      new ImageData(layer.pixels as unknown as Uint8ClampedArray<ArrayBuffer>, width, height),
      0,
      0,
    );
    if (layer.mask) {
      const mc = document.createElement('canvas');
      mc.width = width;
      mc.height = height;
      const mctx = mc.getContext('2d');
      if (mctx) {
        mctx.putImageData(
          new ImageData(layer.mask as unknown as Uint8ClampedArray<ArrayBuffer>, width, height),
          0,
          0,
        );
        sctx.globalCompositeOperation = 'destination-in';
        sctx.drawImage(mc, 0, 0);
        sctx.globalCompositeOperation = 'source-over';
      }
    }
    const scale = Math.min(size / width, size / height);
    const dw = Math.max(1, Math.round(width * scale));
    const dh = Math.max(1, Math.round(height * scale));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, (size - dw) / 2, (size - dh) / 2, dw, dh);
  }, [layer.pixels, layer.mask, width, height]);
  return <canvas ref={ref} className="layer-thumb" aria-hidden="true" />;
}

export function LayersSheet({
  layers,
  groups,
  activeId,
  onSelect,
  onReorder,
  onToggle,
  onOpacity,
  onBlend,
  onAdd,
  onAddGroup,
  onDeleteGroup,
  onToggleGroup,
  onAssignGroup,
  onRename,
  onLock,
  onLayerAction,
  width,
  height,
  bgColor,
  onBgColor,
}: {
  layers: Layer[];
  groups: LayerGroup[];
  activeId: string;
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onToggle: (id: string) => void;
  onOpacity: (id: string, value: number) => void;
  onBlend: (id: string, blend: BlendMode) => void;
  onAdd: () => void;
  onAddGroup: (parentId?: string) => void;
  onDeleteGroup: (id: string) => void;
  onToggleGroup: (id: string) => void;
  onAssignGroup: (layerId: string, groupId: string | null) => void;
  onRename: (id: string, name: string) => void;
  onLock: (id: string) => void;
  onLayerAction: (action: string, id: string) => void;
  width: number;
  height: number;
  bgColor: string | null;
  onBgColor: (c: string | null) => void;
}) {
  const active = layers.find((l) => l.id === activeId) ?? layers[layers.length - 1];
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(active?.name ?? '');
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const [drag, setDrag] = useState<{
    layerId: string;
    over: number;
    overGroup: string | null;
  } | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rectsRef = useRef<{ top: number; height: number }[]>([]);
  const renamingLayer = layers.find((l) => l.id === renamingId);

  useEffect(() => {
    setRenamingId(null);
    setMenu(null);
  }, [activeId]);

  const submitRename = () => {
    if (!renamingLayer) return;
    onRename(renamingLayer.id, draft.trim() || renamingLayer.name);
    setRenamingId(null);
  };

  const rows: Row[] = [];
  const seen = new Set<string>();
  const emitGroup = (g: LayerGroup, depth: number) => {
    if (seen.has(g.id)) return;
    seen.add(g.id);
    rows.push({
      kind: 'group',
      group: g,
      count: layers.filter((l) => l.groupId === g.id).length,
      depth,
    });
    if (!g.expanded) return;
    groups
      .filter((x) => x.parentId === g.id)
      .forEach((child) => emitGroup(child, depth + 1));
    layers
      .filter((l) => l.groupId === g.id)
      .forEach((l) => rows.push({ kind: 'layer', layer: l, depth: depth + 1 }));
  };
  groups.filter((g) => !g.parentId).forEach((g) => emitGroup(g, 0));
  layers.filter((l) => !l.groupId).forEach((l) => rows.push({ kind: 'layer', layer: l, depth: 0 }));

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, layerId: string) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    rectsRef.current = rowRefs.current.map((el) => {
      const r = el?.getBoundingClientRect();
      return { top: r?.top ?? 0, height: r?.height ?? 0 };
    });
    setDrag({ layerId, over: -1, overGroup: null });
  };

  const moveDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    let idx = rectsRef.current.findIndex((r) => e.clientY < r.top + r.height / 2);
    if (idx === -1) idx = rows.length - 1;
    const row = rows[idx];
    const overGroup = row?.kind === 'group' ? row.group.id : null;
    if (idx !== drag.over || overGroup !== drag.overGroup) {
      setDrag({ ...drag, over: idx, overGroup });
    }
  };

  const endDrag = () => {
    if (drag) {
      const row = rows[drag.over];
      if (drag.overGroup) {
        onAssignGroup(drag.layerId, drag.overGroup);
      } else if (row?.kind === 'layer') {
        const from = layers.findIndex((l) => l.id === drag.layerId);
        const to = layers.findIndex((l) => l.id === row.layer.id);
        if (from >= 0 && to >= 0) onReorder(from, to);
      }
    }
    setDrag(null);
  };

  const menuAction = (action: string, layer: Layer) => {
    setMenu(null);
    if (action === 'rename') {
      setDraft(layer.name);
      setRenamingId(layer.id);
      return;
    }
    onLayerAction(action, layer.id);
  };

  return (
    <Sheet
      title="图层"
      actions={
        <>
          <button className="icon-btn" aria-label="新建文件夹" onClick={() => onAddGroup()}>
            <Folder size={20} />
          </button>
          <button
            className={`icon-btn ${active?.locked ? 'on' : ''}`}
            aria-label={active?.locked ? '解锁图层' : '锁定图层'}
            onClick={() => active && onLock(active.id)}
          >
            {active?.locked ? <Lock size={19} /> : <Unlock size={19} />}
          </button>
          <button className="icon-btn" aria-label="新建图层" onClick={onAdd}>
            <Plus size={20} />
          </button>
        </>
      }
    >
      {rows.map((row, i) => {
        if (row.kind === 'group') {
          const hover = drag?.over === i;
          return (
            <div
              key={row.group.id}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              className={`layer group-row ${hover ? 'drop' : ''}`}
              style={{ marginLeft: row.depth * 14 }}
              onClick={() => onToggleGroup(row.group.id)}
              role="button"
            >
              <span className={`grp-chev ${row.group.expanded ? 'open' : ''}`}>›</span>
              <Folder size={18} />
              <div className="lname">
                {row.group.name}
                <div className="lmeta">{row.count} 个图层</div>
              </div>
              <button
                className="eye"
                aria-label="新建子文件夹"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddGroup(row.group.id);
                }}
              >
                ＋
              </button>
              <button
                className="eye danger"
                aria-label="删除文件夹"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteGroup(row.group.id);
                }}
              >
                ×
              </button>
            </div>
          );
        }
        const layer = row.layer;
        const isDragging = drag?.layerId === layer.id;
        return (
          <div
            key={layer.id}
            ref={(el) => {
              rowRefs.current[i] = el;
            }}
            className={`layer card-layer ${layer.id === active?.id ? 'sel' : ''} ${
              isDragging ? 'dragging' : ''
            }`}
            style={{ marginLeft: row.depth * 18 }}
            onClick={() => onSelect(layer.id)}
            role="button"
          >
            <button
              className="drag-handle"
              aria-label={`拖动 ${layer.name}`}
              onPointerDown={(e) => startDrag(e, layer.id)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <span />
              <span />
              <span />
            </button>
            <button
              className="eye"
              aria-label={layer.visible ? `隐藏 ${layer.name}` : `显示 ${layer.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(layer.id);
              }}
            >
              {layer.visible ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
            <LayerThumb layer={layer} width={width} height={height} />
            <div className="lname">
              <div className="lname-top">
                <span>{layer.name}</span>
                {layer.locked && <span className="lock-dot">🔒</span>}
              </div>
              <div className="lmeta">
                {BLEND_LABEL[layer.blend] ?? layer.blend} · {Math.round(layer.opacity * 100)}%
              </div>
              {layer.id === active?.id && (
                <input
                  className="layer-opacity"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(layer.opacity * 100)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onOpacity(layer.id, Number(e.target.value) / 100)}
                  aria-label={`${layer.name} 不透明度`}
                />
              )}
              {layer.mask && <span className="mask-tag">蒙版</span>}
              {layer.clipping && <span className="mask-tag">剪贴</span>}
            </div>
            <button
              className="layer-chev"
              aria-label={`${layer.name} 操作`}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(layer.id);
                const r = e.currentTarget.getBoundingClientRect();
                const width = 184;
                const height = 360;
                const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width));
                const top =
                  r.bottom + height + 8 < window.innerHeight ? r.bottom + 6 : Math.max(8, r.top - height - 6);
                setMenu(menu?.id === layer.id ? null : { id: layer.id, left, top });
              }}
            >
              <ChevronDown size={18} />
            </button>
          </div>
        );
      })}

      {renamingLayer && (
        <div className="row layer-rename-row">
          <input
            className="name-input"
            maxLength={NAME_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                submitRename();
              } else if (e.key === 'Escape') {
                setRenamingId(null);
              }
            }}
            aria-label="图层名称"
            autoFocus
          />
          <button className="chipbtn on" onClick={submitRename}>确认</button>
          <button className="chipbtn" onClick={() => setRenamingId(null)}>取消</button>
        </div>
      )}

      <div className="row">
        <span>混合模式</span>
        <select
          value={active?.blend ?? 'normal'}
          onChange={(e) => active && onBlend(active.id, e.target.value as BlendMode)}
          aria-label="当前图层混合模式"
        >
          {Object.entries(BLEND_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      <div className="row">
        <span>背景颜色</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="color"
            value={bgColor ?? '#000000'}
            onChange={(e) => onBgColor(e.target.value.toUpperCase())}
            aria-label="背景颜色"
            style={{ width: 34, height: 28, borderRadius: 6, background: 'transparent', border: 0 }}
          />
          <button className={`chipbtn ${bgColor ? '' : 'on'}`} onClick={() => onBgColor(null)}>
            透明
          </button>
        </div>
      </div>

      {menu &&
        (() => {
          const layer = layers.find((l) => l.id === menu.id);
          if (!layer) return null;
          const bottom = layers[layers.length - 1]?.id === layer.id;
          return createPortal(
            <>
              <div className="layer-menu-scrim" onPointerDown={() => setMenu(null)} />
              <div
                className="layer-menu"
                style={{ left: menu.left, top: menu.top, maxHeight: 360, overflowY: 'auto' }}
                role="menu"
              >
                <button onClick={() => menuAction('rename', layer)}>重命名</button>
                <button onClick={() => menuAction('duplicate', layer)}>复制图层</button>
                <button disabled={bottom} onClick={() => menuAction('merge', layer)}>向下合并</button>
                <button onClick={() => menuAction('clear', layer)}>清空</button>
                <button onClick={() => menuAction('alpha-lock', layer)}>
                  {layer.alphaLock ? '关闭透明锁' : '开启透明锁'}
                </button>
                <button onClick={() => menuAction('lock', layer)}>
                  {layer.locked ? '解锁图层' : '锁定图层'}
                </button>
                <button onClick={() => menuAction('mask', layer)}>
                  {layer.mask ? '删除蒙版' : '添加蒙版'}
                </button>
                <button disabled={!layer.mask} onClick={() => menuAction('edit-mask', layer)}>
                  编辑蒙版
                </button>
                <button disabled={bottom} onClick={() => menuAction('clipping', layer)}>
                  {layer.clipping ? '取消剪贴蒙版' : '向下创建剪贴蒙版'}
                </button>
                <button className="danger" disabled={layers.length <= 1} onClick={() => menuAction('delete', layer)}>
                  删除图层
                </button>
              </div>
            </>,
            document.body,
          );
        })()}
    </Sheet>
  );
}

export function EffectsSheet({
  onNoise,
  hasSelection,
  onAdjustHSL,
}: {
  onNoise: (amount: number, mode: 'color' | 'mono') => void;
  hasSelection: boolean;
  onAdjustHSL: (dL: number, dS: number) => void;
}) {
  const [amount, setAmount] = useState(18);
  const [noiseMode, setNoiseMode] = useState<'color' | 'mono'>('mono');
  const [dL, setDL] = useState(0);
  const [dS, setDS] = useState(0);
  return (
    <Sheet title="效果">
      <div className="row">
        <span>选区明度 / 饱和度</span>
        <span className="muted">{hasSelection ? '已选中' : '无选区'}</span>
      </div>
      {hasSelection && (
        <>
          <div className="slider-line">
            <span className="slabel">亮</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={dL}
              onChange={(e) => setDL(Number(e.target.value))}
            />
            <span className="sval">{dL}</span>
          </div>
          <div className="slider-line">
            <span className="slabel">饱和</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={dS}
              onChange={(e) => setDS(Number(e.target.value))}
            />
            <span className="sval">{dS}</span>
          </div>
          <button
            className="primary"
            style={{ width: '100%', margin: '8px 0 4px' }}
            onClick={() => onAdjustHSL(dL, dS)}
          >
            应用到选区
          </button>
        </>
      )}
      <div className="row">
        <span>噪点</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className={`chipbtn ${noiseMode === 'mono' ? 'on' : ''}`} onClick={() => setNoiseMode('mono')}>
            单色
          </button>
          <button className={`chipbtn ${noiseMode === 'color' ? 'on' : ''}`} onClick={() => setNoiseMode('color')}>
            彩色
          </button>
        </div>
      </div>
      <div className="row">
        <span>强度</span>
        <span className="muted">{amount}%</span>
      </div>
      <div className="slider-line">
        <span className="slabel">
          <Pencil size={14} />
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </div>
      <button
        className="primary"
        style={{ width: '100%', marginTop: 12 }}
        onClick={() => onNoise(amount, noiseMode)}
      >
        应用噪点
      </button>
      <p className="muted" style={{ margin: '10px 0 0' }}>
        应用到当前图层，可撤销。
      </p>
    </Sheet>
  );
}


const GRID_COLORS = ['#FFFFFF', '#9DFFEB', '#000000', '#94A3B8', '#F472B6'];

export function GridSheet({
  color,
  onColor,
  on,
  onToggle,
  step,
  onStep,
}: {
  color: string;
  onColor: (c: string) => void;
  on: boolean;
  onToggle: () => void;
  step: number;
  onStep: (n: number) => void;
}) {
  return (
    <Sheet title="网格">
      <div className="row">
        <span>网络视图（常亮）</span>
        <button className="chipbtn" onClick={onToggle} style={on ? { background: '#9DFFEB', color: '#08211c' } : undefined}>
          {on ? '已开启' : '已关闭'}
        </button>
      </div>
      <div className="muted" style={{ margin: '12px 0 6px' }}>网格尺寸</div>
      <div className="opt-grid">
        {[1, 2, 4, 8, 16, 32].map((n) => (
          <button
            key={n}
            className={`opt ${step === n ? 'sel' : ''}`}
            onClick={() => onStep(n)}
          >
            {n} × {n}
          </button>
        ))}
      </div>
      <div className="muted" style={{ margin: '10px 0 6px' }}>分隔线颜色</div>
      <div className="palette-grid">
        {GRID_COLORS.map((c) => (
          <button
            key={c}
            className={`grid-swatch ${color.toUpperCase() === c ? 'sel' : ''}`}
            style={{ background: c }}
            aria-label={c}
            onClick={() => onColor(c)}
          />
        ))}
        <label className="grid-swatch custom" aria-label="自定义颜色">
          <input
            type="color"
            value={color}
            onChange={(e) => onColor(e.target.value.toUpperCase())}
          />
        </label>
      </div>
    </Sheet>
  );
}

export function ExportSheet({
  onExport,
  onExportFrames,
  frameCount = 1,
  lastPath,
}: {
  onExport: (scale: number) => void;
  onExportFrames?: (scale: number) => void;
  frameCount?: number;
  lastPath?: string;
}) {
  return (
    <Sheet title="导出 PNG">
      <div className="row" style={{ borderBottom: 0 }}>
        <button className="primary" style={{ flex: 1, marginRight: 8 }} onClick={() => onExport(1)}>
          导出 1×
        </button>
        <button className="primary" style={{ flex: 1 }} onClick={() => onExport(4)}>
          导出 4×
        </button>
      </div>
      {frameCount > 1 && onExportFrames && (
        <>
          <div className="row" style={{ borderBottom: 0, marginTop: 8 }}>
            <button className="primary" style={{ flex: 1, marginRight: 8 }} onClick={() => onExportFrames(1)}>
              导出序列帧 1×
            </button>
            <button className="primary" style={{ flex: 1 }} onClick={() => onExportFrames(4)}>
              导出序列帧 4×
            </button>
          </div>
          <p className="muted" style={{ margin: '10px 0 0' }}>
            共 {frameCount} 帧：每帧一张 PNG，按序号命名。
          </p>
        </>
      )}
      <p className="muted" style={{ margin: '10px 0 0' }}>
        {lastPath ? `最近导出：${lastPath}` : '导出到 Documents/LittleSquirrel/（Android），文件名与工程同名。'}
      </p>
    </Sheet>
  );
}

export function ExportFramesSheet({
  frameCount,
  onExport,
}: {
  frameCount: number;
  onExport: (scale: number) => void;
}) {
  return (
    <Sheet title="导出序列帧">
      <div className="row" style={{ borderBottom: 0 }}>
        <button className="primary" style={{ flex: 1, marginRight: 8 }} onClick={() => onExport(1)}>
          导出序列帧 1×
        </button>
        <button className="primary" style={{ flex: 1 }} onClick={() => onExport(4)}>
          导出序列帧 4×
        </button>
      </div>
      <p className="muted" style={{ margin: '10px 0 0' }}>
        {frameCount > 1
          ? `共 ${frameCount} 帧：每帧一张 PNG，按序号命名。`
          : '当前只有 1 帧，将按单张 PNG 导出。'}
      </p>
    </Sheet>
  );
}

export function ExportSpriteSheetSheet({
  frameCount,
  frameWidth,
  frameHeight,
  onExport,
}: {
  frameCount: number;
  frameWidth: number;
  frameHeight: number;
  onExport: (scale: number, columns: number) => void;
}) {
  const [columnsInput, setColumnsInput] = useState(() =>
    String(Math.max(1, Math.ceil(Math.sqrt(frameCount)))),
  );
  const columns = /^\d+$/.test(columnsInput) ? Number(columnsInput) : 0;
  const valid = columns >= 1 && columns <= frameCount;
  const rows = valid ? Math.ceil(frameCount / columns) : 0;
  return (
    <Sheet title="导出精灵表">
      <div className="size-inputs">
        <label>
          <span>每行帧数</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={frameCount}
            value={columnsInput}
            aria-label="每行帧数"
            aria-invalid={!valid}
            onChange={(e) => setColumnsInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          />
        </label>
      </div>
      {valid ? (
        <p className="muted">
          共 {frameCount} 帧 → {columns} 列 × {rows} 行，导出尺寸 {frameWidth * columns}×
          {frameHeight * rows}（按帧从左到右、从上到下排列）。
        </p>
      ) : (
        <p className="muted" style={{ color: 'var(--danger)' }}>
          请输入 1~{frameCount} 的整数
        </p>
      )}
      <div className="row" style={{ borderBottom: 0 }}>
        <button
          className="primary"
          style={{ flex: 1, marginRight: 8 }}
          disabled={!valid}
          onClick={() => valid && onExport(1, columns)}
        >
          导出精灵表 1×
        </button>
        <button
          className="primary"
          style={{ flex: 1 }}
          disabled={!valid}
          onClick={() => valid && onExport(4, columns)}
        >
          导出精灵表 4×
        </button>
      </div>
    </Sheet>
  );
}

export function OnionSheet({
  onion,
  onChange,
}: {
  onion: OnionSettings;
  onChange: (patch: Partial<OnionSettings>) => void;
}) {
  const counts = [0, 1, 2, 3];
  return (
    <Sheet title="洋葱皮设置">
      <div className="row">
        <span>显示洋葱皮</span>
        <button
          className={`chipbtn ${onion.enabled ? 'on' : ''}`}
          onClick={() => onChange({ enabled: !onion.enabled })}
        >
          {onion.enabled ? '已开启' : '已关闭'}
        </button>
      </div>
      <div className="row">
        <span>前面的帧</span>
        <div className="onion-counts">
          {counts.map((n) => (
            <button
              key={n}
              className={`chipbtn ${onion.before === n ? 'on' : ''}`}
              onClick={() => onChange({ before: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <span>后面的帧</span>
        <div className="onion-counts">
          {counts.map((n) => (
            <button
              key={n}
              className={`chipbtn ${onion.after === n ? 'on' : ''}`}
              onClick={() => onChange({ after: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="slider-line">
        <span className="slabel">透明度</span>
        <input
          type="range"
          min={5}
          max={80}
          value={Math.round(onion.opacity * 100)}
          onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })}
          aria-label="洋葱皮透明度"
        />
        <span className="sval">{Math.round(onion.opacity * 100)}%</span>
      </div>
      <div className="row">
        <span>前帧颜色</span>
        <input
          type="color"
          value={onion.prevColor}
          onChange={(e) => onChange({ prevColor: e.target.value })}
          aria-label="前帧颜色"
        />
        <span>后帧颜色</span>
        <input
          type="color"
          value={onion.nextColor}
          onChange={(e) => onChange({ nextColor: e.target.value })}
          aria-label="后帧颜色"
        />
      </div>
      <p className="muted" style={{ margin: '10px 0 0' }}>
        红色调为之前的帧，蓝色调为之后的帧；距离越远越淡。洋葱皮仅用于对位，不会进入导出结果。
      </p>
    </Sheet>
  );
}

export function OverlaySheet({
  overlay,
  onImport,
  onPatch,
  onFit,
  onRemove,
  onError,
}: {
  overlay?: Overlay;
  onImport: (dataUrl: string, imgW: number, imgH: number) => void;
  onPatch: (patch: Partial<Overlay>) => void;
  onFit: () => void;
  onRemove: () => void;
  onError?: (message: string) => void;
}) {
  const locked = overlay?.locked !== false;
  const scale = overlay?.scale ?? 1;
  const scalePct = scale * 100;
  const scaleText = scalePct >= 10 ? `${Math.round(scalePct)}%` : `${scalePct.toFixed(1)}%`;
  return (
    <Sheet title="参考底图">
      {overlay ? (
        <>
          <img
            src={overlay.dataUrl}
            alt="参考底图"
            style={{
              width: '100%',
              borderRadius: 10,
              opacity: overlay.opacity,
              background: '#1d1d20',
            }}
          />
          <div className="row">
            <span>显示</span>
            <button className="chipbtn" onClick={() => onPatch({ visible: !overlay.visible })}>
              {overlay.visible ? '已显示' : '已隐藏'}
            </button>
          </div>
          <div className="row">
            <span>层级</span>
            <div className="onion-counts">
              <button
                className={`chipbtn ${overlay.z !== 'above' ? 'on' : ''}`}
                aria-pressed={overlay.z !== 'above'}
                onClick={() => onPatch({ z: 'below' })}
              >
                画布下方
              </button>
              <button
                className={`chipbtn ${overlay.z === 'above' ? 'on' : ''}`}
                aria-pressed={overlay.z === 'above'}
                onClick={() => onPatch({ z: 'above' })}
              >
                画布上方
              </button>
            </div>
          </div>
          <div className="row">
            <span>固定</span>
            <button
              className={`chipbtn ${locked ? 'on' : ''}`}
              aria-pressed={locked}
              onClick={() => onPatch({ locked: !locked })}
            >
              {locked ? '已固定' : '固定参考图'}
            </button>
          </div>
          <div className="slider-line">
            <span className="slabel">透明</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(overlay.opacity * 100)}
              onChange={(e) => onPatch({ opacity: Number(e.target.value) / 100 })}
              aria-label="透明度"
            />
            <span className="sval">{Math.round(overlay.opacity * 100)}%</span>
          </div>
          <div className="slider-line">
            <span className="slabel">缩放</span>
            <input
              type="range"
              min={0}
              max={1000}
              disabled={locked}
              value={scaleToSlider(scale)}
              onChange={(e) => onPatch({ scale: sliderToScale(Number(e.target.value)) })}
              aria-label="缩放参考图"
            />
            <span className="sval">{scaleText}</span>
          </div>
          <div className="row">
            <span>位置</span>
            <button className="chipbtn" disabled={locked} onClick={onFit}>
              适配画布
            </button>
          </div>
          <button className="chipbtn danger" onClick={onRemove} style={{ marginTop: 8 }}>
            移除底图
          </button>
        </>
      ) : (
        <p className="muted" style={{ marginTop: 0 }}>
          导入一张 UV 展开图（PNG/JPG）作为半透明底图，用于对位；不参与合成与导出。
        </p>
      )}
      <label
        className="primary"
        style={{
          display: 'grid',
          placeItems: 'center',
          height: 44,
          marginTop: 12,
          borderRadius: 22,
          cursor: 'pointer',
        }}
      >
        {overlay ? '更换图片' : '选择图片'}
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const url = URL.createObjectURL(f);
            const img = new Image();
            img.onload = () => {
              const max = CANVAS.max;
              const scale = Math.min(1, max / Math.max(img.width, img.height));
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const cv = document.createElement('canvas');
              cv.width = w;
              cv.height = h;
              const ctx = cv.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, w, h);
                const dataUrl = cv.toDataURL('image/png');
                if (dataUrl.length > OVERLAY_MAX_DATA_URL) {
                  onError?.('参考底图过大（超过 1.5MB），请压缩或缩小图片后再试');
                } else {
                  onImport(dataUrl, w, h);
                }
              }
              URL.revokeObjectURL(url);
            };
            img.onerror = () => URL.revokeObjectURL(url);
            img.src = url;
          }}
        />
      </label>
    </Sheet>
  );
}

export function ResizeSheet({
  title,
  width,
  height,
  hint,
  onApply,
}: {
  title: string;
  width: number;
  height: number;
  hint: string;
  onApply: (w: number, h: number, anchor: string) => void;
}) {
  const [w, setW] = useState(String(width));
  const [h, setH] = useState(String(height));
  const [anchor, setAnchor] = useState('tl');
  const num = (v: string, fallback: number) => {
    return clampCanvasSize(parseInt(v, 10), fallback);
  };
  return (
    <Sheet title={title}>
      <p className="muted" style={{ marginTop: 0 }}>{hint}</p>
      <div className="size-inputs">
        <label>
          <span>宽</span>
          <input
            type="number"
            inputMode="numeric"
            value={w}
            onChange={(e) => setW(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
            aria-label="新宽度"
          />
        </label>
        <span className="times">×</span>
        <label>
          <span>高</span>
          <input
            type="number"
            inputMode="numeric"
            value={h}
            onChange={(e) => setH(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
            aria-label="新高度"
          />
        </label>
      </div>
      <div className="muted" style={{ margin: '14px 0 6px' }}>保留区域（画布尺寸变化时生效）</div>
      <div className="anchor-grid">
        {(['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const).map((a) => (
          <button
            key={a}
            className={`anchor-cell ${anchor === a ? 'on' : ''}`}
            onClick={() => setAnchor(a)}
            aria-label={a}
          />
        ))}
      </div>
      <button
        className="primary"
        style={{ width: '100%', marginTop: 14 }}
        onClick={() => onApply(num(w, width), num(h, height), anchor)}
      >
        应用
      </button>
    </Sheet>
  );
}
/**
 * 画布调整：画布上的裁剪框与面板里的宽高、锚点联动。
 * 框内保留、框外裁掉；宽高大于原画布时按锚点扩边。
 */
export function CropSheet({
  width,
  height,
  rect,
  anchor,
  lock,
  onRect,
  onAnchor,
  onLock,
  onReset,
  onCancel,
  onApply,
}: {
  width: number;
  height: number;
  rect: CropRect;
  anchor: CropAnchor | null;
  lock: boolean;
  onRect: (rect: CropRect) => void;
  onAnchor: (anchor: CropAnchor) => void;
  onLock: (lock: boolean) => void;
  onReset: () => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  const [wText, setWText] = useState(String(rect.w));
  const [hText, setHText] = useState(String(rect.h));

  // 框被拖动或被锚点重排时，把输入框拉回真实尺寸
  useEffect(() => setWText(String(rect.w)), [rect.w]);
  useEffect(() => setHText(String(rect.h)), [rect.h]);

  const onSize = (axis: 'w' | 'h', raw: string) => {
    const text = raw.replace(/[^0-9]/g, '').slice(0, 4);
    if (axis === 'w') setWText(text);
    else setHText(text);
    if (text === '') return;
    const value = parseInt(text, 10);
    if (!Number.isFinite(value) || value < 1) return;
    onRect(
      axis === 'w'
        ? cropWithSize(rect, value, rect.h, anchor, width, height)
        : cropWithSize(rect, rect.w, value, anchor, width, height),
    );
  };

  const onBlur = () => {
    // 越界值已由钳制处理，失焦时把空输入框拉回当前尺寸
    setWText(String(rect.w));
    setHText(String(rect.h));
  };

  return (
    <Sheet
      title="画布调整"
      scrimClassName="scrim-below-stage"
      actions={
        <>
          <button className="chipbtn" onClick={onReset}>
            重置
          </button>
          <button className="icon-btn" aria-label="取消" onClick={onCancel}>
            <Close size={20} />
          </button>
          <button className="icon-btn on" aria-label="确认" onClick={onApply}>
            <Check size={20} />
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        拖动画布上的框选择要保留的区域，框外内容会被裁掉；输入更大的宽高可按锚点扩边。
      </p>
      <div className="size-inputs">
        <label>
          <span>宽度</span>
          <input
            type="number"
            inputMode="numeric"
            value={wText}
            aria-label="宽度"
            onChange={(e) => onSize('w', e.target.value)}
            onBlur={onBlur}
          />
        </label>
        <span className="times">×</span>
        <label>
          <span>高度</span>
          <input
            type="number"
            inputMode="numeric"
            value={hText}
            aria-label="高度"
            onChange={(e) => onSize('h', e.target.value)}
            onBlur={onBlur}
          />
        </label>
      </div>
      <div className="row">
        <span>固定宽高比例</span>
        <button
          className={`chipbtn ${lock ? 'on' : ''}`}
          aria-pressed={lock}
          onClick={() => onLock(!lock)}
        >
          {lock ? '已开启' : '已关闭'}
        </button>
      </div>
      <div className="muted" style={{ margin: '10px 0 6px' }}>
        锚点（内容落在新画布的哪里）
      </div>
      <div className="anchor-grid">
        {CROP_ANCHORS.map((a) => (
          <button
            key={a}
            className={`anchor-cell ${anchor === a ? 'on' : ''}`}
            aria-label={a}
            onClick={() => onAnchor(a)}
          />
        ))}
      </div>
    </Sheet>
  );
}
