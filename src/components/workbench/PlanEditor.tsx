import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { Plan } from '@/lib/types';

const inputCls =
  'w-full rounded-xl border border-white/[0.08] bg-[#161617] px-3 py-1.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-[#4F6BF6]/60 focus:outline-none disabled:opacity-50';

interface PlanEditorProps {
  plan: Plan;
  locked: boolean;
  onChange: (plan: Plan) => void;
}

export function PlanEditor({ plan, locked, onChange }: PlanEditorProps) {
  const [newFeature, setNewFeature] = useState('');
  const [showMeta, setShowMeta] = useState(false);

  if (locked) {
    return (
      <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#161617] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-zinc-100">{plan.title}</p>
          <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-300">
            已批准交接
          </span>
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">{plan.summary}</p>
        <ul className="space-y-1 pt-0.5">
          {plan.features.map((f, idx) => (
            <li key={`${idx}-${f}`} className="flex items-start gap-2 text-[13px] text-zinc-300">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
              <span>{f}</span>
            </li>
          ))}
        </ul>
        {plan.dataModel.length > 0 && (
          <p className="border-t border-white/[0.06] pt-2 font-mono text-[10px] text-zinc-500">
            {plan.dataModel.join(' · ')}
          </p>
        )}
      </div>
    );
  }

  const updateFeature = (index: number, value: string) => {
    const next = [...plan.features];
    next[index] = value;
    onChange({ ...plan, features: next });
  };

  const removeFeature = (index: number) => {
    if (plan.features.length <= 1) return;
    onChange({ ...plan, features: plan.features.filter((_, i) => i !== index) });
  };

  const addFeature = () => {
    const text = newFeature.trim();
    if (!text) return;
    onChange({ ...plan, features: [...plan.features, text] });
    setNewFeature('');
  };

  return (
    <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#161617] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-purple-300">
          方案确认 · 勾选或增删功能点
        </span>
        <span className="text-[11px] text-zinc-400">{plan.features.filter((f) => f.trim()).length} 项功能</span>
      </div>

      <div className="space-y-2">
        <input
          aria-label="应用标题"
          className={`${inputCls} font-semibold`}
          value={plan.title}
          placeholder="应用标题"
          onChange={(e) => onChange({ ...plan, title: e.target.value })}
        />
        <input
          aria-label="一句话摘要"
          className={inputCls}
          value={plan.summary}
          placeholder="一句话产品摘要"
          onChange={(e) => onChange({ ...plan, summary: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-zinc-400">核心功能清单</p>
        <div className="space-y-1.5">
          {plan.features.map((feat, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-purple-500/35 bg-purple-500/15 text-purple-300">
                <Check className="h-3 w-3" aria-hidden />
              </span>
              <input
                aria-label={`功能点 ${idx + 1}`}
                value={feat}
                onChange={(e) => updateFeature(idx, e.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.07] bg-[#1E1E20] px-2.5 text-[13px] text-zinc-100 focus:border-[#4F6BF6]/60 focus:outline-none"
              />
              <button
                type="button"
                aria-label={`删除功能点 ${idx + 1}`}
                disabled={plan.features.length <= 1}
                onClick={() => removeFeature(idx)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1.5 pt-1">
          <input
            aria-label="新增功能点"
            value={newFeature}
            onChange={(e) => setNewFeature(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addFeature();
              }
            }}
            placeholder="补充一条功能需求（Enter 添加）"
            className="h-8 min-w-0 flex-1 rounded-lg border border-dashed border-white/[0.12] bg-[#1E1E20] px-2.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-[#4F6BF6]/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={addFeature}
            disabled={!newFeature.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-[#242427] px-3 text-xs text-zinc-200 hover:bg-[#2E2E32] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" aria-hidden /> 添加
          </button>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowMeta((v) => !v)}
          className="text-[11px] text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline"
        >
          {showMeta ? '收起数据模型与额外约束' : `编辑数据模型与额外约束（${plan.dataModel.length} 模型 / ${plan.constraints.length} 约束）`}
        </button>
        {showMeta && (
          <div className="mt-2 space-y-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-zinc-500">数据模型（每行一条）</span>
              <textarea
                className={`${inputCls} resize-y font-mono text-[11px]`}
                rows={2}
                value={plan.dataModel.join('\n')}
                onChange={(e) => onChange({ ...plan, dataModel: e.target.value.split('\n') })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-zinc-500">补充额外约束（每行一条）</span>
              <textarea
                className={`${inputCls} resize-y font-mono text-[11px]`}
                rows={3}
                value={plan.constraints.join('\n')}
                onChange={(e) => onChange({ ...plan, constraints: e.target.value.split('\n') })}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
