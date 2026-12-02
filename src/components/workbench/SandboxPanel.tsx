import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Copy, Download, Loader2, Monitor, RotateCw, Smartphone, Wrench, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_FIXES, type StepProgress, type Viewport, type Workbench } from '@/hooks/useWorkbench';
import { Btn } from './Btn';

type Tab = 'preview' | 'source' | 'trace';

const TABS: { id: Tab; label: string }[] = [
  { id: 'preview', label: '可视化预览' },
  { id: 'source', label: '生成源码' },
  { id: 'trace', label: 'Run Trace & 质量门禁' },
];

function downloadHtml(name: string, version: number, code: string) {
  const blob = new Blob([code], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|\s]+/g, '-') || 'atoms-lite-app'}-v${version}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export function SandboxPanel({ wb }: { wb: Workbench }) {
  const { project, activeSnapshot, busy, stepProgress, run, sandboxDoc, actions } = wb;
  const [tab, setTab] = useState<Tab>('preview');
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const fixesLeft = MAX_FIXES - project.fixCount;

  return (
    <div className="flex h-full min-h-[640px] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CE] bg-white px-4">
        <div role="tablist" aria-label="沙箱视图" className="flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`relative h-11 px-3 text-[13px] transition-colors duration-150 ${
                tab === t.id ? 'font-semibold text-[#16181D]' : 'text-[#6B6860] hover:text-[#16181D]'
              }`}
            >
              {t.label}
              {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-[#16181D]" />}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 py-2">
          <div className="flex rounded border border-[#DAD6CE] p-0.5" role="group" aria-label="视口切换">
            {([
              ['desktop', Monitor, '桌面视口'],
              ['mobile', Smartphone, '移动端视口'],
            ] as const).map(([v, Icon, label]) => (
              <button
                key={v}
                type="button"
                aria-label={label}
                aria-pressed={viewport === v}
                onClick={() => setViewport(v)}
                className={`flex h-7 w-8 items-center justify-center rounded-[3px] transition-colors duration-150 ${
                  viewport === v ? 'bg-[#16181D] text-[#F4F2EE]' : 'text-[#6B6860] hover:text-[#16181D]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </button>
            ))}
          </div>
          <select
            aria-label="版本快照"
            value={project.activeVersion ?? ''}
            disabled={!project.snapshots.length || busy !== null}
            onChange={(e) => actions.selectVersion(Number(e.target.value))}
            className="h-8 max-w-[180px] rounded border border-[#DAD6CE] bg-white px-2 font-mono text-xs focus:border-[#16181D] focus:outline-none disabled:opacity-50"
          >
            {!project.snapshots.length && <option value="">暂无快照</option>}
            {[...project.snapshots].reverse().map((s) => (
              <option key={s.version} value={s.version}>
                {s.label}
              </option>
            ))}
          </select>
          <Btn variant="outline" onClick={actions.rerun} disabled={!activeSnapshot} aria-label="重新运行沙箱">
            <RotateCw className="h-3.5 w-3.5" aria-hidden />
          </Btn>
          <Btn
            onClick={() => activeSnapshot && downloadHtml(project.name, activeSnapshot.version, activeSnapshot.code)}
            disabled={!activeSnapshot}
          >
            <Download className="h-3.5 w-3.5" aria-hidden /> 下载 .html
          </Btn>
        </div>
      </div>

      {busy && stepProgress && (
        <div className="flex items-center justify-between gap-3 border-b border-[#DAD6CE] bg-[#FAF9F6] px-4 py-2 font-mono text-xs tabular-nums text-[#16181D]">
          <span className="flex items-center gap-2 truncate">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E8501F]" aria-hidden />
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
          <span className="shrink-0 text-[#6B6860]">{(stepProgress.elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      )}

      {project.runtimeErrors.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-[#C8342B]/30 bg-[#C8342B]/[0.08] px-4 py-2.5 text-[#C8342B]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">沙箱捕获 {project.runtimeErrors.length} 条运行时错误</p>
            <p className="truncate font-mono text-[11px]">
              {project.runtimeErrors[0].message}
              {project.runtimeErrors[0].source ? `  @${project.runtimeErrors[0].source}` : ''}
            </p>
          </div>
          <Btn variant="danger" onClick={actions.fix} disabled={fixesLeft <= 0 || busy !== null}>
            {busy === 'fix' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Wrench className="h-3.5 w-3.5" aria-hidden />}
            {fixesLeft > 0 ? `定向修复（剩余 ${fixesLeft} 次）` : '已达修复上限'}
          </Btn>
        </div>
      )}

      <div className="min-h-0 flex-1">
        <div
          className={
            tab === 'preview'
              ? 'flex h-full items-start justify-center overflow-auto bg-[#E9E6E0] p-4'
              : 'hidden'
          }
        >
          {sandboxDoc && run ? (
            <div
              className={
                viewport === 'mobile'
                  ? 'h-[760px] w-[390px] shrink-0 overflow-hidden rounded-[28px] border-[10px] border-[#16181D] bg-white'
                  : 'h-full min-h-[560px] w-full overflow-hidden rounded-md border border-[#DAD6CE] bg-white'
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
          ) : busy === 'build' && stepProgress ? (
            <BuildingGuide progress={stepProgress} onViewSource={() => setTab('source')} />
          ) : (
            <EmptyGuide />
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
  onViewSource,
}: {
  progress: StepProgress;
  onViewSource: () => void;
}) {
  return (
    <div className="mt-[12vh] max-w-md rounded-md border border-[#DAD6CE] bg-white p-6">
      <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E8501F]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Sandbox · building{progress.attempt === 2 ? ' (retry 1/1)' : ''}
      </p>
      <h2 className="mt-2 text-lg font-semibold leading-tight text-[#16181D]">
        正在生成单文件应用…
      </h2>
      <p className="mt-2 font-mono text-xs tabular-nums text-[#6B6860]">
        {progress.message} · {(progress.elapsedMs / 1000).toFixed(1)}s
      </p>
      <Btn variant="outline" className="mt-4" onClick={onViewSource}>
        查看实时源码流 →
      </Btn>
    </div>
  );
}

function EmptyGuide() {
  const steps = ['选择预设场景或描述需求，点击「生成方案」', '微调方案后点击「确认方案」锁定约束', '点击「生成应用」，在此沙箱实时运行与质检'];
  return (
    <div className="mt-[12vh] max-w-md">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">Sandbox · idle</p>
      <h2 className="mt-2 text-2xl font-semibold leading-tight">三步生成一个可运行的单文件应用</h2>
      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-3 text-[13px]">
            <span className="font-mono text-xs text-[#E8501F]">0{i + 1}</span>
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
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#E8501F]" aria-hidden />
          <p className="font-mono text-xs tabular-nums text-[#16181D]">
            {streaming.message} · {(streaming.elapsedMs / 1000).toFixed(1)}s
          </p>
          <p className="text-xs text-[#6B6860]">模型输出正文首包后，将在此实时渲染流式源码。</p>
        </div>
      );
    }
    return <p className="p-6 text-xs text-[#6B6860]">尚未生成源码。</p>;
  }

  const lines = displayCode.split('\n');
  return (
    <div className="flex h-full flex-col">
      {isStreaming && streaming && (
        <div className="flex items-center justify-between border-b border-[#2A2D35] bg-[#1D2027] px-4 py-2 font-mono text-[11px] tabular-nums text-[#E8E4DC]">
          <span className="flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin text-[#E8501F]" aria-hidden />
            流式输出源码中 · {streaming.chars} 字符 · {lines.length} 行
          </span>
          <span className="text-[#9CA3AF]">{(streaming.elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <button
          type="button"
          onClick={() => navigator.clipboard.writeText(displayCode).then(() => toast.success('源码已复制'), () => toast.error('复制失败'))}
          className="absolute right-4 top-3 z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded border border-[#DAD6CE] bg-white px-3 text-xs font-medium text-[#16181D] transition-colors duration-150 hover:bg-[#F4F2EE]"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden /> 复制
        </button>
        <pre className="h-full max-h-[calc(100vh-110px)] overflow-auto bg-[#16181D] py-4 font-mono text-[12px] leading-[1.6] text-[#E8E4DC]">
          {lines.map((l, i) => (
            <div key={i} className="flex">
              <span className="w-12 shrink-0 select-none pr-4 text-right text-[#6B6860]">{i + 1}</span>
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
    project.qaStatus === 'pass' ? '门禁通过' : project.qaStatus === 'fail' ? '门禁未通过' : project.qaStatus === 'running' ? '检测中' : '未运行';
  const gateCls =
    project.qaStatus === 'pass' ? 'bg-[#1F8A5B] text-white' : project.qaStatus === 'fail' ? 'bg-[#C8342B] text-white' : 'bg-[#F4F2EE] text-[#6B6860]';

  return (
    <div className="h-full max-h-[calc(100vh-110px)] overflow-auto p-4">
      <section className="rounded-md border border-[#DAD6CE] bg-white">
        <header className="flex items-center justify-between border-b border-[#DAD6CE] px-4 py-3">
          <h3 className="text-[15px] font-semibold">质量门禁 · 确定性断言</h3>
          <div className="flex items-center gap-2">
            {renderMs !== null && (
              <span className="font-mono text-xs tabular-nums text-[#6B6860]">首屏 {renderMs} ms</span>
            )}
            <span className={`rounded-[3px] px-2 py-0.5 font-mono text-[11px] ${gateCls}`}>{gateLabel}</span>
          </div>
        </header>
        <ul>
          {project.assertions.map((a) => (
            <li key={a.id} className="flex items-start gap-3 border-b border-[#DAD6CE] px-4 py-3 last:border-0">
              {a.status === 'pass' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1F8A5B]" aria-label="通过" />
              ) : a.status === 'fail' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C8342B]" aria-label="失败" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#6B6860]" aria-label="待检测" />
              )}
              <div className="min-w-0">
                <p className="text-[13px] font-medium">{a.name}</p>
                <p className="text-xs text-[#6B6860]">{a.detail}</p>
              </div>
            </li>
          ))}
        </ul>
        {project.runtimeErrors.length > 0 && (
          <div className="border-t border-[#DAD6CE] bg-[#C8342B]/[0.06] px-4 py-3 font-mono text-[11px] text-[#C8342B]">
            {project.runtimeErrors.map((e, i) => (
              <p key={i} className="break-all">
                ✗ {e.message}
              </p>
            ))}
          </div>
        )}
      </section>

      <section className="mt-4 rounded-md border border-[#DAD6CE] bg-white">
        <header className="flex items-center justify-between border-b border-[#DAD6CE] px-4 py-3">
          <h3 className="text-[15px] font-semibold">Run Trace · 各步耗时</h3>
          <span className="font-mono text-xs tabular-nums text-[#6B6860]">
            {traces.length} 步 · 合计 {(total / 1000).toFixed(2)}s{hasTokens ? ` · ${totalTokens} tok` : ''}
          </span>
        </header>
        {traces.length === 0 ? (
          <p className="px-4 py-6 text-xs text-[#6B6860]">暂无运行记录。</p>
        ) : (
          <ol>
            {[...traces].reverse().map((t) => (
              <li key={t.id} className="grid grid-cols-[56px_1fr_84px] items-center gap-3 border-b border-[#DAD6CE] px-4 py-2.5 last:border-0">
                <span className={`font-mono text-[10px] tracking-[0.12em] ${t.status === 'ok' ? 'text-[#16181D]' : 'text-[#C8342B]'}`}>
                  {STEP_LABEL[t.step]}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px]">
                    {t.label}
                    {t.status === 'error' && <span className="ml-2 text-xs text-[#C8342B]">失败</span>}
                  </p>
                  <p className="truncate text-[11px] text-[#6B6860]">
                    {new Date(t.startedAt).toLocaleTimeString()} · {t.provider}
                    {t.fallback ? '（降级）' : ''} · {t.detail}
                  </p>
                  <div className="mt-1 h-1 rounded-full bg-[#F4F2EE]">
                    <div
                      className={`h-1 rounded-full ${t.status === 'ok' ? 'bg-[#16181D]' : 'bg-[#C8342B]'}`}
                      style={{ width: `${Math.max(3, (t.durationMs / max) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs text-[#16181D]">{t.durationMs} ms</div>
                  {typeof t.tokens === 'number' && (
                    <div className="text-[10px] text-[#6B6860]">{t.tokens} tok</div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
