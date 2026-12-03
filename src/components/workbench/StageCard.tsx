import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import type { HandoffPacket, StageStatus } from '@/lib/types';

export type { StageStatus };

const STATUS_META: Record<StageStatus, { label: string; cls: string }> = {
  waiting: { label: '等待上游', cls: 'bg-white/[0.05] text-zinc-500 border-white/[0.06]' },
  ready: { label: '待处理', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/25' },
  running: { label: '运行中', cls: 'bg-[#4F6BF6]/20 text-[#9DB0FF] border-[#4F6BF6]/35' },
  done: { label: '已完成', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25' },
  fallback: { label: '已降级', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/25' },
  failed: { label: '未通过', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/25' },
};

const ROLE_BADGE: Record<string, string> = {
  '01': 'bg-purple-500/15 text-purple-300 border-purple-500/25',
  '02': 'bg-[#4F6BF6]/15 text-[#9DB0FF] border-[#4F6BF6]/25',
  '03': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
};

interface StageCardProps {
  index: string;
  role: string;
  subtitle: string;
  status: StageStatus;
  autoExpand?: boolean;
  summaryText?: string;
  fallbackReason?: string;
  progress?: { elapsedMs: number; chars: number; message: string } | null;
  handoff: HandoffPacket;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function StageCard({
  index,
  role,
  subtitle,
  status,
  autoExpand,
  summaryText,
  fallbackReason,
  progress,
  handoff,
  headerAction,
  children,
}: StageCardProps) {
  const shouldAutoExpand =
    autoExpand ?? (status === 'running' || status === 'ready' || status === 'fallback' || status === 'failed');
  const [bodyOpen, setBodyOpen] = useState(shouldAutoExpand);
  const [handoffOpen, setHandoffOpen] = useState(false);

  useEffect(() => {
    setBodyOpen(shouldAutoExpand);
  }, [shouldAutoExpand]);

  const meta = STATUS_META[status];
  const cardBorder =
    status === 'running'
      ? 'border-[#4F6BF6]/35 bg-[#1F2230]'
      : status === 'failed'
        ? 'border-rose-500/30 bg-[#23191B]'
        : 'border-white/[0.07] bg-[#1E1E20]';

  return (
    <section className={`rounded-2xl border transition-colors ${cardBorder}`} aria-label={role}>
      <header className="flex items-start justify-between gap-2.5 px-3.5 py-3">
        <button
          type="button"
          onClick={() => setBodyOpen((v) => !v)}
          aria-expanded={bodyOpen}
          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
        >
          <span className="mt-0.5 text-zinc-500">
            {bodyOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
          </span>
          <span
            className={`mt-0.5 shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
              ROLE_BADGE[index] ?? 'bg-white/[0.06] text-zinc-300 border-white/[0.08]'
            }`}
          >
            {index}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[13.5px] font-semibold text-zinc-100">{role}</h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-zinc-400">
              {!bodyOpen && summaryText ? summaryText : subtitle}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {!bodyOpen && headerAction}
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}
          >
            {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
            {status === 'fallback' && <AlertTriangle className="h-3 w-3" aria-hidden />}
            {meta.label}
          </span>
        </div>
      </header>

      {bodyOpen && (
        <>
          <div className="border-t border-white/[0.06] px-3.5 pb-3 pt-2.5">
            {status === 'running' && progress && (
              <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#4F6BF6]/30 bg-[#1B2238] px-3 py-1.5 font-mono text-[11px] tabular-nums text-[#B4C4FF]">
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#6F87FF] animate-pulse" aria-hidden />
                  <span className="truncate">{progress.message}</span>
                </span>
                <span className="shrink-0 text-[#9DB0FF]">{(progress.elapsedMs / 1000).toFixed(1)}s</span>
              </div>
            )}

            {status === 'fallback' && fallbackReason && (
              <p className="mb-2.5 flex items-start gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden />
                <span>{fallbackReason}</span>
              </p>
            )}

            {children}
          </div>

          <div className="border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setHandoffOpen((v) => !v)}
              aria-expanded={handoffOpen}
              className="flex h-8 w-full items-center justify-between px-3.5 text-[11px] text-zinc-500 transition-colors hover:text-zinc-200"
            >
              <span>查看交接上下文</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${handoffOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {handoffOpen && (
              <dl className="space-y-2 rounded-b-2xl bg-[#161617] px-3.5 py-2.5 text-xs leading-relaxed">
                <div>
                  <dt className="text-[11px] text-zinc-500">阶段目标</dt>
                  <dd className="break-words text-zinc-200">{handoff.goal}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-zinc-500">锁定约束</dt>
                  <dd>
                    {handoff.lockedConstraints.length ? (
                      <ul className="list-inside list-['–_'] text-zinc-300">
                        {handoff.lockedConstraints.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-zinc-600">（尚无）</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-zinc-500">上游产物摘要</dt>
                  <dd className="break-words text-zinc-300">{handoff.upstreamSummary}</dd>
                </div>
              </dl>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function HandoffConnector({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5 pl-6" aria-hidden>
      <span className={`h-3 w-px ${active ? 'bg-[#4F6BF6]/60' : 'bg-white/[0.08]'}`} />
      <span className={`text-[10px] ${active ? 'text-[#8FA4FF]' : 'text-zinc-600'}`}>
        交接传递
      </span>
    </div>
  );
}
