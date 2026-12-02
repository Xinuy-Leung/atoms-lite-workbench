import type { Plan } from '@/lib/types';

const inputCls =
  'w-full rounded border border-[#DAD6CE] bg-white px-2.5 py-1.5 text-[13px] text-[#16181D] placeholder:text-[#6B6860]/70 focus:border-[#16181D] focus:outline-none disabled:bg-[#F4F2EE] disabled:text-[#6B6860]';

interface PlanEditorProps {
  plan: Plan;
  locked: boolean;
  onChange: (plan: Plan) => void;
}

const LIST_FIELDS: { key: 'features' | 'dataModel' | 'constraints'; label: string; rows: number }[] = [
  { key: 'features', label: '功能清单（每行一项）', rows: 5 },
  { key: 'dataModel', label: '数据模型', rows: 2 },
  { key: 'constraints', label: '约束', rows: 4 },
];

export function PlanEditor({ plan, locked, onChange }: PlanEditorProps) {
  if (locked) {
    return (
      <div className="space-y-2 rounded border border-[#DAD6CE] bg-[#F4F2EE] p-3">
        <p className="text-[13px] font-semibold">{plan.title}</p>
        <p className="text-xs text-[#6B6860]">{plan.summary}</p>
        <ol className="list-inside list-decimal space-y-0.5 text-xs">
          {plan.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ol>
        <p className="font-mono text-[11px] text-[#6B6860]">{plan.dataModel.join(' · ')}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="mb-1 block text-[11px] text-[#6B6860]">应用标题</span>
        <input className={inputCls} value={plan.title} onChange={(e) => onChange({ ...plan, title: e.target.value })} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] text-[#6B6860]">一句话摘要</span>
        <textarea
          className={`${inputCls} resize-none`}
          rows={2}
          value={plan.summary}
          onChange={(e) => onChange({ ...plan, summary: e.target.value })}
        />
      </label>
      {LIST_FIELDS.map((f) => (
        <label key={f.key} className="block">
          <span className="mb-1 block text-[11px] text-[#6B6860]">{f.label}</span>
          <textarea
            className={`${inputCls} resize-y font-mono text-xs`}
            rows={f.rows}
            value={plan[f.key].join('\n')}
            onChange={(e) => onChange({ ...plan, [f.key]: e.target.value.split('\n') })}
          />
        </label>
      ))}
    </div>
  );
}
