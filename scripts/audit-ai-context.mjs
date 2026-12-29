/**
 * AI 上下文审计：盘点仓库里的 Markdown，并报告两类漂移——
 *   1. 过时断言：文档仍写着已经与代码/产物不符的说法（黑名单）
 *   2. 关键事实：项目文档写的版本、硬限制、技术栈、目录与代码不一致
 * 只报告，不改退出码；版本号在代码、界面与文档间的一致性由 tests/repo-facts.test.mjs 强制。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const exists = (rel) => existsSync(join(root, rel));
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'apk', '.idea', '.gradle', '.pnpm-store']);
const OWN_REPORT = 'docs/ai-context-audit.md';
const PROJECT_DOC = '项目文档.md';

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** 粗略 token 估算：CJK 字符约 1 token/字，其余字符约 4 字符/token。只用于相对比较。 */
function estimateTokens(text) {
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length;
  const rest = text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, '').length;
  return cjk + Math.ceil(rest / 4);
}

const allFiles = walk(root);
const relOf = (full) => relative(root, full).replaceAll('\\', '/');

const ruleHits = allFiles
  .map(relOf)
  .filter((rel) => {
    const lower = rel.toLowerCase();
    const base = lower.split('/').pop();
    return (
      ['agents.md', 'claude.md', 'skill.md', '.cursorrules', '.windsurfrules', '.clinerules', '.mcp.json'].includes(base) ||
      lower.startsWith('.cursor/rules/') ||
      lower.includes('/.cursor/rules/') ||
      lower.includes('/.claude/skills/') ||
      (lower.includes('/skills/') && base === 'skill.md') ||
      lower.endsWith('.github/copilot-instructions.md') ||
      lower.includes('/.github/instructions/')
    );
  });

const docs = allFiles
  .map(relOf)
  .filter((rel) => rel.endsWith('.md') && rel !== OWN_REPORT)
  .sort();

const roleOf = (rel) => {
  if (rel === PROJECT_DOC) return '产品范围与现状（AI 常读）';
  if (rel.startsWith('README')) return '用户与开发说明';
  if (rel.startsWith('docs/release-')) return '发布说明';
  if (rel.includes('THIRD_PARTY')) return '法律声明';
  return '其他文档';
};

console.log('== 1. AI 规则文件 ==');
console.log(ruleHits.length ? ruleHits.join('\n') : '未发现 AGENTS.md / CLAUDE.md / Skills / Cursor rules / Copilot 指令文件');

console.log('\n== 2. Markdown 文档盘点（token 为估算值） ==');
console.log('file'.padEnd(28), 'bytes'.padStart(8), 'lines'.padStart(6), 'tokens'.padStart(7), 'role');
let totalTokens = 0;
for (const rel of docs) {
  const text = read(rel);
  const tokens = estimateTokens(text);
  totalTokens += tokens;
  console.log(
    rel.padEnd(28),
    String(statSync(join(root, rel)).size).padStart(8),
    String(text.split(/\r?\n/).length).padStart(6),
    String(tokens).padStart(7),
    roleOf(rel),
  );
}
console.log('TOTAL tokens≈' + totalTokens);

console.log('\n== 3. 各文档分节 token（按 ## 标题） ==');
for (const rel of docs) {
  const sections = [];
  let current = { title: '（卷首）', body: [] };
  for (const line of read(rel).split(/\r?\n/)) {
    const m = /^##\s+(.*)$/.exec(line);
    if (m) {
      sections.push(current);
      current = { title: m[1], body: [] };
    } else current.body.push(line);
  }
  sections.push(current);
  const rows = sections
    .map((s) => ({ title: s.title, tokens: estimateTokens(s.body.join('\n')) }))
    .filter((s) => s.tokens > 0);
  console.log(rel);
  for (const row of rows) console.log('  ' + row.title.padEnd(40) + String(row.tokens).padStart(6));
}

