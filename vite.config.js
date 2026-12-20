import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
const pwaFiles = [
  'sw.js',
  'manifest.json',
  'js/program.js',
  'js/core.js',
  'js/db.js',
  'js/repository.js',
  'js/supabase.js',
  'js/sync.js',
  'js/backup.js',
  'js/vendor/supabase.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-512-maskable.png'
];

/** Keep the service worker, manifest, ES modules, and icons at stable root URLs. */
function emitPwaFiles() {
  return {
    name: 'trackit-pwa-files',
    apply: 'build',
    generateBundle() {
      for (const fileName of pwaFiles) {
        this.emitFile({
          type: 'asset',
          fileName,
          source: readFileSync(path.join(root, fileName))
        });
      }
    }
  };
}

/** Ensure Vite dev server always returns raw text/css for direct stylesheet requests. */
function devCssMiddleware() {
  return {
    name: 'trackit-dev-css',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && (req.url.endsWith('.css') || req.url.includes('.css?'))) {
          const accept = req.headers['accept'] || '';
          if (!accept.includes('application/javascript') && !accept.includes('text/javascript')) {
            req.headers['accept'] = 'text/css,*/*;q=0.1';
          }
        }
        next();
      });
    }
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [emitPwaFiles(), devCssMiddleware()],
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'js/app.js',
        chunkFileNames: 'js/[name].js',
        assetFileNames: asset => asset.name?.endsWith('.css')
          ? 'css/app.css'
          : 'assets/[name]-[hash][extname]'
      }
    }
  }
});
