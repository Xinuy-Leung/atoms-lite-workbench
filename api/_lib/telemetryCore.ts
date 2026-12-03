export interface TelemetryIngestPayload {
  kind: 'event' | 'feedback';
  type?: string;
  view?: string;
  step?: string;
  status?: string;
  durationMs?: number;
  ttftMs?: number;
  message?: string;
  rating?: 'up' | 'down';
  category?: string;
  projectId?: string;
  version?: number;
  timestamp?: number;
}

export function normalizeTelemetryPayload(body: unknown): TelemetryIngestPayload | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const kind = raw.kind === 'feedback' ? 'feedback' : raw.kind === 'event' ? 'event' : null;
  if (!kind) return null;

  const trimStr = (val: unknown, max = 240): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim().slice(0, max) : undefined;
  const numVal = (val: unknown): number | undefined =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.round(val) : undefined;

  return {
    kind,
    type: trimStr(raw.type, 48),
    view: trimStr(raw.view, 32),
    step: trimStr(raw.step, 24),
    status: trimStr(raw.status, 24),
    durationMs: numVal(raw.durationMs),
    ttftMs: numVal(raw.ttftMs),
    message: trimStr(raw.message, 320),
    rating: raw.rating === 'up' || raw.rating === 'down' ? raw.rating : undefined,
    category: trimStr(raw.category, 48),
    projectId: trimStr(raw.projectId, 64),
    version: numVal(raw.version),
    timestamp: numVal(raw.timestamp) ?? Date.now(),
  };
}

export function recordServerTelemetry(payload: TelemetryIngestPayload): { ok: true; receivedAt: number } {
  const receivedAt = Date.now();
  const isError = payload.type === 'runtime_error' || payload.status === 'error' || payload.rating === 'down';
  const logLine = JSON.stringify({
    tag: 'atoms-telemetry',
    receivedAt,
    ...payload,
  });
  if (isError) {
    console.warn(logLine);
  } else {
    console.info(logLine);
  }
  return { ok: true, receivedAt };
}
