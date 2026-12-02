import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAgentStep, handleAgentStepStream, normalizeStepRequest } from '../_lib/agentStepCore';

type VercelRequest = IncomingMessage & { body?: unknown };
type VercelResponse = ServerResponse & {
  status?: (code: number) => VercelResponse;
  json?: (data: unknown) => void;
};

const MAX_BODY_BYTES = 1_048_576;

function sendJson(res: VercelResponse, statusCode: number, data: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function') {
    const next = res.status(statusCode);
    if (typeof next.json === 'function') {
      next.json(data);
      return;
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

async function readRequestBody(req: VercelRequest): Promise<unknown> {
  if (req.body !== undefined) {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request body too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  let body: unknown;
  try {
    body = await readRequestBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body', fallback: true });
    return;
  }

  if (!normalizeStepRequest(body)) {
    sendJson(res, 400, { error: 'Invalid stepType or request body', fallback: true });
    return;
  }

  const acceptHeader = req.headers?.accept;
  const accept = Array.isArray(acceptHeader) ? acceptHeader.join(',') : acceptHeader || '';
  const bodyStream = Boolean(body && typeof body === 'object' && (body as Record<string, unknown>).stream === true);

  if (bodyStream || accept.includes('text/event-stream')) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    const reader = handleAgentStepStream(body, process.env).getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
    } finally {
      res.end();
    }
    return;
  }

  const result = await handleAgentStep(body, process.env);
  sendJson(res, 200, result);
}
