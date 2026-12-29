import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server;
const mod = {};

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear(),
  };
}

const px = (buf, w, x, y) => Array.from(buf.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
const RED = { r: 255, g: 0, b: 0, a: 255 };

before(async () => {
  server = await createServer({
    root: process.cwd(),
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true },
  });
  const paths = {
    limits: '/src/core/limits.ts',
    pixels: '/src/core/pixels.ts',
    selection: '/src/core/selection.ts',
    transform: '/src/core/transform.ts',
    types: '/src/core/types.ts',
    layers: '/src/core/layers.ts',
    settings: '/src/core/settings.ts',
    projectFile: '/src/core/projectFile.ts',
    frames: '/src/core/frames.ts',
    spritesheet: '/src/core/spritesheet.ts',
    dates: '/src/core/dates.ts',
    trash: '/src/core/trash.ts',
    crop: '/src/core/crop.ts',
    reference: '/src/core/reference.ts',
    perfectPixel: '/src/core/perfectPixel.ts',
    i18n: '/src/core/i18n.ts',
  };
  for (const [name, path] of Object.entries(paths)) {
    mod[name] = await server.ssrLoadModule(path);
  }
  globalThis.localStorage = memoryStorage();
});

after(async () => {
  await server?.close();
});

test('limits: 文档中的硬限制由常量与钳制函数统一执行', () => {
  const { CANVAS, BRUSH, ZOOM, PALETTE_MAX, NAME_MAX, EXPORT_SCALES } = mod.limits;
  assert.deepEqual([CANVAS.min, CANVAS.max, CANVAS.fallback], [1, 1024, 64]);
  assert.deepEqual([...CANVAS.presets], [32, 64, 128, 256, 512, 1024]);
  assert.deepEqual([BRUSH.min, BRUSH.max], [1, 50]);
  assert.deepEqual([ZOOM.min, ZOOM.max], [0.1, 64]);
  assert.equal(PALETTE_MAX, 64);
  assert.equal(NAME_MAX, 65);
  assert.deepEqual([...EXPORT_SCALES], [1, 4]);
  assert.equal(mod.limits.OVERLAY_MAX_DATA_URL, 1_500_000);

  const c = mod.limits.clampCanvasSize;
  assert.equal(c(0), 1);
  assert.equal(c(1025), 1024);
  assert.equal(c(64.4), 64);
  assert.equal(c(Number.NaN), 64);
  assert.equal(c(Number.NaN, 128), 128);
  const b = mod.limits.clampBrushSize;
  assert.equal(b(0), 1);
  assert.equal(b(51), 50);
  assert.equal(b(Number.NaN), 1);
  const z = mod.limits.clampZoom;
  assert.equal(z(0.01), 0.1);
  assert.equal(z(100), 64);
  assert.equal(mod.limits.clampName(`  ${'a'.repeat(80)}  `).length, 65);
  assert.equal(mod.limits.clampFps(0), 1);
  assert.equal(mod.limits.clampFps(100), 60);
  assert.equal(mod.limits.clampFps(Number.NaN), 10);
  assert.equal(mod.limits.clampOnionCount(9), 3);
  assert.equal(mod.limits.clampOnionOpacity(1), 0.8);
});

test('blend modes: 16 种模式在类型常量、映射表与运行时一致', () => {
  const { BLEND_MODES } = mod.types;
  const { BLEND_TO_GCO } = mod.layers;
  assert.equal(BLEND_MODES.length, 16);
  assert.equal(new Set(BLEND_MODES).size, 16);
  assert.deepEqual([...BLEND_MODES].sort(), Object.keys(BLEND_TO_GCO).sort());
  assert.equal(BLEND_TO_GCO['color-dodge'], 'color-dodge');
  assert.equal(BLEND_TO_GCO.normal, 'source-over');
});

test('layers: 旧单缓冲工程迁移与基础矩形运算', () => {
  const { createLayer, ensureLayers, activeLayer, unionRect, fullRect } = mod.layers;
  const layer = createLayer(3, 2, 'L');
  assert.equal(layer.pixels.length, 24);
  assert.deepEqual([layer.visible, layer.locked, layer.opacity, layer.blend], [true, false, 1, 'normal']);

  const legacyPixels = new Uint8ClampedArray(2 * 2 * 4).fill(7);
  const project = { id: 'p', width: 2, height: 2, pixels: legacyPixels };
  const layers = ensureLayers(project);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].pixels[0], 7);
  assert.equal(activeLayer(layers, 'missing'), layers[0]);
  assert.deepEqual(unionRect({ x: 0, y: 2, w: 3, h: 4 }, { x: 5, y: -1, w: 2, h: 3 }), {
    x: 0,
    y: -1,
    w: 7,
    h: 7,
  });
  assert.deepEqual(fullRect(4, 5), { x: 0, y: 0, w: 4, h: 5 });
});

test('pixels: 方形笔刷按轴环绕，关闭环绕时裁掉越界像素', () => {
  const { strokeLine } = mod.pixels;
  const w = 8;
  const h = 4;
  let buf = new Uint8ClampedArray(w * h * 4);
  strokeLine(buf, w, h, 7, 1, 9, 1, 1, RED, null, false, false, { wrapX: true, wrapY: false });
  assert.equal(px(buf, w, 7, 1)[0], 255);
  assert.equal(px(buf, w, 0, 1)[0], 255);
  assert.equal(px(buf, w, 1, 1)[0], 255);
  assert.equal(px(buf, w, 2, 1)[3], 0);

  let plain = new Uint8ClampedArray(w * h * 4);
  strokeLine(plain, w, h, 7, 1, 9, 1, 1, RED, null, false, false, { wrapX: false, wrapY: false });
  assert.equal(px(plain, w, 7, 1)[3], 255);
  assert.equal(px(plain, w, 0, 1)[3], 0);

  let corner = new Uint8ClampedArray(w * h * 4);
  strokeLine(corner, w, h, 0, 0, 0, 0, 3, RED, null, false, false, { wrapX: true, wrapY: true });
  for (const [x, y] of [[7, 3], [0, 3], [1, 3], [7, 0], [0, 0], [1, 0], [1, 1]]) {
    assert.equal(px(corner, w, x, y)[3], 255, `${x},${y} should wrap`);
  }
  assert.equal(px(corner, w, 2, 0)[3], 0);

  let skip = new Uint8ClampedArray(4 * 4);
  strokeLine(skip, 4, 1, 0, 0, 2, 0, 1, RED, null, true, false);
  assert.equal(skip[3], 0);
  assert.equal(skip[7], 255);
  assert.equal(skip[11], 255);
});

