import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { buildHandoff, planHandoff, qaHandoff, runAgentStep } from '@/lib/agent';
import { injectFault } from '@/lib/appTemplates';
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
const RUN_TIMEOUT_MS = 8000;
export const MAX_FIXES = 2;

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

function loadWorkspace(): Workspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const ws = JSON.parse(raw) as Workspace;
      if (Array.isArray(ws.projects) && ws.projects.length > 0) {
        const activeId = ws.projects.some((p) => p.id === ws.activeId) ? ws.activeId : ws.projects[0].id;
        return { projects: ws.projects, activeId };
      }
    }
  } catch {
    // Corrupted storage falls back to a fresh workspace.
  }
  const first = createProject(1);
  return { projects: [first], activeId: first.id };
}

function makeTrace(step: TraceEntry['step'], label: string, startedAt: number, status: TraceEntry['status'], detail: string, provider: string): TraceEntry {
  return { id: uid(), step, label, startedAt, durationMs: Date.now() - startedAt, status, detail, provider };
}

interface RunState {
  runId: string;
  projectId: string;
  version: number;
  startedAt: number;
  log: boolean;
  errors: RuntimeError[];
  interactive: number | null;
  done: boolean;
  timer?: number;
}

export type Viewport = 'desktop' | 'mobile';

