import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { buildHandoff, planHandoff, qaHandoff, runAgentStep, type AgentStepProgress } from '@/lib/agent';
import { injectFault, renderApp } from '@/lib/appTemplates';
import { SCENARIOS, detectScenario, resolveFollowUps } from '@/lib/presets';
import { recordQaGate, recordRuntimeError } from '@/lib/telemetry';
import {
  SANDBOX_CHANNEL,
  evaluateAssertions,
  instrumentHtml,
  pendingAssertions,
  type SandboxMessage,
} from '@/lib/sandbox';
import type {
  IterationMode,
  IterationTurn,
  Plan,
  Project,
  QaStatus,
  RuntimeError,
  Snapshot,
  StepType,
  TraceEntry,
  TurnStepRecord,
  Workspace,
} from '@/lib/types';

const STORAGE_KEY = 'atoms-lite:workspace:v1';
const STORAGE_DEBOUNCE_MS = 250;
const RUN_TIMEOUT_MS = 8000;
export const MAX_FIXES = 2;
export const MAX_SNAPSHOTS = 5;
export const RECOMMENDED_MAX_TURNS = 5;
export const SOFT_CODE_CHAR_LIMIT = 16_000;

interface IterationContext {
  baseCode?: string;
  basePlan?: Plan | null;
  turnsSummary?: string[];
  baseVersion?: number | null;
  turnIndex?: number;
}

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function createProject(index: number): Project {
  const now = Date.now();
  return {
    id: uid(),
    name: `未命名项目 ${index}`,
    requirement: '',
    scenario: 'custom',
    plan: null,
    planConfirmed: false,
    snapshots: [],
    activeVersion: null,
    fixCount: 0,
    runtimeErrors: [],
    assertions: pendingAssertions(),
    qaStatus: 'idle',
    turns: [],
    traces: [],
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeProjectTurns(p: Project): Project {
  if (Array.isArray(p.turns) && p.turns.length > 0) {
    const turns = p.turns.map((t, idx) => ({
      ...t,
      index: typeof t.index === 'number' && t.index > 0 ? t.index : idx + 1,
      mode: t.mode === 'plan' ? ('plan' as const) : ('build' as const),
      snapshotVersions: Array.isArray(t.snapshotVersions) ? Array.from(new Set(t.snapshotVersions)) : [],
      status: t.status ?? 'done',
    }));
    return { ...p, turns };
  }

  const hasContent = Boolean(p.requirement.trim() || p.plan || p.snapshots.length > 0);
  if (!hasContent) {
    return { ...p, turns: [] };
  }

  const inferredStatus: IterationTurn['status'] =
    p.stageFallbacks?.plan || p.stageFallbacks?.build
      ? 'fallback'
      : p.snapshots.length > 0
        ? 'done'
        : p.plan && !p.planConfirmed
          ? 'waiting_plan'
          : 'running';

  const synthetic: IterationTurn = {
    id: `turn-legacy-${p.id}`,
    index: 1,
    prompt: p.requirement.trim() || p.plan?.title || p.name,
    mode: p.plan && !p.planConfirmed ? 'plan' : 'build',
    baseVersion: null,
    planSummary: p.plan ? `${p.plan.title}（${p.plan.features.length} 项功能）` : undefined,
    snapshotVersions: p.snapshots.map((s) => s.version),
    status: inferredStatus,
    createdAt: p.createdAt,
  };
  return { ...p, turns: [synthetic] };
}

function updateLatestTurn(
  turns: IterationTurn[] | undefined,
  updater: (turn: IterationTurn) => IterationTurn,
): IterationTurn[] {
  const list = Array.isArray(turns) ? turns : [];
  if (list.length === 0) return list;
  return [...list.slice(0, -1), updater(list[list.length - 1])];
}

function updateTurnByVersion(
  turns: IterationTurn[] | undefined,
  version: number,
  updater: (turn: IterationTurn) => IterationTurn,
): IterationTurn[] {
  const list = Array.isArray(turns) ? turns : [];
  if (list.length === 0) return list;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].snapshotVersions.includes(version)) {
      return [...list.slice(0, i), updater(list[i]), ...list.slice(i + 1)];
    }
  }
  return updateLatestTurn(list, updater);
}

function clonePlanSnapshot(plan: Plan): Plan {
  return {
    ...plan,
    features: [...plan.features],
    dataModel: [...plan.dataModel],
    constraints: [...plan.constraints],
    ...(plan.followUps ? { followUps: [...plan.followUps] } : {}),
  };
}

function upsertTurnStep(
  steps: TurnStepRecord[] | undefined,
  record: TurnStepRecord,
): TurnStepRecord[] {
  const list = Array.isArray(steps) ? steps : [];
  if (record.step === 'plan' || record.step === 'build') {
    const idx = list.findIndex((s) => s.step === record.step);
    if (idx !== -1) {
      return [...list.slice(0, idx), record, ...list.slice(idx + 1)];
    }
  }
  return [...list, record];
}

function buildTurnSummary(
  turn: IterationTurn,
  plan: Plan | null,
  snap: Snapshot | null,
  qaStatus: QaStatus,
  renderMs: number | null,
  errorCount: number,
): string {
  const activePlan = turn.planSnapshot ?? plan;
  const title = activePlan?.title || '应用';
  const promptShort = turn.prompt.replace(/\s+/g, ' ').trim().slice(0, 32);
  if (!snap) {
    if (turn.status === 'waiting_plan' && activePlan) {
      return `已为「${title}」拆解 ${activePlan.features.length} 项结构化功能，请在下方审批卡确认后点击「批准执行」。`;
    }
    return `正在处理「${promptShort}」…`;
  }

  const lines = snap.code.split('\n').length;
  const featureHint = activePlan?.features.slice(0, 2).join('、') || title;
  const body =
    turn.baseVersion !== undefined && turn.baseVersion !== null
      ? `已基于 v${turn.baseVersion} 完成增量迭代（v${snap.version}，共 ${lines} 行），在保留原有主体功能的基础上合入了「${promptShort}」。`
      : `已完成「${title}」初始构建（v${snap.version}，共 ${lines} 行），覆盖 ${featureHint} 等 ${activePlan?.features.length ?? 0} 项核心功能。`;

  if (qaStatus === 'pass') {
    const perf = renderMs !== null ? `（首屏 ${renderMs} ms）` : '';
    return `${body} 3/3 确定性质量门禁已通过${perf}，可在右侧直接交互预览、查看源码或对比版本 Diff。`;
  }
  if (qaStatus === 'fail') {
    return `${body} 沙箱检测到 ${errorCount} 条运行异常，可点击下方「自愈修复」或在 Issue Report 中排查。`;
  }
  return `${body} 正在右侧沙箱进行质检，稍后可在预览区直接交互验证。`;
}

function formatTurnsSummary(turns: IterationTurn[] | undefined): string[] {
  if (!Array.isArray(turns) || turns.length === 0) return [];
  return turns.slice(-4).map((t) => {
    const cleanPrompt = t.prompt.replace(/\s+/g, ' ').trim().slice(0, 80);
    const modeLabel = t.mode === 'plan' ? 'Plan' : 'Build';
    const verText = t.snapshotVersions.length > 0 ? ` → 产出 v${t.snapshotVersions.join(', v')}` : '';
    return `第${t.index}轮（${modeLabel}）：${cleanPrompt}${verText}`;
  });
}

