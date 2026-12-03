import { normalizeTelemetryPayload, recordServerTelemetry } from '../../api/_lib/telemetryCore';

interface EdgeContext {
  request: Request;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function onRequestPost(context: EdgeContext): Promise<Response> {
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const normalized = normalizeTelemetryPayload(body);
  if (!normalized) {
    return jsonResponse({ error: 'Invalid telemetry payload' }, 400);
  }

  return jsonResponse(recordServerTelemetry(normalized), 200);
}

export async function onRequest(context: EdgeContext): Promise<Response> {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (context.request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }
  return onRequestPost(context);
}
