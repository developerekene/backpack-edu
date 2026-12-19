import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
) as { version?: string };

const APP_VERSION = pkg.version || '0.3.0';

const APP_BUILD_ID =
  process.env.BUILD_ID ||
  process.env.FIREBASE_DEPLOY_ID ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const releaseVersionPlugin = (): Plugin => ({
  name: 'backpack-release-version',
  configureServer(server) {
    server.middlewares.use('/version.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.end(
        JSON.stringify({
          version: APP_VERSION,
          buildId: APP_BUILD_ID,
          builtAt: new Date().toISOString(),
        }),
      );
    });
  },
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify(
        {
          version: APP_VERSION,
          buildId: APP_BUILD_ID,
          builtAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    });
  },
});

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    releaseVersionPlugin(),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID),
  },
  server: {
    hmr: false,
    watch: null,
  },
})