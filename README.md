# Little Squirrel（小松鼠）

[![License: MIT](https://img.shields.io/badge/License-MIT-9DFFEB.svg)](LICENSE)
![Language](https://img.shields.io/github/languages/top/endless-summer222/PixelUV)
![Platform](https://img.shields.io/badge/Platform-Android-3DDC84)
![Version](https://img.shields.io/badge/Version-0.12-9DFFEB)

**中文** | [English](README.en.md)

<img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="96" align="right" alt="Little Squirrel icon" />

手机端像素绘制工具。在手机上画 1×1 ~ 1024×1024 的像素画/贴图：多图层与混合模式、选区、调色环、油漆桶、明度/饱和度笔刷、参考底图、网格，导出 PNG 或 `.uvproj` 工程。0.12 起支持多帧动画：帧面板、洋葱皮、按帧率播放，以及序列帧与精灵表的导入导出。

**当前版本：`0.12`（versionCode 12，Android）** —— 安装包已打包（`apk/LittleSquirrel-0.12.apk`），尚未发布到 GitHub Releases。

## 发行版本

| 版本 | 日期 | 类型 | versionCode | 产物 | 说明 |
|---|---|---|---|---|---|
| **0.12** | 2026-12-27 | 已打包（未发布） | 12 | `apk/LittleSquirrel-0.12.apk` | 多帧动画、洋葱皮、播放、序列帧/精灵表导入导出、回收站（7 天自动清理）、不可见图层禁画提示、画布裁剪（可拖裁剪框） |
| **0.11** | 2026-12-04 | 正式版（已签名） | 11 | `apk/LittleSquirrel-0.11.apk` | 图层蒙版/剪贴蒙版、自动网格校正、创建副本、羽化/多边形/组嵌套、整卡拖动 |
| 0.10 | 2026-11-27 | 内部构建（未发布） | 10 | 已归档 | 首个 0.10 候选 |
| 0.10_preview | 2026-11-26 | 预览 | 10 | 未发布 | 首个对外预览 |
| 0.9 | 2026-11-26 | 内部构建 | — | 未发布 | 选区、手势、导出路径、网格外观 |
| 0.8 | 2026-11-26 | 内部构建 | — | 未发布 | 多图层文档与合成、图层文件夹、参考底图 |
| 0.7 | 2026-11-26 | 内部构建 | — | 未发布 | 深色 UI、自定义画布、色板、图层拖动 |

> 最新已发布安装包仍是 **0.11**（`apk/LittleSquirrel-0.11.apk`）；0.12 已本地打包为 `apk/LittleSquirrel-0.12.apk`，包名 `com.icanfly.pixeluv`，release 签名，发布后替换 0.11（步骤见 `docs/release-0.12.md`）。


第三方许可：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

发布说明与发版检查：[docs/release-0.12.md](docs/release-0.12.md)（历史版本：[docs/release-0.11.md](docs/release-0.11.md)）

## 功能

| 模块 | 能力 |
|---|---|
| 画布 | 1×1 ~ 1024×1024，可非正方形；视口渲染，缩放 0.1×~64× 只绘制可见区域；编辑器内可改画布/图像尺寸，画布支持 3×3 锚点；「裁剪 / 调整画布」可在画布上拖裁剪框（8 个手柄、固定宽高比例、9 个锚点），框外内容裁掉，宽高大于原画布时按锚点扩边 |
| 绘制 | 铅笔/橡皮 1~50px、油漆桶（阈值 + 连续/全局 + 当前层/全部图层）、取色器（1×1/3×3 + 长按放大镜）、明度/饱和度笔刷、像素完美 |
| 图层 | 多图层、16 种混合模式、不透明度、显隐、锁定、透明锁、图层蒙版、剪贴蒙版、背景颜色、卡片式图层操作菜单、顶部新建文件夹/锁定/新建图层、缩略图、拖拽排序、文件夹分组（支持嵌套）、向下合并、重命名/清空；不可见或锁定的图层拒绝绘制与像素写入，不可见时弹出「不能在不可见图层绘画」 |
| 帧动画 | 多帧时间轴（新增/复制/删除/前移后移，底部帧缩略图）、按帧率播放（1~60 fps）、洋葱皮（前后各最多 3 帧，透明度与前/后帧颜色可调）、导入序列帧（多选图片）、导入精灵图（按行列切分，可跳过空白格）、导出序列帧（每帧一张 PNG）、导出精灵表（可设每行帧数） |
| 选区 | 矩形/椭圆/套索/魔棒、布尔运算、扩展收缩、蚂蚁线；移动/翻转/填充/清空/复制剪切粘贴、选区 HSL、剪切浮动链 |
| 颜色 | 色相环 + SV 方块、HSV / RGBA / HEX、色板自动记录（上限 64）、管理与清空 |
| 参考底图 | 导入任意参考图作为独立底图：可在画布下方/上方切换，未固定时可拖动、拖四角等比缩放或用滑杆缩放，「固定参考图」后专心绘制；显隐与透明度可调，不参与画布像素与导出 |
| 网格 | 分隔线颜色可换；网络视图常亮青色、可设 1×1 ~ 32×32 网格尺寸 |
| 手势 | 双指缩放/平移、双指轻点撤销、三指轻点重做、长按取色、双击 100%/适应、长按第 8 槽切抓手 |
| 图库 | 拖动排序（跟手浮层 + 落点高亮）、拖入文件夹/移出文件夹、卡片右下角 ⋮ 菜单（创建副本/导出/重命名/删除）、导入图片自动网格校正（带预览与网格尺寸调整）、回收站（底部「其他」页进入：恢复 / 永久删除 / 清空，删除的工程保留 7 天后自动清理）；底部导航分「创作 / 其他」两页，点按钮切换，中间「+」常驻；打开/关闭工程用共享元素转场：卡片四周先退场，贴图放大落到画布位置，编辑器界面再显现，关闭时反向 |
| 工程 | IndexedDB 即时落库 + 编辑中 1.2s 防抖自动保存；`.uvproj` 导入导出（JSON + base64 像素），多帧工程保留全部帧、当前帧、帧率与洋葱皮设置；创建副本深拷贝全部帧 |
| 导出 | 编辑页顶栏或图库长按，1× / 4× 最近邻；单张 PNG、序列帧、精灵表三种；Android 写 `Documents/LittleSquirrel/` 并调起分享 |
| 外观 | 深色 UI + 青色强调（`#9DFFEB`）、像素图标、自适应启动图标、深色启动页 |
| 语言 | 中文 / English，设置内切换后重载生效 |

## 截图

![贴图库](docs/preview-library.png)
![编辑页](docs/preview-editor.png)
![选区](docs/preview-selection.png)
![图层](docs/preview-layers.png)

## 安装 APK

`apk/LittleSquirrel-0.12.apk`（当前版本）传到手机安装，或连接设备：

```powershell
& "C:\development\android-sdk\platform-tools\adb.exe" install -r apk\LittleSquirrel-0.12.apk
```

包名 `com.icanfly.pixeluv`，中文系统桌面显示「小松鼠」，其他语言显示「Little Squirrel」。

## 本地开发

```powershell
pnpm install
pnpm run dev        # http://127.0.0.1:5173
pnpm run build
pnpm run check      # 类型检查 + 单元测试 + 依赖许可 + AI 上下文审计
```

Android 打包（需 JDK 21 + Android SDK）：

```powershell
$env:JAVA_HOME = "C:\development\jdk21"
$env:ANDROID_HOME = "C:\development\android-sdk"
node node_modules/@capacitor/cli/bin/capacitor sync android
cd android
C:\development\gradle-8.13\bin\gradle.bat :app:assembleDebug -I init-mirrors.gradle
```

产物：`android/app/build/outputs/apk/debug/app-debug.apk`；release 用 `:app:assembleRelease`，签名配置在 `android/keystore.properties`。

## 目录

```
src/
├─ core/        # 像素、图层、选区、帧、精灵表、导出、工程文件、IndexedDB、i18n
├─ components/  # CanvasStage、色环、图标
├─ screens/     # 图库、编辑、设置、抽屉面板
├─ state/       # zustand store
└─ styles/      # 深色 token 与组件样式
android/        # Capacitor 工程、图标与启动页
apk/            # 打包产物
docs/           # 预览图、发布说明、AI 上下文审计
项目文档.md      # 产品范围、技术栈、硬限制与已知限制（简短版）
```
