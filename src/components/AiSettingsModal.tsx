import React, { useState } from 'react';
import { Check, Code2, RotateCcw } from 'lucide-react';
import {
  DEFAULT_AI_PROVIDER_CONFIG,
  listAiImageProviders,
  saveAiProviderConfig,
  type AiImageProviderConfig,
  type AiImageProviderType,
} from '../services/aiImageGenerator';

export interface AiSettingsModalProps {
  config: AiImageProviderConfig;
  onSave: (next: AiImageProviderConfig) => void;
  onClose: () => void;
}

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({ config, onSave, onClose }) => {
  const [draft, setDraft] = useState<AiImageProviderConfig>(config);
  const [showSchema, setShowSchema] = useState(false);
  const [error, setError] = useState('');
  const providers = listAiImageProviders();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (draft.customHeadersJson?.trim()) {
      try {
        const parsed = JSON.parse(draft.customHeadersJson);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setError('自定义请求头必须是 JSON 对象，例如 {"X-Api-Version":"1"}');
          return;
        }
      } catch {
        setError('自定义请求头 JSON 格式有误');
        return;
      }
    }
    const saved = saveAiProviderConfig(draft);
    onSave(saved);
    onClose();
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 text-xs text-[#202132]">
      <div className="space-y-2">
        <label className="block font-semibold text-[#45485f]">生图引擎适配器（可热插拔）</label>
        <div className="grid grid-cols-1 gap-2">
          {providers.map((p) => {
            const active = draft.provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    provider: p.id as AiImageProviderType,
                    apiBaseUrl:
                      p.id === 'openai-compatible' && !prev.apiBaseUrl
                        ? 'https://api.openai.com/v1'
                        : prev.apiBaseUrl,
                  }))
                }
                className={`text-left p-3 rounded-xl border transition ${
                  active
                    ? 'border-[#635bdf] bg-[#eeedff]/70'
                    : 'border-[#e2e3ec] bg-[#ffffff] hover:bg-[#f8f8fc]'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-[13px]">
                  <span>{p.label}</span>
                  {active && <Check className="w-4 h-4 text-[#5952ce]" />}
                </div>
                <p className="text-[11px] text-[#676b82] mt-1 leading-relaxed">{p.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {draft.provider !== 'mock-demo' && (
        <div className="space-y-3 bg-[#ffffff] border border-[#e2e3ec] rounded-xl p-3.5">
          <div>
            <label className="block font-semibold text-[#45485f] mb-1">
              {draft.provider === 'openai-compatible'
                ? 'API Base URL（如 https://api.openai.com/v1）'
                : '自定义生图 Webhook URL'}
            </label>
            <input
              type="url"
              value={draft.apiBaseUrl}
              onChange={(e) => setDraft({ ...draft, apiBaseUrl: e.target.value })}
              placeholder={
                draft.provider === 'openai-compatible'
                  ? 'https://api.openai.com/v1'
                  : 'https://your-server.example.com/api/generate'
              }
              className="w-full px-3 py-2 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] outline-none focus:border-[#5f56da]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#45485f] mb-1">
              API Key（仅保存在当前浏览器 localStorage）
            </label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full px-3 py-2 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] outline-none focus:border-[#5f56da]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#45485f] mb-1">模型名称（Model）</label>
            <input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              placeholder="gpt-image-1 / flux-1-dev / sdxl"
              className="w-full px-3 py-2 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] outline-none focus:border-[#5f56da]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#45485f] mb-1">
              附加请求头（可选 JSON）
            </label>
            <input
              type="text"
              value={draft.customHeadersJson ?? ''}
              onChange={(e) => setDraft({ ...draft, customHeadersJson: e.target.value })}
              placeholder='{"X-Workspace": "pixel-studio"}'
              className="w-full px-3 py-2 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] font-mono text-[11px] outline-none focus:border-[#5f56da]"
            />
          </div>
        </div>
      )}

      <div className="border border-[#e2e3ec] rounded-xl bg-[#ffffff] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSchema((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left font-medium text-[#45485f] hover:bg-[#f8f8fc]"
        >
          <span className="flex items-center gap-1.5">
            <Code2 className="w-4 h-4 text-[#5952ce]" />
            开发者预留接口协议（src/services/aiImageGenerator.ts）
          </span>
          <span className="text-[11px] text-[#5952ce]">{showSchema ? '收起' : '查看协议'}</span>
        </button>
        {showSchema && (
          <pre className="p-3.5 pt-0 text-[11px] font-mono text-[#45485f] overflow-x-auto leading-relaxed whitespace-pre-wrap">
{`// Custom Webhook POST JSON 请求体:
{
  "mode": "txt2img" | "img2img",
  "prompt": "...",
  "negativePrompt": "...",
  "width": 1024, "height": 1024, "count": 1,
  "strength": 0.6, "seed": 12345, "model": "flux-dev",
  "referenceImageDataUrl": "data:image/png;base64,..." // 仅 img2img
}

// 响应体（JSON 或直接返回 image/* 二进制）:
{ "images": [{ "base64": "...", "url": "https://...", "seed": 12345 }] }`}
          </pre>
        )}
      </div>

      {error && (
        <p role="alert" className="text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={() => setDraft({ ...DEFAULT_AI_PROVIDER_CONFIG })}
          className="studio-option flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          恢复默认演示模式
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="studio-option">
            取消
          </button>
          <button type="submit" className="btn-tactile-primary px-4 py-2 rounded-lg font-semibold">
            保存配置
          </button>
        </div>
      </div>
    </form>
  );
};
