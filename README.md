# Pixel Studio — 纯前端 AI 抠图与全能图片工坊

100% 纯前端运行、零后端依赖、可直接部署到 **GitHub Pages** 的浏览器端图片处理工作台。

## 核心功能
- **AI 多引擎抠图（WebGPU 硬件加速 + WASM 自动降级）**：
  - `RMBG-1.4`：通用 / 真人 / 电商商品
  - `BiRefNet-lite`：发丝与复杂镂空细节
  - `SkyTNT Anime (isnetis.onnx)`：二次元 / 动漫 / 插画专项
  - `MODNet`：轻量极速人像
- **SAM 交互式主体选择（`SlimSAM`）**：
  - 点击（正/负点）或框选指定主体，支持与当前蒙版进行 **替换 / 追加合并 / 扣除减去** 布尔运算。
- **实时边缘精修与微调**：
  - 保留/擦除画笔（含 20 步撤销/重做）、Guided Filter 边缘吸附、收缩/扩张、羽化、去溢色防白边、背景替换（透明/证件照底色/自选色）与贴纸描边。
- **Squoosh WASM 批量压缩与格式转换**：
  - 基于 `@jsquash/jpeg` (MozJPEG)、`@jsquash/webp`、`@jsquash/oxipng`、`@jsquash/avif` 与 `jszip` 批量打包下载。
- **实用编辑工具**：旋转、翻转、平铺文字水印、隐私马赛克画笔。

## 本地开发与 GitHub Pages 部署
```bash
npm install
npm run dev     # 本地开发
npm test        # 运行单元测试
npm run build   # 构建静态产物 ./dist
```
推送到 GitHub 仓库的 `main` 分支并在仓库 `Settings -> Pages` 中将 Source 设为 **GitHub Actions**，即可通过 `.github/workflows/deploy.yml` 自动部署。
