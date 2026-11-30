# Little Squirrel（小松鼠）

[![License: MIT](https://img.shields.io/badge/License-MIT-9DFFEB.svg)](LICENSE)
![Language](https://img.shields.io/github/languages/top/endless-summer222/PixelUV)
![Platform](https://img.shields.io/badge/Platform-Android-3DDC84)
![Version](https://img.shields.io/badge/Version-0.11--preview-9DFFEB)

**中文** | [English](README.en.md)

<img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="96" align="right" alt="Little Squirrel icon" />

手机端像素绘制工具。在手机上画 1×1 ~ 1024×1024 的像素画/贴图：多图层与混合模式、选区、调色环、油漆桶、明度/饱和度笔刷、参考底图、网格，导出 PNG 或 `.uvproj` 工程。

**发行版本：`0.11-preview`（versionCode 11，Android）**

## 发行版本

| 版本 | 日期 | 类型 | versionCode | 产物 | 说明 |
|---|---|---|---|---|---|
| **0.11-preview** | 2026-11-29 | 预览版（已签名） | 11 | `apk/LittleSquirrel-0.11-preview.apk` | 图层蒙版/剪贴蒙版、自动网格校正、创建副本、羽化/多边形/组嵌套、整卡拖动 |
| 0.10 | 2026-11-27 | 内部构建（未发布） | 10 | 已归档 | 首个 0.10 候选 |
| 0.10_preview | 2026-11-26 | 预览 | 10 | 未发布 | 首个对外预览 |
| 0.9 | 2026-11-26 | 内部构建 | — | 未发布 | 选区、手势、导出路径、网格外观 |
| 0.8 | 2026-11-26 | 内部构建 | — | 未发布 | 多图层文档与合成、图层文件夹、参考底图 |
| 0.7 | 2026-11-26 | 内部构建 | — | 未发布 | 深色 UI、自定义画布、色板、图层拖动 |

> 当前发行版：**0.11-preview**。安装包固定放在 `apk/LittleSquirrel-0.11-preview.apk`，包名 `com.icanfly.pixeluv`，release 签名。


第三方许可：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

发布说明与发版检查：[docs/release-0.11.md](docs/release-0.11.md)

## 功能

| 模块 | 能力 |
|---|---|
| 画布 | 1×1 ~ 1024×1024，可非正方形；视口渲染，缩放 0.1×~64× 只绘制可见区域；编辑器内可改画布/图像尺寸，画布支持 3×3 锚点 |
| 绘制 | 铅笔/橡皮 1~50px、油漆桶（阈值 + 连续/全局 + 当前层/全部图层）、取色器（1×1/3×3 + 长按放大镜）、明度/饱和度笔刷、像素完美 |
| 图层 | 多图层、16 种混合模式、不透明度、显隐、锁定、透明锁、图层蒙版、剪贴蒙版、背景颜色、卡片式图层操作菜单、顶部新建文件夹/锁定/新建图层、缩略图、拖拽排序、文件夹分组（支持嵌套）、向下合并、重命名/清空 |
| 选区 | 矩形/椭圆/套索/魔棒、布尔运算、扩展收缩、蚂蚁线；移动/翻转/填充/清空/复制剪切粘贴、选区 HSL、剪切浮动链 |
| 颜色 | 色相环 + SV 方块、HSV / RGBA / HEX、色板自动记录（上限 64）、管理与清空 |
| 参考底图 | 导入任意参考图，显隐与透明度可调，不参与导出 |
| 网格 | 分隔线颜色可换；网络视图常亮青色、可设 1×1 ~ 32×32 网格尺寸 |
| 手势 | 双指缩放/平移、双指轻点撤销、三指轻点重做、长按取色、双击 100%/适应、长按第 8 槽切抓手 |
| 图库 | 拖动排序（跟手浮层 + 落点高亮）、拖入文件夹/移出文件夹、卡片右下角 ⋮ 菜单（创建副本/导出/重命名/删除）、导入图片自动网格校正（带预览与网格尺寸调整） |
| 工程 | IndexedDB 即时落库 + 编辑中 1.2s 防抖自动保存；`.uvproj` 导入导出（JSON + base64 像素） |
| 导出 | 编辑页顶栏或图库长按，1× / 4× 最近邻；Android 写 `Documents/LittleSquirrel/` 并调起分享 |
| 外观 | 深色 UI + 青色强调（`#9DFFEB`）、像素图标、自适应启动图标、深色启动页 |
| 语言 | 中文 / English，设置内切换后重载生效 |

## 截图

![贴图库](docs/preview-library.png)
![编辑页](docs/preview-editor.png)
![选区](docs/preview-selection.png)
![图层](docs/preview-layers.png)

## 安装 APK

`apk/LittleSquirrel-0.11-preview.apk` 传到手机安装，或连接设备：

```powershell
& "C:\development\android-sdk\platform-tools\adb.exe" install -r apk\LittleSquirrel-0.11-preview.apk
```

包名 `com.icanfly.pixeluv`，中文系统桌面显示「小松鼠」，其他语言显示「Little Squirrel」。

## 本地开发

```powershell
pnpm install
pnpm run dev        # http://127.0.0.1:5173
pnpm run build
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
├─ core/        # 像素、图层、选区、导出、工程文件、IndexedDB
├─ components/  # CanvasStage、色环、图标
├─ screens/     # 图库、编辑、设置、抽屉面板
├─ state/       # zustand store
└─ styles/      # 深色 token 与组件样式
android/        # Capacitor 工程、图标与启动页
apk/            # 打包产物
docs/           # 预览图
项目文档.md      # PRD + 技术方案 + 验收清单
```

## 已知限制

- 扩展/收缩 UI 目前只有 1px 按钮；4/8px 逻辑存在但入口在简化下拉时移除
- 普通选区只有顺时针旋转 90°；逆时针仅浮动内容支持
- 油漆桶没有「扩展 0~2px」，也没有副颜色/背景色橡皮
- 图层组支持嵌套，但不支持组级不透明度/混合模式
- 羽化固定 2px；填充/HSL 仍按二值选区处理
- 自由变换为分片仿射（三角形），变形模式用弯曲位移，不是平滑透视网格
- 自动网格校正对强噪点/无清晰网格的图可能识别失败，可手动填列/行
- 混合模式合成/导出走 Canvas `globalCompositeOperation`，未做 `blend.ts` 像素级 W3C 校验
- 撤销仍是整层快照 + 64MB 预算；tile 化/RLE 未做
- FPS 实测约 42（1024² 连续涂抹），达到 ≥30，未到 60
- 不计划上架应用商店；GitHub Releases 页面与官网下载页分别由发布流程/独立项目负责
