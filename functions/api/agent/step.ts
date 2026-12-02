import { handleAgentStep, normalizeStepRequest, type ServerEnv } from '../../../api/_lib/agentStepCore';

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
