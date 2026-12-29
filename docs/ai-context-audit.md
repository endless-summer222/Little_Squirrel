# AI 上下文审计（2026-12-27）

范围：仓库内所有 Markdown 文档与 AI 规则文件（`AGENTS.md`、`CLAUDE.md`、Skills、Cursor/Copilot 规则等），排除 `node_modules`、`dist`、`android/*/build`、`apk/` 与本文件。

token 为粗估：CJK 字符 ≈ 1 token/字，其余字符 ≈ 4 字符/token，只用于横向比较。数字来自 `node scripts/audit-ai-context.mjs`。

## 结论

- 仓库里**没有** `AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`.cursorrules`、`.cursor/rules`、Copilot 指令或 `.mcp.json`。
- 全部 Markdown 合计约 **10,403 tokens**；其中 `项目文档.md` 约 **1,986 tokens**。
- 文档断言检查：27 项关键事实全部一致，14 条过时断言黑名单命中 0（脚本汇总为 `stale claims: 0/27`；黑名单一旦命中会同时计入分子与分母）。
- 版本号在 `package.json`、`android/app/build.gradle`、`src/core/version.ts`、两份 README、`项目文档.md` 与 `docs/release-0.12.md` 之间的一致性由 `tests/repo-facts.test.mjs` 强制，不一致会让 `npm run check` 失败。

## 1. 盘点

| 文件 | 字节 | 行 | 估算 tokens | 定位 |
|---|---:|---:|---:|---|
| `README.md` | 7,365 | 106 | 2,030 | 用户与开发说明 |
| `README.en.md` | 7,334 | 108 | 1,818 | 英文用户与开发说明 |
| `项目文档.md` | 7,020 | 120 | 1,986 | 产品范围、技术栈、硬限制、已知限制 |
| `docs/release-0.12.md` | 9,548 | 138 | 2,824 | 当前版本发布说明与发版步骤 |
| `docs/release-0.11.md` | 4,248 | 87 | 1,284 | 历史发布说明 |
| `THIRD_PARTY_NOTICES.md` | 1,748 | 37 | 461 | 法律声明 |
| **合计** |  |  | **10,403** |  |

## 2. 这次改了什么

2026-12-20 的审计发现旧 `项目文档.md`（93,108 字节 / 25,179 tokens）是历史计划稿：14 条事实断言全部与代码或产物不符，例如写着 React 18 + Tailwind、Capacitor 7、Vitest / Playwright / pixelmatch、iro.js / magic-wand-js / fflate、`.uvproj` 是 ZIP、画布 32×32 起、导出到 `Documents/PixelUV/`、iOS 同步，而仓库里都不是这样；它还把帧动画列为"明确不做"，与 0.12 的代码相反。

据此做了三件事：

- `项目文档.md` 重写为简短的现状文档：产品范围与非目标、实际技术栈、目录、硬限制、数据模型要点、已核实的已知限制、构建与发版步骤、文档维护约定。25,179 → 1,501 tokens；本轮补入回收站、图层保护、画布裁剪、底部导航两页与打开/关闭转场后为 1,986 tokens。
- `scripts/audit-ai-context.mjs` 从"逐条复核旧文档的 14 条假信息"改成通用漂移检测：过时断言黑名单 + 从代码读常量再核对文档的关键事实。
- 版本号统一走 `src/core/version.ts`，设置页不再写死；新增 `tests/repo-facts.test.mjs` 用例校验代码、界面与文档三处一致。

## 3. 审计脚本现在检查什么

- **过时断言黑名单**（14 条）：Tailwind、React 18、Capacitor 7、Vitest / Playwright / pixelmatch、iro.js / magic-wand-js / fflate、`.uvproj` = ZIP、`Documents/PixelUV/`、画布 32×32 ~ 1024×1024、`PixelUV-debug.apk`、iOS 同步、撤销预算 96MB、撤销 RLE、油漆桶扫描线、"草案 / 待评审"。
- **关键事实**（27 项）：源码版本与 versionCode；画布、笔刷、缩放、色板、名称、导出倍率、帧率、洋葱皮帧数与透明度、参考底图上限、撤销预算、回收站保留天数、裁剪锚点数量；导出目录；工程文件格式；React / Vite / zustand / Capacitor / TypeScript 版本；目录结构与不存在的目录；测试框架；目标平台；README 徽章；发布说明。
- **机械检查**：重复规格编号、重复小节号。

## 4. 已转换为可执行约束的事实

| 事实 | 落在哪里 | 验证方式 |
|---|---|---|
| 版本号在代码、界面、文档间一致 | `package.json`、`android/app/build.gradle`、`src/core/version.ts`、README、`项目文档.md`、`docs/release-<版本>.md` | `tests/repo-facts.test.mjs` |
| 发布包与 SHA-256 存在且匹配 | `apk/LittleSquirrel-<版本>.apk`、`.sha256` | `tests/repo-facts.test.mjs`（0.12 已打包并通过校验） |
| 画布 1~1024、笔刷 1~50、缩放 0.1~64、色板 64、名称 65、导出 1×/4×、帧率 1~60、洋葱皮 ≤3 | `src/core/limits.ts` 与 clamp 函数 | `tests/core.test.mjs` 的 `limits` 用例 |
| 16 种混合模式及其枚举 | `src/core/types.ts`、`BLEND_TO_GCO` | `tests/core.test.mjs` 的 `blend modes` 用例 |
| 选区掩码、布尔运算、形态学、羽化、魔棒容差 | `src/core/selection.ts` | `tests/core.test.mjs` 的 `selection` / `magic wand` 用例 |
| 多帧迁移、深拷贝、精灵表切分与打包、`.uvproj` 多帧往返 | `src/core/frames.ts`、`spritesheet.ts`、`projectFile.ts` | `tests/core.test.mjs` 的 `frames` / `spritesheet` / `projectFile` 用例 |
| 回收站 7 天到期、剩余天数与文件夹连同内容 | `src/core/trash.ts`、`src/core/limits.ts` 的 `TRASH_RETENTION_DAYS` | `tests/core.test.mjs` 的 `trash` 用例；`audit:context` 的 F26 |
| 裁剪框拖动/缩放/锚点与缓冲拷贝 | `src/core/crop.ts` | `tests/core.test.mjs` 的 `crop` 用例；`audit:context` 的 F27 |
| 不可见/锁定图层拒绝绘制与像素写入 | `src/core/layers.ts` 的 `strokeBlock` / `pixelEditBlock` | `tests/core.test.mjs` 的 `layers` 用例 |
| 纯像素算法核心不触碰 DOM | `pixels.ts`、`selection.ts`、`limits.ts`、`transform.ts`、`perfectPixel.ts`、`frames.ts`、`spritesheet.ts`、`trash.ts`、`crop.ts` | `tests/repo-facts.test.mjs` 的"源码边界"用例 |
| 依赖可加载、运行时许可证在 allowlist、声明引用有效 | `scripts/check-deps.mjs` | `npm run check:deps` |
| 文档断言与代码是否一致 | `scripts/audit-ai-context.mjs` | `npm run audit:context` |
| 统一验证入口 | `package.json` 的 `check` | `npm run check` |

## 5. 局限

- `audit:context` 只报告，不改退出码：文档漂移不会让 `npm run check` 变红，只有版本号与发布包不一致会。
- 黑名单是人工维护的：出现新的过时说法时要手动补一条。
- 关键事实靠文档里的固定写法匹配（例如 `1~1024`、`64 色`），改文档措辞需要同步改脚本。
- 打开/关闭转场与底部导航两页是界面行为，只做了浏览器实测，没有自动化用例。
- token 是文本量粗估，不是模型评测分数。
