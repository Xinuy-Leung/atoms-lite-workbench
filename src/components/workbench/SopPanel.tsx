import { CheckCircle2, Circle, FlaskConical, Hammer, Loader2, Lock, Play, Plus, Sparkles, Unlock, Wrench, XCircle } from 'lucide-react';
import { MAX_FIXES, MAX_SNAPSHOTS, type Workbench } from '@/hooks/useWorkbench';
import { buildHandoff, planHandoff, qaHandoff } from '@/lib/agent';
import { SCENARIOS } from '@/lib/presets';
import { Btn } from './Btn';
import { PlanEditor } from './PlanEditor';
import { HandoffConnector, StageCard, type StageStatus } from './StageCard';

export function SopPanel({ wb }: { wb: Workbench }) {
  const { workspace, project, activeSnapshot, busy, stepProgress, autoRun, actions } = wb;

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

  return (
    <div className="flex flex-col">
      <div className="space-y-3 border-b border-[#DAD6CE] px-4 py-4">
        <div className="flex gap-2">
          <select
            aria-label="切换项目"
            value={project.id}
            onChange={(e) => actions.switchProject(e.target.value)}
            className="h-8 min-w-0 flex-1 rounded border border-[#DAD6CE] bg-white px-2 text-[13px] focus:border-[#16181D] focus:outline-none"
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
          <Btn variant="outline" onClick={actions.createProject} aria-label="新建项目">
            <Plus className="h-3.5 w-3.5" aria-hidden /> 新建
          </Btn>
        </div>
        <input
          aria-label="项目名称"
          value={project.name}
          onChange={(e) => actions.renameProject(e.target.value)}
          className="w-full border-0 border-b border-transparent bg-transparent px-0 text-[15px] font-semibold focus:border-[#16181D] focus:outline-none"
        />
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6860]">一键填充预设场景</p>
          <div className="flex flex-wrap gap-1.5">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => actions.applyPreset(s.id)}
                className={`h-7 rounded-[3px] border px-2 text-xs transition-colors duration-150 ${
                  project.requirement === s.requirement
                    ? 'border-[#16181D] bg-[#16181D] text-[#F4F2EE]'
                    : 'border-[#DAD6CE] bg-white text-[#16181D] hover:border-[#16181D]'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
        <textarea
          aria-label="需求描述"
          value={project.requirement}
          onChange={(e) => actions.setRequirement(e.target.value)}
          disabled={project.planConfirmed}
          rows={4}
          placeholder="描述你想生成的应用，例如：一个团队周会议题收集工具……"
          className="w-full resize-none rounded border border-[#DAD6CE] bg-white px-2.5 py-2 text-[13px] leading-relaxed placeholder:text-[#6B6860]/70 focus:border-[#16181D] focus:outline-none disabled:bg-[#F4F2EE] disabled:text-[#6B6860]"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            role="switch"
            aria-checked={autoRun}
            aria-label="自动推进 01→02→03"
            onClick={() => actions.setAutoRun(!autoRun)}
            className="inline-flex h-8 items-center gap-2 rounded border border-[#DAD6CE] bg-white px-2.5 text-xs text-[#16181D] transition-colors duration-150 hover:border-[#16181D]"
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 ${
                autoRun ? 'bg-[#16181D]' : 'bg-[#DAD6CE]'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-[#F4F2EE] transition-transform duration-150 ${
                  autoRun ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span className="font-mono text-[11px]">自动推进 01→02→03</span>
          </button>
          <Btn
            onClick={() => (autoRun ? actions.runPipeline() : actions.generatePlan())}
            disabled={busy !== null || !project.requirement.trim() || (!autoRun && project.planConfirmed)}
          >
            {busy === 'plan' || busy === 'build' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : autoRun ? (
              <Play className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
            )}
            {autoRun ? '一键生成并质检' : '生成方案'}
          </Btn>
        </div>
      </div>

      <div className="px-4 py-4">
        <StageCard
          index="01"
          role="PM & Architect"
          subtitle="生成结构化方案 · 可微调后确认锁定"
          status={pmStatus}
          fallbackReason={pmStatus === 'fallback' ? planFallback : undefined}
          progress={busy === 'plan' ? stepProgress : null}
          handoff={planHandoff(project)}
        >
          {project.plan ? (
            <PlanEditor plan={project.plan} locked={project.planConfirmed} onChange={actions.updatePlan} />
          ) : (
            <p className="text-xs text-[#6B6860]">填写需求后生成方案，包含功能清单、数据模型与约束。</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {project.planConfirmed ? (
              <Btn variant="outline" onClick={actions.unlockPlan} disabled={busy !== null}>
                <Unlock className="h-3.5 w-3.5" aria-hidden /> 解锁修改
              </Btn>
            ) : (
              <>
                <Btn variant={project.plan ? 'outline' : 'primary'} onClick={actions.generatePlan} disabled={busy !== null}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />{' '}
                  {pmStatus === 'fallback' ? '重试生成方案' : project.plan ? '重新生成' : '生成方案'}
                </Btn>
                {project.plan && (
                  <Btn onClick={actions.confirmPlan} disabled={busy !== null}>
                    <Lock className="h-3.5 w-3.5" aria-hidden /> 确认方案
                  </Btn>
                )}
              </>
            )}
          </div>
        </StageCard>

        <HandoffConnector active={project.planConfirmed} />

        <StageCard
          index="02"
          role="Full-Stack Engineer"
          subtitle="生成可独立运行的单文件 HTML+CSS+JS 应用"
          status={engStatus}
          fallbackReason={engStatus === 'fallback' ? buildFallback : undefined}
          progress={busy === 'build' ? stepProgress : null}
          handoff={buildHandoff(project.planConfirmed ? project.plan : null)}
        >
          {activeSnapshot ? (
            <p className="font-mono text-[11px] tabular-nums text-[#6B6860]">
              当前 {activeSnapshot.label} · {activeSnapshot.code.split('\n').length} 行 · 保留 {project.snapshots.length}/{MAX_SNAPSHOTS} 个快照
            </p>
          ) : (
            <p className="text-xs text-[#6B6860]">
              {project.planConfirmed ? '方案已锁定，可以开始构建。' : '等待 PM 方案确认后解锁。'}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={actions.build} disabled={!project.planConfirmed || busy !== null}>
              <Hammer className="h-3.5 w-3.5" aria-hidden />{' '}
              {buildFallback ? '重新构建' : project.snapshots.length ? '按方案重新构建' : '生成应用'}
            </Btn>
            {buildFallback && project.planConfirmed && (
              <Btn variant="outline" onClick={actions.useFallbackBuild} disabled={busy !== null}>
                使用预设继续
              </Btn>
            )}
          </div>
        </StageCard>

        <HandoffConnector active={!!activeSnapshot} />

        <StageCard
          index="03"
          role="QA & Self-Eval"
          subtitle="确定性质量门禁 · 运行时监听 · 自愈修复"
          status={qaStatus}
          fallbackReason={qaStatus === 'fallback' ? fixFallback : undefined}
          progress={busy === 'fix' ? stepProgress : null}
          handoff={qaHandoff(project)}
        >
          <ul className="space-y-1.5">
            {project.assertions.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-xs">
                {a.status === 'pass' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#1F8A5B]" aria-label="通过" />
                ) : a.status === 'fail' ? (
                  <XCircle className="h-3.5 w-3.5 text-[#C8342B]" aria-label="失败" />
                ) : (
                  <Circle className="h-3.5 w-3.5 text-[#6B6860]" aria-label="待检测" />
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
      </div>
    </div>
  );
}
