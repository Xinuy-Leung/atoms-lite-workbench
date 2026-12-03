import { useEffect, useMemo, useState } from 'react';
import { Check, Download, GitCompare, RotateCcw, X } from 'lucide-react';
import type { Snapshot } from '@/lib/types';
import { Btn } from './Btn';

interface HistoryDrawerProps {
  open: boolean;
  snapshots: Snapshot[];
  activeVersion: number | null;
  initialCompare?: { base: number | null; target: number } | null;
  busy: boolean;
  onSelectVersion: (version: number) => void;
  onDownloadSnapshot: (snapshot: Snapshot) => void;
  onClose: () => void;
}

interface DiffLine {
  type: 'context' | 'add' | 'del';
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

function computeLineDiff(baseCode: string, targetCode: string): DiffLine[] {
  const a = baseCode ? baseCode.split('\n') : [];
  const b = targetCode ? targetCode.split('\n') : [];

  if (a.length * b.length > 250_000) {
    return b.map((text, idx) => ({ type: 'context', text, oldLine: idx + 1, newLine: idx + 1 }));
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'context', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i], oldLine: i + 1, newLine: null });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j], oldLine: null, newLine: j + 1 });
      j += 1;
    }
  }
  while (i < m) {
    out.push({ type: 'del', text: a[i], oldLine: i + 1, newLine: null });
    i += 1;
  }
  while (j < n) {
    out.push({ type: 'add', text: b[j], oldLine: null, newLine: j + 1 });
    j += 1;
  }
  return out;
}

const SOURCE_BADGE: Record<Snapshot['source'], string> = {
  build: 'bg-blue-500/15 text-blue-300',
  fix: 'bg-emerald-500/15 text-emerald-300',
  drill: 'bg-rose-500/15 text-rose-300',
};

