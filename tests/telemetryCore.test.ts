import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTelemetryPayload, recordServerTelemetry } from '../api/_lib/telemetryCore.ts';

test('normalizeTelemetryPayload 过滤非法输入并截断超长字符串', () => {
  assert.equal(normalizeTelemetryPayload(null), null);
  assert.equal(normalizeTelemetryPayload({ kind: 'unknown' }), null);

  const longMessage = 'x'.repeat(400);
  const normalized = normalizeTelemetryPayload({
    kind: 'feedback',
    rating: 'down',
    category: '  响应太慢  ',
    message: longMessage,
    durationMs: 1234.6,
    version: 2,
    projectId: 'proj_1',
    timestamp: -10,
  });

  assert.ok(normalized);
  assert.equal(normalized.kind, 'feedback');
  assert.equal(normalized.rating, 'down');
  assert.equal(normalized.category, '响应太慢');
  assert.equal(normalized.message?.length, 320);
  assert.equal(normalized.durationMs, 1235);
  assert.equal(normalized.version, 2);
  assert.equal(normalized.projectId, 'proj_1');
  assert.ok(typeof normalized.timestamp === 'number' && normalized.timestamp > 0);
});

test('recordServerTelemetry 返回结构化接收确认', () => {
  const origInfo = console.info;
  const origWarn = console.warn;
  const logged: string[] = [];
  console.info = (msg: unknown) => logged.push(String(msg));
  console.warn = (msg: unknown) => logged.push(String(msg));
  try {
    const res = recordServerTelemetry({
      kind: 'event',
      type: 'page_perf',
      view: 'workspace',
      durationMs: 48,
      status: 'ok',
      timestamp: 1700000000000,
    });
    assert.equal(res.ok, true);
    assert.ok(typeof res.receivedAt === 'number');
    assert.equal(logged.length, 1);
    assert.match(logged[0], /"tag":"atoms-telemetry"/);
  } finally {
    console.info = origInfo;
    console.warn = origWarn;
  }
});
