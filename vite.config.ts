import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react-swc';
import fs from 'node:fs';
import path from 'path';
import { viteSourceLocator } from '@metagptx/vite-plugin-source-locator';
import { atoms } from '@metagptx/web-sdk/plugins';
import { vitePrerenderPlugin } from 'vite-prerender-plugin';
import Sitemap from 'vite-plugin-sitemap';
import { getBlogRoutes } from './prerender/blog-routes.js';
import { getSitemapLastmod } from './prerender/blog-sitemap.js';
import { reactHmrGuard } from './plugins/react-hmr-guard';
import { webSdkEntityUpdateGuard } from './plugins/web-sdk-entity-update-guard';
import { overviewHtmlPlaceholders, pageMetadata } from './plugins/overview-metadata';
import { handleAgentStep, handleAgentStepStream, normalizeStepRequest } from './api/_lib/agentStepCore';
import { normalizeTelemetryPayload, recordServerTelemetry } from './api/_lib/telemetryCore';

process.env.VITE_APP_TITLE ??= process.env.OVERVIEW_TITLE ?? 'Atoms-Lite · 轻量 AI 应用生成工作台';
process.env.VITE_APP_DESCRIPTION ??=
  process.env.OVERVIEW_DESCRIPTION ??
  'Atoms-Lite 轻量 AI 应用生成工作台：用自然语言快速生成、实时预览、多轮迭代与导出独立单文件应用，免登录即刻体验。';
process.env.VITE_APP_LOGO_URL ??= process.env.OVERVIEW_LOGO_URL ?? '/favicon.svg';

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
export default defineConfig(({ command, mode }) => {
  const blogPrerenderRoutes = command === 'build' ? getBlogRoutes() : [];

  return {
    plugins: [
      agentStepDevProxy(mode),
      telemetryDevProxy(),
      overviewHtmlPlaceholders(),
      viteSourceLocator({
        prefix: 'mgx', // Prefix used to identify source locations; do not change.
      }),
      webSdkEntityUpdateGuard(path.resolve(__dirname, 'src')),
      reactHmrGuard(),
      react(),
      atoms(),
      ensureBuildOutDir(),
      Sitemap({
        hostname: process.env.SITE_URL || 'https://atoms.yueheng.online',
        lastmod: getSitemapLastmod(),
        readable: true,
        generateRobotsTxt: true,
      }),
      ...(blogPrerenderRoutes.length > 0
        ? vitePrerenderPlugin({
            renderTarget: '#root',
            prerenderScript: path.resolve(__dirname, 'prerender/index.js'),
            additionalPrerenderRoutes: blogPrerenderRoutes,
          })
        : []),
      pageMetadata(),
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
            // Vendor chunks
            'react-vendor': ['react', 'react-dom'],
            'router-vendor': ['react-router-dom'],
            'ui-vendor': [
              '@radix-ui/react-accordion',
              '@radix-ui/react-alert-dialog',
              '@radix-ui/react-aspect-ratio',
              '@radix-ui/react-avatar',
              '@radix-ui/react-checkbox',
              '@radix-ui/react-collapsible',
              '@radix-ui/react-context-menu',
              '@radix-ui/react-dialog',
              '@radix-ui/react-dropdown-menu',
              '@radix-ui/react-hover-card',
              '@radix-ui/react-label',
              '@radix-ui/react-menubar',
              '@radix-ui/react-navigation-menu',
              '@radix-ui/react-popover',
              '@radix-ui/react-progress',
              '@radix-ui/react-radio-group',
              '@radix-ui/react-scroll-area',
              '@radix-ui/react-select',
              '@radix-ui/react-separator',
              '@radix-ui/react-slider',
              '@radix-ui/react-slot',
              '@radix-ui/react-switch',
              '@radix-ui/react-tabs',
              '@radix-ui/react-toast',
              '@radix-ui/react-toggle',
              '@radix-ui/react-toggle-group',
              '@radix-ui/react-tooltip',
            ],
            'form-vendor': ['react-hook-form', '@hookform/resolvers', 'zod'],
            'utils-vendor': [
              'axios',
              'clsx',
              'tailwind-merge',
              'class-variance-authority',
              'date-fns',
              'lucide-react',
            ],
            'query-vendor': ['@tanstack/react-query'],
          },
        },
      },
      chunkSizeWarningLimit: 1000,
    },
  };
});
