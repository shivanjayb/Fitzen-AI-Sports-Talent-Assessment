import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'fitzen-offline',
      // The text face is on every page: ask for it with the HTML instead of after the stylesheet.
      transformIndexHtml(_html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((x) => x.includes('hanken-grotesk-latin-wght'));
        return font ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${font}`, crossorigin: '' }, injectTo: 'head-prepend' as const }] : [];
      },
      generateBundle(_options, bundle) {
        // 3D is left out: offline, the photo demonstration stands in and the equipment stays hidden.
        const assets = ['/index.html', '/manifest.webmanifest', '/icon.svg', '/theme.js', ...Object.keys(bundle).filter((x) => !x.endsWith('.map') && x !== 'index.html' && !/(Athlete3D|equipment|three)-/.test(x)).map((x) => `/${x}`)];
        const id = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 12);
        const template = readFileSync(new URL('./src/offline-sw.js', import.meta.url), 'utf8');
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__BUILD_ID__', id).replace('__OFFLINE_ASSETS__', JSON.stringify(assets)) });
      },
    },
    {
      // Dev parity: serve the Vercel function api/ai.ts at /api/ai (runs before the /api proxy to :4000).
      name: 'fitzen-api-ai',
      configureServer(server) {
        Object.assign(process.env, loadEnv(mode, server.config.root, ''));
        const file = fileURLToPath(new URL('../../api/ai.ts', import.meta.url));
        server.middlewares.use('/api/ai', async (req, res) => {
          if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const { POST } = (await server.ssrLoadModule(file)) as typeof import('../../api/ai');
          const r = await POST(new Request('http://localhost/api/ai', {
            method: 'POST', headers: req.headers as Record<string, string>, body: Buffer.concat(chunks),
          }));
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await r.text());
        });
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 1600,
    // Libraries change rarely: in their own files they stay cached between releases and download in parallel.
    rollupOptions: { output: { manualChunks: (id) => /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run)\//.test(id) ? 'react'
      : /node_modules\/@supabase\//.test(id) ? 'supabase' : /node_modules\/@zakisheriff\//.test(id) ? 'glass' : /node_modules\/three\//.test(id) ? 'three' : undefined } },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
}));
