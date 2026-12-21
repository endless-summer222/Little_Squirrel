type Lang = 'zh' | 'en';

const LANG_KEY = 'pixeluv.lang';

const DICT: Record<string, string> = {
  创作: 'Create',
  设置: 'Settings',
  搜索: 'Search',
  搜索贴图: 'Search textures',
  新建贴图: 'New texture',
  新建文件: 'New file',
  新建文件夹: 'New folder',
  新建子文件夹: 'New subfolder',
  导入图片: 'Import image',
  '导入图片（自动网格校正）': 'Import image (auto grid)',
  '导入工程（.uvproj）': 'Import project (.uvproj)',
  导入校正结果: 'Import corrected',
  导出: 'Export',
  '导出 PNG': 'Export PNG',
  '导出 1×': 'Export 1×',
  '导出 4×': 'Export 4×',
  '导出 PNG（1×）': 'Export PNG (1×)',
  '导出 PNG（4× 最近邻）': 'Export PNG (4× nearest)',
  '导出工程（.uvproj）': 'Export project (.uvproj)',
  编辑: 'Edit',
  删除: 'Delete',
  重命名: 'Rename',
  创建副本: 'Duplicate',
  移出文件夹: 'Move out of folder',
  文件夹: 'Folder',
  更多: 'More',
  排序: 'Sort',
  时间: 'Date',
  名称: 'Name',
  尺寸: 'Size',
  自定义: 'Custom',
  升序: 'Ascending',
  降序: 'Descending',
  还没有贴图: 'No textures yet',
  新建一张: 'Create one',
  这里是空的: 'This folder is empty',
  拖动中: 'Dragging',
  移入文件夹: 'Move into folder',
  调整顺序: 'Reorder',
  关闭并保存: 'Close and save',
  保存: 'Save',
  图层: 'Layers',
  上一个图层: 'Previous layer',
  下一个图层: 'Next layer',
  参考底图: 'Reference',
  网格: 'Grid',
  效果: 'Effects',
  帮助: 'Help',
  画笔: 'Pencil',
  橡皮: 'Eraser',
  油漆桶: 'Bucket',
  取色: 'Picker',
  明度: 'Lightness',
  撤销: 'Undo',
  重做: 'Redo',
  选区: 'Select',
  尺寸像素: 'Size',
  阈值: 'Threshold',
  平铺: 'Tile',
  'X 平铺': 'Tile X',
  'Y 平铺': 'Tile Y',
  'X 轴平铺': 'Tile on X',
  'Y 轴平铺': 'Tile on Y',
  魔棒阈值: 'Wand threshold',
  'X 轴平铺：绘制左右环绕，并横向重复预览': 'Tile on X: wrap strokes horizontally and preview repeated tiles',
  'Y 轴平铺：绘制上下环绕，并纵向重复预览': 'Tile on Y: wrap strokes vertically and preview repeated tiles',
  连续: 'Contiguous',
  全局: 'Global',
  当前层: 'Current layer',
  全部图层: 'All layers',
  像素完美: 'Pixel perfect',
  取样: 'Sample',
  合成结果: 'Composite',
  饱和: 'Saturation',
  填充: 'Fill',
  复制: 'Copy',
  剪切: 'Cut',
  粘贴: 'Paste',
  清除: 'Clear',
  扩展: 'Expand',
  收缩: 'Shrink',
  水平翻转: 'Flip H',
  垂直翻转: 'Flip V',
  '旋转90°': 'Rotate 90°',
  '旋转 90°': 'Rotate 90°',
  左转: 'Rotate left',
  右转: 'Rotate right',
  确认: 'Confirm',
  取消: 'Cancel',
  系统粘贴: 'System paste',
  变换: 'Transform',
  撤销点: 'Undo point',
  羽化: 'Feather',
  清除选区: 'Clear selection',
  全选: 'Select all',
  反选: 'Invert',
  矩形: 'Rectangle',
  椭圆: 'Ellipse',
  套索: 'Lasso',
  多边形: 'Polygon',
  魔棒: 'Magic wand',
  移动: 'Move',
  新建: 'New',
  增加: 'Add',
  减去: 'Subtract',
  交集: 'Intersect',
  工具: 'Tool',
  图像变换: 'Image transform',
  调整: 'Adjust',
  图层名称: 'Layer name',
  图层操作: 'Layer actions',
  选择操作: 'Choose an action',
  图层结构: 'Layer structure',
  当前图层: 'Current layer',
  危险操作: 'Destructive actions',
  新建图层: 'New layer',
  复制图层: 'Duplicate layer',
  删除图层: 'Delete layer',
  混合模式: 'Blend mode',
  不透明度: 'Opacity',
  透明锁: 'Alpha lock',
  开启透明锁: 'Enable alpha lock',
  关闭透明锁: 'Disable alpha lock',
  蒙版: 'Mask',
  添加蒙版: 'Add mask',
  删除蒙版: 'Delete mask',
  编辑蒙版: 'Edit mask',
  退出蒙版编辑: 'Exit mask editing',
  剪贴蒙版: 'Clipping mask',
  启用剪贴蒙版: 'Enable clipping mask',
  取消剪贴蒙版: 'Disable clipping mask',
  清空: 'Clear',
  清空当前图层: 'Clear current layer',
  向下合并: 'Merge down',
  拖动图层手柄排序: 'Drag handles to reorder',
  背景颜色: 'Background',
  透明: 'Transparent',
  正常: 'Normal',
  正片叠底: 'Multiply',
  滤色: 'Screen',
  叠加: 'Overlay',
  变暗: 'Darken',
  变亮: 'Lighten',
  颜色减淡: 'Color dodge',
  颜色加深: 'Color burn',
  强光: 'Hard light',
  柔光: 'Soft light',
  差值: 'Difference',
  排除: 'Exclusion',
  色相: 'Hue',
  饱和度: 'Saturation',
  颜色: 'Color',
  扁平化: 'Flatten',
  新建画布: 'New canvas',
  预设: 'Presets',
  自定义宽高: 'Custom size',
  宽: 'W',
  高: 'H',
  名称可选: 'Name (optional)',
  创建: 'Create',
  文件夹名称: 'Folder name',
  修改画布大小: 'Canvas size',
  修改图像大小: 'Image size',
  保留区域: 'Keep area',
  应用: 'Apply',
  重置: 'Reset',
  原图: 'Original',
  校正后: 'Corrected',
  中心: 'Center',
  中位数: 'Median',
  采样方式: 'Sampling',
  自动识别: 'Auto detect',
  当前网格无法采样: 'Cannot sample with this grid',
  自动网格校正: 'Auto grid correction',
  '自由变换 / 扭曲': 'Free transform / Distort',
  拖动四个角改变形状: 'Drag corners to distort',
  网格尺寸: 'Grid size',
  分隔线颜色: 'Grid line color',
  网络视图: 'Grid overlay',
  开: 'On',
  关: 'Off',
  已开启: 'On',
  已关闭: 'Off',
  显示帧率: 'Show FPS',
  主题: 'Theme',
  深色: 'Dark',
  语言: 'Language',
  简体中文: 'Simplified Chinese',
  中文: 'Chinese',
  英语: 'English',
  版本: 'Version',
  通用: 'General',
  画布: 'Canvas',
  网格默认显示: 'Grid by default',
  撤销步数: 'Undo steps',
  撤销内存上限: 'Undo memory',
  手势: 'Gestures',
  双指轻点撤销: 'Two-finger tap undo',
  三指轻点重做: 'Three-finger tap redo',
  双击: 'Double tap',
  '双击 100% / 适应': 'Double tap 100% / Fit',
  '长按取色 + 放大镜': 'Long press pick + loupe',
  'IndexedDB（本机）': 'IndexedDB (local)',
  长按: 'Long press',
  固定开启: 'Always on',
  存储: 'Storage',
  已用空间: 'Used space',
  工程存储: 'Project storage',
  恢复默认设置: 'Reset settings',
  返回: 'Back',
  显示: 'Show',
  已显示: 'Visible',
  已隐藏: 'Hidden',
  移除底图: 'Remove reference',
  选择图片: 'Choose image',
  更换图片: 'Replace image',
  应用到选区: 'Apply to selection',
  噪点: 'Noise',
  单色: 'Mono',
  彩色: 'Color',
  强度: 'Strength',
  应用噪点: 'Apply noise',
  色板: 'Palette',
  管理: 'Manage',
  完成: 'Done',
  已保存: 'Saved',
  已删除: 'Deleted',
  已创建副本: 'Duplicate created',
  已移出文件夹: 'Moved out of folder',
  已导入工程: 'Project imported',
  导出失败: 'Export failed',
  已复制选区: 'Selection copied',
  已剪切选区: 'Selection cut',
  已粘贴为新图层: 'Pasted as new layer',
  已应用噪点: 'Noise applied',
  已放置: 'Placed',
  已取色: 'Picked',
  选择: 'Select',
  无选区: 'No selection',
  已选中: 'Selected',
  帮助与手势: 'Help & gestures',
  手势与提示: 'Gestures',
  单指拖动: 'One finger',
  双指捏合: 'Pinch',
  双指拖动: 'Two-finger drag',
  双指轻点: 'Two-finger tap',
  三指轻点: 'Three-finger tap',
  长按画布: 'Long press canvas',
  双击画布: 'Double tap canvas',
  平移画布: 'Pan canvas',
  '取色 + 放大镜': 'Pick + loupe',
  '100% / 适应屏幕': '100% / Fit',
  '平铺预览 2×2': 'Tile preview 2×2',
  导出到: 'Export to',
  已导入: 'Imported',
  启动失败: 'Startup failed',
  重试: 'Retry',
  清空本地数据并重启: 'Clear local data & restart',
  播放: 'Play',
  暂停: 'Pause',
  新增帧: 'Add frame',
  复制帧: 'Duplicate frame',
  删除帧: 'Delete frame',
  帧率: 'FPS',
  洋葱皮: 'Onion skin',
  洋葱皮设置: 'Onion skin settings',
  显示洋葱皮: 'Show onion skin',
  前面的帧: 'Previous frames',
  后面的帧: 'Next frames',
  透明度: 'Opacity',
  前帧颜色: 'Previous color',
  后帧颜色: 'Next color',
  导入序列帧: 'Import frame sequence',
  '导入序列帧（多选图片）': 'Import frame sequence (multiple images)',
  导出序列帧: 'Export frame sequence',
  '导出序列帧 1×': 'Export frames 1×',
  '导出序列帧 4×': 'Export frames 4×',
  '至少保留一帧': 'Keep at least one frame',
  列数: 'Columns',
  行数: 'Rows',
  精灵图切分: 'Sprite sheet split',
  '导入精灵图（切分序列帧）': 'Import sprite sheet (split into frames)',
  跳过空白格: 'Skip empty cells',
  切分并导入: 'Split & import',
  导出精灵表: 'Export sprite sheet',
  '导出精灵表 1×': 'Export sprite sheet 1×',
  '导出精灵表 4×': 'Export sprite sheet 4×',
  每行帧数: 'Frames per row',
  已导入图片为图层: 'Image imported as layer',
  图片导入失败: 'Image import failed',
};

