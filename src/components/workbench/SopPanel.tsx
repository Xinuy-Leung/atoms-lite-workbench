import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Code2,
  Download,
  Eye,
  FlaskConical,
  GitCompare,
  Hammer,
  History,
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
import {
  MAX_FIXES,
  MAX_SNAPSHOTS,
  RECOMMENDED_MAX_TURNS,
  SOFT_CODE_CHAR_LIMIT,
  type Workbench,
} from '@/hooks/useWorkbench';
import { buildHandoff, planHandoff, qaHandoff } from '@/lib/agent';
import { SCENARIOS, resolveFollowUps } from '@/lib/presets';
import type { IterationTurn, Snapshot } from '@/lib/types';
import { Btn } from './Btn';
import { PlanEditor } from './PlanEditor';
import { HandoffConnector, StageCard, type StageStatus } from './StageCard';

interface SopPanelProps {
  wb: Workbench;
  waitingSec: number;
  onOpenHistory: () => void;
  onOpenHistoryDiff: (base: number | null, target: number) => void;
  onInspectVersion: (version: number, tab: 'preview' | 'source' | 'trace') => void;
  onDownload: () => void;
}

const TURN_STATUS_META: Record<IterationTurn['status'], { label: string; cls: string }> = {
  running: { label: '执行中', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/40' },
  waiting_plan: { label: '待审批', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/40' },
  done: { label: '已完成', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  fallback: { label: '已降级', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  error: { label: '异常', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
};

export function SopPanel({
  wb,
  waitingSec,
  onOpenHistory,
  onOpenHistoryDiff,
  onInspectVersion,
  onDownload,
}: SopPanelProps) {
  const { workspace, project, activeSnapshot, busy, stepProgress, autoRun, actions } = wb;
  const [draft, setDraft] = useState('');
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const flowEndRef = useRef<HTMLDivElement | null>(null);

  const turns = useMemo(() => project.turns ?? [], [project.turns]);
  const turnCount = turns.length;
  const latestTurnId = turns[turns.length - 1]?.id ?? '';

  useEffect(() => {
    setDraft('');
    setExpandedSteps({});
  }, [project.id]);

  useEffect(() => {
    if (turnCount <= 1) return;
    flowEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turnCount, latestTurnId]);

  const planFallback = project.stageFallbacks?.plan;
  const buildFallback = project.stageFallbacks?.build;
  const fixFallback = project.stageFallbacks?.fix;

  const historyTurns = turns.slice(0, -1);
  const currentTurn = turns[turns.length - 1] ?? null;

  const currentTurnLatestSnap = useMemo(() => {
    if (!currentTurn) return null;
    for (let i = currentTurn.snapshotVersions.length - 1; i >= 0; i -= 1) {
      const snap = project.snapshots.find((s) => s.version === currentTurn.snapshotVersions[i]);
      if (snap) return snap;
    }
    return null;
  }, [currentTurn, project.snapshots]);

  const turnSnap = currentTurn ? currentTurnLatestSnap : activeSnapshot;
  const turnBuildDone = Boolean(turnSnap && project.planConfirmed && busy !== 'plan' && busy !== 'build');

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
      : !project.planConfirmed || busy === 'plan'
        ? 'waiting'
        : buildFallback
          ? 'fallback'
          : turnSnap
            ? 'done'
            : 'ready';
  const qaStatus: StageStatus =
    !turnBuildDone
      ? 'waiting'
      : busy === 'fix' || project.qaStatus === 'running'
        ? 'running'
        : project.qaStatus === 'pass'
          ? project.fixCount > 0 && fixFallback
            ? 'fallback'
            : 'done'
          : project.qaStatus === 'fail'
            ? 'failed'
            : 'ready';

  const fixesLeft = MAX_FIXES - project.fixCount;
  const featureCount = project.plan?.features.filter((f) => f.trim()).length ?? 0;
  const hasSnapshots = project.snapshots.length > 0;
  const codeChars = activeSnapshot?.code.length ?? 0;

  const followUpPrompts = useMemo(() => {
    const activePlan = currentTurn?.planSnapshot ?? project.plan;
    const planWithTurnFollowUps =
      currentTurn?.followUps?.length && activePlan
        ? { ...activePlan, followUps: currentTurn.followUps }
        : activePlan;
    return resolveFollowUps(
      project.scenario,
      planWithTurnFollowUps,
      turns.map((t) => t.prompt),
    );
  }, [currentTurn, project.plan, project.scenario, turns]);

  const isTurnFinishedAndClean = Boolean(
    currentTurn &&
      currentTurnLatestSnap &&
      busy === null &&
      project.planConfirmed &&
      !buildFallback &&
      !fixFallback &&
      (currentTurn.status === 'done' &&
        (project.activeVersion !== currentTurnLatestSnap.version || project.qaStatus === 'pass')),
  );

  const isOverflowFallback = Boolean(
    hasSnapshots &&
      buildFallback &&
      /(finish=length|timeout|超时|超出单次输出窗口|耗尽输出上限)/.test(buildFallback),
  );
  const isTurnLimitReached = hasSnapshots && turnCount >= RECOMMENDED_MAX_TURNS;
  const isCharLimitReached = hasSnapshots && !isTurnLimitReached && codeChars >= SOFT_CODE_CHAR_LIMIT;
  const isNearTurnLimit =
    hasSnapshots && turnCount === RECOMMENDED_MAX_TURNS - 1 && !isOverflowFallback && !isCharLimitReached;
  const showAmberSoftGuide = isOverflowFallback || isTurnLimitReached || isCharLimitReached;

  const softGuideMessage = isOverflowFallback
    ? '增量迭代代码量超出单次输出窗口，建议回退上一版本、导出或新开项目：'
    : isTurnLimitReached
      ? `当前已完成 ${turnCount} 轮对话迭代（建议上限 ${RECOMMENDED_MAX_TURNS} 轮），继续叠加可能导致生成变慢或遗漏早期功能；你仍可精简描述后继续发送，或选择以下操作：`
      : `当前单文件源码已达 ${codeChars.toLocaleString()} 字符，接近单次增量输出推荐上限，继续叠加易出现截断或响应变慢；建议先保存或新开项目：`;

  const handleComposerSubmit = () => {
    const text = draft.trim();
    if (!text || busy !== null) return;
    const mode = autoRun ? 'build' : 'plan';
    setDraft('');
    actions.submitPrompt(text, mode);
  };

  const handleFollowUp = (prompt: string) => {
    if (busy !== null) return;
    setDraft('');
    actions.submitPrompt(prompt, autoRun ? 'build' : 'plan');
  };

  const toggleSteps = (turnId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [turnId]: !prev[turnId] }));
  };

  const findDiffBase = (turn: IterationTurn, targetVersion: number): number | null => {
    if (
      turn.baseVersion !== undefined &&
      turn.baseVersion !== null &&
      project.snapshots.some((s) => s.version === turn.baseVersion)
    ) {
      return turn.baseVersion;
    }
    const idx = project.snapshots.findIndex((s) => s.version === targetVersion);
    return idx > 0 ? project.snapshots[idx - 1].version : null;
  };

  const renderUserBubble = (t: IterationTurn) => (
    <div className="flex justify-end">
      <div className="max-w-[90%] rounded-2xl rounded-tr-sm border border-blue-500/35 bg-blue-600/15 px-3 py-2.5 text-left">
        <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-[10px] text-blue-200/80">
          <span>
            第 {t.index} 轮 · {t.baseVersion ? `基于 v${t.baseVersion} 微调` : '初始需求'}
          </span>
          <span className="rounded border border-blue-500/35 bg-blue-500/15 px-1.5 py-0.5 text-[9px] uppercase text-blue-200">
            {t.mode === 'plan' ? 'Plan' : 'Build'}
          </span>
          <span className="text-zinc-400">{new Date(t.createdAt).toLocaleTimeString()}</span>
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-100">{t.prompt}</p>
      </div>
    </div>
  );

  const renderDeliveryCard = (t: IterationTurn, snap: Snapshot | null, trimmedVersions: number[]) => {
    if (!snap) {
      if (trimmedVersions.length > 0) {
        return (
          <div className="rounded-xl border border-zinc-800/80 bg-[#0E1015] px-3 py-2 font-mono text-[11px] text-zinc-500">
            关联版本 v{trimmedVersions.join(', v')}（早期快照已按 {MAX_SNAPSHOTS} 个上限自动裁剪，可展开上方查看方案与执行记录）
          </div>
        );
      }
      return null;
    }

    const isCurrent = project.activeVersion === snap.version;
    const lines = snap.code.split('\n').length;
    const diffBase = findDiffBase(t, snap.version);

    return (
      <div
        className={`rounded-xl border p-2.5 transition-colors ${
          isCurrent
            ? 'border-blue-500/50 bg-[#121728]'
            : 'border-zinc-800/90 bg-[#10131C] hover:border-zinc-700'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-zinc-100">版本 v{snap.version}</span>
              <span className="rounded bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                {snap.label}
              </span>
              {isCurrent && (
                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  当前预览
                </span>
              )}
            </div>
            <p className="mt-1 truncate font-mono text-[10px] text-zinc-400">
              {t.planSnapshot?.title || project.name} · {lines} 行 · {(snap.code.length / 1000).toFixed(1)}k 字符
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenHistoryDiff(diffBase, snap.version)}
            title="对比代码变更"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-zinc-700/80 bg-[#0A0B0E] px-2 font-mono text-[10px] text-zinc-200 transition-colors hover:border-blue-500/60 hover:text-blue-200"
          >
            <GitCompare className="h-3 w-3" aria-hidden />
            Diff
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => onInspectVersion(snap.version, 'preview')}
            className="inline-flex h-6 items-center gap-1 rounded border border-blue-500/40 bg-blue-500/15 px-2 text-[11px] font-medium text-blue-200 transition-colors hover:bg-blue-500/25 disabled:opacity-50"
          >
            <Eye className="h-3 w-3" aria-hidden />
            {isCurrent ? '在预览区查看' : `切到 v${snap.version} 预览`}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => onInspectVersion(snap.version, 'source')}
            className="inline-flex h-6 items-center gap-1 rounded border border-zinc-700 bg-[#0A0B0E] px-2 text-[11px] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-zinc-100 disabled:opacity-50"
          >
            <Code2 className="h-3 w-3" aria-hidden />
            查看源码
          </button>
          <button
            type="button"
            onClick={() => onOpenHistoryDiff(diffBase, snap.version)}
            className="inline-flex h-6 items-center gap-1 rounded border border-zinc-700 bg-[#0A0B0E] px-2 text-[11px] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-zinc-100"
          >
            <GitCompare className="h-3 w-3" aria-hidden />
            对比变更
          </button>
        </div>
      </div>
    );
  };

  const renderReadonlyDetails = (t: IterationTurn) => {
    const steps = t.steps ?? [];
    const planSnap = t.planSnapshot;
    return (
      <div className="mt-2 space-y-2 rounded-xl border border-zinc-800/80 bg-[#0D0E12] p-2.5 text-[11px]">
        {steps.length > 0 && (
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">执行过程轨迹</p>
            <ul className="space-y-1">
              {steps.map((s, idx) => (
                <li
                  key={`${s.step}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded border border-zinc-800/60 bg-[#0A0B0E] px-2 py-1.5"
                >
                  <div className="flex min-w-0 items-start gap-1.5">
                    {s.status === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" aria-hidden />
                    ) : s.status === 'fallback' ? (
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" aria-hidden />
                    ) : (
                      <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" aria-hidden />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-zinc-200">{s.label}</p>
                      <p className="break-words text-[10px] text-zinc-400">{s.detail}</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                    {(s.durationMs / 1000).toFixed(1)}s
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {planSnap && (
          <div className="space-y-1 border-t border-zinc-800/70 pt-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-purple-300">
              本轮方案（{planSnap.features.length} 项功能）· {planSnap.title}
            </p>
            <p className="text-[11px] text-zinc-400">{planSnap.summary}</p>
            <ul className="list-inside list-disc space-y-0.5 text-[11px] text-zinc-300">
              {planSnap.features.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        )}

        {steps.length === 0 && !planSnap && (
          <p className="text-[11px] text-zinc-500">
            {t.planSummary ? `方案摘要：${t.planSummary}` : '早期会话记录暂无详细步骤快照。'}
            {t.notes ? ` · ${t.notes}` : ''}
          </p>
        )}
      </div>
    );
  };

  const renderAgentHeader = (t: IterationTurn) => {
    const statusMeta = TURN_STATUS_META[t.status] ?? TURN_STATUS_META.done;
    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full border border-blue-500/40 bg-blue-600/20 text-blue-300">
            <Bot className="h-3 w-3" aria-hidden />
          </span>
          <span className="text-xs font-medium text-zinc-200">Atoms Agent</span>
          <span className="font-mono text-[10px] text-zinc-500">全栈工程师</span>
        </div>
        <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusMeta.cls}`}>
          {statusMeta.label}
        </span>
      </div>
    );
  };

  const renderHistoryTurn = (t: IterationTurn) => {
    const isExpanded = Boolean(expandedSteps[t.id]);
    const availableSnaps = t.snapshotVersions
      .map((v) => project.snapshots.find((s) => s.version === v))
      .filter((s): s is Snapshot => Boolean(s));
    const latestSnap = availableSnaps[availableSnaps.length - 1] ?? null;
    const stepCount = t.steps?.length || (t.snapshotVersions.length > 0 ? 3 : 1);
    const summaryText =
      t.assistantSummary ||
      (latestSnap
        ? `已完成第 ${t.index} 轮构建（v${latestSnap.version}，共 ${latestSnap.code.split('\n').length} 行）。${t.planSummary ? `方案：${t.planSummary}。` : ''}可在下方直接切到预览、只读源码或对比 Diff。`
        : `${t.planSummary || '已完成本轮处理'}${t.notes ? `（${t.notes}）` : ''}。`);

    return (
      <div key={t.id} className="space-y-2.5 border-b border-zinc-800/60 pb-3.5">
        {renderUserBubble(t)}

        <div className="space-y-2 pl-0.5">
          {renderAgentHeader(t)}

          <button
            type="button"
            onClick={() => toggleSteps(t.id)}
            aria-expanded={isExpanded}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800/80 bg-[#0D0E12] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            )}
            <span>已处理 {stepCount} 步 · 查看过程与方案</span>
          </button>

          {isExpanded && renderReadonlyDetails(t)}

          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300">{summaryText}</p>

          {renderDeliveryCard(t, latestSnap, t.snapshotVersions)}
        </div>
      </div>
    );
  };

  const renderStageCards = () => (
    <div className="space-y-2">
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
              <Btn
                variant={project.plan ? 'outline' : 'primary'}
                onClick={actions.generatePlan}
                disabled={busy !== null || !project.requirement.trim()}
              >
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
        autoExpand={busy === 'build' || (project.planConfirmed && !turnSnap) || Boolean(buildFallback)}
        summaryText={
          turnSnap
            ? `当前 ${turnSnap.label} · ${turnSnap.code.split('\n').length} 行 · ${project.snapshots.length}/${MAX_SNAPSHOTS} 快照`
            : currentTurn?.baseVersion
              ? `等待 01 阶段确认方案（将基于 v${currentTurn.baseVersion} 增量构建）`
              : '等待 01 阶段确认方案'
        }
        fallbackReason={engStatus === 'fallback' ? buildFallback : undefined}
        progress={busy === 'build' ? stepProgress : null}
        handoff={buildHandoff(project.planConfirmed ? project.plan : null, {
          baseVersion: currentTurn?.baseVersion ?? null,
          turnIndex: currentTurn?.index,
        })}
        headerAction={
          project.planConfirmed && turnSnap && busy === null ? (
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
        {turnSnap ? (
          <p className="font-mono text-[11px] tabular-nums text-zinc-400">
            当前 {turnSnap.label} · {turnSnap.code.split('\n').length} 行 · 保留 {project.snapshots.length}/{MAX_SNAPSHOTS} 个快照
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            {project.planConfirmed
              ? '方案已锁定，点击下方按钮开始生成应用。'
              : currentTurn?.baseVersion
                ? `等待 01 阶段确认方案后，基于 v${currentTurn.baseVersion} 增量构建。`
                : '等待 PM 方案批准后解锁构建。'}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn onClick={actions.build} disabled={!project.planConfirmed || busy !== null}>
            <Hammer className="h-3.5 w-3.5" aria-hidden />
            {buildFallback ? '重新构建' : turnSnap ? '按方案重新构建' : '生成应用'}
          </Btn>
          {buildFallback && project.planConfirmed && (
            <Btn variant="amber" onClick={actions.useFallbackBuild} disabled={busy !== null}>
              使用预设继续
            </Btn>
          )}
        </div>
      </StageCard>

      <HandoffConnector active={turnBuildDone} />

      {/* Stage 03: QA & Self-Eval */}
      <StageCard
        index="03"
        role="QA & Self-Eval"
        subtitle="确定性质量门禁 · 运行时监听 · 有限次自愈"
        status={qaStatus}
        summaryText={
          !turnBuildDone
            ? '等待本轮 02 构建产物'
            : project.qaStatus === 'pass'
              ? '3/3 确定性门禁通过'
              : project.qaStatus === 'fail'
                ? `检测到 ${project.runtimeErrors.length} 条异常`
                : '等待沙箱运行完成'
        }
        fallbackReason={qaStatus === 'fallback' ? fixFallback : undefined}
        progress={busy === 'fix' ? stepProgress : null}
        handoff={qaHandoff(project)}
        headerAction={
          turnBuildDone && busy === null ? (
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
              {!turnBuildDone ? (
                <Circle className="h-3.5 w-3.5 shrink-0 text-zinc-600" aria-label="待检测" />
              ) : a.status === 'pass' ? (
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
            variant={turnBuildDone && project.runtimeErrors.length ? 'danger' : 'outline'}
            onClick={actions.fix}
            disabled={!turnBuildDone || fixesLeft <= 0 || busy !== null || project.qaStatus === 'pass'}
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden /> 自愈修复（剩余 {fixesLeft}）
          </Btn>
          <Btn variant="outline" onClick={actions.injectFaultDrill} disabled={!turnBuildDone || busy !== null}>
            <FlaskConical className="h-3.5 w-3.5" aria-hidden /> 故障演练
          </Btn>
        </div>
      </StageCard>
    </div>
  );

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

      {/* Turn & Context Budget Strip */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-zinc-800/70 bg-[#0B0C10] px-3 font-mono text-[10px] tabular-nums">
        <div className="flex items-center gap-2">
          <span
            className={`rounded border px-1.5 py-0.5 ${
              turnCount >= RECOMMENDED_MAX_TURNS
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : turnCount === RECOMMENDED_MAX_TURNS - 1
                  ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                  : 'border-zinc-800 bg-[#101116] text-zinc-400'
            }`}
          >
            迭代 {turnCount} / {RECOMMENDED_MAX_TURNS} 轮
          </span>
          <span className="text-zinc-500">
            快照 {project.snapshots.length} / {MAX_SNAPSHOTS}
          </span>
        </div>
        {hasSnapshots ? (
          <span className={codeChars >= SOFT_CODE_CHAR_LIMIT ? 'text-amber-300' : 'text-zinc-500'}>
            {(codeChars / 1000).toFixed(1)}k 字符
          </span>
        ) : (
          <span className="text-zinc-600">建议 3~{RECOMMENDED_MAX_TURNS} 轮迭代</span>
        )}
      </div>

      {/* Scrollable Collaboration Timeline */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {/* Empty / Initial State before first turn */}
        {turns.length === 0 && (
          <div className="rounded-xl border border-blue-500/25 bg-blue-600/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-blue-300">
                Requirement · 初始需求
              </span>
              <span className="font-mono text-[10px] text-zinc-400">可点下方预设快速体验</span>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
              {project.requirement.trim() ||
                '尚未输入需求，请在下方输入框描述应用或点击预设模板。支持 3~5 轮连续修改；超出后可随时查看 Diff、导出或新建项目。'}
            </p>
            {!hasSnapshots && (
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
        )}

        {/* Historical Turns */}
        {historyTurns.map(renderHistoryTurn)}

        {/* Current Active Turn */}
        {currentTurn && (
          <div className="space-y-2.5">
            {renderUserBubble(currentTurn)}

            <div className="space-y-2 pl-0.5">
              {renderAgentHeader(currentTurn)}

              {isTurnFinishedAndClean ? (
                <>
                  <button
                    type="button"
                    onClick={() => toggleSteps(currentTurn.id)}
                    aria-expanded={Boolean(expandedSteps[currentTurn.id])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800/80 bg-[#0D0E12] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
                  >
                    {expandedSteps[currentTurn.id] ? (
                      <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                    )}
                    <span>
                      已处理 {currentTurn.steps?.length || 3} 步 · 展开 01/02/03 阶段与演练
                    </span>
                  </button>

                  {expandedSteps[currentTurn.id] && renderStageCards()}

                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
                    {currentTurn.assistantSummary ||
                      `已完成「${project.name}」（v${currentTurnLatestSnap!.version}），3/3 门禁已通过。可在右侧预览区直接交互测试，或点击下方卡片查看源码与变更对比。`}
                  </p>

                  {renderDeliveryCard(currentTurn, currentTurnLatestSnap, currentTurn.snapshotVersions)}
                </>
              ) : (
                <>
                  {currentTurn.assistantSummary && busy === null && (
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300">
                      {currentTurn.assistantSummary}
                    </p>
                  )}
                  {renderStageCards()}
                </>
              )}
            </div>
          </div>
        )}

        {!currentTurn && renderStageCards()}

        {/* Dynamic Context-Aware Follow-up Chips */}
        {activeSnapshot && busy === null && followUpPrompts.length > 0 && (
          <div className="pt-1">
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
              Follow-up · 智能推荐下一步（按当前 {autoRun ? 'Build' : 'Plan'} 模式点击直发）
            </p>
            <div className="flex flex-wrap gap-1.5">
              {followUpPrompts.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  onClick={() => handleFollowUp(promptText)}
                  className="rounded-full border border-zinc-800 bg-[#101116] px-2.5 py-1 text-left text-[11px] text-zinc-300 transition-colors hover:border-blue-500/50 hover:bg-[#14161D] hover:text-blue-200"
                >
                  + {promptText}
                </button>
              ))}
            </div>
          </div>
        )}

        <div ref={flowEndRef} />
      </div>

      {/* Bottom Composer, Context Soft Guidance & Staged Wait Banner */}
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

        {showAmberSoftGuide && (
          <div
            role="status"
            className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden />
              <span>{softGuideMessage}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 pl-5">
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex h-6 items-center gap-1 rounded border border-amber-500/35 bg-amber-500/15 px-2 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25"
              >
                <History className="h-3 w-3" aria-hidden /> 查看历史 Diff
              </button>
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex h-6 items-center gap-1 rounded border border-amber-500/35 bg-amber-500/15 px-2 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25"
              >
                <Download className="h-3 w-3" aria-hidden /> 导出当前 .html
              </button>
              <button
                type="button"
                onClick={actions.createProject}
                className="inline-flex h-6 items-center gap-1 rounded border border-amber-500/35 bg-amber-500/15 px-2 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25"
              >
                <Plus className="h-3 w-3" aria-hidden /> 新建项目继续
              </button>
            </div>
          </div>
        )}

        {isNearTurnLimit && (
          <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-[11px] text-blue-200">
            <Sparkles className="h-3 w-3 shrink-0 text-blue-400" aria-hidden />
            <span>已进行 4/{RECOMMENDED_MAX_TURNS} 轮，剩余 1 轮建议聚焦核心调整</span>
          </div>
        )}

        <div className="rounded-xl border border-zinc-800 bg-[#101116] p-2 transition-colors focus-within:border-blue-500/70">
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
            placeholder={
              hasSnapshots
                ? '基于当前应用继续微调，例如：补充白色主题样式…（Enter 发送，Shift+Enter 换行）'
                : '输入需求或补充调整要求…（Enter 提交，Shift+Enter 换行）'
            }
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
                  {autoRun ? (hasSnapshots ? '发送微调' : '一键生成') : hasSnapshots ? '生成迭代方案' : '生成方案'}
                </>
              )}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
