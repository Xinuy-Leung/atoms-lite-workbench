import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeTelemetrySummary,
  filterTelemetryStore,
  type TelemetryStore,
} from '../src/lib/telemetry.ts';

function sampleStore(): TelemetryStore {
  const now = Date.now();
  return {
    version: 1,
    updatedAt: now,
    events: [
      {
        id: 'e1',
        type: 'page_perf',
        view: 'workspace',
        ttfbMs: 30,
        domReadyMs: 250,
        loadMs: 420,
        routeRenderMs: 45,
        longTaskCount: 0,
        userId: 'u1',
        projectId: 'p1',
        createdAt: now - 5 * 60_000,
      },
      {
        id: 'e2',
        type: 'agent_step',
        step: 'build',
        durationMs: 1200,
        ttftMs: 300,
        status: 'ok',
        chars: 4000,
        mode: 'build',
        scenario: '团队轻量任务看板',
        userId: 'u1',
        projectId: 'p1',
        createdAt: now - 4 * 60_000,
      },
      {
        id: 'e3',
        type: 'qa_gate',
        pass: true,
        healed: false,
        renderMs: 200,
        errorCount: 0,
        failedGates: [],
        scenario: '团队轻量任务看板',
        userId: 'u1',
        projectId: 'p1',
        version: 1,
        createdAt: now - 3 * 60_000,
      },
      {
        id: 'e4',
        type: 'agent_step',
        step: 'build',
        durationMs: 3600,
        ttftMs: null,
        status: 'fallback',
        chars: 2500,
        mode: 'plan',
        scenario: '自由输入需求',
        userId: 'u2',
        projectId: 'p2',
        createdAt: now - 2 * 60 * 60_000,
        isDemo: true,
      },
      {
        id: 'e5',
        type: 'qa_gate',
        pass: true,
        healed: true,
        renderMs: 320,
        errorCount: 0,
        failedGates: [],
        scenario: '自由输入需求',
        userId: 'u2',
        projectId: 'p2',
        version: 2,
        createdAt: now - 2 * 60 * 60_000,
        isDemo: true,
      },
    ],
    feedbacks: [
      {
        id: 'f1',
        rating: 'up',
        userId: 'u1',
        projectId: 'p1',
        projectTitle: '看板',
        createdAt: now - 2 * 60_000,
      },
      {
        id: 'f2',
        rating: 'down',
        category: '响应太慢',
        userId: 'u2',
        projectId: 'p2',
        projectTitle: '自由需求',
        createdAt: now - 2 * 60 * 60_000,
        isDemo: true,
      },
    ],
  };
}

test('computeTelemetrySummary 准确汇总 QA、降级率与满意度指标', () => {
  const summary = computeTelemetrySummary(sampleStore());
  assert.equal(summary.totalQaRuns, 2);
  assert.equal(summary.firstPassCount, 1);
  assert.equal(summary.firstPassRate, 50);
  assert.equal(summary.qaPassRate, 100);
  assert.equal(summary.fallbackRate, 50);
  assert.equal(summary.satisfactionRate, 50);
  assert.equal(summary.scenarioDistribution[0]?.name, '团队轻量任务看板');
});

test('filterTelemetryStore 按时间范围、用户 ID、项目 ID 与来源过滤', () => {
  const store = sampleStore();

  const realRecent = filterTelemetryStore(store, {
    timeRange: '15m',
    userId: 'all',
    projectId: 'all',
    sourceMode: 'real',
  });
  assert.equal(realRecent.events.length, 3);
  assert.equal(realRecent.feedbacks.length, 1);

  const byUserAndProj = filterTelemetryStore(store, {
    timeRange: 'all',
    userId: 'u2',
    projectId: 'p2',
    sourceMode: 'demo',
  });
  assert.equal(byUserAndProj.events.length, 2);
  assert.equal(byUserAndProj.feedbacks.length, 1);
});
