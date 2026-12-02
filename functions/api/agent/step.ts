import {
  handleAgentStep,
  handleAgentStepStream,
  normalizeStepRequest,
  type ServerEnv,
} from '../../../api/_lib/agentStepCore';

export interface EdgeOneContext {
  request: Request;
  env?: ServerEnv;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function wantsSse(request: Request, body: unknown): boolean {
  const accept = request.headers.get('accept') || '';
  const bodyStream = Boolean(body && typeof body === 'object' && (body as Record<string, unknown>).stream === true);
  return bodyStream || accept.includes('text/event-stream');
}

export async function onRequestPost(context: EdgeOneContext): Promise<Response> {
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body', fallback: true }, 400);
  }

  if (!normalizeStepRequest(body)) {
    return jsonResponse({ error: 'Invalid stepType or request body', fallback: true }, 400);
  }

  if (wantsSse(context.request, body)) {
    return new Response(handleAgentStepStream(body, context.env), {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  }

  const result = await handleAgentStep(body, context.env);
  return jsonResponse(result, 200);
}

export async function onRequest(context: EdgeOneContext): Promise<Response> {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (context.request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }
  return onRequestPost(context);
}
