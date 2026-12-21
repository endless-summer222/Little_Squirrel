# AI 上下文审计（2026-12-20）

范围：仓库内所有 Markdown 文档与 AI 规则文件（`AGENTS.md`、`CLAUDE.md`、Skills、Cursor/Copilot 规则等），排除 `node_modules`、`dist`、`android/*/build`。

token 为粗估：CJK 字符 ≈ 1 token/字，其余字符 ≈ 4 字符/token，只用于横向比较。

## 结论

- 仓库里**没有** `AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`.cursorrules`、`.cursor/rules`、Copilot 指令或 `.mcp.json`。
- 唯一的大块 AI 常读文字是 `项目文档.md`：约 **25,179 tokens**；全部 Markdown 合计约 **29,691 tokens**。
- 对该文件做的 14 条事实断言核对中，**14/14 与当前代码/产物不符**；另有重复规格编号 `CAN-08`、重复小节 `8.1` 两次。它实际是历史计划稿，不是当前规格。
- 代码里的硬限制与可验证事实已尽量转成常量、运行时校验、测试和脚本；**唯一值得保留为上下文的是约 87 tokens 的产品范围/非目标**。其余文字应退出 AI 上下文，以代码、类型、测试与 `npm run check` 为准。

## 1. 盘点

| 文件 | 字节 | 行 | 估算 tokens | 定位 | 建议 |
|---|---:|---:|---:|---|---|
| `项目文档.md` | 93,108 | 1,538 | 25,179 | 架构 / 需求 / 计划稿 | 退出 AI 上下文；仅保留 §1 中的产品范围摘要 |
| `README.md` | 5,411 | 104 | 1,480 | 用户与开发说明 | 给人看；事实由代码与测试兜底 |
| `README.en.md` | 5,195 | 106 | 1,287 | 英文用户与开发说明 | 给人看；与中文版维护同步 |
| `docs/release-0.11.md` | 4,248 | 87 | 1,284 | 历史发布说明 | 归档信息，不进 AI 上下文 |
| `THIRD_PARTY_NOTICES.md` | 1,748 | 37 | 461 | 法律声明 | 分发必需产物；不是 AI 指令，引用路径由 `check:deps` 校验 |
| **合计** |  |  | **29,691** |  |  |

## 2. 已转换为可执行约束

| 原文字里的规则 | 落到哪里 | 验证方式 |
|---|---|---|
| 画布 1~1024、笔刷 1~50、缩放 0.1~64、色板/名称上限、导出倍率 | `src/core/limits.ts` 的 `CANVAS / BRUSH / ZOOM / PALETTE_MAX / NAME_MAX / EXPORT_SCALES` 与 clamp 函数；`EditorScreen`、`CanvasStage`、`Sheets`、`useApp`、`LibraryScreen` 改用这些常量 | `tests/core.test.mjs` 的 `limits` 用例 |
| 16 种混合模式及其枚举 | `src/core/types.ts` 的 `BLEND_MODES` 派生 `BlendMode`；`BLEND_TO_GCO: Record<BlendMode, …>` 在编译期保证完备 | `tests/core.test.mjs` 的 `blend modes` 用例 |
| 图层直通 RGBA、旧单缓冲工程迁移、图层 0 为最底层 | `src/core/layers.ts`、`src/core/types.ts` | `tests/core.test.mjs` 的 `layers` 用例 |
| 画笔/方块笔刷、Bresenham、越界裁切、X/Y 平铺环绕 | `src/core/pixels.ts`（`WrapOpts` + `strokeLine`）与 `CanvasStage.tsx` | `tests/core.test.mjs` 的 `pixels`、`magic wand` 用例 |
| 选区掩码（0/1）、布尔运算、膨胀/腐蚀、羽化、魔棒容差与连续/全局 | `src/core/selection.ts` | `tests/core.test.mjs` 的 `selection`、`magic wand` 用例 |
| 四角变换吸附整像素、恒等变换不产生偏移、整数倍缩放 | `src/core/transform.ts` | `tests/core.test.mjs` 的 `transform` 用例 |
| 设置默认值：手势撤销/重做开、100 步、64MB、网格默认关、FPS 关 | `src/core/settings.ts` | `tests/core.test.mjs` 的 `settings` 用例 |
| `.uvproj` 是 JSON + base64（不是 ZIP）；导入校验尺寸、混合模式、不透明度、像素/蒙版长度 | `src/core/projectFile.ts` 的 `serializeProject`、`parseProject` 与逐层校验 | `tests/core.test.mjs` 的 `projectFile` 用例（含坏数据拒绝） |
| 版本号、versionCode、包名、APK 与 SHA-256 一致 | `package.json`、`android/app/build.gradle`、`capacitor.config.ts`、`apk/` | `tests/repo-facts.test.mjs` 前两个用例 |
| 第三方声明引用的源码存在、项目 LICENSE 为 MIT | `LICENSE`、`THIRD_PARTY_NOTICES.md`、`src/core/perfectPixel.ts` | `tests/repo-facts.test.mjs` 的 `法律声明` 用例 |
| 纯像素算法核心不触碰 DOM | `pixels.ts / selection.ts / limits.ts / transform.ts / perfectPixel.ts` | `tests/repo-facts.test.mjs` 的 `源码边界` 用例（只覆盖这 5 个纯算法模块，不把 `src/core` 全目录算进去） |
| 依赖可加载、运行时许可证在 allowlist、声明引用有效 | `scripts/check-deps.mjs`（已去掉对已移除的 fflate 等旧依赖的冒烟） | `npm run check:deps` |
| 文档断言与代码/产物是否一致 | `scripts/audit-ai-context.mjs` | `npm run audit:context`（输出盘点、分节成本、陈旧断言） |
| 统一验证入口 | `package.json` 的 `test` / `check:deps` / `audit:context` / `check` | `npm run check` |

当前可执行验证共 **22 个 node:test 用例**（`tests/core.test.mjs` 18 个 + `tests/repo-facts.test.mjs` 4 个），`tsc --noEmit`、`vite build`、`check:deps` 均通过。

## 3. 实证：文档断言 vs 代码/产物

`node scripts/audit-ai-context.mjs` 逐条计算并输出：

| # | 位置 | 文档断言 | 当前事实（可复核） |
|---|---|---|---|
| D01 | 卷首 | 版本 v0.56 草案 / 待评审 | `package.json` 为 0.11.0；文档是历史计划稿 |
| D02 | §2.3 / §3.2 | 采用 iro.js、magic-wand-js、fflate | 三者都不在 `package.json` 依赖里；色轮/魔棒/工程文件均为自研 TS |
| D03 | §3.2 | UI = React 18 + Tailwind CSS | react ^19.3.1；无 tailwindcss |
| D04 | §3.2 | Capacitor 7；Vitest + Playwright + pixelmatch | @capacitor/core ^8.6.2；测试为 node:test，三者在依赖里均不存在 |
| D05 | §3.3 | core 不碰 DOM | `src/core` 中 `export.ts`、`i18n.ts`、`layers.ts`、`projectFile.ts` 直接使用 document/window |
| D06 | §3.9.1 | .uvproj = ZIP（project.json + layers/*.png，fflate） | `projectFile.ts` 写 JSON `format:"pixeluv"` + base64；测试断言文件头不是 PK |
| D07 | §3.6.3 / §4.9 | 历史预算默认 96MB（低端 48MB）；网格默认开 | `settings.ts`：undoMB=64、gridDefault=false（文档 3.6.1 自己又写 64MB） |
| D08 | §4.2 / §1.1 | 画布/导入范围 32×32~1024×1024 | `limits.ts`：CANVAS.min=1、max=1024；UI 与 README 也是 1~1024 |
| D09 | §4.8 IO-01 | Android 导出到 Documents/PixelUV/ | `export.ts` / `projectFile.ts` 写 Documents/LittleSquirrel/ |
| D10 | §3.7.3 | 油漆桶扫描线 span fill、4/8 邻域、0~2px 扩展 | `CanvasStage.floodFill` 调 `magicWand` 的 4 邻域 BFS，无扩展参数 |
| D11 | §7 / §9 | 工程结构含 src/{render,store,ui,platform}、tests/{unit,golden,e2e}、ios/ | 这些目录均不存在；现有测试只在 `tests/core.test.mjs`、`tests/repo-facts.test.mjs` |
| D12 | §11.6 | 调试产物 apk/PixelUV-debug.apk（约 4.2MB） | `apk/` 里是 LittleSquirrel-0.11.apk 与 .sha256；前者不存在 |
| D13 | 卷首 | Android 优先，iOS 同步 | 仓库只有 android/ 与 capacitor.config.ts，无 ios/ |
| D14 | §3.10 / §8.1 | 文档维护约定要求同步更新且以代码为准 | 文档仍停在 v0.56，14 条事实断言全部与代码/产物不符 |

机械检查：重复规格编号 `CAN-08`（§4.2 出现两次）、`### 8.1` 出现两次。  
结论：这 14 条断言不是“可能过时”，而是可逐条复核的假信息；**把整篇 `项目文档.md` 注入上下文会让 AI 依据错误的版本、栈、格式、目录和限制工作**。