function resolveTurnBaseCode(p: Project, turn?: IterationTurn): string | undefined {
  if (!turn || turn.baseVersion === undefined || turn.baseVersion === null) return undefined;
  const matched = p.snapshots.find((s) => s.version === turn.baseVersion);
  if (matched) return matched.code;
  const active = p.snapshots.find((s) => s.version === p.activeVersion);
  if (active && !turn.snapshotVersions.includes(active.version)) {
    return active.code;
  }
  return undefined;
}

function trimSnapshots(
  snapshots: Snapshot[],
  activeVersion: number | null,
  limit = MAX_SNAPSHOTS,
): { snapshots: Snapshot[]; activeVersion: number | null } {
  const list = Array.isArray(snapshots) ? snapshots : [];
  if (list.length <= limit) {
    const validActive = list.some((s) => s.version === activeVersion)
      ? activeVersion
      : list[list.length - 1]?.version ?? null;
    return { snapshots: list, activeVersion: validActive };
  }
  const trimmed = list.slice(-limit);
  const validActive = trimmed.some((s) => s.version === activeVersion)
    ? activeVersion
    : trimmed[trimmed.length - 1]?.version ?? null;
  return { snapshots: trimmed, activeVersion: validActive };
}

function loadWorkspace(): Workspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const ws = JSON.parse(raw) as Workspace;
      if (Array.isArray(ws.projects) && ws.projects.length > 0) {
        const projects = ws.projects.map((p) => {
          const normalized = trimSnapshots(p.snapshots, p.activeVersion);
          return normalizeProjectTurns({ ...p, ...normalized });
        });
        const activeId = projects.some((p) => p.id === ws.activeId) ? ws.activeId : projects[0].id;
        return { projects, activeId };
      }
    }
  } catch {
    // Corrupted storage falls back to a fresh workspace.
  }
  const first = createProject(1);
  return { projects: [first], activeId: first.id };
}

function tryPersistWorkspace(ws: Workspace): { ok: boolean; trimmed?: Workspace } {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    return { ok: true };
  } catch {
    const trimmed: Workspace = {
      ...ws,
      projects: ws.projects.map((p) => {
        if (p.snapshots.length <= 1) return p;
        const activeSnap = p.snapshots.find((s) => s.version === p.activeVersion);
        const keep = activeSnap ? [activeSnap] : p.snapshots.slice(-1);
        return {
          ...p,
          snapshots: keep,
          activeVersion: keep[0]?.version ?? null,
        };
      }),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return { ok: true, trimmed };
    } catch {
      return { ok: false };
    }
  }
}

function makeTrace(
  step: TraceEntry['step'],
  label: string,
  startedAt: number,
  status: TraceEntry['status'],
  detail: string,
  provider: string,
  extra?: { durationMs?: number; tokens?: number; fallback?: boolean },
): TraceEntry {
  return {
    id: uid(),
    step,
    label,
    startedAt,
    durationMs: extra?.durationMs ?? Math.max(1, Date.now() - startedAt),
    status,
    detail,
    provider,
    ...(extra?.tokens !== undefined ? { tokens: extra.tokens } : {}),
    ...(extra?.fallback !== undefined ? { fallback: extra.fallback } : {}),
  };
}

function withStageFallback(
  current: Project['stageFallbacks'],
  step: StepType,
  fallback?: boolean,
  notes?: string,
  clearSteps: StepType[] = [],
): Project['stageFallbacks'] {
  const next: Partial<Record<StepType, string>> = { ...(current ?? {}) };
  for (const s of clearSteps) delete next[s];
  if (fallback) {
    next[step] = notes || '已启用兜底方案';
  } else {
    delete next[step];
  }
  return next;
}

function extractPersistedRenderMs(project: Project): number | null {
  for (let i = project.traces.length - 1; i >= 0; i -= 1) {
    const t = project.traces[i];
    if (t.step !== 'qa') continue;
    const match = t.detail.match(/首屏\s*(\d+)\s*ms/);
    if (match) return Number(match[1]);
  }
  const runtimeAssertion = project.assertions.find((a) => a.id === 'runtime');
  const assertionMatch = runtimeAssertion?.detail.match(/首屏\s*(\d+)\s*ms/);
  return assertionMatch ? Number(assertionMatch[1]) : null;
}

interface RunState {
  runId: string;
  projectId: string;
  version: number;
  startedAt: number;
  log: boolean;
  autoHeal: boolean;
  errors: RuntimeError[];
  interactive: number | null;
  renderMs: number | null;
  done: boolean;
  timer?: number;
}

export type Viewport = 'desktop' | 'mobile';

export interface StepProgress {
  step: StepType;
  attempt?: number;
  startedAt: number;
  elapsedMs: number;
  chars: number;
  reasoningChars: number;
  code: string;
  message: string;
}