export function HistoryDrawer({
  open,
  snapshots,
  activeVersion,
  initialCompare,
  busy,
  onSelectVersion,
  onDownloadSnapshot,
  onClose,
}: HistoryDrawerProps) {
  const ordered = useMemo(() => [...snapshots].reverse(), [snapshots]);
  const [targetVersion, setTargetVersion] = useState<number | null>(activeVersion);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [changesOnly, setChangesOnly] = useState(true);

  useEffect(() => {
    if (!open) return;
    const requestedTarget =
      initialCompare && snapshots.some((s) => s.version === initialCompare.target)
        ? initialCompare.target
        : null;
    const latest = requestedTarget ?? activeVersion ?? ordered[0]?.version ?? null;
    setTargetVersion(latest);
    if (
      requestedTarget !== null &&
      initialCompare?.base !== undefined &&
      (initialCompare.base === null || snapshots.some((s) => s.version === initialCompare.base))
    ) {
      setBaseVersion(initialCompare.base);
      return;
    }
    const idx = snapshots.findIndex((s) => s.version === latest);
    const prev = idx > 0 ? snapshots[idx - 1].version : null;
    setBaseVersion(prev);
  }, [open, activeVersion, initialCompare, ordered, snapshots]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const targetSnap = snapshots.find((s) => s.version === targetVersion) ?? ordered[0] ?? null;
  const baseSnap = baseVersion !== null ? snapshots.find((s) => s.version === baseVersion) ?? null : null;

  const diffLines = useMemo(() => {
    if (!targetSnap) return [];
    return computeLineDiff(baseSnap?.code ?? '', targetSnap.code);
  }, [baseSnap, targetSnap]);

  const addedCount = useMemo(() => diffLines.filter((d) => d.type === 'add').length, [diffLines]);
  const deletedCount = useMemo(() => diffLines.filter((d) => d.type === 'del').length, [diffLines]);

  const visibleDiffLines = useMemo(() => {
    if (!changesOnly || !baseSnap || addedCount + deletedCount === 0) {
      return diffLines.map((line, idx) => ({ kind: 'line' as const, line, key: idx }));
    }
    const keep = new Set<number>();
    diffLines.forEach((line, idx) => {
      if (line.type !== 'context') {
        for (let k = Math.max(0, idx - 3); k <= Math.min(diffLines.length - 1, idx + 3); k += 1) {
          keep.add(k);
        }
      }
    });
    const out: Array<{ kind: 'line'; line: DiffLine; key: number } | { kind: 'gap'; hidden: number; key: string }> = [];
    let skipped = 0;
    diffLines.forEach((line, idx) => {
      if (keep.has(idx)) {
        if (skipped > 0) {
          out.push({ kind: 'gap', hidden: skipped, key: `gap-${idx}` });
          skipped = 0;
        }
        out.push({ kind: 'line', line, key: idx });
      } else {
        skipped += 1;
      }
    });
    if (skipped > 0) {
      out.push({ kind: 'gap', hidden: skipped, key: 'gap-end' });
    }
    return out;
  }, [addedCount, baseSnap, changesOnly, deletedCount, diffLines]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="版本历史与对比"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col border-l border-zinc-800 bg-[#0D0E12] text-zinc-100 shadow-2xl">
        {/* Header */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-800 px-4">
          <div className="flex items-center gap-2.5">
            <GitCompare className="h-4 w-4 text-blue-400" aria-hidden />
            <h2 className="text-sm font-semibold">版本快照历史与行级 Diff</h2>
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
              {snapshots.length} / 5 快照
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        {/* Body */}
        {!snapshots.length ? (
          <div className="flex flex-1 items-center justify-center p-8 text-xs text-zinc-500">
            暂无构建快照，生成应用后可在此对比版本差异与一键切换。
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            {/* Version List */}
            <aside className="max-h-48 shrink-0 space-y-1.5 overflow-y-auto border-b border-zinc-800 bg-[#0A0B0E] p-3 md:max-h-none md:w-72 md:border-b-0 md:border-r">
              {ordered.map((s) => {
                const selected = targetSnap?.version === s.version;
                const isCurrent = activeVersion === s.version;
                return (
                  <button
                    key={s.version}
                    type="button"
                    onClick={() => {
                      setTargetVersion(s.version);
                      const idx = snapshots.findIndex((item) => item.version === s.version);
                      setBaseVersion(idx > 0 ? snapshots[idx - 1].version : null);
                    }}
                    className={`flex w-full flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors ${
                      selected
                        ? 'border-blue-500/50 bg-[#14161D]'
                        : 'border-zinc-800/70 bg-[#101116] hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-medium text-zinc-100">{s.label}</span>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${SOURCE_BADGE[s.source]}`}>
                        {s.source}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                      <span>
                        {new Date(s.createdAt).toLocaleTimeString()} · {s.code.split('\n').length} 行
                      </span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <Check className="h-3 w-3" aria-hidden /> 当前
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Diff Pane */}
            {targetSnap && (
              <div className="flex min-w-0 flex-1 flex-col bg-[#0A0B0E]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-[#0D0E12] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="text-zinc-500">基准:</span>
                    <select
                      aria-label="选择基准版本"
                      value={baseVersion ?? ''}
                      onChange={(e) => setBaseVersion(e.target.value ? Number(e.target.value) : null)}
                      className="h-7 rounded border border-zinc-800 bg-[#101116] px-2 text-xs text-zinc-200 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="">空白基线</option>
                      {snapshots
                        .filter((s) => s.version !== targetSnap.version)
                        .map((s) => (
                          <option key={s.version} value={s.version}>
                            {s.label}
                          </option>
                        ))}
                    </select>
                    <span className="text-zinc-500">→ {targetSnap.label}</span>
                    <span className="text-emerald-400">+{addedCount}</span>
                    <span className="text-rose-400">-{deletedCount}</span>
                    {baseSnap && addedCount + deletedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setChangesOnly((v) => !v)}
                        className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                          changesOnly
                            ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                            : 'border-zinc-800 bg-[#101116] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {changesOnly ? '仅看变更' : '显示全文'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Btn
                      variant="outline"
                      className="h-7 px-2.5 text-[11px]"
                      onClick={() => onDownloadSnapshot(targetSnap)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden /> 导出
                    </Btn>
                    <Btn
                      className="h-7 px-2.5 text-[11px]"
                      disabled={busy || activeVersion === targetSnap.version}
                      onClick={() => {
                        onSelectVersion(targetSnap.version);
                        onClose();
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                      {activeVersion === targetSnap.version ? '当前已激活' : `切换到 v${targetSnap.version}`}
                    </Btn>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-auto font-mono text-[12px] leading-[1.6]">
                  {visibleDiffLines.map((item) => {
                    if (item.kind === 'gap') {
                      return (
                        <div key={item.key} className="border-y border-zinc-800/70 bg-zinc-900/50 px-4 py-1 text-[11px] text-zinc-500">
                          ··· 折叠 {item.hidden} 行未改动上下文 ···
                        </div>
                      );
                    }
                    const line = item.line;
                    const rowCls =
                      line.type === 'add'
                        ? 'bg-emerald-500/10 text-emerald-200'
                        : line.type === 'del'
                          ? 'bg-rose-500/10 text-rose-200'
                          : 'text-zinc-400';
                    const sign = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';
                    const signCls =
                      line.type === 'add'
                        ? 'text-emerald-400'
                        : line.type === 'del'
                          ? 'text-rose-400'
                          : 'text-zinc-600';
                    return (
                      <div key={item.key} className={`flex px-2 ${rowCls}`}>
                        <span className="w-10 shrink-0 select-none pr-2 text-right text-zinc-600">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-10 shrink-0 select-none pr-2 text-right text-zinc-600">
                          {line.newLine ?? ''}
                        </span>
                        <span className={`w-4 shrink-0 select-none ${signCls}`}>{sign}</span>
                        <span className="whitespace-pre-wrap break-all">{line.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
