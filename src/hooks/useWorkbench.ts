import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { buildHandoff, planHandoff, qaHandoff, runAgentStep, type AgentStepProgress } from '@/lib/agent';
import { injectFault, renderApp } from '@/lib/appTemplates';
import { SCENARIOS, detectScenario } from '@/lib/presets';
import {
  SANDBOX_CHANNEL,
  evaluateAssertions,
  instrumentHtml,
  pendingAssertions,
  type SandboxMessage,
} from '@/lib/sandbox';
import type {
  Plan,
  Project,
  RuntimeError,
  Snapshot,
  StepType,
  TraceEntry,
  Workspace,
} from '@/lib/types';

const STORAGE_KEY = 'atoms-lite:workspace:v1';
const STORAGE_DEBOUNCE_MS = 250;
const RUN_TIMEOUT_MS = 8000;
export const MAX_FIXES = 2;
export const MAX_SNAPSHOTS = 5;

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
    traces: [],
    createdAt: now,
    updatedAt: now,
  };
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
          return { ...p, ...normalized };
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
        const traces = withTrace
          ? [
              ...p.traces,
              makeTrace(
                'qa',
                `QA 质检 · v${r.version}`,
                r.startedAt,
                ok ? 'ok' : 'error',
                `${summary}${renderSuffix}`,
                'sandbox',
                { durationMs: r.renderMs ?? Math.max(1, Date.now() - r.startedAt) },
              ),
            ]
          : p.traces;
        return { assertions, qaStatus: ok ? 'pass' : 'fail', runtimeErrors: [...r.errors], traces };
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
        r.errors = [...r.errors, { message: String(data.payload.message ?? '未知错误'), source: data.payload.source }];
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
    ) => {
      const p = wsRef.current.projects.find((item) => item.id === projectId);
      if (!p) return;
      const version = p.snapshots.reduce((m, s) => Math.max(m, s.version), 0) + 1;
      const snapshot: Snapshot = { version, label: `v${version} ${label}`, code, source, createdAt: Date.now() };
      patch(projectId, (cur) => {
        const nextVersion = Math.max(version, cur.snapshots.reduce((m, s) => Math.max(m, s.version), 0) + 1);
        const finalSnap = nextVersion === version ? snapshot : { ...snapshot, version: nextVersion, label: `v${nextVersion} ${label}` };
        const trimmed = trimSnapshots([...cur.snapshots, finalSnap], finalSnap.version, MAX_SNAPSHOTS);
        return { ...trimmed, ...extra };
      });
      launch(projectId, version, true, autoHeal);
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
    async (targetProjectId: string, requirement: string, plan: Plan, token: number) => {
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
              context: { plan, handoff: buildHandoff(plan) },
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
            pushSnapshot(
              targetProjectId,
              resBuild.code,
              'build',
              latest.snapshots.length ? '重新构建' : '初始构建',
              {
                fixCount: 0,
                stageFallbacks: withStageFallback(latest.stageFallbacks, 'build', false, undefined, ['fix']),
              },
              true,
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
          patch(targetProjectId, (cur) => ({
            stageFallbacks: withStageFallback(cur.stageFallbacks, 'build', true, finalNotes, ['fix']),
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
    async (targetProjectId = project.id, requirementOverride?: string) => {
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
            context: { handoff: planHandoff({ ...p, requirement }) },
          },
          makeProgressHandler('plan'),
        );
        if (cancelTokenRef.current !== token || wsRef.current.activeId !== targetProjectId) return;
        generatedPlan = resPlan.plan ?? null;
        if (!generatedPlan) {
          throw new Error('未生成有效结构化方案');
        }
        const planFallbacked = Boolean(resPlan.fallback);
        patch(targetProjectId, (cur) => ({
          plan: generatedPlan,
          planConfirmed: !planFallbacked,
          stageFallbacks: withStageFallback(cur.stageFallbacks, 'plan', resPlan.fallback, resPlan.notes, ['build', 'fix']),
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
          recordTrace(targetProjectId, makeTrace('plan', 'PM & Architect · 结构化方案', planStart, 'error', String(e), 'local-preset'));
          toast.error('方案生成失败');
          updateBusy(null);
        }
        return;
      }

      updateBusy('build');
      try {
        await executeBuildWithRetry(targetProjectId, requirement, generatedPlan, token);
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    [executeBuildWithRetry, makeProgressHandler, patch, project.id, recordTrace, updateBusy],
  );

  const runPlanStep = useCallback(
    async (targetProjectId = project.id, requirementOverride?: string) => {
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
            context: { handoff: planHandoff({ ...p, requirement }) },
          },
          makeProgressHandler('plan'),
        );
        if (cancelTokenRef.current !== token || wsRef.current.activeId !== p.id) return;
        patch(p.id, (cur) => ({
          plan: res.plan ?? null,
          planConfirmed: false,
          stageFallbacks: withStageFallback(cur.stageFallbacks, 'plan', res.fallback, res.notes),
        }));
        recordTrace(
          p.id,
          makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, res.fallback ? 'error' : 'ok', res.notes, res.provider, {
            tokens: res.tokens,
            fallback: res.fallback,
          }),
        );
      } catch (e) {
        if (cancelTokenRef.current === token) {
          recordTrace(p.id, makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, 'error', String(e), 'local-preset'));
          toast.error('方案生成失败');
        }
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    [makeProgressHandler, patch, project.id, recordTrace, updateBusy],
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
          name: p.name.startsWith('未命名项目') || SCENARIOS.some((s) => s.name === p.name) ? preset.name : p.name,
        }));
      }

      const mode = options?.mode ?? (autoRunRef.current ? 'build' : 'plan');
      if (mode === 'build') {
        void runPipeline(targetId, preset.requirement);
      } else if (mode === 'plan') {
        void runPlanStep(targetId, preset.requirement);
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

      commitWorkspace((ws) => {
        const nextProject: Project = {
          ...base,
          requirement: cleaned,
          scenario,
          plan: null,
          planConfirmed: false,
          stageFallbacks: {},
          updatedAt: Date.now(),
        };
        return {
          projects: reuseBlank
            ? ws.projects.map((p) => (p.id === base.id ? nextProject : p))
            : [nextProject, ...ws.projects],
          activeId: base.id,
        };
      });

      if (mode === 'build') {
        void runPipeline(base.id, cleaned);
      } else {
        void runPlanStep(base.id, cleaned);
      }
    },
    runPipeline() {
      return runPipeline(project.id);
    },
    generatePlan() {
      return runPlanStep(project.id);
    },
    updatePlan(plan: Plan) {
      patch(project.id, () => ({ plan }));
    },
    confirmPlan() {
      const plan = project.plan;
      if (!plan) return;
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
      patch(project.id, () => ({ plan: cleaned, planConfirmed: true }));
      toast.success('方案已确认并锁定，交接给 Full-Stack Engineer');
    },
    unlockPlan() {
      cancelTokenRef.current += 1;
      healRunIdRef.current = null;
      updateBusy(null);
      patch(project.id, () => ({ planConfirmed: false }));
    },
    async build() {
      const p = project;
      if (!p.planConfirmed || !p.plan) return;
      const token = ++cancelTokenRef.current;
      healRunIdRef.current = null;
      updateBusy('build');
      try {
        await executeBuildWithRetry(p.id, p.requirement, p.plan, token);
      } finally {
        if (cancelTokenRef.current === token) {
          updateBusy(null);
        }
      }
    },
    useFallbackBuild() {
      const p = project;
      if (!p.planConfirmed || !p.plan || busyRef.current !== null) return;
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