console.log('\n== 4. 机械一致性检查 ==');
let mechIssues = 0;
for (const rel of docs) {
  const text = read(rel);
  const specIds = [...text.matchAll(/^\|\s*([A-Z]{2,4}-\d+)\s*\|/gm)].map((m) => m[1]);
  const dupIds = [...new Set(specIds.filter((id, i) => specIds.indexOf(id) !== i))];
  const numbered = [...text.matchAll(/^#{2,4}\s*(\d+(?:\.\d+)+)\s/gm)].map((m) => m[1]);
  const dupNumbers = [...new Set(numbered.filter((n, i) => numbered.indexOf(n) !== i))];
  if (dupIds.length || dupNumbers.length) {
    mechIssues += dupIds.length + dupNumbers.length;
    console.log(
      rel + ': 重复规格编号 ' + (dupIds.join(', ') || '无') + '；重复小节号 ' + (dupNumbers.join(', ') || '无'),
    );
  }
}
console.log(mechIssues ? '机械问题: ' + mechIssues : '未发现重复规格编号或重复小节号');

console.log('\n== 5. 文档断言 vs 代码/产物事实 ==');
const pkg = JSON.parse(read('package.json'));
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const depVersion = (name) => deps[name] ?? '';
const majorOf = (name) => /^\D*(\d+)/.exec(depVersion(name))?.[1];
const num = (re, src) => re.exec(src)?.[1];
const esc = (s) => String(s).replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');

const limitsSrc = read('src/core/limits.ts');
const settingsSrc = read('src/core/settings.ts');
const projectFileSrc = read('src/core/projectFile.ts');
const exportSrc = read('src/core/export.ts');
const gradleSrc = read('android/app/build.gradle');

const CANVAS_MIN = num(/export const CANVAS = \{[^}]*min:\s*(\d+)/s, limitsSrc);
const CANVAS_MAX = num(/export const CANVAS = \{[^}]*max:\s*(\d+)/s, limitsSrc);
const BRUSH_MAX = num(/export const BRUSH = \{[^}]*max:\s*(\d+)/s, limitsSrc);
const ZOOM_MIN = num(/export const ZOOM = \{[^}]*min:\s*([\d.]+)/s, limitsSrc);
const ZOOM_MAX = num(/export const ZOOM = \{[^}]*max:\s*([\d.]+)/s, limitsSrc);
const PALETTE_MAX = num(/export const PALETTE_MAX = (\d+)/, limitsSrc);
const NAME_MAX = num(/export const NAME_MAX = (\d+)/, limitsSrc);
const EXPORT_SCALES = (num(/export const EXPORT_SCALES = \[([^\]]+)\]/, limitsSrc) ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const FPS_MAX = num(/export const FPS = \{[^}]*max:\s*(\d+)/s, limitsSrc);
const ONION_MAX = num(/export const ONION = \{[^}]*maxFrames:\s*(\d+)/s, limitsSrc);
const ONION_OPACITY_MIN = num(/opacityMin:\s*([\d.]+)/, limitsSrc);
const ONION_OPACITY_MAX = num(/opacityMax:\s*([\d.]+)/, limitsSrc);
const OVERLAY_MB =
  Number((num(/export const OVERLAY_MAX_DATA_URL = ([\d_]+)/, limitsSrc) ?? '0').replaceAll('_', '')) / 1e6;
const UNDO_MB = num(/undoMB:\s*(\d+)/, settingsSrc);
const TRASH_DAYS = num(/export const TRASH_RETENTION_DAYS = (\d+)/, limitsSrc);
const cropSrc = exists('src/core/crop.ts') ? read('src/core/crop.ts') : '';
const CROP_ANCHORS = (num(/export const CROP_ANCHORS[^=]*=\s*\[([^\]]+)\]/, cropSrc) ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean).length;
const EXPORT_DIR = /Documents\/[A-Za-z]+\//.exec(exportSrc)?.[0] ?? 'Documents/LittleSquirrel/';
const versionMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
const VERSION_NAME = versionMatch ? versionMatch[1] + '.' + versionMatch[2] : pkg.version;
const VERSION_CODE = num(/versionCode\s+(\d+)/, gradleSrc);

/** 过时断言黑名单：出现即说明文档还停在旧事实里 */
const banned = [
  { re: /Tailwind/, text: 'Tailwind CSS', reality: '样式是手写 CSS，package.json 没有 tailwindcss' },
  { re: /React 18/, text: 'React 18', reality: 'react ' + depVersion('react') },
  { re: /Capacitor 7/, text: 'Capacitor 7', reality: '@capacitor/core ' + depVersion('@capacitor/core') },
  {
    re: /Vitest|Playwright|pixelmatch/,
    text: 'Vitest / Playwright / pixelmatch',
    reality: '测试是 node:test，package.json 没有这些依赖',
  },
  {
    re: /iro\.js|magic-wand-js|fflate/,
    text: 'iro.js / magic-wand-js / fflate',
    reality: '色轮、魔棒、工程文件都是自研 TypeScript，不在依赖里',
  },
  {
    re: /\.uvproj[^\n]*ZIP|ZIP[^\n]*\.uvproj/,
    text: '.uvproj = ZIP',
    reality: 'projectFile.ts 写 JSON + base64 像素',
  },
  { re: /Documents\/PixelUV\//, text: 'Documents/PixelUV/', reality: '导出目录是 ' + EXPORT_DIR },
  {
    re: /32×32\s*~\s*1024×1024/,
    text: '画布 32×32 ~ 1024×1024',
    reality: 'CANVAS ' + CANVAS_MIN + '~' + CANVAS_MAX,
  },
  { re: /PixelUV-debug\.apk/, text: 'apk/PixelUV-debug.apk', reality: '该产物不存在' },
  { re: /iOS\s*同步/, text: 'iOS 同步', reality: '仓库没有 ios/ 工程' },
  { re: /默认\s*96MB/, text: '撤销预算默认 96MB', reality: 'settings.ts 默认 undoMB=' + UNDO_MB },
  {
    re: /RLE\s*压缩|快照\s*\+\s*RLE|tile\s*\+\s*RLE/,
    text: '撤销使用 RLE',
    reality: '撤销是整层/整文档快照，没有做 RLE',
  },
  {
    re: /扫描线/,
    text: '油漆桶扫描线填充',
    reality: 'CanvasStage.floodFill 调用 magicWand 的 4 邻域 BFS',
  },
  { re: /草案|待评审/, text: '草案 / 待评审', reality: '项目文档是当前现状说明，不是计划稿' },
];

const hits = [];
for (const rel of docs) {
  const text = read(rel);
  for (const item of banned) {
    if (item.re.test(text)) hits.push({ rel, text: item.text, reality: item.reality });
  }
}
for (const hit of hits) {
  console.log('STALE ' + hit.rel + '  ' + hit.text);
  console.log('      reality: ' + hit.reality);
}

/** 关键事实：项目文档写的值必须能从代码里读出来 */
const facts = [];
const fact = (id, text, ok, reality) => facts.push({ id, text, ok, reality });

if (exists(PROJECT_DOC)) {
  const doc = read(PROJECT_DOC);
  fact(
    'F01',
    '源码版本与 versionCode',
    new RegExp('源码版本：' + esc(VERSION_NAME) + '（versionCode ' + VERSION_CODE + '）').test(doc),
    'package.json ' + pkg.version + '，gradle versionCode ' + VERSION_CODE,
  );
  fact('F02', '画布范围', doc.includes('1~' + CANVAS_MAX), 'CANVAS ' + CANVAS_MIN + '~' + CANVAS_MAX);
  fact('F03', '笔刷范围', doc.includes('1~' + BRUSH_MAX + ' px'), 'BRUSH 1~' + BRUSH_MAX);
  fact('F04', '缩放范围', doc.includes(ZOOM_MIN + '×~' + ZOOM_MAX + '×'), 'ZOOM ' + ZOOM_MIN + '~' + ZOOM_MAX);
  fact('F05', '色板上限', doc.includes(PALETTE_MAX + ' 色'), 'PALETTE_MAX ' + PALETTE_MAX);
  fact('F06', '名称上限', doc.includes(NAME_MAX + ' 字'), 'NAME_MAX ' + NAME_MAX);
  fact(
    'F07',
    '导出倍率',
    doc.includes(EXPORT_SCALES.map((s) => s + '×').join('、')),
    'EXPORT_SCALES ' + EXPORT_SCALES.join(','),
  );
  fact('F08', '帧率范围', doc.includes('1~' + FPS_MAX + ' fps'), 'FPS 1~' + FPS_MAX);
  fact('F09', '洋葱皮帧数', doc.includes('≤' + ONION_MAX + ' 帧'), 'ONION.maxFrames ' + ONION_MAX);
  fact(
    'F10',
    '洋葱皮透明度',
    doc.includes(ONION_OPACITY_MIN + '~' + ONION_OPACITY_MAX),
    'ONION ' + ONION_OPACITY_MIN + '~' + ONION_OPACITY_MAX,
  );
  fact('F11', '参考底图上限', doc.includes(OVERLAY_MB + ' MB'), 'OVERLAY_MAX_DATA_URL ' + OVERLAY_MB + ' MB');
  fact('F12', '撤销字节预算', doc.includes('默认 ' + UNDO_MB + 'MB'), 'settings.ts undoMB ' + UNDO_MB);
  fact('F13', '导出目录', doc.includes(EXPORT_DIR), 'export.ts ' + EXPORT_DIR);
  fact(
    'F14',
    '工程文件格式',
    doc.includes('JSON + base64') && projectFileSrc.includes('JSON + base64'),
    'projectFile.ts 写 JSON + base64 像素',
  );
  fact('F26', '回收站保留天数', doc.includes('保留 ' + TRASH_DAYS + ' 天'), 'TRASH_RETENTION_DAYS ' + TRASH_DAYS);
  fact(
    'F27',
    '裁剪锚点数量',
    CROP_ANCHORS > 0 && doc.includes(CROP_ANCHORS + ' 个锚点'),
    'crop.ts CROP_ANCHORS ' + CROP_ANCHORS,
  );

  const stack = [
    ['React', 'react', /React (\d+)/],
    ['Vite', 'vite', /Vite (\d+)/],
    ['zustand', 'zustand', /zustand (\d+)/],
    ['Capacitor', '@capacitor/core', /Capacitor (\d+)/],
  ];
  stack.forEach(([label, dep, re], index) => {
    const mentioned = re.exec(doc)?.[1];
    fact(
      'F' + (15 + index),
      label + ' 主版本',
      mentioned === majorOf(dep),
      '文档写 ' + (mentioned ?? '未提及') + '，' + dep + ' ' + depVersion(dep),
    );
  });
  const tsDoc = /TypeScript (\d+\.\d+)/.exec(doc)?.[1];
  const tsDep = /^\D*(\d+\.\d+)/.exec(depVersion('typescript'))?.[1];
  fact('F19', 'TypeScript 版本', tsDoc === tsDep, '文档写 ' + (tsDoc ?? '未提及') + '，typescript ' + depVersion('typescript'));

  const expectedDirs = [
    'src/core',
    'src/components',
    'src/screens',
    'src/state',
    'src/workers',
    'src/styles',
    'android',
    'docs',
    'tests',
    'scripts',
  ];
  const missingDirs = expectedDirs.filter((dir) => !exists(dir));
  const unlisted = expectedDirs.filter((dir) => {
    const base = dir.split('/').pop();
    return !doc.includes(dir) && !new RegExp('[├└]─\\s*' + base + '/').test(doc);
  });
  fact(
    'F20',
    '目录结构',
    missingDirs.length === 0 && unlisted.length === 0,
    '缺失目录: ' + (missingDirs.join(', ') || '无') + '；文档未列: ' + (unlisted.join(', ') || '无'),
  );

  const ghostDirs = [
    'src/render',
    'src/store',
    'src/ui',
    'src/platform',
    'tests/unit',
    'tests/golden',
    'tests/e2e',
    'ios',
  ].filter((dir) => !exists(dir) && new RegExp('^[\\s├└│]*' + esc(dir) + '[/\\s]', 'm').test(doc));
  fact('F21', '不存在的目录', ghostDirs.length === 0, '文档提到但不存在: ' + (ghostDirs.join(', ') || '无'));
  fact('F22', '测试框架', doc.includes('node:test') && exists('tests/core.test.mjs'), 'tests/core.test.mjs、tests/repo-facts.test.mjs');
  fact('F23', '目标平台', doc.includes('仅 Android') && !exists('ios'), '仓库没有 ios/ 工程');
} else {
  console.log('未找到 ' + PROJECT_DOC + '，跳过关键事实检查');
}

const badgeRe = new RegExp('badge/Version-' + esc(VERSION_NAME) + '-');
fact('F24', 'README 徽章版本', badgeRe.test(read('README.md')) && badgeRe.test(read('README.en.md')), 'package.json ' + pkg.version);
const notes = 'docs/release-' + VERSION_NAME + '.md';
fact(
  'F25',
  '发布说明',
  exists(notes) && read(notes).includes('版本号：' + VERSION_NAME + '（versionCode ' + VERSION_CODE + '）'),
  notes,
);

for (const f of facts) {
  console.log((f.ok ? 'OK   ' : 'STALE ') + f.id + ' ' + f.text);
  if (!f.ok) console.log('      reality: ' + f.reality);
}
const staleCount = hits.length + facts.filter((f) => !f.ok).length;
console.log('stale claims: ' + staleCount + '/' + (hits.length + facts.length));

const testFiles = allFiles.map(relOf).filter((rel) => /^tests\/.*\.test\.mjs$/.test(rel));
const testCount = testFiles.reduce((n, rel) => n + (read(rel).match(/^test\(/gm) ?? []).length, 0);
console.log('\n== 6. 已转换为可执行检查的事实 ==');
console.log('测试文件: ' + testFiles.join(', ') + '；用例总数: ' + testCount);
console.log('npm scripts: ' + Object.keys(pkg.scripts ?? {}).join(', '));
console.log(
  '版本号一致性: package.json / android/app/build.gradle / src/core/version.ts / README / 项目文档 / ' +
    notes +
    '（tests/repo-facts.test.mjs）',
);
console.log(
  'limits.ts 常量: CANVAS(' +
    CANVAS_MIN +
    '~' +
    CANVAS_MAX +
    '), BRUSH(1~' +
    BRUSH_MAX +
    '), ZOOM(' +
    ZOOM_MIN +
    '~' +
    ZOOM_MAX +
    '), PALETTE_MAX ' +
    PALETTE_MAX +
    ', NAME_MAX ' +
    NAME_MAX +
    ', EXPORT_SCALES ' +
    EXPORT_SCALES.join('/') +
    ', FPS(1~' +
    FPS_MAX +
    '), ONION(≤' +
    ONION_MAX +
    '), TRASH_RETENTION_DAYS ' +
    TRASH_DAYS,
);
