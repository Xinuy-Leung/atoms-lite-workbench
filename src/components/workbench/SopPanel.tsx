import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  FlaskConical,
  Hammer,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  Send,
  Sparkles,
  Unlock,
  Wrench,
  XCircle,
} from 'lucide-react';
import { MAX_FIXES, MAX_SNAPSHOTS, type Workbench } from '@/hooks/useWorkbench';
import { buildHandoff, planHandoff, qaHandoff } from '@/lib/agent';
import { SCENARIOS } from '@/lib/presets';
import { Btn } from './Btn';
import { PlanEditor } from './PlanEditor';
import { HandoffConnector, StageCard, type StageStatus } from './StageCard';

interface SopPanelProps {
  wb: Workbench;
  waitingSec: number;
}

const FOLLOW_UP_CHIPS = [
  { label: '补充筛选与搜索', prompt: '补充按关键字实时搜索与状态筛选交互' },
  { label: '增强移动端适配', prompt: '优化 390px 移动端单列布局与触控按钮间距，确保无横向溢出' },
  { label: '完善空状态与校验', prompt: '强化表单输入校验提示、空列表引导文案与本地存储异常兜底' },
];

export function SopPanel({ wb, waitingSec }: SopPanelProps) {
  const { workspace, project, activeSnapshot, busy, stepProgress, autoRun, actions } = wb;
  const [draft, setDraft] = useState(project.requirement);
  const [pendingSubmit, setPendingSubmit] = useState<{ text: string; mode: 'build' | 'plan' } | null>(null);

  useEffect(() => {
    setDraft(project.requirement);
  }, [project.id, project.requirement]);

  useEffect(() => {
    if (!pendingSubmit) return;
    if (project.planConfirmed) {
      actions.unlockPlan();
      return;
    }
    if (project.requirement !== pendingSubmit.text) {
      actions.setRequirement(pendingSubmit.text);
      return;
    }
    const isBuild = pendingSubmit.mode === 'build';
    setPendingSubmit(null);
    actions.setAutoRun(isBuild);
    if (isBuild) {
      void actions.runPipeline();
    } else {
      void actions.generatePlan();
    }
  }, [actions, pendingSubmit, project.planConfirmed, project.requirement]);

  const planFallback = project.stageFallbacks?.plan;
  const buildFallback = project.stageFallbacks?.build;
  const fixFallback = project.stageFallbacks?.fix;

  const pmStatus: StageStatus =
    busy === 'plan'
      ? 'running'
      : project.planConfirmed
        ? planFallback
          ? 'fallback'
          : 'done'
        : project.plan && planFallback
          ? 'fallback'
          : 'ready';
  const engStatus: StageStatus =
    busy === 'build'
      ? 'running'
      : !project.planConfirmed
        ? 'waiting'
        : buildFallback
          ? 'fallback'
          : project.snapshots.length
            ? 'done'
            : 'ready';
  const qaStatus: StageStatus =
    busy === 'fix' || project.qaStatus === 'running'
      ? 'running'
      : !activeSnapshot
        ? 'waiting'
        : project.qaStatus === 'pass'
          ? project.fixCount > 0 && fixFallback
            ? 'fallback'
            : 'done'
          : project.qaStatus === 'fail'
            ? 'failed'
            : 'ready';

  const fixesLeft = MAX_FIXES - project.fixCount;
  const featureCount = project.plan?.features.filter((f) => f.trim()).length ?? 0;

  const handleComposerSubmit = () => {
    const text = draft.trim();
    if (!text || busy !== null) return;
    const mode: 'build' | 'plan' = autoRun ? 'build' : 'plan';
    if (project.planConfirmed || project.requirement !== text) {
      setPendingSubmit({ text, mode });
      if (project.planConfirmed) actions.unlockPlan();
      else actions.setRequirement(text);
      return;
    }
    if (autoRun) void actions.runPipeline();
    else void actions.generatePlan();
  };

  const handleFollowUp = (addon: string) => {
    const base = (draft.trim() || project.requirement.trim()).replace(/\n补充要求：[\s\S]*$/, '');
    const next = base ? `${base}\n补充要求：${addon}` : addon;
    setDraft(next);
  };

  return (
    <div className="flex h-full flex-col bg-[#0A0B0E] text-zinc-100">
      {/* Compact Sidebar Header */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#0D0E12] px-3">
        <select
          aria-label="切换项目"
          value={project.id}
          onChange={(e) => actions.switchProject(e.target.value)}
          className="h-7 min-w-0 flex-1 rounded border border-zinc-800 bg-[#101116] px-2 text-xs text-zinc-200 focus:border-blue-500 focus:outline-none"
        >
          {workspace.projects.map((p) => {
            const latestVersion = p.snapshots[p.snapshots.length - 1]?.version;
            return (
              <option key={p.id} value={p.id}>
                {p.name}
                {latestVersion ? ` · v${latestVersion}` : ''}
              </option>
            );
          })}
        </select>
        <Btn variant="outline" className="h-7 px-2 text-[11px]" onClick={actions.createProject} aria-label="新建项目">
          <Plus className="h-3.5 w-3.5" aria-hidden /> 新建
        </Btn>
      </div>

      {/* Scrollable Collaboration Flow */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {/* User Requirement Bubble / Preset Quick Fill */}
        <div className="rounded-xl border border-blue-500/25 bg-blue-600/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-blue-300">
              Requirement · 当前需求
            </span>
            {!project.requirement.trim() && (
              <span className="font-mono text-[10px] text-zinc-400">可点下方预设快速体验</span>
            )}
          </div>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
            {project.requirement.trim() || '尚未输入需求，请在下方输入框描述应用或点击预设模板。'}
          </p>
          {!project.planConfirmed && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => actions.applyPreset(s.id)}
                  disabled={busy !== null}
                  className={`h-6 rounded border px-2 text-[11px] transition-colors disabled:opacity-45 ${
                    project.requirement === s.requirement
                      ? 'border-blue-500/60 bg-blue-500/20 text-blue-200'
                      : 'border-zinc-800 bg-[#101116] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Stage 01: PM & Architect */}
        <StageCard
          index="01"
          role="PM & Architect"
          subtitle="生成结构化方案 · 勾选与确认锁定"
          status={pmStatus}
          autoExpand={busy === 'plan' || !project.planConfirmed}
          summaryText={
            project.plan
              ? `已批准交接 · ${project.plan.title}（${featureCount} 项功能）`
              : '等待需求提交'
          }
          fallbackReason={pmStatus === 'fallback' ? planFallback : undefined}
          progress={busy === 'plan' ? stepProgress : null}
          handoff={planHandoff(project)}
          headerAction={
            project.planConfirmed ? (
              <button
                type="button"
                onClick={actions.unlockPlan}
                disabled={busy !== null}
                className="rounded border border-zinc-800 bg-[#0A0B0E] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-zinc-700 hover:text-white disabled:opacity-40"
              >
                解锁
              </button>
            ) : undefined
          }
        >
          {project.plan ? (
            <PlanEditor plan={project.plan} locked={project.planConfirmed} onChange={actions.updatePlan} />
          ) : (
            <p className="text-xs text-zinc-500">提交需求后生成包含功能清单、数据模型与约束的方案审批卡。</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {project.planConfirmed ? (
              <Btn variant="outline" onClick={actions.unlockPlan} disabled={busy !== null}>
                <Unlock className="h-3.5 w-3.5" aria-hidden /> 解锁修改
              </Btn>
            ) : (
              <>
                <Btn variant={project.plan ? 'outline' : 'primary'} onClick={actions.generatePlan} disabled={busy !== null || !project.requirement.trim()}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  {pmStatus === 'fallback' ? '重试生成方案' : project.plan ? '重新生成' : '生成方案'}
                </Btn>
                {project.plan && (
                  <Btn variant="primary" onClick={actions.confirmPlan} disabled={busy !== null || featureCount === 0}>
                    <Lock className="h-3.5 w-3.5" aria-hidden /> 批准执行（已选 {featureCount} 项）
                  </Btn>
                )}
              </>
            )}
          </div>
        </StageCard>

        <HandoffConnector active={project.planConfirmed} />

        {/* Stage 02: Full-Stack Engineer */}
        <StageCard
          index="02"
          role="Full-Stack Engineer"
          subtitle="生成可独立运行的单文件 HTML+CSS+JS 应用"
          status={engStatus}
          autoExpand={
            busy === 'build' ||
            (project.planConfirmed && !activeSnapshot) ||
            (Boolean(buildFallback) && !activeSnapshot)
          }
          summaryText={
            activeSnapshot
              ? `当前 ${activeSnapshot.label} · ${activeSnapshot.code.split('\n').length} 行 · ${project.snapshots.length}/${MAX_SNAPSHOTS} 快照`
              : '等待 01 阶段确认方案'
          }
          fallbackReason={engStatus === 'fallback' ? buildFallback : undefined}
          progress={busy === 'build' ? stepProgress : null}
          handoff={buildHandoff(project.planConfirmed ? project.plan : null)}
          headerAction={
            project.planConfirmed && activeSnapshot && busy === null ? (
              <button
                type="button"
                onClick={actions.build}
                className="rounded border border-zinc-800 bg-[#0A0B0E] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-zinc-700 hover:text-white"
              >
                重跑
              </button>
            ) : undefined
          }
        >
          {activeSnapshot ? (
            <p className="font-mono text-[11px] tabular-nums text-zinc-400">
              当前 {activeSnapshot.label} · {activeSnapshot.code.split('\n').length} 行 · 保留 {project.snapshots.length}/{MAX_SNAPSHOTS} 个快照
            </p>
          ) : (
            <p className="text-xs text-zinc-500">
              {project.planConfirmed ? '方案已锁定，点击下方按钮开始生成应用。' : '等待 PM 方案批准后解锁构建。'}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={actions.build} disabled={!project.planConfirmed || busy !== null}>
              <Hammer className="h-3.5 w-3.5" aria-hidden />
              {buildFallback ? '重新构建' : project.snapshots.length ? '按方案重新构建' : '生成应用'}
            </Btn>
            {buildFallback && project.planConfirmed && (
              <Btn variant="amber" onClick={actions.useFallbackBuild} disabled={busy !== null}>
                使用预设继续
              </Btn>
            )}
          </div>
        </StageCard>

        <HandoffConnector active={!!activeSnapshot} />

        {/* Stage 03: QA & Self-Eval */}
        <StageCard
          index="03"
          role="QA & Self-Eval"
          subtitle="确定性质量门禁 · 运行时监听 · 有限次自愈"
          status={qaStatus}
          summaryText={
            project.qaStatus === 'pass'
              ? '3/3 确定性门禁通过'
              : project.qaStatus === 'fail'
                ? `检测到 ${project.runtimeErrors.length} 条异常`
                : '等待 02 构建产物'
          }
          fallbackReason={qaStatus === 'fallback' ? fixFallback : undefined}
          progress={busy === 'fix' ? stepProgress : null}
          handoff={qaHandoff(project)}
          headerAction={
            activeSnapshot && busy === null ? (
              <button
                type="button"
                onClick={actions.injectFaultDrill}
                className="rounded border border-zinc-800 bg-[#0A0B0E] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-zinc-700 hover:text-white"
              >
                演练
              </button>
            ) : undefined
          }
        >
          <ul className="space-y-1.5">
            {project.assertions.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-xs text-zinc-300">
                {a.status === 'pass' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="通过" />
                ) : a.status === 'fail' ? (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-label="失败" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-zinc-600" aria-label="待检测" />
                )}
                <span>{a.name}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn
              variant={project.runtimeErrors.length ? 'danger' : 'outline'}
              onClick={actions.fix}
              disabled={!activeSnapshot || fixesLeft <= 0 || busy !== null || project.qaStatus === 'pass'}
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden /> 自愈修复（剩余 {fixesLeft}）
            </Btn>
            <Btn variant="outline" onClick={actions.injectFaultDrill} disabled={!activeSnapshot || busy !== null}>
              <FlaskConical className="h-3.5 w-3.5" aria-hidden /> 故障演练
            </Btn>
          </div>
        </StageCard>

        {/* Follow-up Chips */}
        {activeSnapshot && busy === null && (
          <div className="pt-1">
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
              Follow-up · 快捷微调建议（点击预填）
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FOLLOW_UP_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => handleFollowUp(chip.prompt)}
                  className="rounded-full border border-zinc-800 bg-[#101116] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-blue-500/50 hover:bg-[#14161D] hover:text-blue-200"
                >
                  + {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Composer & Staged Wait Banner */}
      <div className="shrink-0 border-t border-zinc-800/80 bg-[#0D0E12] p-3">
        {busy !== null && waitingSec >= 15 && (
          <div
            className={`mb-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
              waitingSec >= 45
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-blue-500/35 bg-blue-500/10 text-blue-200'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {waitingSec >= 45
                ? `已等待 ${waitingSec}s，上游响应较慢，可继续等待或切换项目重置本次请求。`
                : `模型正在深度思考与编排中（已等待 ${waitingSec}s），复杂需求通常需要 15~45 秒开始输出…`}
            </span>
          </div>
        )}

        <div className="rounded-xl border border-zinc-800 bg-[#101116] p-2 focus-within:border-blue-500/70 transition-colors">
          <textarea
            aria-label="需求描述"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleComposerSubmit();
              }
            }}
            disabled={busy !== null}
            rows={2}
            placeholder="输入需求或补充调整要求…（Enter 提交，Shift+Enter 换行）"
            className="w-full resize-none bg-transparent px-1.5 py-1 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
          />
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-2">
            <div className="inline-flex rounded border border-zinc-800 bg-[#0A0B0E] p-0.5" role="group" aria-label="自动推进模式">
              <button
                type="button"
                onClick={() => actions.setAutoRun(true)}
                disabled={busy !== null}
                className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                  autoRun ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Hammer className="h-3 w-3" aria-hidden /> Build
              </button>
              <button
                type="button"
                onClick={() => actions.setAutoRun(false)}
                disabled={busy !== null}
                className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                  !autoRun ? 'bg-purple-500/25 text-purple-200' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <ListChecks className="h-3 w-3" aria-hidden /> Plan
              </button>
            </div>

            <Btn onClick={handleComposerSubmit} disabled={busy !== null || !draft.trim()} className="h-7 px-2.5 text-[11px]">
              {busy !== null ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  生成中 {waitingSec}s
                </>
              ) : (
                <>
                  <Send className="h-3 w-3" aria-hidden />
                  {autoRun ? '一键生成' : '生成方案'}
                </>
              )}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
