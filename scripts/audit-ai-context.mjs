import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const exists = (rel) => existsSync(join(root, rel));
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'apk', '.idea', '.gradle', '.pnpm-store']);
const OWN_REPORT = 'docs/ai-context-audit.md';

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
      lower.includes('/skills/') && base === 'skill.md' ||
      lower.endsWith('.github/copilot-instructions.md') ||
      lower.includes('/.github/instructions/')
    );
  });

const docs = allFiles
  .map(relOf)
  .filter((rel) => rel.endsWith('.md') && rel !== OWN_REPORT)
  .sort();

const pkg = JSON.parse(read('package.json'));
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const hasDep = (name) => Object.hasOwn(deps, name);
const depVersion = (name) => deps[name] ?? '';

const roleOf = (rel) => {
  if (rel === '项目文档.md') return '架构/需求/计划（AI 常读）';
  if (rel.startsWith('README')) return '用户与开发说明';
  if (rel.startsWith('docs/release-')) return '历史发布说明';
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
console.log(`TOTAL tokens≈${totalTokens}`);

console.log('\n== 3. 项目文档.md 分节成本与结论 ==');
const doc = read('项目文档.md');
const lines = doc.split(/\r?\n/);
const sections = [];
let current = { num: '卷首', title: '卷首 / 版本与变更记录', body: [] };
for (const line of lines) {
  const m = /^##\s+(\d+)\.\s+(.*)$/.exec(line);
  if (m) {
    sections.push(current);
    current = { num: m[1], title: m[2], body: [] };
  } else current.body.push(line);
}
sections.push(current);
const verdicts = {
  卷首: ['历史', '版本表 + 50 余条变更记录；当前约束已在 package.json / Android 配置 / APK 校验测试中'],
  1: ['少量保留', '产品定位与“非目标”有唯一价值；尺寸等具体事实已过期'],
  2: ['淘汰', '选型调研已过期：iro.js / magic-wand-js / fflate / Capacitor 7 均与现状不符'],
  3: ['淘汰（以代码为准）', '实现细节大量过时；保留的纯算法不变量已进入 tests/core.test.mjs'],
  4: ['少量保留', '硬限制已进入 src/core/limits.ts + 测试；其余验收表混有未实现/已变更条目'],
  5: ['淘汰（以 CSS 为准）', '界面规格应读 src/styles/app.css 与屏幕组件；文字稿多处与当前 UI 不同'],
  6: ['淘汰（以类型为准）', '接口稿与 src/core/types.ts 不一致，且存在未实现的 DocState / HistoryApi 等'],
  7: ['淘汰', '工程目录图与仓库现状不符（render/store/ui/platform/ios/tests 子目录均不存在）'],
  8: ['淘汰', '排期与分发策略是历史/流程信息，不是执行约束'],
  9: ['淘汰', '计划的 Vitest/Playwright/pixelmatch 未安装；已由 node:test 测试与 npm scripts 替代'],
  10: ['淘汰', '风险叙事重复且基于旧架构（tile、blend.ts 等）'],
  11: ['基本淘汰', '术语/链接/构建笔记；版本与路径事实由脚本和测试校验'],
};
for (const s of sections) {
  const body = s.body.join('\n');
  const [status, reason] = verdicts[s.num] ?? ['未分类', ''];
  console.log(`§${s.num} ${s.title}`.padEnd(42), String(estimateTokens(body)).padStart(6), status.padEnd(14), reason);
}

console.log('\n== 4. 机械一致性检查 ==');
const specIds = [...doc.matchAll(/^\|\s*([A-Z]{2,4}-\d+)\s*\|/gm)].map((m) => m[1]);
const duplicateSpecIds = [...new Set(specIds.filter((id, i) => specIds.indexOf(id) !== i))];
const duplicate81 = (doc.match(/^###\s*8\.1\s/gm) ?? []).length;
console.log(`重复规格编号: ${duplicateSpecIds.join(', ') || '无'}`);
console.log(`重复小节号 8.1: ${duplicate81} 次`);

console.log('\n== 5. 文档断言 vs 代码/产物事实 ==');
const settingsSrc = read('src/core/settings.ts');
const projectFileSrc = read('src/core/projectFile.ts');
const exportSrc = read('src/core/export.ts');
const limitsSrc = read('src/core/limits.ts');
const canvasStageSrc = read('src/components/CanvasStage.tsx');
const coreFiles = allFiles.filter((f) => relOf(f).startsWith('src/core/') && f.endsWith('.ts'));
const coreDomFiles = coreFiles
  .filter((f) => /\b(document|window|HTMLCanvasElement)\b/.test(readFileSync(f, 'utf8')))
  .map((f) => relOf(f).split('/').pop());
const settingsUndoMB = /undoMB:\s*(\d+)/.exec(settingsSrc)?.[1];
const settingsGridDefault = /gridDefault:\s*(true|false)/.exec(settingsSrc)?.[1];
const canvasMin = /export const CANVAS = \{[^}]*min:\s*(\d+)/s.exec(limitsSrc)?.[1];
const canvasMax = /export const CANVAS = \{[^}]*max:\s*(\d+)/s.exec(limitsSrc)?.[1];

const claims = [];
const claim = (id, section, text, stale, reality) => claims.push({ id, section, text, stale, reality });

claim(
  'D01',
  '卷首',
  `文档自称“版本：v${/版本：v([\d.]+)/.exec(doc)?.[1]} 草案 / 待评审”`,
  new RegExp(`版本：v${pkg.version}`).test(doc) === false,
  `package.json version = ${pkg.version}；该文档是历史计划稿，不是当前状态`,
);
claim(
  'D02',
  '2.3 / 3.2',
  '采用 iro.js、magic-wand-js、fflate',
  ['iro.js', 'magic-wand-js', 'fflate'].some((n) => doc.includes(n)) && !['@jaames/iro', 'magic-wand-js', 'fflate'].some(hasDep),
  `package.json dependencies: ${Object.keys(pkg.dependencies ?? {}).join(', ')}`,
);
claim(
  'D03',
  '3.2',
  'UI = React 18 + Tailwind CSS',
  doc.includes('React 18 + Tailwind CSS') && (!depVersion('react').includes('18') || !hasDep('tailwindcss')),
  `react ${depVersion('react')}；tailwindcss ${hasDep('tailwindcss') ? '存在' : '不存在'}`,
);
claim(
  'D04',
  '3.2',
  '壳 = Capacitor 7；测试 = Vitest + Playwright + pixelmatch',
  doc.includes('Capacitor 7') && !depVersion('@capacitor/core').includes('7') && !['vitest', 'playwright', 'pixelmatch'].some(hasDep),
  `@capacitor/core ${depVersion('@capacitor/core')}；测试框架均为 node:test（package.json 无 vitest/playwright/pixelmatch）`,
);
claim(
  'D05',
  '3.3',
  'core 不 import React、不碰 DOM',
  coreDomFiles.length > 0,
  `src/core 中直接使用 document/window 的文件: ${coreDomFiles.join(', ')}；纯算法模块边界测试仅覆盖 pixels/selection/limits/transform/perfectPixel`,
);
claim(
  'D06',
  '3.9.1',
  '.uvproj = ZIP（project.json + layers/*.png，fflate）',
  /\.uvproj.*ZIP/.test(doc) && !projectFileSrc.includes('fflate') && projectFileSrc.includes('JSON + base64'),
  'src/core/projectFile.ts 写 JSON（format:"pixeluv"）+ base64 像素；tests/core.test.mjs 断言文件头不是 PK',
);
claim(
  'D07',
  '3.6.3 / 4.9',
  '历史预算默认 96MB（低端 48MB）、网格默认开',
  doc.includes('默认 96MB') && settingsUndoMB !== '96' && settingsGridDefault === 'false',
  `settings.ts 默认 undoMB=${settingsUndoMB}、gridDefault=${settingsGridDefault}；文档 3.6.1 自己又写 64MB`,
);
claim(
  'D08',
  '4.2 / 1.1',
  '画布/导入范围 32×32 ~ 1024×1024',
  doc.includes('32×32 ~ 1024×1024') && canvasMin !== '32',
  `src/core/limits.ts 的 CANVAS.min=${canvasMin}, max=${canvasMax}；README 与当前 NewProjectSheet 均为 1~1024`,
);
claim(
  'D09',
  '4.8 IO-01',
  'Android 导出目录 Documents/PixelUV/',
  doc.includes('Documents/PixelUV/') && exportSrc.includes('LittleSquirrel/'),
  'src/core/export.ts 与 projectFile.ts 写入 Documents/LittleSquirrel/',
);
claim(
  'D10',
  '3.7.3',
  '油漆桶使用扫描线 span fill、可选 4/8 邻域与 0~2px 扩展',
  doc.includes('扫描线填充') && !/span\s*fill|8\s*邻域/i.test(canvasStageSrc),
  'CanvasStage.floodFill 直接调用 magicWand 的 4 邻域 BFS；没有扩展像素参数',
);
claim(
  'D11',
  '7 / 9',
  '工程结构含 src/{render,store,ui,platform}、tests/{unit,golden,e2e}、ios/',
  ['render/', 'store/', 'ui/', 'platform/', 'tests/', 'ios/'].some((name) => doc.includes(`├─ ${name}`)) &&
    ['src/render', 'src/store', 'src/ui', 'src/platform', 'tests/unit', 'tests/golden', 'tests/e2e', 'ios'].some((p) => !exists(p)),
  `实际存在: ${['src/render', 'src/store', 'src/ui', 'src/platform', 'tests/unit', 'ios'].filter(exists).join(', ') || '均不存在'}；测试在 tests/core.test.mjs、tests/repo-facts.test.mjs`,
);
claim(
  'D12',
  '11.6',
  '调试产物 apk/PixelUV-debug.apk（约 4.2MB）',
  doc.includes('apk/PixelUV-debug.apk') && !exists('apk/PixelUV-debug.apk'),
  `仓库 apk/ 实际为 ${readdirSync(join(root, 'apk')).join(', ')}；tests/repo-facts.test.mjs 校验当前版本包与 SHA-256`,
);
claim(
  'D13',
  '卷首',
  '目标平台：Android 优先，iOS 同步',
  /iOS\s*同步/.test(doc.slice(0, 500)) && !exists('ios'),
  '仓库只有 android/ 与 capacitor.config.ts，没有 ios/ 工程',
);
claim(
  'D14',
  '3.10 / 8.1',
  '文档维护约定要求同步更新 README / release notes / 本文件且以代码为准',
  doc.includes('提交时必须同步更新') && /v0\.56/.test(doc) && pkg.version === '0.11.0',
  '本文件自身停留在 v0.56 草案且含至少 14 条与代码/产物不符的断言；约定未被执行',
);

const staleClaims = claims.filter((c) => c.stale);
for (const c of claims) {
  console.log(`${c.stale ? 'STALE' : 'OK   '} ${c.id} §${c.section} ${c.text}`);
  if (c.stale) console.log(`      reality: ${c.reality}`);
}
console.log(`stale claims: ${staleClaims.length}/${claims.length}`);

const testFiles = allFiles.map(relOf).filter((rel) => /^tests\/.*\.test\.mjs$/.test(rel));
const testCount = testFiles.reduce(
  (n, rel) => n + (read(rel).match(/^test\(/gm) ?? []).length,
  0,
);
console.log('\n== 6. 已转换为可执行检查的事实 ==');
console.log(`测试文件: ${testFiles.join(', ')}；用例总数: ${testCount}`);
console.log(`npm scripts: ${Object.keys(pkg.scripts ?? {}).join(', ')}`);
console.log(`limits.ts 常量: CANVAS(${canvasMin}~${canvasMax}), BRUSH, ZOOM, PALETTE_MAX, NAME_MAX, EXPORT_SCALES`);
