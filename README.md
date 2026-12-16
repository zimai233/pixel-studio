# Pixel Studio

[打开图片工坊](https://zimai233.github.io/pixel-studio/) · [试用 iPhone Duo](https://zimai233.github.io/pixel-studio/?device=iphone-duo) · [高清修复](https://zimai233.github.io/pixel-studio/?tool=restore)

图片在浏览器中处理。AI 抠图与选区首次使用时需要联网加载模型和运行库。高清修复模型随网站部署，按需加载。

## 开始设计

- 点击「移动端 UI」或「展览海报」创建可编辑画板。顶部「设计」菜单也可以插入模板。选中画板后可选择 1×、2× 或 3× 导出 PNG，或点击「3D 样机」预览。
- 空格拖动平移，Ctrl 或 ⌘ 加滚轮缩放。按住 Shift 拖动锁轴，Alt 拖动复制，Ctrl 或 ⌘ 拖动临时关闭吸附。图层面板支持 Shift 连选和 Ctrl 或 ⌘ 多选。选择三个以上图层可以水平、垂直等距排列。
- 拖动或复制画板时，以图层中心点是否落在画板内判断归属。Ctrl Z 撤销，Ctrl Shift Z 重做。Ctrl S 手动保存一份本机草稿，下一次保存会覆盖它。请在同一浏览器从「设计」恢复。草稿包含画布图片与图层，PS 工程和样机时间轴独立。
- PS 精修基于 [miniPaint](https://github.com/viliusle/miniPaint)。返回后可通过「继续精修」回到本次工作区。刷新页面或打开其他文件前，用「保存分层工程」下载 JSON，再从「打开图片 / 工程」载入。

## 功能

- **Figma UI3 式无限画布** 基于开源 [@xyflow/react](https://github.com/xyflow/xyflow)（MIT）打造无限缩放与平移画布，采用 **左侧图层管理器 + 右侧属性检查器 + 底部常驻创作工具栏** 布局（支持 `Ctrl+\` 一键收起/展开两侧面板）：默认浅色主题，支持在右侧属性栏一键切换深浅 UI 主题与独立修改画布背景色，并在右上角常驻「3D 样机」入口。画布内透明图片直接透明呈现（无棋盘格底纹），内置 **画板（Frame，支持一键导出 2× PNG / 合成图片 / 套入样机）**、**画布直接裁切（`C`）** 与 **矢量画图/文字工具（矩形 `R`、圆形 `O`、箭头 `L`、自由画笔 `P`、文字 `T`）**；仅当选中图片时在图片正上方出现专属编辑工具栏（裁切、抠图、高清修复、压缩、快捷工具、AI 衍生、PS 精修、3D 样机）。框选多个元素支持 6 向 Figma 对齐，多张图片支持一键进 PS 合并图层、多图拼接与批量压缩。
- **预留 AI 生图 / 图生图接口** 内置可插拔生图适配器（`src/services/aiImageGenerator.ts`），默认提供本地演示模式，并预留 **OpenAI 兼容接口（`/images/generations` & `/images/edits`）** 与 **自定义 Webhook（ComfyUI / Stable Diffusion / 自建网关）** 标准协议，在右上角「AI 接口设置」中填入 API 地址与密钥即可直接接入真实模型出图。
- **抠图** 支持 RMBG-1.4 自动识别、SlimSAM 点选和框选、纯色去底、画笔微调、发丝与商品边缘预设。单张和批量抠图按比例限制长边至 2048 px。可导出透明 PNG、替换背景、批量下载 ZIP 或放回无限画布。
- **3D 样机** 支持 iPhone Duo、iPhone 16 Pro、Android 旗舰、iPad Pro 和 Apple Watch。可旋转、缩放、上传屏幕图片或视频并导出 PNG。
- **折叠预览** 使用顶部两个独立上传框分别添加内外屏图片或视频。拖动滑块或播放动画，0° 为闭合，180° 为展开。浏览器支持录制时可导出一轮开合视频，格式为 MP4 或 WebM，透明背景会转为暖纸色。样机为程序化近似建模，尺寸参考 [Apple 技术规格](https://www.apple.com/iphone-duo/specs/)。
- **运镜与时间轴** 选择画幅、片长和模板后播放预览。拖动时间轴，用鼠标旋转、滚轮缩放、右键平移，调好开合角后添加或更新关键帧。点击菱形可返回该帧。切换模板后可恢复上一套自定义运镜。
- **模型位置** 切换到「移动」后直接拖动，或用四个箭头精调。将当前构图保存为关键帧。要整体挪动所有镜头，调整「全片构图」中的水平与垂直滑块。
- **速度曲线** 在时间轴上选择片段，点击「速度曲线」选预设或拖动两个贝塞尔控制点。横轴表示时间，纵轴表示动作进度。可应用到全部片段。曲线影响旋转、移动、缩放与折叠，屏幕素材按原速播放。点击「开合动画」会以当前机位创建一轮开合，用「导出宣传片」保存。
- **宣传片** 视频静音循环，支持自适应、1920 × 1080、1080 × 1920、1080 × 1080。支持 AVC 编码的浏览器优先逐帧导出 30 fps MP4，其他兼容浏览器通过 MediaRecorder 实时录制，实际帧率取决于设备。请保持页面可见。
- **压缩与转换** 支持 WebP、JPG、PNG 和 AVIF。选中一张图后自动试压，显示原图及压缩后的像素尺寸和文件大小，可拖动对比或查看实际像素。批量处理后可打包下载。
- **高清修复** 可调降噪和锐化、快速放大 2× 或 4×，也可使用 [UpscalerJS 默认模型](https://upscalerjs.com/models/available/upscaling/default-model/) 进行 AI 2× 超分。AI 重建的细节可能有偏差。输出限制为 1600 万像素，单边不超过 8192 px。模型许可见 [MIT License](public/upscaler-license.txt)。
- **PS 编辑与工具箱** 融合开源在线 PS 引擎 [miniPaint](https://github.com/viliusle/miniPaint)（[MIT License](public/ps-editor/LICENSE)），提供多图层与混合模式、选区与魔棒/魔法擦除、画笔/橡皮/克隆图章/模糊锐化画笔、文字与矢量形状、标尺参考线、直方图、色彩校正及 30+ 滤镜特效，支持全屏、浅/深色主题及 PNG/JPG/WebP/AVIF/GIF/TIFF/JSON 工程导出；同时保留快捷精修（旋转、翻转、比例裁剪、圆角、水印、马赛克、调色板）、多图拼接和图标包生成。与抠图、高清修复、3D 样机、压缩转换之间可双向一键流转。

## 本地开发

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

生产构建输出到 `dist`。推送到 `main` 后由 [GitHub Actions](.github/workflows/deploy.yml) 自动部署到 GitHub Pages。