test('pixels: 透明锁保留原 alpha，不改变透明像素且橡皮无效果', () => {
  const { strokeLine } = mod.pixels;
  const buf = new Uint8ClampedArray(8);
  buf.set([10, 20, 30, 128, 0, 0, 0, 0]);
  strokeLine(buf, 2, 1, 0, 0, 1, 0, 1, { r: 200, g: 100, b: 50, a: 255 }, null, false, true);
  assert.deepEqual(Array.from(buf.slice(0, 4)), [200, 100, 50, 128]);
  assert.deepEqual(Array.from(buf.slice(4, 8)), [0, 0, 0, 0]);

  const before = Array.from(buf);
  strokeLine(buf, 2, 1, 0, 0, 0, 0, 1, { r: 0, g: 0, b: 0, a: 0 }, null, false, true);
  assert.deepEqual(Array.from(buf), before);

  strokeLine(buf, 2, 1, 0, 0, 0, 0, 1, { r: 1, g: 2, b: 3, a: 60 }, null, false, true);
  assert.deepEqual(Array.from(buf.slice(0, 4)), [1, 2, 3, 128]);
});

test('selection: 矩形/椭圆/布尔/形态学与羽化范围', () => {
  const s = mod.selection;
  const rect = s.rectMask(6, 6, { x: 1, y: 1, w: 2, h: 3 });
  assert.equal(rect.reduce((a, b) => a + b, 0), 6);
  assert.equal(rect[0], 0);
  const ellipse = s.ellipseMask(6, 6, { x: 1, y: 1, w: 4, h: 4 });
  assert.equal(ellipse[1 * 6 + 1], 0);
  assert.equal(ellipse[3 * 6 + 3], 1);

  const b = s.rectMask(6, 6, { x: 2, y: 1, w: 2, h: 2 });
  assert.equal(s.combineMask(rect, b, 'add').reduce((a, v) => a + v, 0), 8);
  assert.equal(s.combineMask(rect, b, 'intersect').reduce((a, v) => a + v, 0), 2);
  assert.equal(s.combineMask(rect, b, 'sub').reduce((a, v) => a + v, 0), 4);
  assert.equal(s.invertMask(rect).reduce((a, v) => a + v, 0), 36 - 6);

  const single = new Uint8Array(25);
  single[12] = 1;
  const grown = s.morphMask(single, 5, 5, 1);
  assert.equal(grown.reduce((a, v) => a + v, 0), 9);
  const shrunk = s.morphMask(grown, 5, 5, -1);
  assert.deepEqual(shrunk, single);

  const soft = s.featherMask(single, 5, 5, 1);
  assert.equal(soft.length, 25);
  assert.ok(soft.every((v) => v >= 0 && v <= 255));
  assert.ok(soft[12] > 0);
  assert.deepEqual(Array.from(s.weightMask(new Uint8Array([0, 1, 5, 255]))), [0, 255, 5, 255]);
});

test('magic wand: 容差单调、连续/全局、平移与 X 环绕', () => {
  const { magicWand } = mod.selection;
  const w = 4;
  const img = new Uint8ClampedArray(w * 4);
  [0, 100, 200, 255].forEach((v, x) => {
    img[x * 4] = v;
    img[x * 4 + 3] = 255;
  });
  const count = (tol, extra = {}) =>
    magicWand(img, w, 1, 0, 0, { tolerance: tol, contiguous: true, sample: 'composite', ...extra })
      .reduce((a, b) => a + b, 0);
  assert.equal(count(50), 1);
  assert.equal(count(100), 2);
  assert.equal(count(200), 3);
  assert.equal(count(255), 4);

  const gap = new Uint8ClampedArray(5 * 4);
  [10, 10, 250, 10, 10].forEach((v, x) => {
    gap[x * 4] = v;
    gap[x * 4 + 3] = 255;
  });
  assert.equal(
    magicWand(gap, 5, 1, 0, 0, { tolerance: 0, contiguous: true, sample: 'composite' })
      .reduce((a, b) => a + b, 0),
    2,
  );
  assert.equal(
    magicWand(gap, 5, 1, 0, 0, { tolerance: 0, contiguous: false, sample: 'composite' })
      .reduce((a, b) => a + b, 0),
    4,
  );

  const seam = new Uint8ClampedArray(8 * 4 * 4);
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      seam[(y * 8 + x) * 4] = 10;
      seam[(y * 8 + x) * 4 + 3] = 255;
    }
  }
  seam[(1 * 8 + 0) * 4] = 250;
  seam[(1 * 8 + 7) * 4] = 250;
  const wrapMask = magicWand(seam, 8, 4, 0, 1, {
    tolerance: 0,
    contiguous: true,
    sample: 'composite',
    wrapX: true,
  });
  assert.equal(wrapMask[1 * 8], 1);
  assert.equal(wrapMask[1 * 8 + 7], 1);
  const noWrap = magicWand(seam, 8, 4, 0, 1, {
    tolerance: 0,
    contiguous: true,
    sample: 'composite',
  });
  assert.equal(noWrap[1 * 8 + 7], 0);
});

