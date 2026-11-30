# Little Squirrel 0.11-preview 发布说明

- 版本号：0.11-preview（versionCode 11）
- 日期：2026-11-27
- 包：`apk/LittleSquirrel-0.11-preview.apk`（release 签名，3.18 MB）
- 调试包：`apk/PixelUV-debug.apk`（同版本，debug 签名）
- 包名：`com.icanfly.pixeluv`

## 本次交付

- 图库：拖动排序、拖入/移出文件夹、卡片 ⋮ 菜单
- 画布：编辑器内修改画布/图像尺寸，画布尺寸支持 3×3 锚点
- 工具：油漆桶当前层/全部图层、取色 1×1/3×3、噪点单色/彩色（受选区限制）
- 选区：自由变换（四角扭曲/缩放）；矩形/椭圆/套索/多边形/魔棒（合成取样）、布尔、扩展收缩、移动/旋转/翻转/剪切浮动链
- 设置：网格默认、撤销步数/内存、双指/三指手势、FPS 显示，均可配置
- 性能：魔棒与 PNG 编码进入 Worker；视口渲染；100 步撤销 + 64MB 预算
- 工程：IndexedDB 即时落库 + 1.2s 自动保存；`.uvproj` 导入导出
- 导出：1×/4×，Android 写 `Documents/LittleSquirrel/`

## 新增

- 图库 ⋮ →「导入图片（自动网格校正）」：选图后进入预览页，左侧原图、右侧校正结果；可手动改网格列/行（锁定原图比例）、切换中心/中位数采样，确认后再导入
- 清理依赖：移除 `@jaames/iro`、`fflate`、`magic-wand-js`、`@capacitor/app`、`@capacitor/haptics`
- 移除 `assets/External Package/perfectPixel-main.zip` 参考包

## 新增

- 图层蒙版：添加/删除/编辑；图层面板显示每层缩略图（含蒙版效果）
- 图库拖动带跟手浮层与落点高亮
- 剪贴蒙版：图层剪贴到下方图层，只显示在基底不透明区域

## 新增

- 图库 ⋮ → 创建副本：深拷贝工程（图层、蒙版、分组、色板、底图）

## 本次反馈修复

- 新增 English UI：设置 → 语言切换，重载后生效（运行时词表，覆盖主要界面与提示）

- 文件夹内工程可从 ⋮ 菜单「移出文件夹」
- 图层面板新增背景颜色，作为最底层背景参与显示/导出/缩略图
- 选区新增自由变换：拖四角做缩放/旋转/扭曲，仅作用于选区内容
- 方形/椭圆选区修正右/下少一像素：以抬手位置为准，预览与最终尺寸一致

## 已知问题

- 扩展/收缩 UI 只有 1px；4/8px 逻辑存在但入口缺失
- 普通选区只有顺时针旋转；逆时针仅浮动内容
- 油漆桶无扩展 0~2px；无副颜色/背景色橡皮
- 组支持嵌套，但无组级不透明度/混合
- 羽化固定 2px；填充/HSL 仍按二值选区
- 自动网格校正对强噪点图可能失败
- 混合模式导出未做 W3C 像素级校验
- 自由变换为分片仿射，不是平滑透视
- FPS 约 42（1024² 连续涂抹）
- 仅 GitHub Releases 分发，不上架商店

## 发布产物

- APK：`apk/LittleSquirrel-0.11-preview.apk`
- 校验文件：`apk/LittleSquirrel-0.11-preview.apk.sha256`
- SHA-256：`57341a799fc06e8a5e694b119326c5655f564cd4a48b8c6d36ee6e43b604c090`
- GitHub Releases 直接上传 APK 与 .sha256；官网页面属独立项目，只引用这些文件

签名文件：`C:\development\keystore\little-squirrel-release.jks`，密码信息在同目录外的 `keystore-info.txt`