export function useWorkbench() {
  const [workspace, setWorkspace] = useState<Workspace>(loadWorkspace);
  const [busy, setBusy] = useState<StepType | null>(null);
  const [stepProgress, setStepProgress] = useState<StepProgress | null>(null);
  const [autoRun, setAutoRunState] = useState(true);
  const autoRunRef = useRef(autoRun);
  const setAutoRun = useCallback((next: boolean) => {
    autoRunRef.current = next;
    setAutoRunState(next);
  }, []);
  const [run, setRun] = useState<{ runId: string; projectId: string; version: number } | null>(null);
  const [liveRenderMs, setLiveRenderMs] = useState<{ key: string; ms: number | null }>({ key: '', ms: null });

  const runRef = useRef<RunState | null>(null);
  const wsRef = useRef(workspace);
  wsRef.current = workspace;

  const commitWorkspace = useCallback((updater: (ws: Workspace) => Workspace): Workspace => {
    const next = updater(wsRef.current);
    wsRef.current = next;
    setWorkspace(next);
    return next;
  }, []);

  const busyRef = useRef(busy);
  const updateBusy = useCallback((next: StepType | null) => {
    busyRef.current = next;
    setBusy(next);
    if (!next) {
      setStepProgress(null);
      return;
    }
    const defaultMsg =
      next === 'plan'
        ? '正在生成结构化方案…'
        : next === 'build'
          ? '正在连接模型并流式构建…'
          : '正在执行自愈修复…';
    setStepProgress({
      step: next,
      startedAt: Date.now(),
      elapsedMs: 0,
      chars: 0,
      reasoningChars: 0,
      code: '',
      message: defaultMsg,
    });
  }, []);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => {
      setStepProgress((cur) => (cur ? { ...cur, elapsedMs: Date.now() - cur.startedAt } : cur));
    }, 250);
    return () => window.clearInterval(timer);
  }, [busy]);

  const makeProgressHandler = useCallback(
    (step: StepType) => (p: AgentStepProgress) => {
      setStepProgress((cur) => {
        if (!cur || cur.step !== step) return cur;
        return {
          ...cur,
          elapsedMs: Math.max(cur.elapsedMs, p.elapsedMs, Date.now() - cur.startedAt),
          chars: p.chars > 0 ? p.chars : cur.chars,
          reasoningChars: p.reasoningChars > 0 ? p.reasoningChars : cur.reasoningChars,
          code: p.code ? p.code : cur.code,
          message: p.message,
        };
      });
    },
    [],
  );

  const cancelTokenRef = useRef(0);
  const healRunIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  const flushWorkspace = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const res = tryPersistWorkspace(wsRef.current);
    if (!res.ok) {
      toast.error('本地存储写入失败，可能已超出浏览器配额');
    } else if (res.trimmed) {
      wsRef.current = res.trimmed;
      setWorkspace(res.trimmed);
      toast.warning('本地存储接近上限，已自动裁剪早期历史快照');
    }
  }, []);

  useEffect(() => {
    dirtyRef.current = true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(flushWorkspace, STORAGE_DEBOUNCE_MS);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [workspace, flushWorkspace]);

  useEffect(() => {
    const handleUnload = () => flushWorkspace();
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      flushWorkspace();
    };
  }, [flushWorkspace]);

  const project = workspace.projects.find((p) => p.id === workspace.activeId) ?? workspace.projects[0];
  const activeSnapshot = project.snapshots.find((s) => s.version === project.activeVersion) ?? null;

  const patch = useCallback(
    (id: string, fn: (p: Project) => Partial<Project>) => {
      commitWorkspace((ws) => ({
        ...ws,
        projects: ws.projects.map((p) => (p.id === id ? { ...p, ...fn(p), updatedAt: Date.now() } : p)),
      }));
    },
    [commitWorkspace],
  );

  const findProject = (id: string) => wsRef.current.projects.find((p) => p.id === id);

  /** Applies the deterministic gate to the run's snapshot; optionally appends a QA trace entry. */
  const applyQa = useCallback(
    (r: RunState, withTrace: boolean) => {
      patch(r.projectId, (p) => {
        const snap = p.snapshots.find((s) => s.version === r.version);
        if (!snap || p.activeVersion !== r.version) return {};
        const assertions = evaluateAssertions(snap.code, r.errors, r.interactive, r.renderMs);
        const ok = assertions.every((a) => a.status === 'pass');
        const summary = assertions.map((a) => `${a.name}${a.status === 'pass' ? '✓' : '✗'}`).join(' / ');
        const renderSuffix = r.renderMs !== null ? ` · 首屏 ${r.renderMs} ms` : '';
        const qaDuration = r.renderMs ?? Math.max(1, Date.now() - r.startedAt);
        const qaDetail = `${summary}${renderSuffix}`;
        const traces = withTrace
          ? [
              ...p.traces,
              makeTrace(
                'qa',
                `QA 质检 · v${r.version}`,
                r.startedAt,
                ok ? 'ok' : 'error',
                qaDetail,
                'sandbox',
                { durationMs: qaDuration },
              ),
            ]
          : p.traces;
        const qaStep: TurnStepRecord = {
          step: 'qa',
          label: `03 QA 质检 · v${r.version}`,
          status: ok ? 'ok' : 'error',
          detail: qaDetail,
          provider: 'sandbox',
          durationMs: qaDuration,
        };
        const nextQaStatus: QaStatus = ok ? 'pass' : 'fail';
        if (withTrace) {
          recordQaGate({
            pass: ok,
            healed: snap.source === 'fix',
            renderMs: r.renderMs,
            errorCount: r.errors.length,
            failedGates: assertions.filter((a) => a.status !== 'pass').map((a) => a.name),
            scenario: p.plan?.title || p.name || '自由输入需求',
            projectId: r.projectId,
            version: r.version,
          });
        }
        const turns = withTrace
          ? updateTurnByVersion(p.turns, r.version, (t) => ({
              ...t,
              steps: upsertTurnStep(t.steps, qaStep),
              assistantSummary: buildTurnSummary(t, p.plan, snap, nextQaStatus, r.renderMs, r.errors.length),
            }))
          : p.turns;
        return { assertions, qaStatus: nextQaStatus, runtimeErrors: [...r.errors], traces, turns };
      });
    },
    [patch],
  );

  const finalize = useCallback(
    (r: RunState) => {
      if (r.done || runRef.current !== r) return;
      r.done = true;
      window.clearTimeout(r.timer);
      applyQa(r, r.log);
    },
    [applyQa],
  );

  const launch = useCallback(
    (projectId: string, version: number, log: boolean, autoHeal = false) => {
      const prev = runRef.current;
      if (prev) {
        prev.done = true;
        window.clearTimeout(prev.timer);
      }
      const r: RunState = {
        runId: `${projectId}:${version}:${uid()}`,
        projectId,
        version,
        startedAt: Date.now(),
        log,
        autoHeal,
        errors: [],
        interactive: null,
        renderMs: null,
        done: false,
      };
      r.timer = window.setTimeout(() => finalize(r), RUN_TIMEOUT_MS);
      runRef.current = r;
      healRunIdRef.current = autoHeal ? r.runId : null;
      setRun({ runId: r.runId, projectId, version });
      setLiveRenderMs({ key: `${projectId}:${version}`, ms: null });
      patch(projectId, () => ({ qaStatus: 'running', assertions: pendingAssertions(), runtimeErrors: [] }));
    },
    [finalize, patch],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as SandboxMessage | null;
      if (!data || typeof data !== 'object' || data[SANDBOX_CHANNEL] !== true) return;
      const r = runRef.current;
      if (!r || data.runId !== r.runId) return;
      if (data.type === 'error') {
        const msg = String(data.payload.message ?? '未知错误');
        r.errors = [...r.errors, { message: msg, source: data.payload.source }];
        recordRuntimeError({
          source: 'sandbox_runtime',
          message: msg,
          stack: data.payload.source,
          view: 'workspace',
          projectId: r.projectId,
          version: r.version,
        });
        if (r.done) applyQa(r, false);
        else patch(r.projectId, () => ({ runtimeErrors: [...r.errors] }));
      } else if (data.type === 'ready') {
        r.interactive = Number(data.payload.interactive ?? 0);
        const rawRenderMs = data.payload.renderMs;
        r.renderMs =
          typeof rawRenderMs === 'number' && Number.isFinite(rawRenderMs)
            ? Math.max(0, Math.round(rawRenderMs))
            : Math.max(1, Date.now() - r.startedAt);
        setLiveRenderMs({ key: `${r.projectId}:${r.version}`, ms: r.renderMs });
        finalize(r);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [applyQa, finalize, patch]);

  // Passive sandbox run when the visible project/version changes (initial load, project switch).
  const activeKey = project.activeVersion !== null ? `${project.id}:${project.activeVersion}` : null;
  useEffect(() => {
    const r = runRef.current;
    if (!activeKey) {
      if (r) {
        r.done = true;
        window.clearTimeout(r.timer);
      }
      runRef.current = null;
      healRunIdRef.current = null;
      setRun(null);
      return;
    }
    if (r && `${r.projectId}:${r.version}` === activeKey) return;
    const [pid, v] = activeKey.split(':');
    launch(pid, Number(v), false, false);
  }, [activeKey, launch]);

  useEffect(() => () => window.clearTimeout(runRef.current?.timer), []);

  const sandboxDoc = useMemo(() => {
    if (!run || run.projectId !== project.id) return null;
    const snap = project.snapshots.find((s) => s.version === run.version);
    return snap ? instrumentHtml(snap.code, run.runId) : null;
  }, [run, project.id, project.snapshots]);

  const pushSnapshot = useCallback(
    (
      projectId: string,
      code: string,
      source: Snapshot['source'],
      label: string,
      extra: Partial<Project> = {},
      autoHeal = false,
      turnNote?: string,
      buildStep?: TurnStepRecord,
    ) => {
      const p = wsRef.current.projects.find((item) => item.id === projectId);
      if (!p) return;
      let resolvedVersion = p.snapshots.reduce((m, s) => Math.max(m, s.version), 0) + 1;
      patch(projectId, (cur) => {
        const nextVersion = cur.snapshots.reduce((m, s) => Math.max(m, s.version), 0) + 1;
        resolvedVersion = nextVersion;
        const finalSnap: Snapshot = {
          version: nextVersion,
          label: `v${nextVersion} ${label}`,
          code,
          source,
          createdAt: Date.now(),
        };
        const trimmed = trimSnapshots([...cur.snapshots, finalSnap], finalSnap.version, MAX_SNAPSHOTS);
        const baseTurns = extra.turns ?? cur.turns;
        const effectivePlan = extra.plan ?? cur.plan;
        const nextTurns = updateLatestTurn(baseTurns, (t) => {
          const updatedSteps = buildStep ? upsertTurnStep(t.steps, buildStep) : t.steps;
          const nextTurn: IterationTurn = {
            ...t,
            snapshotVersions: Array.from(new Set([...t.snapshotVersions, finalSnap.version])),
            ...(updatedSteps ? { steps: updatedSteps } : {}),
            ...(source === 'build'
              ? {
                  status: extra.stageFallbacks?.build ? ('fallback' as const) : ('done' as const),
                  ...(turnNote ? { notes: turnNote } : {}),
                }
              : {}),
          };
          return {
            ...nextTurn,
            assistantSummary: buildTurnSummary(nextTurn, effectivePlan, finalSnap, 'running', null, 0),
          };
        });
        return { ...trimmed, ...extra, turns: nextTurns };
      });
      launch(projectId, resolvedVersion, true, autoHeal);
    },
    [launch, patch],
  );

  const recordTrace = useCallback(
    (projectId: string, entry: TraceEntry) =>
      patch(projectId, (p) => ({ traces: [...p.traces, entry] })),
    [patch],
  );

  const executeFix = useCallback(
    async (targetProjectId: string, expectedVersion: number, isAuto: boolean) => {
      const p = wsRef.current.projects.find((item) => item.id === targetProjectId);
      const snap = p?.snapshots.find((s) => s.version === expectedVersion);
      if (!p || !snap || p.activeVersion !== expectedVersion || p.fixCount >= MAX_FIXES || busyRef.current !== null) {
        return;
      }
      const token = cancelTokenRef.current;
      const attempt = p.fixCount + 1;
      updateBusy('fix');
      const startedAt = Date.now();
      try {
        const res = await runAgentStep(
          {
            stepType: 'fix',
            requirement: p.requirement,
            context: { plan: p.plan, code: snap.code, errors: p.runtimeErrors, attempt, handoff: qaHandoff(p) },
          },
          makeProgressHandler('fix'),
        );
        if (cancelTokenRef.current !== token || wsRef.current.activeId !== targetProjectId) return;
        const latest = wsRef.current.projects.find((item) => item.id === targetProjectId);
        if (!latest || latest.activeVersion !== expectedVersion) return;

        recordTrace(
          targetProjectId,
          makeTrace(
            'fix',
            `QA ${isAuto ? '自动' : ''}自愈修复 #${attempt}`,
            startedAt,
            'ok',
            res.notes,
            res.provider,
            { tokens: res.tokens, fallback: res.fallback },
          ),
        );
        pushSnapshot(
          targetProjectId,
          res.code ?? snap.code,
          'fix',
          `自愈修复 #${attempt}`,
          {
            fixCount: attempt,
            stageFallbacks: withStageFallback(latest.stageFallbacks, 'fix', res.fallback, res.notes),
          },
          true,
          undefined,
          {
            step: 'fix',
            label: `03 QA ${isAuto ? '自动' : ''}自愈修复 #${attempt}`,
            status: res.fallback ? 'fallback' : 'ok',
            detail: res.notes,
            provider: res.provider,
            durationMs: Math.max(1, Date.now() - startedAt),
            tokens: res.tokens,
          },
        );
      } catch (e) {
        if (cancelTokenRef.current === token) {
          recordTrace(targetProjectId, makeTrace('fix', `QA 自愈修复 #${attempt}`, startedAt, 'error', String(e), 'local-preset'));
          toast.error('修复失败');
        }
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    [pushSnapshot, recordTrace, updateBusy],
  );

  // Automatic finite self-healing when an active build/fix/drill run fails QA (strictly capped at MAX_FIXES = 2).
  useEffect(() => {
    if (busy !== null) return;
    if (project.qaStatus !== 'fail') return;
    if (project.fixCount >= MAX_FIXES) return;
    const r = runRef.current;
    if (!r || r.projectId !== project.id || r.version !== project.activeVersion) return;
    if (healRunIdRef.current !== r.runId) return;

    healRunIdRef.current = null;
    const timer = window.setTimeout(() => {
      void executeFix(project.id, r.version, true);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [busy, executeFix, project.activeVersion, project.fixCount, project.id, project.qaStatus]);

  const executeBuildWithRetry = useCallback(
    async (
      targetProjectId: string,
      requirement: string,
      plan: Plan,
      token: number,
      iterCtx?: IterationContext,
    ) => {
      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (attempt > 1) {
          setStepProgress((cur) =>
            cur && cur.step === 'build'
              ? {
                  ...cur,
                  attempt,
                  chars: 0,
                  reasoningChars: 0,
                  code: '',
                  message: '首次构建未获可用源码，正在自动重试 (1/1)…',
                }
              : cur,
          );
        }
        const buildStart = Date.now();
        try {
          const resBuild = await runAgentStep(
            {
              stepType: 'build',
              requirement,
              context: {
                plan,
                handoff: buildHandoff(plan, {
                  baseVersion: iterCtx?.baseVersion,
                  turnIndex: iterCtx?.turnIndex,
                }),
                ...(iterCtx?.baseCode ? { code: iterCtx.baseCode } : {}),
                ...(iterCtx?.turnsSummary?.length ? { turnsSummary: iterCtx.turnsSummary } : {}),
              },
            },
            makeProgressHandler('build'),
          );
          if (cancelTokenRef.current !== token || wsRef.current.activeId !== targetProjectId) return;
          const latest = wsRef.current.projects.find((item) => item.id === targetProjectId);
          if (!latest || !latest.planConfirmed) return;

          if (!resBuild.fallback && resBuild.code) {
            recordTrace(
              targetProjectId,
              makeTrace('build', 'Full-Stack Engineer · 单文件应用', buildStart, 'ok', resBuild.notes, resBuild.provider, {
                tokens: resBuild.tokens,
                fallback: false,
              }),
            );
            const snapLabel = iterCtx?.baseCode
              ? '增量迭代'
              : latest.snapshots.length
                ? '重新构建'
                : '初始构建';
            pushSnapshot(
              targetProjectId,
              resBuild.code,
              'build',
              snapLabel,
              {
                fixCount: 0,
                stageFallbacks: withStageFallback(latest.stageFallbacks, 'build', false, undefined, ['fix']),
              },
              true,
              resBuild.notes,
              {
                step: 'build',
                label: `02 Full-Stack Engineer · ${snapLabel}`,
                status: 'ok',
                detail: resBuild.notes,
                provider: resBuild.provider,
                durationMs: Math.max(1, Date.now() - buildStart),
                tokens: resBuild.tokens,
              },
            );
            return;
          }

          if (attempt < maxAttempts) {
            recordTrace(
              targetProjectId,
              makeTrace(
                'build',
                'Full-Stack Engineer · 首次构建降级（自动重试中）',
                buildStart,
                'error',
                resBuild.notes,
                resBuild.provider,
                { tokens: resBuild.tokens, fallback: true },
              ),
            );
            continue;
          }

          const finalNotes = `${resBuild.notes}（已自动重试 1 次）`;
          const failStep: TurnStepRecord = {
            step: 'build',
            label: '02 Full-Stack Engineer · 构建重试仍失败',
            status: 'fallback',
            detail: finalNotes,
            provider: resBuild.provider,
            durationMs: Math.max(1, Date.now() - buildStart),
            tokens: resBuild.tokens,
          };
          patch(targetProjectId, (cur) => ({
            stageFallbacks: withStageFallback(cur.stageFallbacks, 'build', true, finalNotes, ['fix']),
            turns: updateLatestTurn(cur.turns, (t) => ({
              ...t,
              status: 'fallback',
              notes: finalNotes,
              steps: upsertTurnStep(t.steps, failStep),
            })),
            traces: [
              ...cur.traces,
              makeTrace('build', 'Full-Stack Engineer · 构建重试仍失败', buildStart, 'error', finalNotes, resBuild.provider, {
                tokens: resBuild.tokens,
                fallback: true,
              }),
            ],
          }));
          toast.warning('02 构建阶段重试后仍触发降级，已中止自动质检，可点击「重新构建」或「使用预设继续」');
          return;
        } catch (e) {
          if (cancelTokenRef.current !== token) return;
          if (attempt < maxAttempts) {
            recordTrace(
              targetProjectId,
              makeTrace('build', 'Full-Stack Engineer · 首次构建异常（自动重试中）', buildStart, 'error', String(e), 'local-preset'),
            );
            continue;
          }
          const errNote = `构建异常（${String(e)}，已自动重试 1 次）`;
          patch(targetProjectId, (cur) => ({
            stageFallbacks: withStageFallback(cur.stageFallbacks, 'build', true, errNote, ['fix']),
            turns: updateLatestTurn(cur.turns, (t) => ({ ...t, status: 'fallback', notes: errNote })),
            traces: [
              ...cur.traces,
              makeTrace('build', 'Full-Stack Engineer · 构建重试仍异常', buildStart, 'error', errNote, 'local-preset'),
            ],
          }));
          toast.error('02 应用生成失败，已中止自动质检');
          return;
        }
      }
    },
    [makeProgressHandler, patch, pushSnapshot, recordTrace],
  );

  const runPipeline = useCallback(
    async (
      targetProjectId = project.id,
      requirementOverride?: string,
      iterCtx?: IterationContext,
    ) => {
      if (busyRef.current !== null) return;
      const p = wsRef.current.projects.find((item) => item.id === targetProjectId);
      if (!p) return;
      const requirement = (requirementOverride ?? p.requirement).trim();
      if (!requirement) {
        toast.error('请先填写需求或选择一个预设场景');
        return;
      }

      const token = ++cancelTokenRef.current;
      healRunIdRef.current = null;
      updateBusy('plan');
      const planStart = Date.now();
      let generatedPlan: Plan | null = null;

      try {
        const resPlan = await runAgentStep(
          {
            stepType: 'plan',
            requirement,
            context: {
              handoff: planHandoff({ ...p, requirement }),
              ...(iterCtx?.basePlan ? { basePlan: iterCtx.basePlan } : {}),
              ...(iterCtx?.baseCode ? { code: iterCtx.baseCode } : {}),
              ...(iterCtx?.turnsSummary?.length ? { turnsSummary: iterCtx.turnsSummary } : {}),
            },
          },
          makeProgressHandler('plan'),
        );
        if (cancelTokenRef.current !== token || wsRef.current.activeId !== targetProjectId) return;
        generatedPlan = resPlan.plan ?? null;
        if (!generatedPlan) {
          throw new Error('未生成有效结构化方案');
        }
        const planFallbacked = Boolean(resPlan.fallback);
        const planSummary = `${generatedPlan.title}（${generatedPlan.features.length} 项功能）`;
        const planStep: TurnStepRecord = {
          step: 'plan',
          label: '01 PM & Architect · 结构化方案',
          status: planFallbacked ? 'fallback' : 'ok',
          detail: resPlan.notes,
          provider: resPlan.provider,
          durationMs: Math.max(1, Date.now() - planStart),
          tokens: resPlan.tokens,
        };
        patch(targetProjectId, (cur) => ({
          name: cur.name.startsWith('未命名项目') ? generatedPlan!.title : cur.name,
          plan: generatedPlan,
          planConfirmed: !planFallbacked,
          stageFallbacks: withStageFallback(cur.stageFallbacks, 'plan', resPlan.fallback, resPlan.notes, ['build', 'fix']),
          turns: updateLatestTurn(cur.turns, (t) => ({
            ...t,
            planSummary,
            planSnapshot: clonePlanSnapshot(generatedPlan!),
            ...(generatedPlan?.followUps?.length ? { followUps: [...generatedPlan.followUps] } : {}),
            steps: upsertTurnStep(t.steps, planStep),
            status: planFallbacked ? 'fallback' : 'running',
            notes: planFallbacked ? resPlan.notes : t.notes,
          })),
          traces: [
            ...cur.traces,
            makeTrace('plan', 'PM & Architect · 结构化方案', planStart, planFallbacked ? 'error' : 'ok', resPlan.notes, resPlan.provider, {
              tokens: resPlan.tokens,
              fallback: resPlan.fallback,
            }),
          ],
        }));
        if (planFallbacked) {
          toast.warning('01 方案阶段触发降级，已中止后续自动推进，请重试或微调后手动确认');
          updateBusy(null);
          return;
        }
      } catch (e) {
        if (cancelTokenRef.current === token) {
          patch(targetProjectId, (cur) => ({
            turns: updateLatestTurn(cur.turns, (t) => ({ ...t, status: 'error', notes: String(e) })),
            traces: [
              ...cur.traces,
              makeTrace('plan', 'PM & Architect · 结构化方案', planStart, 'error', String(e), 'local-preset'),
            ],
          }));
          toast.error('方案生成失败');
          updateBusy(null);
        }
        return;
      }

      updateBusy('build');
      try {
        await executeBuildWithRetry(targetProjectId, requirement, generatedPlan, token, iterCtx);
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    [executeBuildWithRetry, makeProgressHandler, patch, project.id, updateBusy],
  );

  const runPlanStep = useCallback(
    async (
      targetProjectId = project.id,
      requirementOverride?: string,
      iterCtx?: IterationContext,
    ) => {
      if (busyRef.current !== null) return;
      const p = wsRef.current.projects.find((item) => item.id === targetProjectId);
      if (!p) return;
      const requirement = (requirementOverride ?? p.requirement).trim();
      if (!requirement) {
        toast.error('请先填写需求或选择一个预设场景');
        return;
      }
      const token = ++cancelTokenRef.current;
      healRunIdRef.current = null;
      updateBusy('plan');
      const startedAt = Date.now();
      try {
        const res = await runAgentStep(
          {
            stepType: 'plan',
            requirement,
            context: {
              handoff: planHandoff({ ...p, requirement }),
              ...(iterCtx?.basePlan ? { basePlan: iterCtx.basePlan } : {}),
              ...(iterCtx?.baseCode ? { code: iterCtx.baseCode } : {}),
              ...(iterCtx?.turnsSummary?.length ? { turnsSummary: iterCtx.turnsSummary } : {}),
            },
          },
          makeProgressHandler('plan'),
        );
        if (cancelTokenRef.current !== token || wsRef.current.activeId !== p.id) return;
        const nextPlan = res.plan ?? null;
        const planSummary = nextPlan ? `${nextPlan.title}（${nextPlan.features.length} 项功能）` : undefined;
        const planStep: TurnStepRecord = {
          step: 'plan',
          label: '01 PM & Architect · 结构化方案',
          status: res.fallback ? 'fallback' : 'ok',
          detail: res.notes,
          provider: res.provider,
          durationMs: Math.max(1, Date.now() - startedAt),
          tokens: res.tokens,
        };
        patch(p.id, (cur) => ({
          name: nextPlan && cur.name.startsWith('未命名项目') ? nextPlan.title : cur.name,
          plan: nextPlan,
          planConfirmed: false,
          stageFallbacks: withStageFallback(cur.stageFallbacks, 'plan', res.fallback, res.notes),
          turns: updateLatestTurn(cur.turns, (t) => {
            const updated: IterationTurn = {
              ...t,
              ...(planSummary ? { planSummary } : {}),
              ...(nextPlan ? { planSnapshot: clonePlanSnapshot(nextPlan) } : {}),
              ...(nextPlan?.followUps?.length ? { followUps: [...nextPlan.followUps] } : {}),
              steps: upsertTurnStep(t.steps, planStep),
              status: res.fallback ? 'fallback' : 'waiting_plan',
              notes: res.notes,
            };
            return {
              ...updated,
              assistantSummary: buildTurnSummary(updated, nextPlan, null, 'idle', null, 0),
            };
          }),
          traces: [
            ...cur.traces,
            makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, res.fallback ? 'error' : 'ok', res.notes, res.provider, {
              tokens: res.tokens,
              fallback: res.fallback,
            }),
          ],
        }));
      } catch (e) {
        if (cancelTokenRef.current === token) {
          patch(p.id, (cur) => ({
            turns: updateLatestTurn(cur.turns, (t) => ({ ...t, status: 'error', notes: String(e) })),
            traces: [
              ...cur.traces,
              makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, 'error', String(e), 'local-preset'),
            ],
          }));
          toast.error('方案生成失败');
        }
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    [makeProgressHandler, patch, project.id, updateBusy],
  );

  const renderMs =
    liveRenderMs.key === activeKey && liveRenderMs.ms !== null
      ? liveRenderMs.ms
      : extractPersistedRenderMs(project);

  const actions = {
    setAutoRun,
    createProject() {
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      const p = createProject(wsRef.current.projects.length + 1);
      commitWorkspace((ws) => ({ projects: [p, ...ws.projects], activeId: p.id }));
      return p.id;
    },
    switchProject(id: string) {
      if (id === project.id) return;
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      commitWorkspace((ws) => ({ ...ws, activeId: id }));
    },
    deleteProject(id: string) {
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      commitWorkspace((ws) => {
        const remaining = ws.projects.filter((p) => p.id !== id);
        if (remaining.length === 0) {
          const fresh = createProject(1);
          return { projects: [fresh], activeId: fresh.id };
        }
        const nextActiveId = ws.activeId === id ? remaining[0].id : ws.activeId;
        return { projects: remaining, activeId: nextActiveId };
      });
    },
    renameProject(name: string) {
      patch(project.id, () => ({ name }));
    },
    setRequirement(requirement: string) {
      patch(project.id, () => ({ requirement, scenario: detectScenario(requirement) }));
    },
    applyPreset(presetId: string, options?: { mode?: 'build' | 'plan' | 'none'; createNew?: boolean }) {
      const preset = SCENARIOS.find((s) => s.id === presetId);
      if (!preset) return;
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);

      const mode = options?.mode ?? (autoRunRef.current ? 'build' : 'plan');
      const turnMode: IterationMode = mode === 'plan' ? 'plan' : 'build';
      const initialTurn: IterationTurn | null =
        mode === 'none'
          ? null
          : {
              id: uid(),
              index: 1,
              prompt: preset.requirement,
              mode: turnMode,
              baseVersion: null,
              snapshotVersions: [],
              status: 'running',
              createdAt: Date.now(),
            };

      let targetId = wsRef.current.activeId;
      if (options?.createNew) {
        const fresh = createProject(wsRef.current.projects.length + 1);
        targetId = fresh.id;
        commitWorkspace((ws) => ({
          projects: [
            {
              ...fresh,
              name: preset.name,
              requirement: preset.requirement,
              scenario: preset.id,
              turns: initialTurn ? [initialTurn] : [],
            },
            ...ws.projects,
          ],
          activeId: fresh.id,
        }));
      } else {
        patch(targetId, (p) => ({
          requirement: preset.requirement,
          scenario: preset.id,
          plan: null,
          planConfirmed: false,
          stageFallbacks: {},
          turns: initialTurn ? [initialTurn] : p.turns ?? [],
          name: p.name.startsWith('未命名项目') || SCENARIOS.some((s) => s.name === p.name) ? preset.name : p.name,
        }));
      }

      const iterCtx: IterationContext = { baseVersion: null, turnIndex: 1 };
      if (mode === 'build') {
        void runPipeline(targetId, preset.requirement, iterCtx);
      } else if (mode === 'plan') {
        void runPlanStep(targetId, preset.requirement, iterCtx);
      }
    },
    clonePresetSample(presetId = 'ledger') {
      const preset = SCENARIOS.find((s) => s.id === presetId);
      if (!preset) return;
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);

      const now = Date.now();
      const clonedPlan: Plan = {
        ...preset.plan,
        features: [...preset.plan.features],
        dataModel: [...preset.plan.dataModel],
        constraints: [...preset.plan.constraints],
      };
      const code = renderApp(clonedPlan);
      const snap: Snapshot = { version: 1, label: 'v1 示例克隆', code, createdAt: now, source: 'build' };
      const clonedTraces: TraceEntry[] = [
        makeTrace('plan', 'PM & Architect · 克隆预设方案', now, 'ok', '已克隆预置结构化方案并锁定', 'local-preset', {
          durationMs: 1,
          fallback: false,
        }),
        makeTrace(
          'build',
          'Full-Stack Engineer · 秒开成品示例',
          now,
          'ok',
          '已秒开预置单文件应用，可直接交互预览或用 Follow-up 微调',
          'local-preset',
          { durationMs: 1, fallback: false },
        ),
      ];
      const clonedTurn: IterationTurn = {
        id: uid(),
        index: 1,
        prompt: preset.requirement,
        mode: 'build',
        baseVersion: null,
        planSummary: `${clonedPlan.title}（${clonedPlan.features.length} 项功能）`,
        planSnapshot: clonePlanSnapshot(clonedPlan),
        followUps: resolveFollowUps(preset.id, clonedPlan, [preset.requirement]),
        steps: [
          {
            step: 'plan',
            label: '01 PM & Architect · 克隆预设方案',
            status: 'ok',
            detail: '已克隆预置结构化方案并锁定',
            provider: 'local-preset',
            durationMs: 1,
          },
          {
            step: 'build',
            label: '02 Full-Stack Engineer · 秒开成品示例',
            status: 'ok',
            detail: '已秒开预置单文件应用',
            provider: 'local-preset',
            durationMs: 1,
          },
        ],
        assistantSummary: `已为你秒开「${clonedPlan.title}」（v1，共 ${code.split('\n').length} 行），覆盖 ${clonedPlan.features.slice(0, 2).join('、')} 等 ${clonedPlan.features.length} 项预设能力，可在右侧直接交互预览或继续微调。`,
        snapshotVersions: [1],
        status: 'done',
        notes: '秒开成品示例',
        createdAt: now,
      };

      const cur = wsRef.current.projects.find((p) => p.id === wsRef.current.activeId);
      const reuseBlank =
        cur && !cur.requirement.trim() && !cur.plan && cur.snapshots.length === 0 && cur.traces.length === 0;
      const base = reuseBlank ? cur : createProject(wsRef.current.projects.length + 1);
      const populated: Project = {
        ...base,
        name: preset.name,
        requirement: preset.requirement,
        scenario: preset.id,
        plan: clonedPlan,
        planConfirmed: true,
        snapshots: [snap],
        activeVersion: 1,
        fixCount: 0,
        runtimeErrors: [],
        assertions: pendingAssertions(),
        qaStatus: 'idle',
        stageFallbacks: {},
        turns: [clonedTurn],
        traces: clonedTraces,
        updatedAt: now,
      };

      commitWorkspace((ws) => ({
        projects: reuseBlank
          ? ws.projects.map((p) => (p.id === base.id ? populated : p))
          : [populated, ...ws.projects],
        activeId: base.id,
      }));
      launch(base.id, 1, true, false);
    },
    startFromPrompt(text: string, mode: 'build' | 'plan') {
      const cleaned = text.trim();
      if (!cleaned) return;
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      setAutoRun(mode === 'build');

      const cur = wsRef.current.projects.find((p) => p.id === wsRef.current.activeId);
      const reuseBlank =
        cur && !cur.requirement.trim() && !cur.plan && cur.snapshots.length === 0 && cur.traces.length === 0;
      const base = reuseBlank ? cur : createProject(wsRef.current.projects.length + 1);
      const scenario = detectScenario(cleaned);
      const firstTurn: IterationTurn = {
        id: uid(),
        index: 1,
        prompt: cleaned,
        mode,
        baseVersion: null,
        snapshotVersions: [],
        status: 'running',
        createdAt: Date.now(),
      };

      commitWorkspace((ws) => {
        const nextProject: Project = {
          ...base,
          requirement: cleaned,
          scenario,
          plan: null,
          planConfirmed: false,
          stageFallbacks: {},
          turns: [firstTurn],
          updatedAt: Date.now(),
        };
        return {
          projects: reuseBlank
            ? ws.projects.map((p) => (p.id === base.id ? nextProject : p))
            : [nextProject, ...ws.projects],
          activeId: base.id,
        };
      });

      const iterCtx: IterationContext = { baseVersion: null, turnIndex: 1 };
      if (mode === 'build') {
        void runPipeline(base.id, cleaned, iterCtx);
      } else {
        void runPlanStep(base.id, cleaned, iterCtx);
      }
    },
    submitPrompt(text: string, modeOverride?: IterationMode) {
      const cleaned = text.trim();
      if (!cleaned || busyRef.current !== null) return;
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      if (!p) return;

      const mode: IterationMode = modeOverride ?? (autoRunRef.current ? 'build' : 'plan');
      setAutoRun(mode === 'build');

      const activeSnap = p.snapshots.find((s) => s.version === p.activeVersion) ?? null;
      const priorTurns = p.turns ?? [];
      const nextIndex = (priorTurns[priorTurns.length - 1]?.index ?? 0) + 1;
      const baseVersion = activeSnap?.version ?? null;
      const baseCode = activeSnap?.code;
      const basePlan = activeSnap ? p.plan : null;
      const turnsSummary = formatTurnsSummary(priorTurns);

      const newTurn: IterationTurn = {
        id: uid(),
        index: nextIndex,
        prompt: cleaned,
        mode,
        baseVersion,
        snapshotVersions: [],
        status: 'running',
        createdAt: Date.now(),
      };

      patch(p.id, (cur) => ({
        requirement: cleaned,
        scenario: activeSnap ? cur.scenario : detectScenario(cleaned),
        planConfirmed: false,
        stageFallbacks: {},
        turns: [...(cur.turns ?? []), newTurn],
      }));

      const iterCtx: IterationContext = {
        baseCode,
        basePlan,
        turnsSummary,
        baseVersion,
        turnIndex: nextIndex,
      };
      if (mode === 'build') {
        void runPipeline(p.id, cleaned, iterCtx);
      } else {
        void runPlanStep(p.id, cleaned, iterCtx);
      }
    },
    runPipeline() {
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      if (!p) return Promise.resolve();
      const turns = p.turns ?? [];
      const currentTurn = turns[turns.length - 1];
      const baseCode = resolveTurnBaseCode(p, currentTurn);
      const basePlan = baseCode ? p.plan : null;
      const turnsSummary = formatTurnsSummary(turns.slice(0, -1));
      return runPipeline(p.id, p.requirement, {
        baseCode,
        basePlan,
        turnsSummary,
        baseVersion: currentTurn?.baseVersion ?? null,
        turnIndex: currentTurn?.index ?? 1,
      });
    },
    generatePlan() {
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      if (!p || busyRef.current !== null) return Promise.resolve();
      const turns = p.turns ?? [];
      if (turns.length === 0 && p.requirement.trim()) {
        const activeSnap = p.snapshots.find((s) => s.version === p.activeVersion) ?? null;
        const firstTurn: IterationTurn = {
          id: uid(),
          index: 1,
          prompt: p.requirement.trim(),
          mode: 'plan',
          baseVersion: activeSnap?.version ?? null,
          snapshotVersions: [],
          status: 'running',
          createdAt: Date.now(),
        };
        patch(p.id, () => ({ turns: [firstTurn] }));
        return runPlanStep(p.id, p.requirement, {
          baseCode: activeSnap?.code,
          basePlan: activeSnap ? p.plan : null,
          baseVersion: activeSnap?.version ?? null,
          turnIndex: 1,
        });
      }
      const currentTurn = turns[turns.length - 1];
      const baseCode = resolveTurnBaseCode(p, currentTurn);
      const basePlan = baseCode ? p.plan : null;
      const turnsSummary = formatTurnsSummary(turns.slice(0, -1));
      patch(p.id, (cur) => ({
        turns: updateLatestTurn(cur.turns, (t) => ({ ...t, status: 'running', mode: 'plan' })),
      }));
      return runPlanStep(p.id, p.requirement, {
        baseCode,
        basePlan,
        turnsSummary,
        baseVersion: currentTurn?.baseVersion ?? null,
        turnIndex: currentTurn?.index ?? 1,
      });
    },
    updatePlan(plan: Plan) {
      patch(project.id, () => ({ plan }));
    },
    async confirmPlan() {
      if (busyRef.current !== null) return;
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      const plan = p?.plan;
      if (!p || !plan) return;
      const clean = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
      const cleaned: Plan = {
        ...plan,
        title: plan.title.trim() || '未命名应用',
        features: clean(plan.features),
        dataModel: clean(plan.dataModel),
        constraints: clean(plan.constraints),
      };
      if (cleaned.features.length === 0) {
        toast.error('方案至少需要一项功能');
        return;
      }

      const existingTurns = p.turns ?? [];
      const currentTurn: IterationTurn = existingTurns[existingTurns.length - 1] ?? {
        id: uid(),
        index: 1,
        prompt: p.requirement.trim() || cleaned.title,
        mode: 'plan',
        baseVersion: null,
        snapshotVersions: [],
        status: 'running',
        createdAt: Date.now(),
      };
      const baseCode = resolveTurnBaseCode(p, currentTurn);
      const turnsSummary = formatTurnsSummary(existingTurns.slice(0, -1));
      const planSummary = `${cleaned.title}（${cleaned.features.length} 项功能）`;

      patch(p.id, (cur) => {
        const curTurns = cur.turns && cur.turns.length > 0 ? cur.turns : [currentTurn];
        return {
          name: cur.name.startsWith('未命名项目') ? cleaned.title : cur.name,
          plan: cleaned,
          planConfirmed: true,
          stageFallbacks: withStageFallback(cur.stageFallbacks, 'build', false, undefined, ['fix']),
          turns: updateLatestTurn(curTurns, (t) => ({
            ...t,
            planSummary,
            planSnapshot: clonePlanSnapshot(cleaned),
            status: 'running',
            notes: '方案已锁定，正在自动构建应用',
          })),
        };
      });
      toast.success('方案已批准锁定，自动接续 02 构建与 03 质检');

      const token = ++cancelTokenRef.current;
      healRunIdRef.current = null;
      updateBusy('build');
      try {
        await executeBuildWithRetry(p.id, p.requirement, cleaned, token, {
          baseCode,
          turnsSummary,
          baseVersion: currentTurn.baseVersion ?? null,
          turnIndex: currentTurn.index,
        });
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    unlockPlan() {
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      patch(project.id, (cur) => ({
        planConfirmed: false,
        turns: updateLatestTurn(cur.turns, (t) => ({
          ...t,
          status: cur.plan ? 'waiting_plan' : t.status,
        })),
      }));
    },
    async build() {
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      if (!p || !p.planConfirmed || !p.plan || busyRef.current !== null) return;
      const turns = p.turns ?? [];
      const currentTurn = turns[turns.length - 1];
      const baseCode = resolveTurnBaseCode(p, currentTurn);
      const turnsSummary = formatTurnsSummary(turns.slice(0, -1));

      patch(p.id, (cur) => ({
        turns: updateLatestTurn(cur.turns, (t) => ({ ...t, status: 'running' })),
      }));

      const token = ++cancelTokenRef.current;
      healRunIdRef.current = null;
      updateBusy('build');
      try {
        await executeBuildWithRetry(p.id, p.requirement, p.plan, token, {
          baseCode,
          turnsSummary,
          baseVersion: currentTurn?.baseVersion ?? null,
          turnIndex: currentTurn?.index ?? 1,
        });
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    useFallbackBuild() {
      const p = wsRef.current.projects.find((item) => item.id === project.id);
      if (!p || !p.planConfirmed || !p.plan || busyRef.current !== null) return;
      const startedAt = Date.now();
      const code = renderApp(p.plan);
      const note = '已手动启用兜底预设骨架';
      recordTrace(
        p.id,
        makeTrace('build', 'Full-Stack Engineer · 兜底预设骨架', startedAt, 'ok', note, 'local-preset', {
          tokens: 0,
          fallback: true,
        }),
      );
      pushSnapshot(
        p.id,
        code,
        'build',
        '兜底模板',
        {
          fixCount: 0,
          stageFallbacks: withStageFallback(p.stageFallbacks, 'build', true, note, ['fix']),
        },
        false,
        note,
        {
          step: 'build',
          label: '02 Full-Stack Engineer · 兜底预设骨架',
          status: 'fallback',
          detail: note,
          provider: 'local-preset',
          durationMs: Math.max(1, Date.now() - startedAt),
        },
      );
    },
    async fix() {
      if (!activeSnapshot) return;
      healRunIdRef.current = null;
      await executeFix(project.id, activeSnapshot.version, false);
    },
    injectFaultDrill() {
      if (!activeSnapshot) return;
      cancelTokenRef.current += 1;
      pushSnapshot(project.id, injectFault(activeSnapshot.code), 'drill', '故障演练', {}, true);
      toast.message(
        project.fixCount < MAX_FIXES
          ? '已注入一个运行时故障，即将自动触发 QA 自愈修复'
          : '已注入一个运行时故障（已达自愈上限，不再自动修复）',
      );
    },
    selectVersion(version: number) {
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      patch(project.id, () => ({ activeVersion: version }));
      launch(project.id, version, true, false);
    },
    rerun() {
      if (project.activeVersion !== null) launch(project.id, project.activeVersion, true, false);
    },
  };

  return { workspace, project, activeSnapshot, busy, stepProgress, autoRun, run, renderMs, sandboxDoc, actions };
}

export type Workbench = ReturnType<typeof useWorkbench>;
