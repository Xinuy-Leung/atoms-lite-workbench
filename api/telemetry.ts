import { normalizeTelemetryPayload, recordServerTelemetry } from './_lib/telemetryCore';

interface VercelRequest {
  method?: string;
  body?: unknown;
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  end: () => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
  }

  const normalized = normalizeTelemetryPayload(body);
  if (!normalized) {
    res.status(400).json({ error: 'Invalid telemetry payload' });
    return;
  }

  res.status(200).json(recordServerTelemetry(normalized));
}
