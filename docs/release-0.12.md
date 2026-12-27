# Little Squirrel 0.12 发布说明

- 版本号：0.12（versionCode 12）
- 日期：2026-12-27
- 状态：源码已就绪，**安装包待打包**（步骤见文末）
- 包名：`com.icanfly.pixeluv`

## 概览

0.12 在 0.11 的基础上加入帧动画：多帧时间轴、按帧率播放、洋葱皮，以及序列帧与精灵表的导入导出；`.uvproj`、创建副本与图库卡片都支持多帧。同时集中修复了一批落盘、选区与变换的问题，并补齐了英文界面词条。

## 新增与改进

### 帧动画

- 多帧工程：每帧拥有自己的图层、蒙版与分组；旧的单帧工程自动迁移为单帧
- 帧面板：切换、新增、复制、删除、前移/后移；编辑页底部显示帧缩略图与「帧 n/N」
- 播放：按帧率（1~60 fps）循环预览；播放时帧操作（切换/新增/复制/删除/移动）禁用，洋葱皮自动隐藏
- 洋葱皮：前后各最多 3 帧，透明度 5%~80%，前/后帧颜色可换；只用于对位，不进入导出结果
- 导入序列帧：多选图片，按文件名自然序排列（`frame_2` 在 `frame_10` 之前），统一画布尺寸，超过 1024 时等比缩小
- 导入精灵图：按行列切分，实时预览网格线，可跳过空白格；右/下不足一格的余量忽略
- 导出序列帧：每帧一张 PNG（1× / 4× 最近邻），按序号命名；只有 1 帧时按单张 PNG 导出
- 导出精灵表：等尺寸帧按「从左到右、从上到下」打包，可设每行帧数，末尾空格保持透明
- `.uvproj` 导入导出保留全部帧、当前帧、帧率与洋葱皮设置；创建副本深拷贝全部帧
- 图库：多帧工程卡片显示帧数，卡片菜单可直接导出序列帧与精灵表

### 修复

- 返回键离开编辑器前立即落盘，避免未到期的自动保存定时器被卸载清掉
- 变换或浮动选区未落定时不写盘、不导出，改画布/图像尺寸前先收掉，避免永久丢内容
- 粘贴改用整幅画布缓冲，修复小尺寸选区粘贴时的崩溃
- 浮动/变换内容在切图层后写回摘出它的那一层
- 选区内笔刷按 0~255 权重绘制（原先二值掩码会让笔画几乎不可见）
- 透明锁下油漆桶保留原 alpha
- 双指缩放/平移会取消未完成的选区绘制，避免抬起一根手指时误提交
- 变换手柄拖动首帧不再跳动
- 锁定图层、蒙版编辑中、透明锁开启时拒绝修改并给出提示
- 导入工程遇到本机同 ID 工程时先弹覆盖确认
- 工程时间统一保存为完整 UTC 时间戳：排序按真实时刻，界面日期按本地时区显示
- 图库：恢复自定义排序、拖到卡片空隙按指针位置插入、文件夹页不继承主页搜索关键词
- 向下合并图层时不再重复叠加不透明度与混合模式

### 界面与语言

- 英文界面补齐帧动画、精灵图、导入导出与设置页词条
- 设置页版本号改为引用统一常量 `src/core/version.ts`，不再写死

## 已知问题

- 0.12 的安装包尚未打包：`npm run check` 的发布包用例会失败到补包为止
- 切换帧会清空撤销历史
- 扩展/收缩选区 UI 只有 1px；羽化固定 2px
- 普通选区只有顺时针 90° 旋转；浮动内容可左转/右转
- 撤销是整层/整文档快照 + 步数与字节预算（默认 100 步 / 64MB），未做 tile 或 RLE；多帧下内存随帧数增加
- 混合模式的合成与导出走 Canvas `globalCompositeOperation`，未做像素级 W3C 校验
- 精灵图切分要求等格，右/下余量会被忽略
- 帧率与绘制性能未在本轮复测
- 仅通过 GitHub Releases 分发，不上架应用商店

## 发布产物（待补）

- APK：`apk/LittleSquirrel-0.12.apk`
- 校验文件：`apk/LittleSquirrel-0.12.apk.sha256`（格式：`<64 位十六进制>  <文件名>`）
- SHA-256：待打包后填入

> 本地已有的 `apk/LittleSquirrel-0.11-frames.apk` 是 0.12 之前的帧动画验证包，与 0.11 正式版同为 versionCode 11，不作为发行产物；0.12 打包后请删除或忽略它。

## 发版步骤

```powershell
cd "C:\Users\21660\Desktop\ICanFly\UV绘制工具"
npm.cmd run build
node node_modules/@capacitor/cli/bin/capacitor sync android
$env:JAVA_HOME = "C:\development\jdk21"
$env:ANDROID_HOME = "C:\development\android-sdk"
cd android
C:\development\gradle-8.13\bin\gradle.bat :app:assembleRelease --console=plain -I init-mirrors.gradle
cd ..
Copy-Item android\app\build\outputs\apk\release\app-release.apk apk\LittleSquirrel-0.12.apk
$h = (Get-FileHash apk\LittleSquirrel-0.12.apk -Algorithm SHA256).Hash.ToLower()
"$h  LittleSquirrel-0.12.apk" | Out-File -Encoding ascii -NoNewline apk\LittleSquirrel-0.12.apk.sha256
npm.cmd run check
```

打包完成后把 SHA-256 填进本文件的「发布产物」，并把 README 的安装包路径从 0.11 换成 0.12。

签名文件：`C:\development\keystore\little-squirrel-release.jks`；密码与别名写在 `android/keystore.properties`（不入库）。