test('transform: 角点取整、恒等变换逐像素还原、整数倍缩放无半像素偏移', () => {
  const t = mod.transform;
  assert.deepEqual(t.snapCorners([
    { x: 0.4, y: 0.6 },
    { x: 1.5, y: 1.4 },
    { x: 2.49, y: 2.51 },
    { x: 0.2, y: 0.7 },
  ]), [
    { x: 0, y: 1 },
    { x: 2, y: 1 },
    { x: 2, y: 3 },
    { x: 0, y: 1 },
  ]);

  const src = new Uint8ClampedArray(2 * 2 * 4);
  for (let i = 0; i < src.length; i += 4) {
    src[i] = i === 0 ? 10 : 20;
    src[i + 1] = i === 0 ? 30 : 40;
    src[i + 2] = i === 0 ? 50 : 60;
    src[i + 3] = 255;
  }
  const identity = t.warpContent(src, 2, 2, [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
  ]);
  assert.deepEqual(Array.from(identity.pixels), Array.from(src));

  const scaled = t.warpContent(src, 2, 2, [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ]);
  assert.equal(scaled.width, 4);
  assert.equal(scaled.height, 4);
  assert.deepEqual(px(scaled.pixels, 4, 0, 0), Array.from(src.slice(0, 4)));
  assert.deepEqual(px(scaled.pixels, 4, 3, 3), Array.from(src.slice(12, 16)));
  assert.deepEqual(px(scaled.pixels, 4, 2, 2), Array.from(src.slice(12, 16)));
});

test('settings: 默认值、覆盖、重置与坏数据回退由测试固定', () => {
  const s = mod.settings;
  globalThis.localStorage.clear();
  assert.deepEqual(s.loadSettings(), {
    gestureUndo: true,
    gestureRedo: true,
    gestureDoubleTap: true,
    undoSteps: 100,
    undoMB: 64,
    gridDefault: false,
    perfFps: false,
  });
  s.saveSettings({ ...s.loadSettings(), gestureUndo: false, undoMB: 32 });
  assert.equal(s.loadSettings().gestureUndo, false);
  assert.equal(s.loadSettings().undoMB, 32);
  assert.equal(s.loadSettings().undoSteps, 100);
  globalThis.localStorage.setItem('pixeluv.settings', '{bad');
  assert.equal(s.loadSettings().undoMB, 64);
  assert.equal(s.resetSettings().undoMB, 64);
  assert.equal(s.loadSettings().gestureUndo, true);
});

test('projectFile: .uvproj 是 JSON+base64，往返一致，损坏数据被拒绝', () => {
  const pf = mod.projectFile;
  const pixels = new Uint8ClampedArray(2 * 2 * 4);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i * 17) % 256;
  const mask = new Uint8ClampedArray(2 * 2 * 4);
  mask.fill(255);
  const project = {
    id: 'p1',
    name: '测试工程',
    kind: 'file',
    width: 2,
    height: 2,
    updatedAt: '2026-12-20',
    folderId: null,
    layers: [
      { id: 'l1', name: '底', visible: true, locked: false, opacity: 1, blend: 'normal', pixels, mask },
      {
        id: 'l2',
        name: '上',
        visible: true,
        locked: false,
        opacity: 0.5,
        blend: 'multiply',
        pixels: new Uint8ClampedArray(16),
        clipping: true,
        alphaLock: true,
      },
    ],
    activeLayerId: 'l1',
    palette: ['#112233'],
  };

  const text = pf.serializeProject(project);
  assert.equal(text.startsWith('PK'), false);
  assert.equal(JSON.parse(text).format, 'pixeluv');
  const back = pf.parseProject(text);
  assert.equal(back.name, project.name);
  assert.equal(back.layers.length, 2);
  assert.deepEqual(Array.from(back.layers[0].pixels), Array.from(pixels));
  assert.deepEqual(Array.from(back.layers[0].mask), Array.from(mask));
  assert.equal(back.layers[1].blend, 'multiply');
  assert.equal(back.layers[1].clipping, true);
  assert.equal(back.activeLayerId, 'l1');

  const bad = (mutate, pattern) => {
    const data = JSON.parse(text);
    mutate(data);
    assert.throws(() => pf.parseProject(JSON.stringify(data)), pattern);
  };
  assert.throws(() => pf.parseProject('{bad'), /JSON 解析失败/);
  bad((d) => { d.format = 'zip'; }, /格式标识/);
  bad((d) => { d.project.width = 0; }, /画布宽高/);
  bad((d) => { d.project.height = 1025; }, /画布宽高/);
  bad((d) => { d.project.width = 2.5; }, /画布宽高/);
  bad((d) => { d.project.layers[0].blend = 'dissolve'; }, /混合模式/);
  bad((d) => { d.project.layers[0].opacity = 1.5; }, /不透明度/);
  bad((d) => { d.project.layers[0].pixels = btoa('abc'); }, /像素长度/);
  bad((d) => { d.project.layers[0].mask = btoa('abc'); }, /蒙版长度/);
  bad((d) => { d.project.layers[0].pixels = '%%%'; }, /base64/);
  bad((d) => { d.project.layers = {}; }, /layers/);

  const legacy = JSON.parse(text);
  legacy.project.layers[0].pixels = Array.from(pixels);
  const legacyBack = pf.parseProject(JSON.stringify(legacy));
  assert.deepEqual(Array.from(legacyBack.layers[0].pixels), Array.from(pixels));
});

