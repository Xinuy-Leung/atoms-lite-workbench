import { useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, Loader2 } from 'lucide-react';
import type { HandoffPacket, StageStatus } from '@/lib/types';

export type { StageStatus };

const STATUS_META: Record<StageStatus, { label: string; cls: string }> = {
  waiting: { label: '等待上游', cls: 'bg-[#F4F2EE] text-[#6B6860] border-[#DAD6CE]' },
  ready: { label: '待处理', cls: 'bg-[#E8501F]/10 text-[#E8501F] border-[#E8501F]/40' },
  running: { label: '运行中', cls: 'bg-[#16181D] text-[#F4F2EE] border-[#16181D]' },
  done: { label: '已完成', cls: 'bg-[#1F8A5B]/10 text-[#1F8A5B] border-[#1F8A5B]/40' },
  fallback: { label: '已降级', cls: 'bg-[#B7791F]/10 text-[#B7791F] border-[#B7791F]/40' },
  failed: { label: '未通过', cls: 'bg-[#C8342B]/10 text-[#C8342B] border-[#C8342B]/40' },
};

interface StageCardProps {
  index: string;
  role: string;
  subtitle: string;
  status: StageStatus;
  fallbackReason?: string;
  progress?: { elapsedMs: number; chars: number; message: string } | null;
  handoff: HandoffPacket;
  children: ReactNode;
}

export function StageCard({ index, role, subtitle, status, fallbackReason, progress, handoff, children }: StageCardProps) {
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[status];
  return (
    <section className="rounded-md border border-[#DAD6CE] bg-white" aria-label={role}>
      <header className="flex items-start justify-between gap-3 px-4 pt-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 font-mono text-[11px] font-medium text-[#6B6860]">{index}</span>
          <div>
            <h2 className="text-[15px] font-semibold leading-tight">{role}</h2>
            <p className="mt-0.5 text-xs text-[#6B6860]">{subtitle}</p>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${meta.cls}`}
        >
          {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
          {status === 'fallback' && <AlertTriangle className="h-3 w-3" aria-hidden />}
          {meta.label}
        </span>
      </header>
      <div className="px-4 pb-3 pt-3">
        {status === 'running' && progress && (
          <p className="mb-2.5 flex items-center justify-between gap-2 rounded border border-[#DAD6CE] bg-[#F4F2EE] px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-[#16181D]">
            <span className="truncate">{progress.message}</span>
            <span className="shrink-0 text-[#6B6860]">{(progress.elapsedMs / 1000).toFixed(1)}s</span>
          </p>
        )}
        {status === 'fallback' && fallbackReason && (
          <p className="mb-2.5 flex items-start gap-1.5 rounded border border-[#B7791F]/30 bg-[#B7791F]/[0.08] px-2.5 py-1.5 text-[11px] leading-snug text-[#B7791F]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{fallbackReason}</span>
          </p>
        )}
        {children}
      </div>
      <div className="border-t border-[#DAD6CE]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex h-8 w-full items-center justify-between px-4 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860] transition-colors duration-150 hover:text-[#16181D]"
        >
          <span>Handoff Packet · 交接包</span>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {open && (
          <dl className="space-y-2 bg-[#F4F2EE] px-4 py-3 font-mono text-[11px] leading-relaxed">
            <div>
              <dt className="text-[#6B6860]">goal · 目标</dt>
              <dd className="break-words text-[#16181D]">{handoff.goal}</dd>
            </div>
            <div>
              <dt className="text-[#6B6860]">locked_constraints · 已锁定约束</dt>
              <dd>
                {handoff.lockedConstraints.length ? (
                  <ul className="list-inside list-['–_'] text-[#16181D]">
                    {handoff.lockedConstraints.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-[#6B6860]">（尚无）</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[#6B6860]">upstream_summary · 上游产物摘要</dt>
              <dd className="break-words text-[#16181D]">{handoff.upstreamSummary}</dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}

export function HandoffConnector({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2 py-1.5 pl-5" aria-hidden>
      <span className={`h-4 w-px ${active ? 'bg-[#16181D]' : 'bg-[#DAD6CE]'}`} />
      <span className={`font-mono text-[10px] tracking-[0.14em] ${active ? 'text-[#16181D]' : 'text-[#6B6860]/60'}`}>HANDOFF →</span>
    </div>
  );
}
