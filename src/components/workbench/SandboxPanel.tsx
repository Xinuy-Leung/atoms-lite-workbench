import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  ExternalLink,
  History,
  Loader2,
  Radio,
  RotateCcw,
  RotateCw,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { MAX_FIXES, type StepProgress, type Viewport, type Workbench } from '@/hooks/useWorkbench';
import { Btn } from './Btn';
import type { WorkspaceTab } from './TopBar';

interface SandboxPanelProps {
  wb: Workbench;
  tab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  viewport: Viewport;
  followMode: boolean;
  waitingSec: number;
  onOpenHistory: () => void;
}

export function SandboxPanel({
  wb,
  tab,
  onTabChange,
  viewport,
  followMode,
  waitingSec,
  onOpenHistory,
}: SandboxPanelProps) {
  const { project, activeSnapshot, busy, stepProgress, run, sandboxDoc, actions } = wb;
  const fixesLeft = MAX_FIXES - project.fixCount;
  const [errorsExpanded, setErrorsExpanded] = useState(false);
  const [dismissedSig, setDismissedSig] = useState<string | null>(null);

  const switchedToCodeRef = useRef(false);
  const wasStreamingBuildRef = useRef(false);
  const prevVersionRef = useRef<number | null>(activeSnapshot?.version ?? null);
  const prevProjectIdRef = useRef<string>(project.id);

  useEffect(() => {
    if (prevProjectIdRef.current !== project.id) {
      prevProjectIdRef.current = project.id;
      prevVersionRef.current = activeSnapshot?.version ?? null;
      switchedToCodeRef.current = false;
      wasStreamingBuildRef.current = false;
      setDismissedSig(null);
      setErrorsExpanded(false);
    }
  }, [activeSnapshot?.version, project.id]);

  // Follow Mode: jump to Code when streaming starts; jump back to Preview when build/fix completes.
  useEffect(() => {
    if (busy !== 'build' && busy !== 'fix') {
      switchedToCodeRef.current = false;
      return;
    }
    wasStreamingBuildRef.current = true;
    if (followMode && !switchedToCodeRef.current && stepProgress?.code) {
      switchedToCodeRef.current = true;
      onTabChange('source');
    }
  }, [busy, followMode, onTabChange, stepProgress?.code]);

  useEffect(() => {
    const curVer = activeSnapshot?.version ?? null;
    if (curVer !== null && curVer !== prevVersionRef.current) {
      prevVersionRef.current = curVer;
      if (followMode && wasStreamingBuildRef.current) {
        onTabChange('preview');
      }
      wasStreamingBuildRef.current = false;
    }
  }, [activeSnapshot?.version, followMode, onTabChange]);

  const errorSig = useMemo(
    () => `${project.activeVersion ?? 'none'}:${project.runtimeErrors.map((e) => e.message).join('|')}`,
    [project.activeVersion, project.runtimeErrors],
  );
  const showIssueBanner = project.runtimeErrors.length > 0 && dismissedSig !== errorSig;

  const prevStableVersion = useMemo(() => {
    if (!activeSnapshot || project.snapshots.length < 2) return null;
    const idx = project.snapshots.findIndex((s) => s.version === activeSnapshot.version);
    if (idx > 0) return project.snapshots[idx - 1].version;
    return project.snapshots[0]?.version !== activeSnapshot.version ? project.snapshots[0].version : null;
  }, [activeSnapshot, project.snapshots]);

  const handleOpenNewTab = () => {
    if (!activeSnapshot) return;
    const blob = new Blob([activeSnapshot.code], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      URL.revokeObjectURL(url);
      toast.info('浏览器拦截了新标签页弹窗，请允许弹出窗口或点击右上角导出 .html');
      return;
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div
      className={`relative flex h-full min-h-[540px] flex-col bg-[#0A0B0E] text-zinc-100 ${
        busy && followMode ? 'ring-2 ring-inset ring-blue-500/80' : ''
      }`}
    >
      {/* Follow Mode Floating Indicator */}
      {busy && followMode && (
        <div className="pointer-events-none absolute right-4 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-blue-500/50 bg-[#0D0E12]/95 px-2.5 py-1 font-mono text-[10px] text-blue-300 shadow-lg">
          <Radio className="h-3 w-3 animate-pulse text-blue-400" aria-hidden />
          关注中 · Follow Mode
        </div>
      )}

      {/* Mobile Tab Strip (< md) */}
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-[#0D0E12] px-3 py-1.5 md:hidden">
        <div className="flex gap-1">
          {(
            [
              ['preview', 'Preview'],
              ['source', 'Code'],
              ['trace', 'Trace'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                tab === id ? 'bg-[#14161D] text-zinc-100' : 'text-zinc-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {activeSnapshot && (
          <button
            type="button"
            onClick={actions.rerun}
            aria-label="重新运行沙箱"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-zinc-800 text-zinc-300"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      {/* Sub Toolbar on Desktop Preview */}
      {tab === 'preview' && activeSnapshot && (
        <div className="hidden h-9 shrink-0 items-center justify-between border-b border-zinc-800/80 bg-[#0D0E12] px-4 md:flex">
          <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
            <span>sandbox://preview/{activeSnapshot.label}</span>
            <span className="text-zinc-600">·</span>
            <span>{viewport === 'mobile' ? '390 × 760' : 'Desktop 100%'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenNewTab}
              aria-label="在新标签页打开预览"
              className="inline-flex h-6 items-center gap-1 rounded border border-zinc-800 bg-[#101116] px-2 text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
            >
              <ExternalLink className="h-3 w-3" aria-hidden />
              新标签页打开
            </button>
            <button
              type="button"
              onClick={actions.rerun}
              aria-label="重新运行沙箱"
              className="inline-flex h-6 items-center gap-1 rounded border border-zinc-800 bg-[#101116] px-2 text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
            >
              <RotateCw className="h-3 w-3" aria-hidden />
              重跑沙箱
            </button>
          </div>
        </div>
      )}

      {/* Streaming Status Strip */}
      {busy && stepProgress && (
        <div className="flex items-center justify-between gap-3 border-b border-blue-500/25 bg-blue-500/10 px-4 py-2 font-mono text-xs tabular-nums text-blue-200">
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-400" aria-hidden />
            <span className="truncate">
              {stepProgress.step === 'plan'
                ? '01 PM 规划中'
                : stepProgress.step === 'build'
                  ? stepProgress.attempt === 2
                    ? '02 工程师重试构建 (1/1)'
                    : '02 工程师流式构建中'
                  : '03 QA 自愈修复中'}{' '}
              · {stepProgress.message}
            </span>
          </span>
          <span className="shrink-0 text-blue-300">{(stepProgress.elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      )}

      {/* Rose Issue Report Floating Banner */}
      {showIssueBanner && (
        <div role="alert" className="border-b border-rose-500/40 bg-[#1B1214] px-4 py-2.5 text-rose-200">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-rose-100">
                  Issue Report · 沙箱捕获 {project.runtimeErrors.length} 条运行异常
                </p>
                <p className="truncate font-mono text-[11px] text-rose-300/90">
                  {project.runtimeErrors[0].message}
                  {project.runtimeErrors[0].source ? ` @${project.runtimeErrors[0].source}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setErrorsExpanded((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 text-[11px] text-rose-200 hover:bg-rose-500/20"
              >
                {errorsExpanded ? <ChevronUp className="h-3 w-3" aria-hidden /> : <ChevronDown className="h-3 w-3" aria-hidden />}
                堆栈 ({project.runtimeErrors.length})
              </button>
              {prevStableVersion !== null && (
                <button
                  type="button"
                  onClick={() => actions.selectVersion(prevStableVersion)}
                  disabled={busy !== null}
                  className="inline-flex h-7 items-center gap-1 rounded border border-zinc-700 bg-[#101116] px-2 text-[11px] text-zinc-200 hover:border-zinc-500 disabled:opacity-45"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden />
                  回退 v{prevStableVersion}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex h-7 items-center gap-1 rounded border border-zinc-700 bg-[#101116] px-2 text-[11px] text-zinc-200 hover:border-zinc-500"
              >
                <History className="h-3 w-3" aria-hidden />
                对比
              </button>
              <Btn variant="danger" className="h-7 px-2.5 text-[11px]" onClick={actions.fix} disabled={fixesLeft <= 0 || busy !== null}>
                {busy === 'fix' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Wrench className="h-3 w-3" aria-hidden />}
                {fixesLeft > 0 ? `一键 Resolve（剩余 ${fixesLeft}）` : '已达修复上限'}
              </Btn>
              <button
                type="button"
                aria-label="忽略错误提示"
                onClick={() => setDismissedSig(errorSig)}
                className="flex h-7 w-7 items-center justify-center rounded text-rose-300/70 hover:bg-rose-500/15 hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          </div>

          {errorsExpanded && (
            <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto rounded border border-rose-500/25 bg-[#120C0E] p-2.5 font-mono text-[11px] text-rose-200">
              {project.runtimeErrors.map((err, i) => (
                <li key={i} className="break-all">
                  <span className="text-rose-400">#{i + 1}</span> {err.message}
                  {err.source ? <span className="text-rose-400/70"> ({err.source})</span> : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Main Content */}
      <div className="min-h-0 flex-1">
        {/* Keep <iframe> alive across tab switches */}
        <div
          className={
            tab === 'preview'
              ? 'flex h-full items-start justify-center overflow-auto bg-[#07080A] p-4'
              : 'hidden'
          }
        >
          {sandboxDoc && run ? (
            <div
              className={
                viewport === 'mobile'
                  ? 'h-[760px] w-[390px] max-h-full shrink-0 overflow-hidden rounded-[28px] border-[6px] border-zinc-800 bg-white shadow-2xl'
                  : 'h-full min-h-[560px] w-full overflow-hidden rounded-lg border border-zinc-800 bg-white shadow-2xl'
              }
            >
              <iframe
                key={run.runId}
                title="应用预览沙箱"
                srcDoc={sandboxDoc}
                sandbox="allow-scripts allow-forms allow-modals"
                className="h-full w-full border-0"
              />
            </div>
          ) : busy !== null && stepProgress ? (
            <BuildingGuide
              progress={stepProgress}
              waitingSec={waitingSec}
              onViewSource={() => onTabChange('source')}
            />
          ) : (
            <EmptyGuide autoRun={wb.autoRun} />
          )}
        </div>

        {tab === 'source' && (
          <SourceView
            code={activeSnapshot?.code ?? null}
            streaming={busy === 'build' || busy === 'fix' ? stepProgress : null}
          />
        )}

        {tab === 'trace' && <TraceView wb={wb} />}
      </div>
    </div>
  );
}

function BuildingGuide({
  progress,
  waitingSec,
  onViewSource,
}: {
  progress: StepProgress;
  waitingSec: number;
  onViewSource: () => void;
}) {
  return (
    <div className="mt-[12vh] w-full max-w-md rounded-xl border border-zinc-800 bg-[#101116] p-6">
      <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-blue-400">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Sandbox · {progress.step}
        {progress.attempt === 2 ? ' (retry 1/1)' : ''}
      </p>
      <h2 className="mt-2 text-lg font-semibold leading-tight text-zinc-100">
        {progress.step === 'plan' ? '正在拆解结构化方案…' : '正在构建单文件应用…'}
      </h2>
      <p className="mt-2 font-mono text-xs tabular-nums text-zinc-400">
        {progress.message} · {(progress.elapsedMs / 1000).toFixed(1)}s
      </p>
      {waitingSec >= 15 && (
        <p
          className={`mt-3 rounded-lg border px-3 py-2 text-xs leading-relaxed ${
            waitingSec >= 45
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              : 'border-blue-500/30 bg-blue-500/10 text-blue-200'
          }`}
        >
          {waitingSec >= 45
            ? `已等待 ${waitingSec}s，上游响应较慢，可切换项目重置或继续等待。`
            : `模型深度思考中（已等待 ${waitingSec}s），通常会在 15~45s 内开始流式吐出源码。`}
        </p>
      )}
      {progress.step !== 'plan' && (
        <Btn variant="outline" className="mt-4" onClick={onViewSource}>
          切到 Code 查看实时源码流 →
        </Btn>
      )}
    </div>
  );
}

function EmptyGuide({ autoRun }: { autoRun: boolean }) {
  const steps = autoRun
    ? ['在左侧输入或点击预设，点击「一键生成」', '自动完成 01 方案拆解 → 02 流式编码', '在此实时交互预览，并完成 3 条门禁质检']
    : ['在左侧输入需求并点击「生成方案」', '在 01 审批卡勾选功能点并点击「批准执行」', '触发 02 编码构建，在此实时交互与自愈'];

  return (
    <div className="mt-[12vh] w-full max-w-md rounded-xl border border-zinc-800/80 bg-[#101116] p-6">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Sandbox · idle</p>
      <h2 className="mt-2 text-xl font-semibold leading-tight text-zinc-100">三步生成一个可运行的单文件应用</h2>
      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-3 text-xs text-zinc-300">
            <span className="font-mono text-xs text-blue-400">0{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function SourceView({ code, streaming }: { code: string | null; streaming: StepProgress | null }) {
  const isStreaming = Boolean(streaming && (streaming.step === 'build' || streaming.step === 'fix'));
  const displayCode = isStreaming && streaming?.code ? streaming.code : code;

  if (!displayCode) {
    if (isStreaming && streaming) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#0A0B0E] p-6 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-blue-400" aria-hidden />
          <p className="font-mono text-xs tabular-nums text-zinc-200">
            {streaming.message} · {(streaming.elapsedMs / 1000).toFixed(1)}s
          </p>
          <p className="text-xs text-zinc-500">模型输出正文首包后，将在此实时渲染流式源码。</p>
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center bg-[#0A0B0E] p-6 text-xs text-zinc-500">
        尚未生成源码，构建后可在此只读查看与复制完整代码。
      </div>
    );
  }

  const lines = displayCode.split('\n');
  return (
    <div className="flex h-full flex-col bg-[#0A0B0E]">
      {isStreaming && streaming && (
        <div className="flex items-center justify-between border-b border-blue-500/25 bg-blue-500/10 px-4 py-2 font-mono text-[11px] tabular-nums text-blue-200">
          <span className="flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin text-blue-400" aria-hidden />
            流式输出源码中 · {streaming.chars} 字符 · {lines.length} 行
          </span>
          <span className="text-blue-300">{(streaming.elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(displayCode).then(
              () => toast.success('源码已复制'),
              () => toast.error('复制失败'),
            )
          }
          className="absolute right-4 top-3 z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-zinc-800 bg-[#14161D] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:text-white"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden /> 复制源码
        </button>
        <pre className="h-full max-h-[calc(100vh-96px)] overflow-auto bg-[#0A0B0E] py-4 font-mono text-[12px] leading-[1.6] text-zinc-200">
          {lines.map((l, i) => (
            <div key={i} className="flex hover:bg-zinc-900/60">
              <span className="w-12 shrink-0 select-none pr-4 text-right text-zinc-600">{i + 1}</span>
              <span className="whitespace-pre-wrap break-all pr-4">{l}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

const STEP_LABEL: Record<string, string> = { plan: 'PLAN', build: 'BUILD', fix: 'FIX', qa: 'QA' };

function TraceView({ wb }: { wb: Workbench }) {
  const { project, renderMs } = wb;
  const traces = project.traces;
  const max = Math.max(1, ...traces.map((t) => t.durationMs));
  const total = traces.reduce((s, t) => s + t.durationMs, 0);
  const hasTokens = traces.some((t) => typeof t.tokens === 'number');
  const totalTokens = traces.reduce((s, t) => s + (t.tokens ?? 0), 0);
  const gateLabel =
    project.qaStatus === 'pass'
      ? '门禁通过'
      : project.qaStatus === 'fail'
        ? '门禁未通过'
        : project.qaStatus === 'running'
          ? '检测中'
          : '未运行';
  const gateCls =
    project.qaStatus === 'pass'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : project.qaStatus === 'fail'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
        : 'bg-zinc-800 text-zinc-400 border-zinc-700';

  return (
    <div className="h-full max-h-[calc(100vh-96px)] space-y-4 overflow-auto bg-[#0A0B0E] p-4">
      <section className="rounded-xl border border-zinc-800/80 bg-[#101116]">
        <header className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
          <h3 className="text-sm font-semibold text-zinc-100">质量门禁 · 确定性断言</h3>
          <div className="flex items-center gap-2">
            {renderMs !== null && (
              <span className="font-mono text-xs tabular-nums text-zinc-400">首屏 {renderMs} ms</span>
            )}
            <span className={`rounded border px-2 py-0.5 font-mono text-[11px] ${gateCls}`}>{gateLabel}</span>
          </div>
        </header>
        <ul>
          {project.assertions.map((a) => (
            <li key={a.id} className="flex items-start gap-3 border-b border-zinc-800/60 px-4 py-3 last:border-0">
              {a.status === 'pass' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="通过" />
              ) : a.status === 'fail' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-label="失败" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-600" aria-label="待检测" />
              )}
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-zinc-100">{a.name}</p>
                <p className="text-xs text-zinc-400">{a.detail}</p>
              </div>
            </li>
          ))}
        </ul>
        {project.runtimeErrors.length > 0 && (
          <div className="border-t border-rose-500/30 bg-[#1B1214] px-4 py-3 font-mono text-[11px] text-rose-300">
            {project.runtimeErrors.map((e, i) => (
              <p key={i} className="break-all">
                ✗ {e.message}
              </p>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800/80 bg-[#101116]">
        <header className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
          <h3 className="text-sm font-semibold text-zinc-100">Run Trace · 各步耗时</h3>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            {traces.length} 步 · 合计 {(total / 1000).toFixed(2)}s{hasTokens ? ` · ${totalTokens} tok` : ''}
          </span>
        </header>
        {traces.length === 0 ? (
          <p className="px-4 py-6 text-xs text-zinc-500">暂无运行记录。</p>
        ) : (
          <ol>
            {[...traces].reverse().map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[56px_1fr_88px] items-center gap-3 border-b border-zinc-800/60 px-4 py-2.5 last:border-0"
              >
                <span className={`font-mono text-[10px] tracking-[0.12em] ${t.status === 'ok' ? 'text-blue-400' : 'text-rose-400'}`}>
                  {STEP_LABEL[t.step]}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-zinc-100">
                    {t.label}
                    {t.status === 'error' && <span className="ml-2 text-xs text-rose-400">失败</span>}
                  </p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {new Date(t.startedAt).toLocaleTimeString()} · {t.provider}
                    {t.fallback ? '（降级）' : ''} · {t.detail}
                  </p>
                  <div className="mt-1.5 h-1 rounded-full bg-zinc-800">
                    <div
                      className={`h-1 rounded-full ${t.status === 'ok' ? 'bg-blue-500' : 'bg-rose-500'}`}
                      style={{ width: `${Math.max(3, (t.durationMs / max) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs text-zinc-100">{t.durationMs} ms</div>
                  {typeof t.tokens === 'number' && <div className="text-[10px] text-zinc-500">{t.tokens} tok</div>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