export function useWorkbench() {
  const [workspace, setWorkspace] = useState<Workspace>(loadWorkspace);
  const [busy, setBusy] = useState<StepType | null>(null);
  const [run, setRun] = useState<{ runId: string; projectId: string; version: number } | null>(null);
  const runRef = useRef<RunState | null>(null);
  const wsRef = useRef(workspace);
  wsRef.current = workspace;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      toast.error('本地存储写入失败，可能已超出浏览器配额');
    }
  }, [workspace]);

  const project = workspace.projects.find((p) => p.id === workspace.activeId) ?? workspace.projects[0];
  const activeSnapshot = project.snapshots.find((s) => s.version === project.activeVersion) ?? null;

  const patch = useCallback((id: string, fn: (p: Project) => Partial<Project>) => {
    setWorkspace((ws) => ({
      ...ws,
      projects: ws.projects.map((p) => (p.id === id ? { ...p, ...fn(p), updatedAt: Date.now() } : p)),
    }));
  }, []);

  const findProject = (id: string) => wsRef.current.projects.find((p) => p.id === id);

  /** Applies the deterministic gate to the run's snapshot; optionally appends a QA trace entry. */
  const applyQa = useCallback(
    (r: RunState, withTrace: boolean) => {
      patch(r.projectId, (p) => {
        const snap = p.snapshots.find((s) => s.version === r.version);
        if (!snap || p.activeVersion !== r.version) return {};
        const assertions = evaluateAssertions(snap.code, r.errors, r.interactive);
        const ok = assertions.every((a) => a.status === 'pass');
        const traces = withTrace
          ? [
              ...p.traces,
              makeTrace(
                'qa',
                `QA 质检 · v${r.version}`,
                r.startedAt,
                ok ? 'ok' : 'error',
                assertions.map((a) => `${a.name}${a.status === 'pass' ? '✓' : '✗'}`).join(' / '),
                'sandbox',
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
    (projectId: string, version: number, log: boolean) => {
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
        errors: [],
        interactive: null,
        done: false,
      };
      r.timer = window.setTimeout(() => finalize(r), RUN_TIMEOUT_MS);
      runRef.current = r;
      setRun({ runId: r.runId, projectId, version });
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
      setRun(null);
      return;
    }
    if (r && `${r.projectId}:${r.version}` === activeKey) return;
    const [pid, v] = activeKey.split(':');
    launch(pid, Number(v), false);
  }, [activeKey, launch]);

  useEffect(() => () => window.clearTimeout(runRef.current?.timer), []);

  const sandboxDoc = useMemo(() => {
    if (!run || run.projectId !== project.id) return null;
    const snap = project.snapshots.find((s) => s.version === run.version);
    return snap ? instrumentHtml(snap.code, run.runId) : null;
  }, [run, project.id, project.snapshots]);

  const pushSnapshot = (projectId: string, code: string, source: Snapshot['source'], label: string, extra: Partial<Project> = {}) => {
    const p = findProject(projectId);
    if (!p) return;
    const version = p.snapshots.reduce((m, s) => Math.max(m, s.version), 0) + 1;
    const snapshot: Snapshot = { version, label: `v${version} ${label}`, code, source, createdAt: Date.now() };
    patch(projectId, (cur) => ({ snapshots: [...cur.snapshots, snapshot], activeVersion: version, ...extra }));
    launch(projectId, version, true);
  };

  const recordTrace = (projectId: string, entry: TraceEntry) =>
    patch(projectId, (p) => ({ traces: [...p.traces, entry] }));

  const actions = {
    createProject() {
      const p = createProject(wsRef.current.projects.length + 1);
      setWorkspace((ws) => ({ projects: [p, ...ws.projects], activeId: p.id }));
    },
    switchProject(id: string) {
      setWorkspace((ws) => ({ ...ws, activeId: id }));
    },
    renameProject(name: string) {
      patch(project.id, () => ({ name }));
    },
    setRequirement(requirement: string) {
      patch(project.id, () => ({ requirement, scenario: detectScenario(requirement) }));
    },
    applyPreset(presetId: string) {
      const preset = SCENARIOS.find((s) => s.id === presetId);
      if (!preset) return;
      patch(project.id, (p) => ({
        requirement: preset.requirement,
        scenario: preset.id,
        name: p.name.startsWith('未命名项目') || SCENARIOS.some((s) => s.name === p.name) ? preset.name : p.name,
      }));
    },
    async generatePlan() {
      const p = project;
      if (!p.requirement.trim()) {
        toast.error('请先填写需求或选择一个预设场景');
        return;
      }
      setBusy('plan');
      const startedAt = Date.now();
      try {
        const res = await runAgentStep({ stepType: 'plan', requirement: p.requirement, context: { handoff: planHandoff(p) } });
        patch(p.id, () => ({ plan: res.plan ?? null, planConfirmed: false }));
        recordTrace(p.id, makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, 'ok', res.notes, res.provider));
      } catch (e) {
        recordTrace(p.id, makeTrace('plan', 'PM & Architect · 结构化方案', startedAt, 'error', String(e), 'local-preset'));
        toast.error('方案生成失败');
      } finally {
        setBusy(null);
      }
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
      patch(project.id, () => ({ planConfirmed: false }));
    },
    async build() {
      const p = project;
      if (!p.planConfirmed || !p.plan) return;
      setBusy('build');
      const startedAt = Date.now();
      try {
        const res = await runAgentStep({
          stepType: 'build',
          requirement: p.requirement,
          context: { plan: p.plan, handoff: buildHandoff(p.plan) },
        });
        recordTrace(p.id, makeTrace('build', 'Full-Stack Engineer · 单文件应用', startedAt, 'ok', res.notes, res.provider));
        pushSnapshot(p.id, res.code ?? '', 'build', p.snapshots.length ? '重新构建' : '初始构建', { fixCount: 0 });
      } catch (e) {
        recordTrace(p.id, makeTrace('build', 'Full-Stack Engineer · 单文件应用', startedAt, 'error', String(e), 'local-preset'));
        toast.error('应用生成失败');
      } finally {
        setBusy(null);
      }
    },
    async fix() {
      const p = project;
      const snap = activeSnapshot;
      if (!snap || p.fixCount >= MAX_FIXES) return;
      const attempt = p.fixCount + 1;
      setBusy('fix');
      const startedAt = Date.now();
      try {
        const res = await runAgentStep({
          stepType: 'fix',
          requirement: p.requirement,
          context: { plan: p.plan, code: snap.code, errors: p.runtimeErrors, attempt, handoff: qaHandoff(p) },
        });
        recordTrace(p.id, makeTrace('fix', `QA 自愈修复 #${attempt}`, startedAt, 'ok', res.notes, res.provider));
        pushSnapshot(p.id, res.code ?? snap.code, 'fix', `自愈修复 #${attempt}`, { fixCount: attempt });
      } catch (e) {
        recordTrace(p.id, makeTrace('fix', `QA 自愈修复 #${attempt}`, startedAt, 'error', String(e), 'local-preset'));
        toast.error('修复失败');
      } finally {
        setBusy(null);
      }
    },
    injectFaultDrill() {
      if (!activeSnapshot) return;
      pushSnapshot(project.id, injectFault(activeSnapshot.code), 'drill', '故障演练');
      toast.message('已注入一个运行时故障，观察诊断条与自愈流程');
    },
    selectVersion(version: number) {
      patch(project.id, () => ({ activeVersion: version }));
      launch(project.id, version, true);
    },
    rerun() {
      if (project.activeVersion !== null) launch(project.id, project.activeVersion, true);
    },
  };

  return { workspace, project, activeSnapshot, busy, run, sandboxDoc, actions };
}

export type Workbench = ReturnType<typeof useWorkbench>;
