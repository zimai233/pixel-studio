import React, { useEffect, useState } from 'react';
import { Settings2, Sparkles, Wand2 } from 'lucide-react';
import {
  ASPECT_RATIO_DIMENSIONS,
  generateAiImages,
  getAiImageProvider,
  type AiAspectRatio,
  type AiGenerationMode,
  type AiImageGenerateResult,
  type AiImageProviderConfig,
} from '../services/aiImageGenerator';

const PROMPT_PRESETS = [
  { label: '电商棚拍产品图', prompt: 'Clean studio product photography, soft rim lighting, minimal pedestal, 8k sharp detail' },
  { label: '3D 玻璃拟态图标', prompt: '3D frosted glass app icon, vibrant purple and coral gradient, isometric soft shadow' },
  { label: '赛博霓虹插画', prompt: 'Futuristic neon cyberpunk street scene, atmospheric fog, cinematic lighting, ultra detailed' },
  { label: '日系清新水彩', prompt: 'Delicate watercolor botanical illustration on warm textured paper, soft sunlight' },
];

export interface AiGenerateModalProps {
  initialMode: AiGenerationMode;
  referenceImage?: { file: File; url: string; title: string } | null;
  providerConfig: AiImageProviderConfig;
  onOpenSettings: () => void;
  onGenerated: (
    result: AiImageGenerateResult,
    meta: { mode: AiGenerationMode; prompt: string }
  ) => void;
}

export const AiGenerateModal: React.FC<AiGenerateModalProps> = ({
  initialMode,
  referenceImage,
  providerConfig,
  onOpenSettings,
  onGenerated,
}) => {
  const [mode, setMode] = useState<AiGenerationMode>(
    initialMode === 'img2img' && referenceImage ? 'img2img' : 'txt2img'
  );
  const [prompt, setPrompt] = useState(
    initialMode === 'img2img'
      ? 'Enhance lighting and studio quality, ultra crisp details, keep main subject composition'
      : ''
  );
  const [negativePrompt, setNegativePrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AiAspectRatio>('1:1');
  const [count, setCount] = useState<number>(1);
  const [strength, setStrength] = useState<number>(0.55);
  const [seedInput, setSeedInput] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode === 'img2img' && referenceImage ? 'img2img' : 'txt2img');
  }, [initialMode, referenceImage]);

  const adapter = getAiImageProvider(providerConfig.provider);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const seedNum = seedInput.trim() ? Number(seedInput.trim()) : undefined;
      const result = await generateAiImages(
        {
          mode,
          prompt,
          negativePrompt: negativePrompt.trim() || undefined,
          aspectRatio,
          count,
          strength,
          seed: Number.isFinite(seedNum) ? seedNum : undefined,
          referenceImage: mode === 'img2img' ? referenceImage?.file ?? null : null,
        },
        providerConfig
      );
      onGenerated(result, { mode, prompt: prompt.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : '生图请求失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs text-[#1e1e1e]">
      {/* Provider status banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#e5f4ff] border border-[#b3deff]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              providerConfig.provider === 'mock-demo' ? 'bg-amber-500' : 'bg-emerald-500'
            }`}
          />
          <span className="font-medium text-[#007be5] truncate">
            当前引擎：{adapter.label}
            {providerConfig.provider !== 'mock-demo' ? ` (${providerConfig.model})` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="studio-option flex items-center gap-1 text-[#007be5] font-medium shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5" />
          配置真实 API
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 bg-[#ffffff] p-1 rounded-xl border border-[#e6e6e6]">
        <button
          type="button"
          onClick={() => setMode('txt2img')}
          className={`py-2 rounded-lg font-medium transition ${
            mode === 'txt2img' ? 'bg-[#0d99ff] text-white' : 'text-[#444444] hover:bg-[#f5f5f5]'
          }`}
        >
          文生图 (Text → Image)
        </button>
        <button
          type="button"
          disabled={!referenceImage}
          onClick={() => setMode('img2img')}
          className={`py-2 rounded-lg font-medium transition disabled:opacity-40 ${
            mode === 'img2img' ? 'bg-[#0d99ff] text-white' : 'text-[#444444] hover:bg-[#f5f5f5]'
          }`}
        >
          图生图衍生 (Image → Image)
        </button>
      </div>

      {mode === 'img2img' && referenceImage && (
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#ffffff] border border-[#e6e6e6]">
          <img
            src={referenceImage.url}
            alt={referenceImage.title}
            className="w-14 h-14 rounded-lg object-cover bg-checkerboard border border-[#e6e6e6] shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="font-medium truncate">参考底图：{referenceImage.title}</p>
            <div>
              <div className="flex justify-between text-[11px] text-[#6e6e6e] mb-1">
                <span>重绘幅度 (Denoising Strength)</span>
                <span className="font-mono">{Math.round(strength * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.95}
                step={0.05}
                value={strength}
                onChange={(e) => setStrength(Number(e.target.value))}
                className="w-full accent-[#0d99ff]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Prompt */}
      <div className="space-y-2">
        <label className="block font-semibold text-[#444444]">画面描述词 (Prompt)</label>
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="描述你想生成的画面主题、光影、材质、构图，例如：极简磨砂玻璃质感耳机，柔和棚拍光影..."
          className="w-full px-3 py-2.5 rounded-xl bg-[#ffffff] border border-[#e6e6e6] text-xs leading-relaxed outline-none focus:border-[#0d99ff]"
        />
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setPrompt(preset.prompt)}
              className="px-2.5 py-1 rounded-full bg-[#ffffff] hover:bg-[#e5f4ff] border border-[#e6e6e6] text-[11px] text-[#007be5] transition"
            >
              + {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Aspect Ratio & Count */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-semibold text-[#444444] mb-1.5">画幅比例</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(ASPECT_RATIO_DIMENSIONS) as AiAspectRatio[]).map((ratioKey) => (
              <button
                key={ratioKey}
                type="button"
                onClick={() => setAspectRatio(ratioKey)}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition ${
                  aspectRatio === ratioKey
                    ? 'border-[#0d99ff] bg-[#0d99ff] text-white'
                    : 'border-[#e6e6e6] bg-[#ffffff] text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                {ratioKey}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div>
            <label className="block font-semibold text-[#444444] mb-1.5">生成数量</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[1, 2, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`py-1.5 rounded-lg border text-[11px] font-medium transition ${
                    count === n
                      ? 'border-[#0d99ff] bg-[#0d99ff] text-white'
                      : 'border-[#e6e6e6] bg-[#ffffff] text-[#444444] hover:bg-[#e5f4ff]'
                  }`}
                >
                  {n} 张
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#444444] mb-1">随机种子 (Seed 可选)</label>
            <input
              type="number"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder="留空随机"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#ffffff] border border-[#e6e6e6] text-xs outline-none focus:border-[#0d99ff]"
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block font-semibold text-[#444444] mb-1">反向提示词 (Negative Prompt 可选)</label>
        <input
          type="text"
          value={negativePrompt}
          onChange={(e) => setNegativePrompt(e.target.value)}
          placeholder="blurry, watermark, low quality, distorted..."
          className="w-full px-3 py-1.5 rounded-lg bg-[#ffffff] border border-[#e6e6e6] text-xs outline-none focus:border-[#0d99ff]"
        />
      </div>

      {error && (
        <p role="alert" className="text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="btn-tactile-primary w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {mode === 'img2img' ? <Wand2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        {loading ? '正在生成并放置到无限画布…' : `生成 ${count} 张图片并放入画布`}
      </button>
    </form>
  );
};