## 4. 分节价值（token 成本与结论）

| 节 | 估算 tokens | 结论 | 理由 |
|---|---:|---|---|
| 卷首：版本表与 50+ 条变更记录 | 3,313 | 历史 | 当前约束在 package.json / Android 配置 / 测试 |
| §1 项目概述 | 864 | 少量保留 | 仅产品定位与“非目标”有唯一价值；具体尺寸已过期 |
| §2 开源轮子调研 | 2,157 | 淘汰 | 选型结论全部与现状不符 |
| §3 技术方案 | 6,811 | 淘汰（以代码为准） | 大量过时实现细节；纯算法不变量已进测试 |
| §4 功能规格与验收标准 | 3,543 | 少量保留 | 硬限制已进 `limits.ts` + 测试；其余混有未实现/已变更条目 |
| §5 界面与交互 | 2,895 | 淘汰（以 CSS 为准） | 应读 `src/styles/app.css` 与组件 |
| §6 数据模型与核心接口 | 1,018 | 淘汰（以类型为准） | 与 `src/core/types.ts` 不一致，且含未实现的 DocState / HistoryApi |
| §7 工程结构 | 420 | 淘汰 | 目录图与仓库现状不符 |
| §8 里程碑与排期 | 782 | 淘汰 | 历史/流程信息，不是执行约束 |
| §9 测试计划 | 563 | 淘汰 | 计划工具未安装；已换成 node:test |
| §10 风险与对策 | 426 | 淘汰 | 基于旧架构的叙事 |
| §11 附录 | 2,309 | 基本淘汰 | 术语/链接/构建笔记；关键事实由脚本与测试校验 |

## 5. 最值得占上下文的文字（可选）

若要在 AI 上下文里保留产品意图，这段约 **87 tokens** 就够（其余全部从上下文移除）：

> Little Squirrel 是手机端像素绘图/贴图工具：单张贴图创建、分层绘制、选区编辑、PNG 导出、本地工程管理与自动保存。非目标：帧动画、3D 模型预览/UV 烘焙、PBR 打包、云同步/账号/协作、软笔刷/纹理笔刷、矢量/文字/滤镜库。

其余内容全部靠可执行物承载：

- 事实与限制：`src/core/limits.ts`、`src/core/types.ts`、`src/core/settings.ts`、`projectFile.ts` 等
- 行为：`npm run test`
- 工程/产物一致性：`tests/repo-facts.test.mjs`
- 依赖与许可：`npm run check:deps`
- 文档漂移检测：`npm run audit:context`
- 总入口：`npm run check`

这样全部 Markdown 文档的上下文从约 **29,691 tokens** 降到约 **87 tokens**（降幅约 99.7%；`项目文档.md` 从 25,179 tokens 降到约 87 tokens）。这个数字是文本替代量，不是模型评测分数。
