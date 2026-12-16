# Pixel Studio

[打开图片工坊](https://zimai233.github.io/pixel-studio/) · [试用 iPhone Duo](https://zimai233.github.io/pixel-studio/?device=iphone-duo) · [高清修复](https://zimai233.github.io/pixel-studio/?tool=restore)

图片在浏览器中处理。AI 抠图与选区首次使用时需要联网加载模型和运行库。高清修复模型随网站部署，按需加载。

## 功能

- **抠图** 支持 RMBG-1.4 自动识别、SlimSAM 点选和框选、纯色去底、画笔微调、发丝与商品边缘预设。单张和批量抠图按比例限制长边至 2048 px。可导出透明 PNG、替换背景或批量下载 ZIP。
- **3D 样机** 支持 iPhone Duo、iPhone 16 Pro、Android 旗舰、iPad Pro 和 Apple Watch。可旋转、缩放、上传屏幕图片或视频并导出 PNG。
- **折叠预览** 使用顶部两个独立上传框分别添加内外屏图片或视频。拖动滑块或播放动画，0° 为闭合，180° 为展开。浏览器支持录制时可导出一轮开合视频，格式为 MP4 或 WebM，透明背景会转为暖纸色。样机为程序化近似建模，尺寸参考 [Apple 技术规格](https://www.apple.com/iphone-duo/specs/)。
- **运镜与时间轴** 选择画幅、片长和模板后播放预览。拖动时间轴，用鼠标旋转、滚轮缩放、右键平移，调好开合角后添加或更新关键帧。点击菱形可返回该帧。切换模板会替换当前关键帧。
- **宣传片** 视频静音循环，支持自适应、1920 × 1080、1080 × 1920、1080 × 1080。支持 AVC 编码的浏览器优先逐帧导出 30 fps MP4，其他兼容浏览器通过 MediaRecorder 实时录制，实际帧率取决于设备。请保持页面可见。
- **压缩与转换** 支持 WebP、JPG、PNG 和 AVIF。选中一张图后自动试压，显示原图及压缩后的像素尺寸和文件大小，可拖动对比或查看实际像素。批量处理后可打包下载。
- **高清修复** 可调降噪和锐化、快速放大 2× 或 4×，也可使用 [UpscalerJS 默认模型](https://upscalerjs.com/models/available/upscaling/default-model/) 进行 AI 2× 超分。AI 重建的细节可能有偏差。输出限制为 1600 万像素，单边不超过 8192 px。模型许可见 [MIT License](public/upscaler-license.txt)。
- **编辑工具** 支持旋转、翻转、比例裁剪、圆角、水印、马赛克、调色板、拼图排序和图标包。编辑或抠图后可直接发送至高清修复。

## 本地开发

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

生产构建输出到 `dist`。推送到 `main` 后由 [GitHub Actions](.github/workflows/deploy.yml) 自动部署到 GitHub Pages。