const PATTERNS: [RegExp, string][] = [
  [/^编辑 (.+)$/, 'Edit $1'],
  [/^图层 (.+)$/, 'Layer $1'],
  [/^文件夹 (.+)$/, 'Folder $1'],
  [/^已导出：(.+)$/, 'Exported: $1'],
  [/^已取色 (.+)$/, 'Picked $1'],
  [/^已按 (.+) 网格校正$/, 'Grid $1 corrected'],
  [/^已导入 (.+)$/, 'Imported $1'],
  [/^(\d+) 个图层$/, '$1 layers'],
  [/^(.+) 个图层$/, '$1 layers'],
  [/^已导出 (.+)$/, 'Exported $1'],
  [/^图层 (.+) 副本$/, 'Layer $1 copy'],
];

let lang: Lang = 'zh';
let observer: MutationObserver | null = null;
let scheduled = false;

export function getLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export function setLang(next: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // ignore
  }
  location.reload();
}

function translateText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const direct = DICT[trimmed];
  if (direct) return text.replace(trimmed, direct);
  for (const [re, out] of PATTERNS) {
    const m = trimmed.match(re);
    if (m) return text.replace(trimmed, out.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? ''));
  }
  return text;
}

function walk(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    const node = root as Text;
    const next = translateText(node.nodeValue ?? '');
    if (next !== node.nodeValue) node.nodeValue = next;
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  for (const attr of ['placeholder', 'aria-label', 'title', 'label']) {
    const v = el.getAttribute(attr);
    if (v) {
      const next = translateText(v);
      if (next !== v) el.setAttribute(attr, next);
    }
  }
  el.childNodes.forEach((child) => walk(child));
}

function run(): void {
  if (getLang() !== 'en') return;
  walk(document.body);
  scheduled = false;
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(run);
}

export function initI18n(): void {
  lang = getLang();
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  if (lang !== 'en') return;
  observer?.disconnect();
  observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  schedule();
}
