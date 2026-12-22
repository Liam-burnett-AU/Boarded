import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/**
 * Emits sw.js with the list of built files, so the whole app shell is cached
 * on first visit and opens without a connection.
 */
function serviceWorker(): Plugin {
  const publicFiles = [
    'manifest.webmanifest',
    'icons/apple-touch-icon.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
  ];
  return {
    name: 'boarded-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // woff is only a fallback for browsers too old to run a service worker
      const built = Object.keys(bundle).filter((f) => !/\.(map|woff)$/.test(f));
      const files = ['./', ...new Set([...built, ...publicFiles])].sort();
      const template = readFileSync('src/sw.js', 'utf8');
      const hash = createHash('sha256').update(template).update(files.join());
      // hash file contents too: index.html keeps its name between builds
      for (const item of Object.values(bundle)) {
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const file of publicFiles) hash.update(readFileSync(`public/${file}`));
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  // relative paths, so the site works at a domain root or in a sub folder
  base: './',
  plugins: [serviceWorker()],
  worker: { format: 'es' },
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