test('frames: 单帧迁移、深拷贝独立、帧交换镜像与时间轴顺序', () => {
  const f = mod.frames;
  const width = 2;
  const height = 2;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(9);
  const legacy = {
    id: 'legacy',
    name: '旧工程',
    kind: 'file',
    width,
    height,
    updatedAt: '2026-12-20',
    folderId: null,
    layers: [
      { id: 'l1', name: 'L', visible: true, locked: false, opacity: 1, blend: 'normal', pixels },
    ],
    activeLayerId: 'l1',
  };
  const migrated = f.ensureFrames(legacy);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].activeLayerId, 'l1');
  assert.equal(migrated[0].layers[0].pixels, pixels);

  const frame = f.createFrame(width, height, undefined, '空帧');
  assert.equal(frame.layers[0].pixels.length, 16);
  frame.layers[0].mask = new Uint8ClampedArray(16).fill(255);
  frame.layers[0].clipping = true;
  frame.layers[0].groupId = 'g1';
  frame.groups = [{ id: 'g1', name: '组', expanded: true, parentId: null }];
  const copy = f.cloneFrame(frame, width, height);
  assert.notEqual(copy.id, frame.id);
  assert.notEqual(copy.layers[0].id, frame.layers[0].id);
  assert.notEqual(copy.groups[0].id, 'g1');
  assert.equal(copy.layers[0].groupId, copy.groups[0].id);
  assert.notEqual(copy.layers[0].pixels, frame.layers[0].pixels);
  copy.layers[0].pixels[0] = 200;
  assert.equal(frame.layers[0].pixels[0], 0);
  assert.equal(copy.layers[0].clipping, true);
  assert.equal(copy.layers[0].mask?.length, 16);

  const synced = f.syncLegacyProject(legacy, [frame], frame.id, 12, {
    enabled: false,
    before: 2,
    after: 9,
    opacity: 1,
  });
  assert.equal(synced.activeFrameId, frame.id);
  assert.equal(synced.layers, frame.layers);
  assert.equal(synced.fps, 12);
  assert.equal(synced.onion.enabled, false);
  assert.equal(synced.onion.before, 2);
  assert.equal(synced.onion.after, 3);
  assert.equal(synced.onion.opacity, 0.8);

  const sorted = f.sortFrameFiles([
    { name: 'frame10.png' },
    { name: 'frame2.png' },
    { name: 'frame01.png' },
  ]);
  assert.deepEqual(sorted.map((x) => x.name), ['frame01.png', 'frame2.png', 'frame10.png']);

  assert.deepEqual(f.sequenceCanvasSize([{ width: 2048, height: 1024 }, { width: 512, height: 256 }]), {
    width: 1024,
    height: 512,
    scale: 0.5,
  });
  assert.deepEqual(f.sequenceCanvasSize([{ width: 64, height: 32 }, { width: 32, height: 64 }]), {
    width: 64,
    height: 64,
    scale: 1,
  });
});

test('projectFile: 多帧工程往返保留帧、图层、蒙版、当前帧与 fps', () => {
  const pf = mod.projectFile;
  const f = mod.frames;
  const width = 1;
  const height = 1;
  const makePixels = (r) => new Uint8ClampedArray([r, 0, 0, 255]);
  const l1 = mod.layers.createLayer(width, height, '底', makePixels(10));
  const l2 = mod.layers.createLayer(width, height, '上', makePixels(20));
  l2.mask = new Uint8ClampedArray([255, 255, 255, 255]);
  const frame1 = f.createFrame(width, height, [l1], '帧一');
  const frame2 = f.createFrame(width, height, [l2], '帧二');
  const project = {
    id: 'p-frames',
    name: '动画',
    kind: 'file',
    width,
    height,
    updatedAt: '2026-12-20',
    folderId: null,
    frames: [frame1, frame2],
    activeFrameId: frame2.id,
    fps: 24,
    onion: { enabled: false, before: 2, after: 1, opacity: 0.5, prevColor: '#FF0000', nextColor: '#00FF00' },
    layers: frame2.layers,
    activeLayerId: l2.id,
    groups: [],
  };
  const text = pf.serializeProject(project);
  const parsedRaw = JSON.parse(text);
  assert.equal(parsedRaw.project.frames.length, 2);
  assert.equal(typeof parsedRaw.project.frames[0].layers[0].pixels, 'string');

  const back = pf.parseProject(text);
  assert.equal(back.frames.length, 2);
  assert.equal(back.activeFrameId, frame2.id);
  assert.equal(back.fps, 24);
  assert.equal(back.onion.enabled, false);
  assert.equal(back.onion.before, 2);
  assert.equal(back.onion.opacity, 0.5);
  assert.deepEqual(Array.from(back.frames[0].layers[0].pixels), [10, 0, 0, 255]);
  assert.deepEqual(Array.from(back.frames[1].layers[0].pixels), [20, 0, 0, 255]);
  assert.deepEqual(Array.from(back.frames[1].layers[0].mask), [255, 255, 255, 255]);
  assert.equal(back.layers[0].id, l2.id);

  const bad = JSON.parse(text);
  bad.project.frames[1].layers[0].pixels = btoa('abc');
  assert.throws(() => pf.parseProject(JSON.stringify(bad)), /第 2 帧第 1 层.*像素长度/);
  const badFps = JSON.parse(text);
  badFps.project.fps = 0;
  assert.throws(() => pf.parseProject(JSON.stringify(badFps)), /fps/);
  const badFrames = JSON.parse(text);
  badFrames.project.frames = {};
  assert.throws(() => pf.parseProject(JSON.stringify(badFrames)), /frames/);
});

