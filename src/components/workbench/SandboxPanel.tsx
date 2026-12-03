import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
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

  return (
    <div
      className={`relative flex h-full min-h-[540px] flex-col bg-[#161617] text-zinc-100 ${
        busy && followMode ? 'ring-1 ring-inset ring-[#4F6BF6]/60' : ''
      }`}
    >
      {/* Follow Mode Floating Indicator (only when streaming strip is absent) */}
      {busy && followMode && !stepProgress && (
        <div className="pointer-events-none absolute right-4 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-[#4F6BF6]/40 bg-[#1E1E20]/95 px-3 py-1 text-[11px] font-medium text-[#9DB0FF] shadow-lg">
          <Radio className="h-3 w-3 animate-pulse text-[#6F87FF]" aria-hidden />
          关注中
        </div>
      )}

      {/* Mobile Tab Strip (< md) */}
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#111112] px-3 py-1.5 md:hidden">
        <div className="flex gap-1">
          {(
            [
              ['preview', '预览'],
              ['source', '代码'],
              ['trace', '追踪'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                tab === id ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400 hover:text-zinc-200'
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
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.08] bg-[#1E1E20] text-zinc-300"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      {/* Streaming Status Strip */}
      {busy && stepProgress && (
        <div className="flex items-center justify-between gap-3 border-b border-[#4F6BF6]/25 bg-[#1B2238]/75 px-4 py-2 text-xs tabular-nums text-[#B4C4FF]">
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#6F87FF]" aria-hidden />
            <span className="truncate">
              {stepProgress.step === 'plan'
                ? '正在规划方案'
                : stepProgress.step === 'build'
                  ? stepProgress.attempt === 2
                    ? '正在重试构建 (1/1)'
                    : '正在流式构建应用'
                  : '正在执行自愈修复'}{' '}
              · {stepProgress.message}
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {followMode && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#4F6BF6]/40 bg-[#1E1E20]/90 px-2.5 py-0.5 text-[11px] font-medium text-[#9DB0FF]">
                <Radio className="h-3 w-3 animate-pulse text-[#6F87FF]" aria-hidden />
                关注中
              </span>
            )}
            <span className="font-mono text-[#9DB0FF]">{(stepProgress.elapsedMs / 1000).toFixed(1)}s</span>
          </div>
        </div>
      )}

      {/* Rose Issue Report Floating Banner */}
      {showIssueBanner && (
        <div role="alert" className="border-b border-rose-500/25 bg-[#24171A] px-4 py-2.5 text-rose-200">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-rose-100">
                  沙箱捕获 {project.runtimeErrors.length} 条运行异常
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
                className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] text-rose-200 hover:bg-rose-500/20"
              >
                {errorsExpanded ? <ChevronUp className="h-3 w-3" aria-hidden /> : <ChevronDown className="h-3 w-3" aria-hidden />}
                堆栈 ({project.runtimeErrors.length})
              </button>
              {prevStableVersion !== null && (
                <button
                  type="button"
                  onClick={() => actions.selectVersion(prevStableVersion)}
                  disabled={busy !== null}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.08] bg-[#1E1E20] px-2.5 text-[11px] text-zinc-200 hover:bg-[#27272A] disabled:opacity-45"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden />
                  回退 v{prevStableVersion}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.08] bg-[#1E1E20] px-2.5 text-[11px] text-zinc-200 hover:bg-[#27272A]"
              >
                <History className="h-3 w-3" aria-hidden />
                对比
              </button>
              <Btn variant="danger" className="h-7 px-3 text-[11px]" onClick={actions.fix} disabled={fixesLeft <= 0 || busy !== null}>
                {busy === 'fix' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Wrench className="h-3 w-3" aria-hidden />}
                {fixesLeft > 0 ? `自动修复（剩余 ${fixesLeft}）` : '已达修复上限'}
              </Btn>
              <button
                type="button"
                aria-label="忽略错误提示"
                onClick={() => setDismissedSig(errorSig)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-rose-300/70 hover:bg-rose-500/15 hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          </div>

          {errorsExpanded && (
            <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-rose-500/20 bg-[#191113] p-2.5 font-mono text-[11px] text-rose-200">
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
              ? 'flex h-full items-start justify-center overflow-auto bg-[#161617] p-4'
              : 'hidden'
          }
        >
          {sandboxDoc && run ? (
            <div
              className={
                viewport === 'mobile'
                  ? 'relative h-[760px] w-[390px] max-h-full shrink-0 overflow-hidden rounded-[28px] border-[6px] border-[#27272A] bg-white shadow-2xl'
                  : 'relative h-full min-h-[560px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-white shadow-2xl'
              }
            >
              {project.qaStatus === 'running' && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-4 bg-[#161617] p-6 animate-pulse"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-6 w-40 rounded-lg bg-[#27272A]" />
                    <div className="h-8 w-24 rounded-full bg-[#27272A]" />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="h-20 rounded-xl bg-[#1E1E20]" />
                    <div className="h-20 rounded-xl bg-[#1E1E20]" />
                    <div className="h-20 rounded-xl bg-[#1E1E20]" />
                  </div>
                  <div className="flex-1 rounded-2xl bg-[#1E1E20]" />
                </div>
              )}
              <iframe
                key={run.runId}
                title="应用预览沙箱"
                srcDoc={sandboxDoc}
                sandbox="allow-scripts allow-forms allow-modals"
                className="h-full w-full border-0"
              />
            </div>
          ) : busy !== null && stepProgress ? (
            <BuildingSkeleton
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

function BuildingSkeleton({
  progress,
  waitingSec,
  onViewSource,
}: {
  progress: StepProgress;
  waitingSec: number;
  onViewSource: () => void;
}) {
  return (
    <div className="relative flex h-full min-h-[520px] w-full flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#1B1B1D] p-6">
      {/* Skeleton Header */}
      <div className="flex items-center justify-between gap-4 animate-pulse">
        <div className="space-y-2">
          <div className="h-5 w-44 rounded-lg bg-[#27272A]" />
          <div className="h-3 w-64 rounded bg-[#232326]" />
        </div>
        <div className="h-8 w-24 rounded-full bg-[#27272A]" />
      </div>

      {/* Skeleton Metric Cards */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 animate-pulse">
        <div className="h-24 rounded-2xl bg-[#222225] p-4">
          <div className="h-3 w-16 rounded bg-[#2C2C31]" />
          <div className="mt-4 h-6 w-20 rounded bg-[#2C2C31]" />
        </div>
        <div className="h-24 rounded-2xl bg-[#222225] p-4">
          <div className="h-3 w-16 rounded bg-[#2C2C31]" />
          <div className="mt-4 h-6 w-24 rounded bg-[#2C2C31]" />
        </div>
        <div className="h-24 rounded-2xl bg-[#222225] p-4">
          <div className="h-3 w-16 rounded bg-[#2C2C31]" />
          <div className="mt-4 h-6 w-16 rounded bg-[#2C2C31]" />
        </div>
      </div>

      {/* Skeleton Main Body */}
      <div className="mt-4 grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 animate-pulse">
        <div className="rounded-2xl bg-[#222225] p-4 space-y-3">
          <div className="h-4 w-28 rounded bg-[#2C2C31]" />
          <div className="h-14 rounded-xl bg-[#27272B]" />
          <div className="h-14 rounded-xl bg-[#27272B]" />
        </div>
        <div className="rounded-2xl bg-[#222225] p-4 space-y-3">
          <div className="h-4 w-32 rounded bg-[#2C2C31]" />
          <div className="h-14 rounded-xl bg-[#27272B]" />
          <div className="h-14 rounded-xl bg-[#27272B]" />
        </div>
      </div>

      {/* Live Progress Floating Card */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#161617]/95 px-4 py-3 shadow-xl">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 text-xs font-medium text-zinc-100">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6F87FF]" aria-hidden />
            {progress.step === 'plan'
              ? '正在拆解结构化方案…'
              : progress.attempt === 2
                ? '正在自动重试构建单文件应用…'
                : '正在构建单文件应用…'}
          </p>
          <p className="truncate font-mono text-[11px] tabular-nums text-zinc-400">
            {progress.message} · {(progress.elapsedMs / 1000).toFixed(1)}s
          </p>
          {waitingSec >= 15 && (
            <p className={`text-[11px] ${waitingSec >= 45 ? 'text-amber-300' : 'text-[#9DB0FF]'}`}>
              {waitingSec >= 45
                ? `已等待 ${waitingSec}s，上游响应较慢，可切换项目重置或继续等待。`
                : `模型思考中（已等待 ${waitingSec}s），通常会在 15~45s 内开始输出源码。`}
            </p>
          )}
        </div>
        {progress.step !== 'plan' && (
          <Btn variant="outline" onClick={onViewSource}>
            查看实时源码流 →
          </Btn>
        )}
      </div>
    </div>
  );
}

function EmptyGuide({ autoRun }: { autoRun: boolean }) {
  const steps = autoRun
    ? ['在左侧输入需求或点选模板，点击「一键生成」', '自动完成方案拆解与单文件应用构建', '在右侧实时交互预览，并完成 3 项质量门禁校验']
    : ['在左侧输入需求并点击「生成方案」', '在方案审批卡勾选功能点并点击「批准执行」', '自动完成应用构建，并在右侧实时交互预览'];

  return (
    <div className="mt-[10vh] w-full max-w-md rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-6 shadow-xl">
      <p className="text-xs font-medium text-zinc-400">准备就绪</p>
      <h2 className="mt-1.5 text-xl font-semibold leading-tight text-zinc-100">三步生成一个可运行的单文件应用</h2>
      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex items-start gap-3 text-[13px] leading-relaxed text-zinc-300">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#4F6BF6]/15 font-mono text-[11px] font-medium text-[#8FA4FF]">
              {i + 1}
            </span>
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
        <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#161617] p-6 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#6F87FF]" aria-hidden />
          <p className="font-mono text-xs tabular-nums text-zinc-200">
            {streaming.message} · {(streaming.elapsedMs / 1000).toFixed(1)}s
          </p>
          <p className="text-xs text-zinc-500">模型输出正文首包后，将在此实时渲染流式源码。</p>
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center bg-[#161617] p-6 text-[13px] text-zinc-500">
        尚未生成源码，构建后可在此只读查看与复制完整代码。
      </div>
    );
  }

  const lines = displayCode.split('\n');
  return (
    <div className="flex h-full flex-col bg-[#161617]">
      {isStreaming && streaming && (
        <div className="flex items-center justify-between border-b border-[#4F6BF6]/25 bg-[#1B2238]/75 px-4 py-2 font-mono text-[11px] tabular-nums text-[#B4C4FF]">
          <span className="flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin text-[#6F87FF]" aria-hidden />
            流式输出源码中 · {streaming.chars} 字符 · {lines.length} 行
          </span>
          <span className="text-[#9DB0FF]">{(streaming.elapsedMs / 1000).toFixed(1)}s</span>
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
          className="absolute right-4 top-3 z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-[#242427] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-[#2E2E32] hover:text-white"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden /> 复制源码
        </button>
        <pre className="h-full max-h-[calc(100vh-52px)] overflow-auto bg-[#161617] py-4 font-mono text-[12px] leading-[1.6] text-zinc-200">
          {lines.map((l, i) => (
            <div key={i} className="flex hover:bg-white/[0.03]">
              <span className="w-12 shrink-0 select-none pr-4 text-right text-zinc-600">{i + 1}</span>
              <span className="whitespace-pre-wrap break-all pr-4">{l}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

const STEP_LABEL: Record<string, string> = { plan: '方案', build: '构建', fix: '修复', qa: '质检' };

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
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : project.qaStatus === 'fail'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-white/[0.06] text-zinc-400 border-white/[0.08]';

  return (
    <div className="h-full max-h-[calc(100vh-52px)] space-y-4 overflow-auto bg-[#161617] p-4">
      <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20]">
        <header className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <h3 className="text-sm font-semibold text-zinc-100">质量门禁与断言</h3>
          <div className="flex items-center gap-2">
            {renderMs !== null && (
              <span className="font-mono text-xs tabular-nums text-zinc-400">首屏 {renderMs} ms</span>
            )}
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${gateCls}`}>{gateLabel}</span>
          </div>
        </header>
        <ul>
          {project.assertions.map((a) => (
            <li key={a.id} className="flex items-start gap-3 border-b border-white/[0.05] px-4 py-3 last:border-0">
              {a.status === 'pass' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="通过" />
              ) : a.status === 'fail' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-label="失败" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-600" aria-label="待检测" />
              )}
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-zinc-100">{a.name}</p>
                <p className="text-xs text-zinc-400">{a.detail}</p>
              </div>
            </li>
          ))}
        </ul>
        {project.runtimeErrors.length > 0 && (
          <div className="border-t border-rose-500/20 bg-[#24171A] px-4 py-3 font-mono text-[11px] text-rose-300">
            {project.runtimeErrors.map((e, i) => (
              <p key={i} className="break-all">
                ✗ {e.message}
              </p>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20]">
        <header className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <h3 className="text-sm font-semibold text-zinc-100">执行轨迹与各步耗时</h3>
          <span className="font-mono text-xs tabular-nums text-zinc-400">
            {traces.length} 步 · 合计 {(total / 1000).toFixed(2)}s{hasTokens ? ` · ${totalTokens} tok` : ''}
          </span>
        </header>
        {traces.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-zinc-500">暂无运行记录。</p>
        ) : (
          <ol>
            {[...traces].reverse().map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[48px_1fr_88px] items-center gap-3 border-b border-white/[0.05] px-4 py-2.5 last:border-0"
              >
                <span className={`text-xs font-medium ${t.status === 'ok' ? 'text-[#8FA4FF]' : 'text-rose-400'}`}>
                  {STEP_LABEL[t.step] ?? t.step}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] text-zinc-100">
                    {t.label}
                    {t.status === 'error' && <span className="ml-2 text-xs text-rose-400">失败</span>}
                  </p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {new Date(t.startedAt).toLocaleTimeString()} · {t.provider}
                    {t.fallback ? '（降级）' : ''} · {t.detail}
                  </p>
                  <div className="mt-1.5 h-1 rounded-full bg-[#27272A]">
                    <div
                      className={`h-1 rounded-full ${t.status === 'ok' ? 'bg-[#4F6BF6]' : 'bg-rose-500'}`}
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
