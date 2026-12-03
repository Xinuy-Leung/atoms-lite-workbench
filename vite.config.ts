import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react-swc';
import fs from 'node:fs';
import path from 'path';
import Sitemap from 'vite-plugin-sitemap';
import { handleAgentStep, handleAgentStepStream, normalizeStepRequest } from './api/_lib/agentStepCore';
import { normalizeTelemetryPayload, recordServerTelemetry } from './api/_lib/telemetryCore';

function ensureBuildOutDir() {
  let outDir = path.resolve(__dirname, 'dist');

  return {
    name: 'ensure-build-out-dir',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      fs.mkdirSync(outDir, { recursive: true });
    },
  };
}

function agentStepDevProxy(mode: string): Plugin {
  return {
    name: 'atoms-lite-agent-step-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/agent/step', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
          const raw = Buffer.concat(chunks).toString('utf8').trim();
          const body = raw ? JSON.parse(raw) : null;
          if (!normalizeStepRequest(body)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid stepType or request body', fallback: true }));
            return;
          }
          const env = loadEnv(mode, process.cwd(), '');
          const mergedEnv = {
            ...process.env,
            ...env,
            LLM_API_KEY: env.LLM_API_KEY || process.env.LLM_API_KEY,
            LLM_BASE_URL: env.LLM_BASE_URL || process.env.LLM_BASE_URL,
            LLM_MODEL: env.LLM_MODEL || process.env.LLM_MODEL,
            LLM_TIMEOUT_MS: env.LLM_TIMEOUT_MS || process.env.LLM_TIMEOUT_MS,
          };
          const acceptHeader = req.headers.accept;
          const accept = Array.isArray(acceptHeader) ? acceptHeader.join(',') : acceptHeader || '';
          const bodyStream = Boolean(body && typeof body === 'object' && (body as Record<string, unknown>).stream === true);

          if (bodyStream || accept.includes('text/event-stream')) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            const reader = handleAgentStepStream(body, mergedEnv).getReader();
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

          const result = await handleAgentStep(body, mergedEnv);
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Invalid JSON request body', fallback: true }));
        }
      });
    },
  };
}

function telemetryDevProxy(): Plugin {
  return {
    name: 'atoms-lite-telemetry-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/telemetry', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
          const raw = Buffer.concat(chunks).toString('utf8').trim();
          const body = raw ? JSON.parse(raw) : null;
          const normalized = normalizeTelemetryPayload(body);
          if (!normalized) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid telemetry payload' }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify(recordServerTelemetry(normalized)));
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Invalid JSON request body' }));
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  return {
    plugins: [
      agentStepDevProxy(mode),
      telemetryDevProxy(),
      react(),
      ensureBuildOutDir(),
      Sitemap({
        hostname: process.env.SITE_URL || 'https://atoms.yueheng.online',
        readable: true,
        generateRobotsTxt: true,
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: '0.0.0.0', // Listen on all network interfaces.
      port: parseInt(process.env.VITE_PORT || '3000'),
      watch: { usePolling: true, interval: 600 },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom'],
            'router-vendor': ['react-router-dom'],
            'ui-vendor': ['@radix-ui/react-tooltip', 'sonner', 'lucide-react'],
            'query-vendor': ['@tanstack/react-query'],
          },
        },
      },
      chunkSizeWarningLimit: 1000,
    },
  };
});