test('spritesheet: 按行列切图、从左到右从上到下、跳过空白格与余量处理', () => {
  const split = mod.spritesheet.splitSpriteSheet;
  // 4x2 像素图，每个像素用唯一红色值标记；切成 2 列 × 1 行（每帧 2x2）
  const src = new Uint8ClampedArray(4 * 2 * 4);
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const i = (y * 4 + x) * 4;
      src[i] = y * 4 + x;
      src[i + 3] = 255;
    }
  }
  const result = split(src, 4, 2, { columns: 2, rows: 1 });
  assert.equal(result.cellWidth, 2);
  assert.equal(result.cellHeight, 2);
  assert.equal(result.frames.length, 2);
  assert.deepEqual(result.frames.map((f) => [f.row, f.column]), [[0, 0], [0, 1]]);
  assert.deepEqual(Array.from(result.frames[0].pixels), [0, 0, 0, 255, 1, 0, 0, 255, 4, 0, 0, 255, 5, 0, 0, 255]);
  assert.deepEqual(Array.from(result.frames[1].pixels), [2, 0, 0, 255, 3, 0, 0, 255, 6, 0, 0, 255, 7, 0, 0, 255]);

  // 4x4 切成 2 列 × 2 行：每帧 2x2，顺序为左上、右上、左下、右下
  const square = new Uint8ClampedArray(4 * 4 * 4);
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const i = (y * 4 + x) * 4;
      square[i] = y * 4 + x;
      square[i + 3] = 255;
    }
  }
  const grid = split(square, 4, 4, { columns: 2, rows: 2 });
  assert.equal(grid.frames.length, 4);
  assert.deepEqual(
    grid.frames.map((f) => [f.row, f.column, f.pixels[0]]),
    [[0, 0, 0], [0, 1, 2], [1, 0, 8], [1, 1, 10]],
  );

  // 空白格跳过
  const withEmpty = new Uint8ClampedArray(4 * 2 * 4);
  withEmpty.set([9, 0, 0, 255], 0);
  const skipped = split(withEmpty, 4, 2, { columns: 2, rows: 1, skipEmpty: true });
  assert.equal(skipped.frames.length, 1);
  assert.equal(skipped.frames[0].column, 0);
  assert.equal(skipped.frames.some((f) => f.column === 1), false);
  assert.throws(
    () => split(new Uint8ClampedArray(4 * 2 * 4), 4, 2, { columns: 2, rows: 1, skipEmpty: true }),
    /没有可导入的非空帧/,
  );

  // 不能整除时的余量
  const odd = split(new Uint8ClampedArray(5 * 3 * 4), 5, 3, { columns: 2, rows: 2 });
  assert.equal(odd.cellWidth, 2);
  assert.equal(odd.cellHeight, 1);
  assert.equal(odd.remainderX, 1);
  assert.equal(odd.remainderY, 1);
  assert.equal(odd.frames.length, 4);

  assert.throws(() => split(new Uint8ClampedArray(16), 2, 2, { columns: 0, rows: 1 }), /行列数/);
  assert.throws(() => split(new Uint8ClampedArray(16), 2, 2, { columns: 3, rows: 1 }), /小于 1 像素/);
  assert.throws(() => split(new Uint8ClampedArray(12), 2, 2, { columns: 1, rows: 1 }), /长度/);
  assert.throws(() => split(new Uint8ClampedArray(1025 * 4), 1025, 1, { columns: 1, rows: 1 }), /单帧尺寸/);
});

test('spritesheet: 打包精灵表行列顺序、透明尾格与切分往返一致', () => {
  const { packSpriteSheet } = mod.spritesheet;
  const makeFrame = (r, g, b) => new Uint8ClampedArray([r, g, b, 255]);
  const packed = packSpriteSheet(
    [makeFrame(10, 0, 0), makeFrame(20, 0, 0), makeFrame(30, 0, 0)],
    1,
    1,
    2,
  );
  assert.deepEqual(
    { width: packed.width, height: packed.height, columns: packed.columns, rows: packed.rows },
    { width: 2, height: 2, columns: 2, rows: 2 },
  );
  assert.equal(packed.pixels[0], 10);
  assert.equal(packed.pixels[4], 20);
  assert.equal(packed.pixels[8], 30);
  assert.equal(packed.pixels[12], 0);
  assert.equal(packed.pixels[15], 0);

  const makeWide = (r) => new Uint8ClampedArray([r, 0, 0, 255, r, 0, 0, 255]);
  const f4 = packSpriteSheet(
    [makeWide(1), makeWide(2), makeWide(3), makeWide(4)],
    2,
    1,
    2,
  );
  assert.equal(f4.width, 4);
  assert.equal(f4.height, 2);
  // 第 1 帧占左上两像素，第 2 帧占右上两像素，第 3 帧换到左下
  assert.equal(f4.pixels[(0 * 4 + 0) * 4], 1);
  assert.equal(f4.pixels[(0 * 4 + 1) * 4], 1);
  assert.equal(f4.pixels[(0 * 4 + 2) * 4], 2);
  assert.equal(f4.pixels[(1 * 4 + 0) * 4], 3);
  assert.equal(f4.pixels[(1 * 4 + 2) * 4], 4);

  // 切分 4x2 → 2 帧 2x2 → 重新打包回 4x2 应与源图一致
  const src = new Uint8ClampedArray(4 * 2 * 4);
  for (let i = 0; i < 4 * 2; i += 1) {
    src[i * 4] = i;
    src[i * 4 + 3] = 255;
  }
  const split = mod.spritesheet.splitSpriteSheet(src, 4, 2, { columns: 2, rows: 1 });
  const roundTrip = packSpriteSheet(
    split.frames.map((f) => f.pixels),
    split.cellWidth,
    split.cellHeight,
    2,
  );
  assert.equal(roundTrip.width, 4);
  assert.equal(roundTrip.height, 2);
  assert.deepEqual(Array.from(roundTrip.pixels), Array.from(src));

  assert.throws(() => packSpriteSheet([], 1, 1, 1), /没有可导出的帧/);
  assert.throws(() => packSpriteSheet([makeFrame(1, 0, 0)], 1, 1, 2), /列数/);
  assert.throws(() => packSpriteSheet([makeFrame(1, 0, 0)], 1, 1, 0), /列数/);
  assert.throws(() => packSpriteSheet([new Uint8ClampedArray(3)], 1, 1, 1), /像素长度/);
});

