export type TelemetryView = 'home' | 'workspace' | 'monitor';
export type TelemetryStep = 'plan' | 'build' | 'fix';
export type FeedbackCategory = '页面打不开' | '样式错乱' | '功能未实现' | '响应太慢' | '其他';

export interface PagePerfEvent {
  id: string;
  type: 'page_perf';
  view: TelemetryView;
  ttfbMs: number | null;
  domReadyMs: number | null;
  loadMs: number | null;
  routeRenderMs: number;
  longTaskCount: number;
  userId?: string;
  sessionId?: string;
  projectId?: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface AgentStepTelemetryEvent {
  id: string;
  type: 'agent_step';
  step: TelemetryStep;
  durationMs: number;
  ttftMs: number | null;
  status: 'ok' | 'fallback' | 'error';
  chars: number;
  mode: 'build' | 'plan';
  scenario: string;
  reason?: string;
  userId?: string;
  sessionId?: string;
  projectId?: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface QaGateTelemetryEvent {
  id: string;
  type: 'qa_gate';
  pass: boolean;
  healed: boolean;
  renderMs: number | null;
  errorCount: number;
  failedGates: string[];
  scenario: string;
  projectId: string;
  version: number;
  userId?: string;
  sessionId?: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface RuntimeErrorTelemetryEvent {
  id: string;
  type: 'runtime_error';
  source: 'host_window' | 'host_unhandledrejection' | 'sandbox_runtime';
  message: string;
  stack?: string;
  view: TelemetryView;
  userId?: string;
  sessionId?: string;
  projectId?: string;
  version?: number;
  createdAt: number;
  isDemo?: boolean;
}

export type TelemetryEvent =
  | PagePerfEvent
  | AgentStepTelemetryEvent
  | QaGateTelemetryEvent
  | RuntimeErrorTelemetryEvent;

export interface UserFeedback {
  id: string;
  rating: 'up' | 'down';
  category?: FeedbackCategory;
  comment?: string;
  userId?: string;
  sessionId?: string;
  projectId: string;
  projectTitle: string;
  version?: number;
  turnIndex?: number;
  prompt?: string;
  recentError?: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface TelemetryStore {
  version: 1;
  events: TelemetryEvent[];
  feedbacks: UserFeedback[];
  updatedAt: number;
}

const STORAGE_KEY = 'atoms_telemetry_v1';
const USER_ID_KEY = 'atoms_telemetry_uid_v1';
const MAX_EVENTS = 200;
const MAX_FEEDBACKS = 50;
const CHANGE_EVENT = 'atoms:telemetry-updated';

let watchersInitialized = false;
let longTaskCounter = 0;
let cachedSessionId: string | null = null;

export function getTelemetryIdentity(): { userId: string; sessionId: string } {
  if (!cachedSessionId) {
    cachedSessionId = `ses_${Math.random().toString(36).slice(2, 8)}`;
  }
  let userId = 'usr_local';
  try {
    const saved = localStorage.getItem(USER_ID_KEY);
    if (saved) {
      userId = saved;
    } else {
      userId = `usr_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(USER_ID_KEY, userId);
    }
  } catch {
    // Ignore storage restriction.
  }
  return { userId, sessionId: cachedSessionId };
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function emptyStore(): TelemetryStore {
  return { version: 1, events: [], feedbacks: [], updatedAt: Date.now() };
}

export function loadTelemetryStore(): TelemetryStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<TelemetryStore>;
    if (parsed.version !== 1 || !Array.isArray(parsed.events) || !Array.isArray(parsed.feedbacks)) {
      return emptyStore();
    }
    return {
      version: 1,
      events: parsed.events.slice(-MAX_EVENTS),
      feedbacks: parsed.feedbacks.slice(-MAX_FEEDBACKS),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return emptyStore();
  }
}

function saveTelemetryStore(store: TelemetryStore): void {
  const trimmed: TelemetryStore = {
    version: 1,
    events: store.events.slice(-MAX_EVENTS),
    feedbacks: store.feedbacks.slice(-MAX_FEEDBACKS),
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      const compact: TelemetryStore = {
        ...trimmed,
        events: trimmed.events.slice(-60),
        feedbacks: trimmed.feedbacks.slice(-20),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore quota exhaustion in strict private environments.
    }
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

function postToServer(payload: Record<string, unknown>): void {
  try {
    fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore non-browser or offline environments.
  }
}

function appendEvent(event: TelemetryEvent): void {
  const store = loadTelemetryStore();
  const { userId, sessionId } = getTelemetryIdentity();
  store.events.push({
    ...event,
    userId: event.userId ?? userId,
    sessionId: event.sessionId ?? sessionId,
  });
  saveTelemetryStore(store);
}

export function subscribeTelemetry(listener: () => void): () => void {
  const onUpdate = () => listener();
  window.addEventListener(CHANGE_EVENT, onUpdate);
  window.addEventListener('storage', onUpdate);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onUpdate);
    window.removeEventListener('storage', onUpdate);
  };
}

export function readNavigationMetrics(): {
  ttfbMs: number | null;
  domReadyMs: number | null;
  loadMs: number | null;
} {
  try {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const nav = entries[0];
    if (!nav) return { ttfbMs: null, domReadyMs: null, loadMs: null };
    const ttfbMs = nav.responseStart > 0 ? Math.round(nav.responseStart - nav.requestStart) : null;
    const domReadyMs = nav.domContentLoadedEventEnd > 0 ? Math.round(nav.domContentLoadedEventEnd) : null;
    const loadMs = nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd) : null;
    return { ttfbMs, domReadyMs, loadMs };
  } catch {
    return { ttfbMs: null, domReadyMs: null, loadMs: null };
  }
}

export function recordPagePerf(view: TelemetryView, routeRenderMs: number): void {
  const nav = readNavigationMetrics();
  const event: PagePerfEvent = {
    id: makeId('perf'),
    type: 'page_perf',
    view,
    ttfbMs: nav.ttfbMs,
    domReadyMs: nav.domReadyMs,
    loadMs: nav.loadMs,
    routeRenderMs: Math.max(1, Math.round(routeRenderMs)),
    longTaskCount: longTaskCounter,
    createdAt: Date.now(),
  };
  appendEvent(event);
  postToServer({
    kind: 'event',
    type: 'page_perf',
    view,
    durationMs: event.routeRenderMs,
    status: 'ok',
    timestamp: event.createdAt,
  });
}

export function recordAgentStep(input: Omit<AgentStepTelemetryEvent, 'id' | 'type' | 'createdAt'>): void {
  const event: AgentStepTelemetryEvent = {
    id: makeId('step'),
    type: 'agent_step',
    createdAt: Date.now(),
    ...input,
  };
  appendEvent(event);
  postToServer({
    kind: 'event',
    type: 'agent_step',
    step: input.step,
    status: input.status,
    durationMs: input.durationMs,
    ttftMs: input.ttftMs ?? undefined,
    message: input.reason,
    timestamp: event.createdAt,
  });
}

export function recordQaGate(input: Omit<QaGateTelemetryEvent, 'id' | 'type' | 'createdAt'>): void {
  const event: QaGateTelemetryEvent = {
    id: makeId('qa'),
    type: 'qa_gate',
    createdAt: Date.now(),
    ...input,
  };
  appendEvent(event);
  postToServer({
    kind: 'event',
    type: 'qa_gate',
    status: input.pass ? 'ok' : 'error',
    durationMs: input.renderMs ?? undefined,
    projectId: input.projectId,
    version: input.version,
    message: input.failedGates.length > 0 ? input.failedGates.join(', ') : undefined,
    timestamp: event.createdAt,
  });
}

export function recordRuntimeError(input: Omit<RuntimeErrorTelemetryEvent, 'id' | 'type' | 'createdAt'>): void {
  const event: RuntimeErrorTelemetryEvent = {
    id: makeId('err'),
    type: 'runtime_error',
    createdAt: Date.now(),
    ...input,
  };
  appendEvent(event);
  postToServer({
    kind: 'event',
    type: 'runtime_error',
    view: input.view,
    status: 'error',
    projectId: input.projectId,
    version: input.version,
    message: `[${input.source}] ${input.message}`,
    timestamp: event.createdAt,
  });
}

export function recordUserFeedback(input: Omit<UserFeedback, 'id' | 'createdAt'>): UserFeedback {
  const store = loadTelemetryStore();
  const { userId, sessionId } = getTelemetryIdentity();
  const feedback: UserFeedback = {
    id: makeId('fb'),
    createdAt: Date.now(),
    userId: input.userId ?? userId,
    sessionId: input.sessionId ?? sessionId,
    ...input,
  };
  store.feedbacks.push(feedback);
  saveTelemetryStore(store);
  postToServer({
    kind: 'feedback',
    rating: input.rating,
    category: input.category,
    message: input.comment,
    projectId: input.projectId,
    version: input.version,
    timestamp: feedback.createdAt,
  });
  return feedback;
}

export function initGlobalTelemetryWatchers(getView: () => TelemetryView): void {
  if (watchersInitialized || typeof window === 'undefined') return;
  watchersInitialized = true;

  window.addEventListener('error', (ev) => {
    const msg = ev.message || '未知宿主脚本异常';
    recordRuntimeError({
      source: 'host_window',
      message: msg,
      stack: ev.filename ? `${ev.filename}:${ev.lineno}:${ev.colno}` : undefined,
      view: getView(),
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || '未处理的 Promise 异常');
    recordRuntimeError({
      source: 'host_unhandledrejection',
      message: msg,
      stack: reason instanceof Error ? reason.stack?.slice(0, 320) : undefined,
      view: getView(),
    });
  });

  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const supported = PerformanceObserver.supportedEntryTypes ?? [];
      if (supported.includes('longtask')) {
        const observer = new PerformanceObserver((list) => {
          longTaskCounter += list.getEntries().length;
        });
        observer.observe({ entryTypes: ['longtask'] });
      }
    } catch {
      // Ignore browsers that block longtask observer.
    }
  }
}

export function clearTelemetry(): void {
  saveTelemetryStore(emptyStore());
}

export function seedDemoTelemetry(): void {
  const now = Date.now();
  const min = 60_000;
  const demoEvents: TelemetryEvent[] = [
    {
      id: makeId('perf'),
      type: 'page_perf',
      view: 'home',
      ttfbMs: 42,
      domReadyMs: 318,
      loadMs: 512,
      routeRenderMs: 28,
      longTaskCount: 0,
      createdAt: now - 18 * min,
      isDemo: true,
    },
    {
      id: makeId('perf'),
      type: 'page_perf',
      view: 'workspace',
      ttfbMs: 42,
      domReadyMs: 318,
      loadMs: 512,
      routeRenderMs: 64,
      longTaskCount: 1,
      createdAt: now - 16 * min,
      isDemo: true,
    },
    {
      id: makeId('step'),
      type: 'agent_step',
      step: 'plan',
      durationMs: 2140,
      ttftMs: 480,
      status: 'ok',
      chars: 620,
      mode: 'build',
      scenario: '团队轻量任务看板',
      createdAt: now - 15 * min,
      isDemo: true,
    },
    {
      id: makeId('step'),
      type: 'agent_step',
      step: 'build',
      durationMs: 11850,
      ttftMs: 920,
      status: 'ok',
      chars: 5840,
      mode: 'build',
      scenario: '团队轻量任务看板',
      createdAt: now - 14 * min,
      isDemo: true,
    },
    {
      id: makeId('qa'),
      type: 'qa_gate',
      pass: true,
      healed: false,
      renderMs: 294,
      errorCount: 0,
      failedGates: [],
      scenario: '团队轻量任务看板',
      projectId: 'demo-kanban',
      version: 1,
      createdAt: now - 14 * min + 500,
      isDemo: true,
    },
    {
      id: makeId('step'),
      type: 'agent_step',
      step: 'build',
      durationMs: 15240,
      ttftMs: 1120,
      status: 'ok',
      chars: 6420,
      mode: 'plan',
      scenario: '个人收支记账助手',
      createdAt: now - 10 * min,
      isDemo: true,
    },
    {
      id: makeId('err'),
      type: 'runtime_error',
      source: 'sandbox_runtime',
      message: "TypeError: Cannot read properties of null (reading 'addEventListener')",
      stack: 'at initChart (sandbox://v1:142:18)',
      view: 'workspace',
      userId: 'usr_demo_01',
      sessionId: 'ses_demo_a1',
      projectId: 'demo-finance',
      version: 1,
      createdAt: now - 9 * min,
      isDemo: true,
    },
    {
      id: makeId('step'),
      type: 'agent_step',
      step: 'fix',
      durationMs: 5320,
      ttftMs: 650,
      status: 'ok',
      chars: 6510,
      mode: 'plan',
      scenario: '个人收支记账助手',
      createdAt: now - 8 * min,
      isDemo: true,
    },
    {
      id: makeId('qa'),
      type: 'qa_gate',
      pass: true,
      healed: true,
      renderMs: 318,
      errorCount: 0,
      failedGates: [],
      scenario: '个人收支记账助手',
      projectId: 'demo-finance',
      version: 2,
      createdAt: now - 8 * min + 400,
      isDemo: true,
    },
    {
      id: makeId('step'),
      type: 'agent_step',
      step: 'build',
      durationMs: 18400,
      ttftMs: null,
      status: 'fallback',
      chars: 4820,
      mode: 'build',
      scenario: '自由输入需求',
      reason: '边缘网关响应超时，已平滑切换本地兜底骨架',
      createdAt: now - 4 * min,
      isDemo: true,
    },
    {
      id: makeId('qa'),
      type: 'qa_gate',
      pass: true,
      healed: false,
      renderMs: 265,
      errorCount: 0,
      failedGates: [],
      scenario: '自由输入需求',
      projectId: 'demo-custom',
      version: 1,
      createdAt: now - 3 * min,
      isDemo: true,
    },
  ];

  const demoFeedbacks: UserFeedback[] = [
    {
      id: makeId('fb'),
      rating: 'up',
      userId: 'usr_demo_01',
      sessionId: 'ses_demo_a1',
      projectId: 'demo-kanban',
      projectTitle: '团队轻量任务看板',
      version: 1,
      turnIndex: 1,
      prompt: '为 5-10 人的小团队做一个轻量任务看板',
      createdAt: now - 13 * min,
      isDemo: true,
    },
    {
      id: makeId('fb'),
      rating: 'down',
      category: '响应太慢',
      comment: '第四轮增量加图表时等待约 18 秒，希望能更直观提示进度。',
      userId: 'usr_demo_02',
      sessionId: 'ses_demo_b2',
      projectId: 'demo-custom',
      projectTitle: '活动数据统计页',
      version: 1,
      turnIndex: 2,
      prompt: '补充按日期筛选与趋势图',
      recentError: '边缘网关响应超时，已平滑切换本地兜底骨架',
      createdAt: now - 2 * min,
      isDemo: true,
    },
  ];

  const store = loadTelemetryStore();
  store.events.push(...demoEvents);
  store.feedbacks.push(...demoFeedbacks);
  saveTelemetryStore(store);
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((s, n) => s + n, 0) / values.length);
}

export interface TelemetrySummary {
  totalQaRuns: number;
  firstPassCount: number;
  firstPassRate: number | null;
  healedCount: number;
  qaPassRate: number | null;
  totalSteps: number;
  fallbackCount: number;
  fallbackRate: number | null;
  feedbackUp: number;
  feedbackDown: number;
  satisfactionRate: number | null;
  scenarioDistribution: { name: string; count: number }[];
  modeDistribution: { mode: 'build' | 'plan'; count: number }[];
  stepMetrics: {
    step: TelemetryStep;
    count: number;
    avgDurationMs: number | null;
    p95DurationMs: number | null;
    avgTtftMs: number | null;
    fallbackRate: number | null;
  }[];
  pagePerfByView: {
    view: TelemetryView;
    samples: number;
    avgRenderMs: number | null;
    p95RenderMs: number | null;
    avgTtfbMs: number | null;
    avgDomReadyMs: number | null;
    longTasks: number;
  }[];
  recentErrors: RuntimeErrorTelemetryEvent[];
  feedbacks: UserFeedback[];
}

export function computeTelemetrySummary(store: TelemetryStore): TelemetrySummary {
  const qaEvents = store.events.filter((e): e is QaGateTelemetryEvent => e.type === 'qa_gate');
  const stepEvents = store.events.filter((e): e is AgentStepTelemetryEvent => e.type === 'agent_step');
  const perfEvents = store.events.filter((e): e is PagePerfEvent => e.type === 'page_perf');
  const errEvents = store.events
    .filter((e): e is RuntimeErrorTelemetryEvent => e.type === 'runtime_error')
    .slice()
    .reverse();

  const totalQaRuns = qaEvents.length;
  const firstPassCount = qaEvents.filter((e) => e.pass && !e.healed).length;
  const healedCount = qaEvents.filter((e) => e.pass && e.healed).length;
  const qaPassCount = qaEvents.filter((e) => e.pass).length;

  const totalSteps = stepEvents.length;
  const fallbackCount = stepEvents.filter((e) => e.status === 'fallback').length;

  const feedbackUp = store.feedbacks.filter((f) => f.rating === 'up').length;
  const feedbackDown = store.feedbacks.filter((f) => f.rating === 'down').length;
  const totalFb = feedbackUp + feedbackDown;

  const scenarioMap = new Map<string, number>();
  for (const ev of stepEvents.filter((s) => s.step === 'plan' || s.step === 'build')) {
    const label = ev.scenario || '自由输入需求';
    scenarioMap.set(label, (scenarioMap.get(label) ?? 0) + 1);
  }
  const scenarioDistribution = Array.from(scenarioMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const buildModeCount = stepEvents.filter((e) => e.mode === 'build').length;
  const planModeCount = stepEvents.filter((e) => e.mode === 'plan').length;

  const stepMetrics = (['plan', 'build', 'fix'] as const).map((step) => {
    const list = stepEvents.filter((e) => e.step === step);
    const durations = list.map((e) => e.durationMs);
    const ttfts = list.map((e) => e.ttftMs).filter((n): n is number => typeof n === 'number');
    const fb = list.filter((e) => e.status === 'fallback').length;
    return {
      step,
      count: list.length,
      avgDurationMs: avg(durations),
      p95DurationMs: percentile(durations, 95),
      avgTtftMs: avg(ttfts),
      fallbackRate: list.length > 0 ? Math.round((fb / list.length) * 100) : null,
    };
  });

  const pagePerfByView = (['home', 'workspace', 'monitor'] as const).map((view) => {
    const list = perfEvents.filter((e) => e.view === view);
    const renders = list.map((e) => e.routeRenderMs);
    const ttfbs = list.map((e) => e.ttfbMs).filter((n): n is number => typeof n === 'number');
    const doms = list.map((e) => e.domReadyMs).filter((n): n is number => typeof n === 'number');
    const maxLongTask = list.reduce((m, e) => Math.max(m, e.longTaskCount), 0);
    return {
      view,
      samples: list.length,
      avgRenderMs: avg(renders),
      p95RenderMs: percentile(renders, 95),
      avgTtfbMs: avg(ttfbs),
      avgDomReadyMs: avg(doms),
      longTasks: maxLongTask,
    };
  });

  return {
    totalQaRuns,
    firstPassCount,
    firstPassRate: totalQaRuns > 0 ? Math.round((firstPassCount / totalQaRuns) * 100) : null,
    healedCount,
    qaPassRate: totalQaRuns > 0 ? Math.round((qaPassCount / totalQaRuns) * 100) : null,
    totalSteps,
    fallbackCount,
    fallbackRate: totalSteps > 0 ? Math.round((fallbackCount / totalSteps) * 100) : null,
    feedbackUp,
    feedbackDown,
    satisfactionRate: totalFb > 0 ? Math.round((feedbackUp / totalFb) * 100) : null,
    scenarioDistribution,
    modeDistribution: [
      { mode: 'build', count: buildModeCount },
      { mode: 'plan', count: planModeCount },
    ],
    stepMetrics,
    pagePerfByView,
    recentErrors: errEvents,
    feedbacks: store.feedbacks.slice().reverse(),
  };
}

export type TelemetryTimeRange = 'all' | '15m' | '1h' | 'today';
export type TelemetrySourceMode = 'all' | 'real' | 'demo';

export interface TelemetryFilters {
  timeRange: TelemetryTimeRange;
  userId: string;
  projectId: string;
  sourceMode: TelemetrySourceMode;
}

export function filterTelemetryStore(store: TelemetryStore, filters: TelemetryFilters): TelemetryStore {
  const now = Date.now();
  const minTime =
    filters.timeRange === '15m'
      ? now - 15 * 60_000
      : filters.timeRange === '1h'
        ? now - 60 * 60_000
        : filters.timeRange === 'today'
          ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
          : 0;

  const matchCommon = (item: { createdAt: number; userId?: string; projectId?: string; isDemo?: boolean }) => {
    if (minTime > 0 && item.createdAt < minTime) return false;
    if (filters.sourceMode === 'real' && item.isDemo) return false;
    if (filters.sourceMode === 'demo' && !item.isDemo) return false;
    if (filters.userId !== 'all' && item.userId !== filters.userId) return false;
    if (filters.projectId !== 'all' && item.projectId !== filters.projectId) return false;
    return true;
  };

  return {
    ...store,
    events: store.events.filter(matchCommon),
    feedbacks: store.feedbacks.filter(matchCommon),
  };
}

export function exportTelemetryReport(): string {
  const store = loadTelemetryStore();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      summary: computeTelemetrySummary(store),
      rawStore: store,
    },
    null,
    2,
  );
}