test('dates: 完整时间戳排序与本地日期显示', () => {
  const d = mod.dates;
  assert.match(d.nowTimestamp(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(
    d.timestampMs('2026-12-21T01:00:00.000Z') > d.timestampMs('2026-12-21T00:00:00.000Z'),
  );
  assert.equal(d.formatProjectDate('2026-12-21'), '2026-12-21');
  const local = new Date(2026, 11, 21, 0, 30, 0);
  assert.equal(d.formatProjectDate(local.toISOString()), '2026-12-21');
});

test('perfectPixel: 手动网格接近像素数时不产生零宽格子或透明行列', () => {
  const pp = mod.perfectPixel.perfectPixel;
  const w = 8;
  const h = 8;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    data[i * 4] = i * 3;
    data[i * 4 + 1] = i * 5;
    data[i * 4 + 2] = i * 7;
    data[i * 4 + 3] = 255;
  }
  const full = pp(data, w, h, { gridSize: { w: 8, h: 8 }, sample: 'median' });
  assert.ok(full);
  assert.equal(full.width, 8);
  assert.equal(full.height, 8);
  assert.deepEqual(Array.from(full.pixels), Array.from(data));

  const odd = pp(data, w, h, { gridSize: { w: 7, h: 8 }, sample: 'median' });
  assert.ok(odd);
  assert.equal(odd.width, 7);
  assert.equal(odd.height, 8);
  for (let i = 3; i < odd.pixels.length; i += 4) assert.equal(odd.pixels[i], 255);
});

test('projectFile: 校验字段类型、图层/帧 id 唯一，并提供安全默认值', () => {
  const pf = mod.projectFile;
  const f = mod.frames;
  const makeLayer = (id) => ({
    id,
    name: id,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'normal',
    pixels: new Uint8ClampedArray([1, 2, 3, 255]),
  });
  const frame1 = f.createFrame(1, 1, [makeLayer('l1')]);
  const frame2 = f.createFrame(1, 1, [makeLayer('l2')]);
  const project = {
    id: 'pf',
    name: '动画',
    kind: 'file',
    width: 1,
    height: 1,
    updatedAt: '2026-12-21T00:00:00.000Z',
    folderId: null,
    frames: [frame1, frame2],
    activeFrameId: frame1.id,
    fps: 10,
    palette: ['#FFFFFF'],
    order: 1,
  };
  const text = pf.serializeProject(project);
  const raw = JSON.parse(text);
  assert.equal('layers' in raw.project, false, '多帧工程不应重复写顶层 layers 镜像');

  const minimal = JSON.parse(text);
  delete minimal.project.name;
  delete minimal.project.updatedAt;
  delete minimal.project.kind;
  delete minimal.project.palette;
  delete minimal.project.folderId;
  delete minimal.project.order;
  const back = pf.parseProject(JSON.stringify(minimal));
  assert.equal(back.name, '未命名工程');
  assert.equal(back.kind, 'file');
  assert.equal(back.folderId, null);
  assert.deepEqual(back.palette, []);
  assert.ok(Number.isFinite(Date.parse(back.updatedAt)));
  assert.equal(back.frames.length, 2);

  const bad = (mutate, pattern) => {
    const data = JSON.parse(text);
    mutate(data);
    assert.throws(() => pf.parseProject(JSON.stringify(data)), pattern);
  };
  bad((d) => { d.project.id = ''; }, /id/);
  bad((d) => { d.project.name = 123; }, /name/);
  bad((d) => { d.project.kind = 'other'; }, /kind/);
  bad((d) => { d.project.updatedAt = 'not-a-date'; }, /updatedAt/);
  bad((d) => { d.project.palette = [1]; }, /palette/);
  bad((d) => { d.project.order = '1'; }, /order/);
  bad((d) => { d.project.folderId = 9; }, /folderId/);
  bad((d) => { d.project.frames[1].id = d.project.frames[0].id; }, /帧 id 重复/);
  bad((d) => { d.project.frames[1].layers[0].id = d.project.frames[0].layers[0].id; }, /图层 id 重复/);
  bad((d) => { d.project.frames[0].layers[0].groupId = 9; }, /groupId/);
  bad((d) => { d.project.frames[0].layers[0].groupId = 'missing'; }, /不存在的分组/);
  bad((d) => { d.project.groups = {}; }, /groups/);
  bad((d) => {
    d.project.frames[0].groups = [{ id: 'g1' }, { id: 'g1' }];
  }, /分组 id 重复/);
});

test('i18n: 英文界面覆盖设置估算、删除确认、toast 与图层复合词', () => {
  const t = mod.i18n.translateText;
  assert.equal(t('计算中…'), 'Calculating…');
  assert.equal(t('未知'), 'Unknown');
  assert.equal(t('确定删除「'), 'Delete "');
  assert.equal(t('」吗？'), '"?');
  assert.equal(t('工程已存在'), 'Project already exists');
  assert.equal(t('已导入 3 帧（64×64，已对齐画布）'), 'Imported 3 frames (64×64, canvas aligned)');
  assert.equal(t('已切分并导入 2 帧（32×32）'), 'Split & imported 2 frames (32×32)');
  assert.equal(t('当前色 #FFFFFF · 色板 2/64'), 'Current color #FFFFFF · Palette 2/64');
  assert.equal(t('画布已改为 128×64'), 'Canvas resized to 128×64');
  assert.equal(t('图层 A 副本'), 'Layer A copy');
  assert.equal(t('图层 A 不透明度'), 'Layer A opacity');
  assert.equal(t('第 3 帧'), 'Frame 3');
  assert.equal(t('删除 #FFFFFF'), 'Delete #FFFFFF');
  assert.equal(t('图层 2'), 'Layer 2');
  assert.equal(t('已导出工程：Documents/test.uvproj'), 'Project exported: Documents/test.uvproj');
  assert.equal(
    t('参考底图过大（超过 1.5MB），请压缩或缩小图片后再试'),
    'Reference image is too large (over 1.5 MB). Compress or shrink it and try again.',
  );
});

test('layers: 锁定与不可见图层不能画，蒙版编辑中不改像素', () => {
  const { createLayer, strokeBlock, pixelEditBlock } = mod.layers;
  const layer = createLayer(2, 2, 'L');
  assert.equal(strokeBlock(layer), null);
  assert.equal(pixelEditBlock(layer, false), null);
  assert.equal(pixelEditBlock(layer, true), 'mask');

  layer.locked = true;
  assert.equal(strokeBlock(layer), 'locked');
  assert.equal(pixelEditBlock(layer, false), 'locked');
  assert.equal(pixelEditBlock(layer, true), 'locked');

  layer.locked = false;
  layer.visible = false;
  assert.equal(strokeBlock(layer), 'hidden');
  assert.equal(pixelEditBlock(layer, false), 'hidden');
  assert.equal(pixelEditBlock(layer, true), 'hidden');
});

test('trash: 文件夹连同内容、7 天到期与剩余天数', () => {
  const t = mod.trash;
  const now = Date.parse('2026-12-27T00:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const folder = { id: 'f', name: 'F', kind: 'folder', width: 0, height: 0, updatedAt: '', folderId: null };
  const child = { id: 'c', name: 'C', kind: 'file', width: 1, height: 1, updatedAt: '', folderId: 'f' };
  const other = { id: 'o', name: 'O', kind: 'file', width: 1, height: 1, updatedAt: '', folderId: null };

  assert.equal(mod.limits.TRASH_RETENTION_DAYS, 7);
  assert.deepEqual([...t.withChildrenIds([folder, child, other], 'f')], ['f', 'c']);
  assert.deepEqual([...t.withChildrenIds([folder, child, other], 'c')], ['c']);

  assert.equal(t.isTrashed(folder), false);
  assert.equal(t.isExpired(folder, now), false);
  assert.deepEqual([...t.expiredIds([folder, other], now + 30 * day)], []);

  const trashed = { ...child, deletedAt: new Date(now).toISOString() };
  assert.equal(t.isTrashed(trashed), true);
  assert.equal(t.daysLeft(trashed.deletedAt, now), 7);
  assert.equal(t.daysLeft(trashed.deletedAt, now + 6 * day), 1);
  assert.equal(t.daysLeft(trashed.deletedAt, now + 7 * day), 0);
  assert.equal(t.isExpired(trashed, now + 7 * day - 1), false);
  assert.equal(t.isExpired(trashed, now + 7 * day), true);
  assert.deepEqual([...t.expiredIds([folder, trashed, other], now + 7 * day)], ['c']);

  // 没有有效删除时间的条目不过期，避免误删
  const broken = { ...child, deletedAt: 'not-a-date' };
  assert.equal(t.isExpired(broken, now + 30 * day), false);
  assert.equal(t.daysLeft(broken.deletedAt, now), 7);
});

test('i18n: 隐藏图层提示与回收站文案有英文词条', () => {
  const t = mod.i18n.translateText;
  assert.equal(t('不能在不可见图层绘画'), 'Cannot draw on a hidden layer');
  // 底部导航两页与「其他」页里的入口
  assert.equal(t('创作'), 'Create');
  assert.equal(t('其他'), 'Other');
  assert.equal(t('设置'), 'Settings');
  assert.equal(t('回收站（0）'), 'Recycle bin (0)');
  assert.equal(t('已移入回收站'), 'Moved to recycle bin');
  assert.equal(t('回收站（3）'), 'Recycle bin (3)');
  assert.equal(t('删除于 2026-12-27 · 剩余 5 天'), 'Deleted 2026-12-27 · 5 days left');
  assert.equal(
    t('确定永久删除「贴图 A」？无法恢复。'),
    'Permanently delete "贴图 A"? This cannot be undone.',
  );
  assert.equal(t('确定清空回收站？无法恢复。'), 'Empty the recycle bin? This cannot be undone.');
  assert.equal(
    t('将移入回收站，7 天后自动清理。'),
    'It will be moved to the recycle bin and removed automatically after 7 days.',
  );
});
test('crop: 裁剪框拖动、缩放、锚点与缓冲拷贝', () => {
  const c = mod.crop;
  const opts = { canvasWidth: 64, canvasHeight: 32, lock: false };
  assert.deepEqual({ ...c.fullCrop(64, 32) }, { x: 0, y: 0, w: 64, h: 32 });

  // 整框拖动：框不比画布大时不出画布
  const inner = { x: 8, y: 4, w: 16, h: 8 };
  assert.deepEqual({ ...c.moveCrop(inner, -100, 100, 64, 32) }, { x: 0, y: 24, w: 16, h: 8 });
  assert.deepEqual({ ...c.moveCrop(c.fullCrop(64, 32), 10, 10, 64, 32) }, { x: 0, y: 0, w: 64, h: 32 });
  // 框比画布大时必须一直盖住整幅画布
  const bigger = { x: -8, y: -8, w: 80, h: 48 };
  assert.deepEqual({ ...c.moveCrop(bigger, 100, 100, 64, 32) }, { x: 0, y: 0, w: 80, h: 48 });
  assert.deepEqual({ ...c.moveCrop(bigger, -100, -100, 64, 32) }, { x: -16, y: -16, w: 80, h: 48 });

  // 拖手柄：被拖的边跟着走，对边不动
  assert.deepEqual({ ...c.resizeCrop(inner, 'se', 4, 2, opts) }, { x: 8, y: 4, w: 20, h: 10 });
  assert.deepEqual({ ...c.resizeCrop(inner, 'nw', -2, -1, opts) }, { x: 6, y: 3, w: 18, h: 9 });
  assert.deepEqual({ ...c.resizeCrop(inner, 'e', 6, 0, opts) }, { x: 8, y: 4, w: 22, h: 8 });
  // 最小 1 像素、最大 1024
  assert.deepEqual({ ...c.resizeCrop(inner, 'se', -100, -100, opts) }, { x: 8, y: 4, w: 1, h: 1 });
  assert.equal(c.resizeCrop(c.fullCrop(64, 32), 'e', 5000, 0, opts).w, 1024);
  // 框不能完全离开画布：至少重叠 1 像素
  assert.deepEqual({ ...c.resizeCrop({ x: -10, y: 0, w: 20, h: 8 }, 'e', -100, 0, opts) }, { x: 0, y: 0, w: 1, h: 8 });
  // 固定宽高比：拖边时另一轴绕中心等比缩放
  assert.deepEqual(
    { ...c.resizeCrop({ x: 0, y: 0, w: 20, h: 10 }, 'e', 20, 0, { canvasWidth: 64, canvasHeight: 32, lock: true }) },
    { x: 0, y: -5, w: 40, h: 20 },
  );

  // 锚点：内容落在新画布的哪里
  assert.deepEqual({ ...c.anchorCrop({ x: 0, y: 0, w: 80, h: 40 }, 'tl', 64, 32) }, { x: 0, y: 0, w: 80, h: 40 });
  assert.deepEqual({ ...c.anchorCrop({ x: 0, y: 0, w: 80, h: 40 }, 'br', 64, 32) }, { x: -16, y: -8, w: 80, h: 40 });
  assert.deepEqual({ ...c.anchorCrop({ x: 0, y: 0, w: 80, h: 40 }, 'mc', 64, 32) }, { x: -8, y: -4, w: 80, h: 40 });

  // 输入宽高：有锚点按锚点摆，没有锚点保持左上角；越界值钳制
  assert.deepEqual({ ...c.cropWithSize(inner, 32, 16, 'br', 64, 32) }, { x: 32, y: 16, w: 32, h: 16 });
  assert.deepEqual({ ...c.cropWithSize(inner, 32, 16, null, 64, 32) }, { x: 8, y: 4, w: 32, h: 16 });
  assert.deepEqual({ ...c.cropWithSize(inner, 5000, 0, null, 64, 32) }, { x: 8, y: 4, w: 1024, h: 1 });

  // 缓冲拷贝：框内按偏移保留，框外填 fill
  const src = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i += 1) {
    src[i * 4] = i + 1;
    src[i * 4 + 3] = 255;
  }
  const cut = c.cropBuffer(src, 4, 4, { x: 1, y: 1, w: 2, h: 2 }, [0, 0, 0, 0]);
  assert.deepEqual(px(cut, 2, 0, 0), [6, 0, 0, 255]);
  assert.deepEqual(px(cut, 2, 1, 1), [11, 0, 0, 255]);
  const grown = c.cropBuffer(src, 4, 4, { x: -1, y: -1, w: 2, h: 2 }, [9, 9, 9, 9]);
  assert.deepEqual(px(grown, 2, 0, 0), [9, 9, 9, 9]);
  assert.deepEqual(px(grown, 2, 1, 1), [1, 0, 0, 255]);
});

test('reference: 参考图适配画布、旧工程默认固定、层级与缩放滑杆', () => {
  const r = mod.reference;
  // 适配画布：等比完整显示并居中
  const fit = r.fitReference(200, 100, 64, 64);
  assert.equal(fit.scale, 0.32);
  assert.equal(fit.x, 0);
  assert.equal(fit.y, 16);
  assert.equal(r.clampRefScale(0), r.REF_SCALE_MIN);
  assert.equal(r.clampRefScale(1e9), r.REF_SCALE_MAX);

  // 旧工程没有 x/y/scale/locked/z：保持旧行为（左上 1:1、已固定、在画布下方）
  const legacy = r.normalizeOverlay({ dataUrl: 'data:image/png;base64,AA', opacity: 0.4, visible: true });
  assert.deepEqual(
    [legacy.x, legacy.y, legacy.scale, legacy.locked, legacy.z],
    [0, 0, 1, true, 'below'],
  );

  // 新导入：可编辑、可放到画布上方，不透明度与缩放被钳制
  const fresh = r.normalizeOverlay({
    dataUrl: 'data:image/png;base64,AA',
    opacity: 2,
    visible: false,
    locked: false,
    z: 'above',
    x: -4.5,
    y: 8,
    scale: 2,
  });
  assert.deepEqual(
    [fresh.opacity, fresh.visible, fresh.locked, fresh.z, fresh.x, fresh.y, fresh.scale],
    [1, false, false, 'above', -4.5, 8, 2],
  );
  assert.equal(r.normalizeOverlay(undefined), undefined);

  // 滑杆是对数刻度，往返误差在 1% 内
  for (const s of [0.001, 0.32, 1, 3.7, 16]) {
    assert.ok(Math.abs(r.sliderToScale(r.scaleToSlider(s)) - s) / s < 0.01);
  }
});
